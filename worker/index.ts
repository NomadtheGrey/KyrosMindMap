// KyrosMindMap on Cloudflare Workers + R2.
//
// The Express + Postgres server is gone. This Worker answers the same
// /api/* routes the client already calls, with the same response shapes,
// but every record is a JSON object in the R2 bucket (see store.ts).
// The built client is served as static assets (wrangler.toml [assets]);
// anything that is not /api/* falls through to the asset binding, which
// serves index.html for the SPA routes.
//
// Login is username-only by design (no password): find-or-create the user,
// mint a random session token, store it as an R2 object, hand it back as
// an HttpOnly cookie. No SESSION_SECRET needed — sessions are opaque
// random tokens verified against R2, not signed cookies.
// The only secret is GROQ_API_KEY (Worker secret, set in the dashboard
// or with `wrangler secret put`).

import {
  aiSuggestRequestSchema,
  updateMindmapSchema,
  updateUserSettingsSchema,
  type Mindmap,
  type Session,
  type User,
  type UserSettings,
} from "../shared/schema";
import { generateAiSuggestions } from "./ai-service";
import { getAvailableModels, getDefaultModel } from "./model-catalog";
import {
  checkRateLimit,
  deleteKey,
  getJSON,
  mapKey,
  mapPrefix,
  putJSON,
  sessionKey,
  settingsKey,
  userByNameKey,
} from "./store";
import { z } from "zod";

interface Env {
  KYROS_DATA: R2Bucket;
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

async function readSession(env: Env, request: Request): Promise<Session | null> {
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token) return null;
  const session = await getJSON<Session>(env.KYROS_DATA, sessionKey(token));
  if (!session) return null;
  if (Date.now() > Date.parse(session.expiresAt)) {
    await deleteKey(env.KYROS_DATA, sessionKey(token));
    return null;
  }
  return session;
}

async function requireAuth(env: Env, request: Request): Promise<Session | Response> {
  const session = await readSession(env, request);
  if (!session) return json({ message: "Unauthorized" }, 401);
  return session;
}

async function readBody(request: Request): Promise<any> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function defaultSettings(userId: string): UserSettings {
  return {
    userId,
    aiProvider: "llama-3.1-8b-instant",
    aiEnabled: "true",
    suggestionCount: "5",
    updatedAt: new Date().toISOString(),
  };
}

async function handleApi(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const bucket = env.KYROS_DATA;

  // Username-only login (find-or-create)
  if (path === "/api/login" && method === "POST") {
    const parsed = loginSchema.safeParse(await readBody(request));
    if (!parsed.success) {
      return json({ error: "Invalid username", details: parsed.error.flatten() }, 400);
    }
    const { username } = parsed.data;
    let user = await getJSON<User>(bucket, userByNameKey(username));
    if (!user) {
      user = { id: crypto.randomUUID(), username, firstName: null, lastName: null };
      await putJSON(bucket, userByNameKey(username), user);
    }
    const token = crypto.randomUUID();
    const session: Session = {
      userId: user.id,
      username: user.username,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    };
    await putJSON(bucket, sessionKey(token), session);
    return json(
      { id: user.id, username: user.username, firstName: user.firstName, lastName: user.lastName },
      200,
      { "Set-Cookie": sessionCookie(token, request, SESSION_TTL_MS / 1000) },
    );
  }

  // Logout
  if (path === "/api/logout" && method === "POST") {
    const token = parseCookies(request)[SESSION_COOKIE];
    if (token) await deleteKey(bucket, sessionKey(token));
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
    if (!(await checkRateLimit(bucket, auth.userId, "models", 60, HOUR_MS))) {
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
    if (!(await checkRateLimit(bucket, auth.userId, "ai-suggest", 20, HOUR_MS))) {
      return json({ error: "Too many AI suggestions. Please wait a while and try again." }, 429);
    }
    const parsed = aiSuggestRequestSchema.safeParse(await readBody(request));
    if (!parsed.success) {
      return json({ error: "Invalid request", details: parsed.error.flatten() }, 400);
    }
    try {
      const suggestions = await generateAiSuggestions(parsed.data, env.GROQ_API_KEY);
      return json({ suggestions });
    } catch (aiError: any) {
      console.error("AI generation failed:", aiError);
      return json({ error: aiError.message || "AI generation failed." }, 400);
    }
  }

  // Get user settings (creates defaults on first read)
  if (path === "/api/settings" && method === "GET") {
    const auth = await requireAuth(env, request);
    if (auth instanceof Response) return auth;
    let settings = await getJSON<UserSettings>(bucket, settingsKey(auth.userId));
    if (!settings) {
      settings = defaultSettings(auth.userId);
      await putJSON(bucket, settingsKey(auth.userId), settings);
    }
    return json(settings);
  }

  // Update user settings
  if (path === "/api/settings" && method === "PATCH") {
    const auth = await requireAuth(env, request);
    if (auth instanceof Response) return auth;
    const parsed = updateUserSettingsSchema.safeParse(await readBody(request));
    if (!parsed.success) {
      return json({ error: "Invalid settings", details: parsed.error.flatten() }, 400);
    }
    const existing = (await getJSON<UserSettings>(bucket, settingsKey(auth.userId))) ?? defaultSettings(auth.userId);
    const settings: UserSettings = {
      ...existing,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    await putJSON(bucket, settingsKey(auth.userId), settings);
    return json(settings);
  }

  // List all mind maps for the current user
  if (path === "/api/mindmaps" && method === "GET") {
    const auth = await requireAuth(env, request);
    if (auth instanceof Response) return auth;
    const listed = await bucket.list({ prefix: mapPrefix(auth.userId) });
    const maps: Mindmap[] = [];
    for (const obj of listed.objects) {
      const map = await getJSON<Mindmap>(bucket, obj.key);
      if (map) maps.push(map);
    }
    maps.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return json(maps);
  }

  // Create a new mind map
  if (path === "/api/mindmaps" && method === "POST") {
    const auth = await requireAuth(env, request);
    if (auth instanceof Response) return auth;
    const body = await readBody(request);
    if (!body?.name || !body?.data) {
      return json({ error: "Name and data are required" }, 400);
    }
    const now = new Date().toISOString();
    const map: Mindmap = {
      id: crypto.randomUUID(),
      userId: auth.userId,
      name: body.name,
      description: body.description ?? "",
      data: body.data,
      createdAt: now,
      updatedAt: now,
    };
    await putJSON(bucket, mapKey(auth.userId, map.id), map);
    return json(map, 201);
  }

  // Single-map routes: /api/mindmaps/:id
  const singleMatch = path.match(/^\/api\/mindmaps\/([^/]+)$/);
  if (singleMatch) {
    const mapId = decodeURIComponent(singleMatch[1]);
    const auth = await requireAuth(env, request);
    if (auth instanceof Response) return auth;

    if (method === "GET") {
      const map = await getJSON<Mindmap>(bucket, mapKey(auth.userId, mapId));
      if (!map) return json({ error: "Mind map not found" }, 404);
      return json(map);
    }

    if (method === "PATCH") {
      const existing = await getJSON<Mindmap>(bucket, mapKey(auth.userId, mapId));
      if (!existing) return json({ error: "Mind map not found" }, 404);
      const parsed = updateMindmapSchema.safeParse(await readBody(request));
      if (!parsed.success) {
        return json({ error: "Invalid request", details: parsed.error.flatten() }, 400);
      }
      const updated: Mindmap = {
        ...existing,
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
        ...(parsed.data.data !== undefined ? { data: parsed.data.data } : {}),
        updatedAt: new Date().toISOString(),
      };
      await putJSON(bucket, mapKey(auth.userId, mapId), updated);
      return json(updated);
    }

    if (method === "DELETE") {
      const existing = await getJSON<Mindmap>(bucket, mapKey(auth.userId, mapId));
      if (!existing) return json({ error: "Mind map not found" }, 404);
      await deleteKey(bucket, mapKey(auth.userId, mapId));
      return new Response(null, { status: 204 });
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
