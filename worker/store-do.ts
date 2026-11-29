// KyrosStore — the one Durable Object class for the whole app.
//
// Two kinds of instances, both the same class, told apart only by name:
//   - the "directory" instance (idFromName("directory")): every user
//     record and every login session. This is the global lookup — you
//     cannot find a user's object until you know who they are.
//   - one instance per user (idFromName(userId)): that user's settings,
//     mind maps, and rate-limit counters.
//
// Each instance keeps its own data in its own storage (SQLite-backed on
// the free plan), and — the point of using DOs — each instance handles
// its requests one at a time. A save is read-modify-write inside one
// object, so two tabs saving the same map cannot clobber each other
// the way two racing R2 PUTs could. The Worker talks to instances over
// stub.fetch with plain JSON; the DO never sees a browser directly.

import { DurableObject } from "cloudflare:workers";
import type { Mindmap, Session, User, UserSettings } from "../shared/schema";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 1 week

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function defaultSettings(userId: string): UserSettings {
  return {
    userId,
    // No model pinned: an empty preference lets the server resolve to
    // whatever is live in Groq's catalog right now (see resolveModelId).
    // A pinned id rots — the old default, llama-3.1-8b-instant, was
    // retired by Groq and every suggest call with it failed.
    aiProvider: "",
    aiEnabled: "true",
    suggestionCount: "5",
    updatedAt: new Date().toISOString(),
  };
}

interface RateCounter {
  windowStart: number;
  count: number;
}

export class KyrosStore extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    const storage = this.ctx.storage;

    let body: any = null;
    if (method === "POST" || method === "PATCH") {
      try {
        body = await request.json();
      } catch {
        return json({ error: "Invalid JSON" }, 400);
      }
    }

    // ---- Directory side: users + sessions ----

    // Find-or-create the user by username, mint a session token.
    if (path === "/directory/login" && method === "POST") {
      const username = String(body?.username ?? "");
      let user = await storage.get<User>(`user/by-name/${username}`);
      if (!user) {
        user = { id: crypto.randomUUID(), username, firstName: null, lastName: null };
        await storage.put(`user/by-name/${username}`, user);
        await storage.put(`user/${user.id}`, user);
      }
      const token = crypto.randomUUID();
      const session: Session = {
        userId: user.id,
        username: user.username,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      };
      await storage.put(`session/${token}`, session);
      return json({ ...user, token, expiresAt: session.expiresAt });
    }

    // Delete a session (logout).
    if (path === "/directory/logout" && method === "POST") {
      const token = String(body?.token ?? "");
      if (token) await storage.delete(`session/${token}`);
      return json({ success: true });
    }

    // Look a session up by token. Expired sessions are deleted on sight.
    if (path === "/directory/session" && method === "GET") {
      const token = url.searchParams.get("token") ?? "";
      const session = await storage.get<Session>(`session/${token}`);
      if (!session) return json({ message: "Unauthorized" }, 401);
      if (Date.now() > Date.parse(session.expiresAt)) {
        await storage.delete(`session/${token}`);
        return json({ message: "Unauthorized" }, 401);
      }
      return json(session);
    }

    // ---- User side: settings, maps, rate limits ----

    if (path === "/user/settings" && method === "GET") {
      const userId = url.searchParams.get("userId") ?? "";
      let settings = await storage.get<UserSettings>("settings");
      if (!settings) {
        settings = defaultSettings(userId);
        await storage.put("settings", settings);
      }
      return json(settings);
    }

    if (path === "/user/settings" && method === "PATCH") {
      const userId = url.searchParams.get("userId") ?? "";
      const existing = (await storage.get<UserSettings>("settings")) ?? defaultSettings(userId);
      const settings: UserSettings = {
        ...existing,
        ...(body?.aiProvider !== undefined ? { aiProvider: body.aiProvider } : {}),
        ...(body?.aiEnabled !== undefined ? { aiEnabled: body.aiEnabled } : {}),
        ...(body?.suggestionCount !== undefined ? { suggestionCount: body.suggestionCount } : {}),
        updatedAt: new Date().toISOString(),
      };
      await storage.put("settings", settings);
      return json(settings);
    }

    if (path === "/user/maps" && method === "GET") {
      const listed = await storage.list<Mindmap>({ prefix: "map/" });
      const maps = Array.from(listed.values()).sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
      );
      return json(maps);
    }

    if (path === "/user/maps" && method === "POST") {
      const userId = url.searchParams.get("userId") ?? "";
      if (!body?.name || !body?.data) {
        return json({ error: "Name and data are required" }, 400);
      }
      const now = new Date().toISOString();
      const map: Mindmap = {
        id: crypto.randomUUID(),
        userId,
        name: body.name,
        description: body.description ?? "",
        data: body.data,
        createdAt: now,
        updatedAt: now,
      };
      await storage.put(`map/${map.id}`, map);
      return json(map, 201);
    }

    const singleMatch = path.match(/^\/user\/maps\/([^/]+)$/);
    if (singleMatch) {
      const mapId = decodeURIComponent(singleMatch[1]);

      if (method === "GET") {
        const map = await storage.get<Mindmap>(`map/${mapId}`);
        if (!map) return json({ error: "Mind map not found" }, 404);
        return json(map);
      }

      if (method === "PATCH") {
        const existing = await storage.get<Mindmap>(`map/${mapId}`);
        if (!existing) return json({ error: "Mind map not found" }, 404);
        const updated: Mindmap = {
          ...existing,
          ...(body?.name !== undefined ? { name: body.name } : {}),
          ...(body?.description !== undefined ? { description: body.description } : {}),
          ...(body?.data !== undefined ? { data: body.data } : {}),
          updatedAt: new Date().toISOString(),
        };
        await storage.put(`map/${mapId}`, updated);
        return json(updated);
      }

      if (method === "DELETE") {
        const existing = await storage.get<Mindmap>(`map/${mapId}`);
        if (!existing) return json({ error: "Mind map not found" }, 404);
        await storage.delete(`map/${mapId}`);
        return new Response(null, { status: 204 });
      }
    }

    // Exact rate limit, not approximate: the counter lives in this
    // object and this object handles one request at a time, so two
    // same-instant requests cannot both slip past the check.
    if (path === "/user/ratelimit" && method === "POST") {
      const { name, max, windowMs } = body ?? {};
      const key = `ratelimit/${name}`;
      const now = Date.now();
      let counter = await storage.get<RateCounter>(key);
      if (!counter || now - counter.windowStart >= windowMs) {
        counter = { windowStart: now, count: 0 };
      }
      if (counter.count >= max) return json({ allowed: false });
      counter.count += 1;
      await storage.put(key, counter);
      return json({ allowed: true });
    }

    return json({ message: "Not Found" }, 404);
  }
}
