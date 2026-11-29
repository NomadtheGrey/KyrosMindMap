import type { Express } from "express";
import { createServer, type Server } from "http";
import session from "express-session";
import connectPg from "connect-pg-simple";
import { aiSuggestRequestSchema, mindmaps, users, userSettings, updateUserSettingsSchema } from "@shared/schema";
import { db } from "./db";
import { eq, and, desc } from "drizzle-orm";
import { z } from "zod";
import { generateAiSuggestions } from "./ai-service";
import { getAvailableModels, getDefaultModel } from "./model-catalog";

// Session type augmentation
declare module "express-session" {
  interface SessionData {
    user?: { id: string; username: string };
  }
}


// Middleware to check if user is authenticated
function isAuthenticated(req: any, res: any, next: any) {
  if (req.session?.user?.id) {
    return next();
  }
  return res.status(401).json({ message: "Unauthorized" });
}

// Light per-user rate limit for the Groq-backed endpoints.
// Groq's free tier is free in dollars but rate-limited, so an open
// endpoint would let strangers exhaust Adam's allowance. No new
// dependency: a small in-memory windowed counter, keyed on the
// logged-in user id (isAuthenticated runs first, so the key is real).
// Single-instance hosts only — a multi-instance deploy would need a
// shared store. Limits are generous for one person brainstorming.
function createRateLimiter({ windowMs, max, message }: { windowMs: number; max: number; message: string }) {
  const hits = new Map<string, number[]>();
  return (req: any, res: any, next: any) => {
    const key = req.session?.user?.id ?? req.ip ?? "anonymous";
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      return res.status(429).json({ error: message });
    }
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}

const aiSuggestLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20,
  message: "Too many AI suggestions. Please wait a while and try again.",
});

const modelsLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 60,
  message: "Too many model-list requests. Please wait a while and try again.",
});

// Login schema
const loginSchema = z.object({
  username: z.string().min(2).max(50).regex(/^[a-zA-Z0-9_]+$/, "Username can only contain letters, numbers, and underscores"),
});

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // Setup session middleware
  if (!process.env.SESSION_SECRET) {
    throw new Error(
      "SESSION_SECRET must be set. Generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"",
    );
  }
  app.set("trust proxy", 1);
  const pgStore = connectPg(session);
  const sessionStore = new pgStore({
    conString: process.env.DATABASE_URL,
    createTableIfMissing: true,
    tableName: "sessions",
  });
  
  app.use(session({
    secret: process.env.SESSION_SECRET!,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 1 week
    },
  }));

  // Username-only login endpoint
  app.post("/api/login", async (req, res) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      
      if (!parsed.success) {
        return res.status(400).json({ 
          error: "Invalid username",
          details: parsed.error.flatten() 
        });
      }
      
      const { username } = parsed.data;
      
      // Find or create user by username
      let [user] = await db.select().from(users).where(eq(users.username, username));
      
      if (!user) {
        [user] = await db.insert(users).values({ username }).returning();
      }
      
      // Set session
      req.session.user = { id: user.id, username: user.username! };
      
      return res.json({ 
        id: user.id, 
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
      });
    } catch (error) {
      console.error("Login error:", error);
      return res.status(500).json({ error: "Failed to log in" });
    }
  });

  // Logout endpoint
  app.post("/api/logout", (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        return res.status(500).json({ error: "Failed to log out" });
      }
      res.clearCookie("connect.sid");
      return res.json({ success: true });
    });
  });

  // Get current user
  app.get("/api/auth/user", (req, res) => {
    if (!req.session?.user) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    return res.json(req.session.user);
  });

  // Get available AI models (dynamic from Groq API)
  // Login-gated: the model list reveals nothing secret, but it calls
  // Groq with Adam's key behind the scenes, so it stays behind the
  // session like ai-suggest.
  app.get("/api/models", isAuthenticated, modelsLimiter, async (_req, res) => {
    try {
      const models = await getAvailableModels();
      const defaultModel = await getDefaultModel();
      return res.json({
        models,
        defaultModelId: defaultModel.id,
      });
    } catch (error) {
      console.error("Error fetching models:", error);
      return res.status(500).json({ error: "Failed to fetch available models" });
    }
  });
  
  // AI suggest endpoint — login-gated + rate-limited (see limiter above).
  // Without a session, strangers could burn through the Groq free tier.
  app.post("/api/ai-suggest", isAuthenticated, aiSuggestLimiter, async (req, res) => {
    try {
      const parsed = aiSuggestRequestSchema.safeParse(req.body);
      
      if (!parsed.success) {
        return res.status(400).json({ 
          error: "Invalid request",
          details: parsed.error.flatten() 
        });
      }
      
      try {
        const suggestions = await generateAiSuggestions(parsed.data);
        return res.json({ suggestions });
      } catch (aiError: any) {
        console.error("AI generation failed:", aiError);
        return res.status(400).json({ 
          error: aiError.message || "AI generation failed.",
        });
      }
    } catch (error) {
      console.error("AI suggest error:", error);
      return res.status(500).json({ error: "Failed to generate suggestions" });
    }
  });

  // Get user settings
  app.get("/api/settings", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.session.user.id;
      let [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
      
      if (!settings) {
        [settings] = await db.insert(userSettings).values({ userId }).returning();
      }
      
      return res.json(settings);
    } catch (error) {
      console.error("Error fetching settings:", error);
      return res.status(500).json({ error: "Failed to fetch settings" });
    }
  });

  // Update user settings
  app.patch("/api/settings", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.session.user.id;
      const parsed = updateUserSettingsSchema.safeParse(req.body);
      
      if (!parsed.success) {
        return res.status(400).json({ 
          error: "Invalid settings",
          details: parsed.error.flatten() 
        });
      }
      
      let [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
      
      if (!settings) {
        [settings] = await db.insert(userSettings).values({ userId, ...parsed.data }).returning();
      } else {
        [settings] = await db
          .update(userSettings)
          .set({ ...parsed.data, updatedAt: new Date() })
          .where(eq(userSettings.userId, userId))
          .returning();
      }
      
      return res.json(settings);
    } catch (error) {
      console.error("Error updating settings:", error);
      return res.status(500).json({ error: "Failed to update settings" });
    }
  });

  // List all mind maps for the current user
  app.get("/api/mindmaps", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.session.user.id;
      const userMindmaps = await db
        .select()
        .from(mindmaps)
        .where(eq(mindmaps.userId, userId))
        .orderBy(desc(mindmaps.updatedAt));
      
      return res.json(userMindmaps);
    } catch (error) {
      console.error("Error fetching mindmaps:", error);
      return res.status(500).json({ error: "Failed to fetch mind maps" });
    }
  });

  // Get a single mind map
  app.get("/api/mindmaps/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.session.user.id;
      const [mindmap] = await db
        .select()
        .from(mindmaps)
        .where(and(eq(mindmaps.id, req.params.id), eq(mindmaps.userId, userId)));
      
      if (!mindmap) {
        return res.status(404).json({ error: "Mind map not found" });
      }
      
      return res.json(mindmap);
    } catch (error) {
      console.error("Error fetching mindmap:", error);
      return res.status(500).json({ error: "Failed to fetch mind map" });
    }
  });

  // Create a new mind map
  app.post("/api/mindmaps", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.session.user.id;
      const { name, data } = req.body;
      
      if (!name || !data) {
        return res.status(400).json({ error: "Name and data are required" });
      }
      
      const [mindmap] = await db
        .insert(mindmaps)
        .values({ userId, name, data })
        .returning();
      
      return res.status(201).json(mindmap);
    } catch (error) {
      console.error("Error creating mindmap:", error);
      return res.status(500).json({ error: "Failed to create mind map" });
    }
  });

  // Update a mind map
  app.patch("/api/mindmaps/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.session.user.id;
      const { name, description, data } = req.body;
      
      // Check ownership
      const [existing] = await db
        .select()
        .from(mindmaps)
        .where(and(eq(mindmaps.id, req.params.id), eq(mindmaps.userId, userId)));
      
      if (!existing) {
        return res.status(404).json({ error: "Mind map not found" });
      }
      
      const updates: any = { updatedAt: new Date() };
      if (name !== undefined) updates.name = name;
      if (description !== undefined) updates.description = description;
      if (data !== undefined) updates.data = data;
      
      const [updated] = await db
        .update(mindmaps)
        .set(updates)
        .where(eq(mindmaps.id, req.params.id))
        .returning();
      
      return res.json(updated);
    } catch (error) {
      console.error("Error updating mindmap:", error);
      return res.status(500).json({ error: "Failed to update mind map" });
    }
  });

  // Delete a mind map
  app.delete("/api/mindmaps/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.session.user.id;
      
      // Check ownership
      const [existing] = await db
        .select()
        .from(mindmaps)
        .where(and(eq(mindmaps.id, req.params.id), eq(mindmaps.userId, userId)));
      
      if (!existing) {
        return res.status(404).json({ error: "Mind map not found" });
      }
      
      await db.delete(mindmaps).where(eq(mindmaps.id, req.params.id));
      
      return res.status(204).send();
    } catch (error) {
      console.error("Error deleting mindmap:", error);
      return res.status(500).json({ error: "Failed to delete mind map" });
    }
  });

  return httpServer;
}
