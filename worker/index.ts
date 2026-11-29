// KyrosMindMap on Cloudflare Workers + Durable Objects.
//
// The Express + Postgres server is gone, and so is the R2 plan (R2
// activation asks for a payment method on file, which Adam declined).
// This Worker answers the same /api/* routes the client already calls,
// with the same response shapes. State lives in Durable Objects — one
// KyrosStore class (see store-do.ts), one instance per user plus one
// shared "directory" instance for users and sessions. The built client
// is served as static assets (wrangler.toml [assets]); anything that
// is not /api/* falls through to the asset binding, which serves
// index.html for the SPA routes.
//
// Login is username-only by design (no password): find-or-create the
// user, mint a random session token, hand it back as an HttpOnly
// cookie. No SESSION_SECRET needed — sessions are opaque random tokens
// verified against the directory object, not signed cookies.
// The only secret is GROQ_API_KEY (Worker secret, set in the dashboard
// or with `wrangler secret put`).

import {
  aiSuggestRequestSchema,
  updateMindmapSchema,
  updateUserSettingsSchema,
  type Session,
} from "../shared/schema";
import { generateAiSuggestions } from "./ai-service";
import { getAvailableModels, getDefaultModel } from "./model-catalog";
import { z } from "zod";

export { KyrosStore } from "./store-do";

interface Env {
  KYROS_STORE: DurableObjectNamespace;
  ASSETS: Fetcher;
  GROQ_API_KEY?: string;
}

const SESSION_COOKIE = "km_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 1 week
const HOUR_MS = 60 * 60 * 1000;

const loginSchema = z.object({
  username: z.string().min(2).max(50).regex(/^[a-zA-Z0-9_]+$/, "Username can only contain letters, numbers, and underscores"),
});

function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...extraHeaders },
  });
}

function parseCookies(request: Request): Record<string, string> {
  const out: Record<string, string> = {};
  const header = request.headers.get("Cookie");
  if (!header) return out;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name) out[name] = decodeURIComponent(rest.join("="));
  }
  return out;
}

function sessionCookie(token: string, request: Request, maxAgeSeconds: number): string {
  const secure = new URL(request.url).protocol === "https:";
  return (
    `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}` +
    (secure ? "; Secure" : "")
  );
}

function clearSessionCookie(request: Request): string {
  return sessionCookie("", request, 0);
}

// ---- Durable Object plumbing ----

function directoryStub(env: Env): DurableObjectStub {
  return env.KYROS_STORE.get(env.KYROS_STORE.idFromName("directory"));
}

function userStub(env: Env, userId: string): DurableObjectStub {
  return env.KYROS_STORE.get(env.KYROS_STORE.idFromName(userId));
}

async function doCall(
  stub: DurableObjectStub,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  return stub.fetch(new Request(`http://do${path}`, init));
}

async function doJson(
  stub: DurableObjectStub,
  path: string,
  method: string,
  body?: unknown,
): Promise<Response> {
  return doCall(stub, path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function readSession(env: Env, request: Request): Promise<Session | null> {
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token) return null;
  const res = await doCall(directoryStub(env), `/directory/session?token=${encodeURIComponent(token)}`);
  if (res.status !== 200) return null;
  return (await res.json()) as Session;
}

async function requireAuth(env: Env, request: Request): Promise<Session | Response> {
  const session = await readSession(env, request);
  if (!session) return json({ message: "Unauthorized" }, 401);
  return session;
}

async function checkRateLimit(
  env: Env,
  userId: string,
  name: string,
  max: number,
): Promise<boolean> {
  const res = await doJson(userStub(env, userId), "/user/ratelimit", "POST", {
    name,
    max,
    windowMs: HOUR_MS,
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { allowed: boolean };
  return data.allowed;
}

async function readBody(request: Request): Promise<any> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function handleApi(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  // Username-only login (find-or-create, via the directory object)
  if (path === "/api/login" && method === "POST") {
    const parsed = loginSchema.safeParse(await readBody(request));
    if (!parsed.success) {
      return json({ error: "Invalid username", details: parsed.error.flatten() }, 400);
    }
    const res = await doJson(directoryStub(env), "/directory/login", "POST", {
      username: parsed.data.username,
    });
    if (!res.ok) return json({ error: "Login failed" }, 500);
    const data = (await res.json()) as {
      id: string;
      username: string;
      firstName: string | null;
      lastName: string | null;
      token: string;
    };
    return json(
      { id: data.id, username: data.username, firstName: data.firstName, lastName: data.lastName },
      200,
      { "Set-Cookie": sessionCookie(data.token, request, SESSION_TTL_MS / 1000) },
    );
  }

  // Logout
  if (path === "/api/logout" && method === "POST") {
    const token = parseCookies(request)[SESSION_COOKIE];
    if (token) await doJson(directoryStub(env), "/directory/logout", "POST", { token });
    return json({ success: true }, 200, { "Set-Cookie": clearSessionCookie(request) });
  }

  // Get current user
  if (path === "/api/auth/user" && method === "GET") {
    const session = await readSession(env, request);
    if (!session) return json({ message: "Unauthorized" }, 401);
    return json({ id: session.userId, username: session.username });
  }

  // Get available AI models (login-gated + rate-limited: the list is
  // fetched from Groq with Adam's key, so it stays behind the session)
  if (path === "/api/models" && method === "GET") {
    const auth = await requireAuth(env, request);
    if (auth instanceof Response) return auth;
    if (!(await checkRateLimit(env, auth.userId, "models", 60))) {
      return json({ error: "Too many model-list requests. Please wait a while and try again." }, 429);
    }
    try {
      const models = await getAvailableModels(env.GROQ_API_KEY);
      const defaultModel = await getDefaultModel(env.GROQ_API_KEY);
      return json({ models, defaultModelId: defaultModel.id });
    } catch (error) {
      console.error("Error fetching models:", error);
      return json({ error: "Failed to fetch available models" }, 500);
    }
  }

  // AI suggest (login-gated + rate-limited: 20/hour per user)
  if (path === "/api/ai-suggest" && method === "POST") {
    const auth = await requireAuth(env, request);
    if (auth instanceof Response) return auth;
    if (!(await checkRateLimit(env, auth.userId, "ai-suggest", 20))) {
      return json({ error: "Too many AI suggestions. Please wait a while and try again." }, 429);
    }
    const parsed = aiSuggestRequestSchema.safeParse(await readBody(request));
    if (!parsed.success) {
      return json({ error: "Invalid request", details: parsed.error.flatten() }, 400);
    }
    try {
      const { suggestions, model } = await generateAiSuggestions(parsed.data, env.GROQ_API_KEY);
      return json({ suggestions, model });
    } catch (aiError: any) {
      console.error("AI generation failed:", aiError);
      return json({ error: aiError.message || "AI generation failed." }, 400);
    }
  }

  // Get user settings (the object creates defaults on first read)
  if (path === "/api/settings" && method === "GET") {
    const auth = await requireAuth(env, request);
    if (auth instanceof Response) return auth;
    return doCall(userStub(env, auth.userId), `/user/settings?userId=${encodeURIComponent(auth.userId)}`);
  }

  // Update user settings
  if (path === "/api/settings" && method === "PATCH") {
    const auth = await requireAuth(env, request);
    if (auth instanceof Response) return auth;
    const parsed = updateUserSettingsSchema.safeParse(await readBody(request));
    if (!parsed.success) {
      return json({ error: "Invalid settings", details: parsed.error.flatten() }, 400);
    }
    return doJson(
      userStub(env, auth.userId),
      `/user/settings?userId=${encodeURIComponent(auth.userId)}`,
      "PATCH",
      parsed.data,
    );
  }

  // List all mind maps for the current user
  if (path === "/api/mindmaps" && method === "GET") {
    const auth = await requireAuth(env, request);
    if (auth instanceof Response) return auth;
    return doCall(userStub(env, auth.userId), "/user/maps");
  }

  // Create a new mind map
  if (path === "/api/mindmaps" && method === "POST") {
    const auth = await requireAuth(env, request);
    if (auth instanceof Response) return auth;
    const body = await readBody(request);
    if (!body?.name || !body?.data) {
      return json({ error: "Name and data are required" }, 400);
    }
    return doJson(
      userStub(env, auth.userId),
      `/user/maps?userId=${encodeURIComponent(auth.userId)}`,
      "POST",
      { name: body.name, description: body.description, data: body.data },
    );
  }

  // Single-map routes: /api/mindmaps/:id
  const singleMatch = path.match(/^\/api\/mindmaps\/([^/]+)$/);
  if (singleMatch) {
    const mapId = decodeURIComponent(singleMatch[1]);
    const auth = await requireAuth(env, request);
    if (auth instanceof Response) return auth;

    if (method === "GET") {
      return doCall(userStub(env, auth.userId), `/user/maps/${encodeURIComponent(mapId)}`);
    }

    if (method === "PATCH") {
      const parsed = updateMindmapSchema.safeParse(await readBody(request));
      if (!parsed.success) {
        return json({ error: "Invalid request", details: parsed.error.flatten() }, 400);
      }
      return doJson(userStub(env, auth.userId), `/user/maps/${encodeURIComponent(mapId)}`, "PATCH", parsed.data);
    }

    if (method === "DELETE") {
      return doCall(userStub(env, auth.userId), `/user/maps/${encodeURIComponent(mapId)}`, {
        method: "DELETE",
      });
    }
  }

  return json({ message: "Not Found" }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env);
      } catch (error) {
        console.error("API error:", error);
        return json({ error: "Failed to handle request" }, 500);
      }
    }
    // Everything else is the built client (SPA fallback to index.html
    // is configured in wrangler.toml under [assets]).
    return env.ASSETS.fetch(request);
  },
};
