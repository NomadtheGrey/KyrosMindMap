import { sql } from "drizzle-orm";
import { pgTable, text, varchar, jsonb, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Re-export auth models (required for Replit Auth)
export * from "./models/auth";

// Node shape types
export type NodeShape = "rectangle" | "rounded" | "ellipse" | "diamond";
export type FontWeight = "normal" | "bold";
export type FontStyle = "normal" | "italic";
export type BorderStyle = "solid" | "dashed" | "none";

export const nodeShapes: { value: NodeShape; label: string }[] = [
  { value: "rounded", label: "Rounded" },
  { value: "rectangle", label: "Rectangle" },
  { value: "ellipse", label: "Ellipse" },
  { value: "diamond", label: "Diamond" },
];

export const borderStyles: { value: BorderStyle; label: string }[] = [
  { value: "solid", label: "Solid" },
  { value: "dashed", label: "Dashed" },
  { value: "none", label: "None" },
];

// Mind map node interface for JSON storage
export interface MindMapNode {
  id: string;
  x: number;
  y: number;
  text: string;
  width: number;
  height: number;
  color: string;
  collapsed?: boolean;
  fontWeight?: FontWeight;
  fontStyle?: FontStyle;
  shape?: NodeShape;
  borderStyle?: BorderStyle;
  borderColor?: string;
}

export interface Connection {
  id: string;
  fromNodeId: string;
  toNodeId: string;
}

export interface MindMapState {
  nodes: MindMapNode[];
  connections: Connection[];
}

export interface HistoryEntry {
  nodes: MindMapNode[];
  connections: Connection[];
}

// Mind maps table - stores each user's mind maps
export const mindmaps = pgTable("mindmaps", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  name: text("name").notNull(),
  description: text("description").default(""),
  data: jsonb("data").$type<MindMapState>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// AI Provider type - now accepts any string for dynamic model support
export type AiProvider = string;

// User settings table - stores AI preferences
export const userSettings = pgTable("user_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().unique(),
  aiProvider: varchar("ai_provider").$type<AiProvider>().default("llama-3.1-8b-instant"),
  aiEnabled: varchar("ai_enabled").default("true"),
  suggestionCount: varchar("suggestion_count").default("5"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertMindmapSchema = createInsertSchema(mindmaps).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const updateMindmapSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  data: z.object({
    nodes: z.array(z.any()),
    connections: z.array(z.any()),
  }).optional(),
});

export type InsertMindmap = z.infer<typeof insertMindmapSchema>;
export type Mindmap = typeof mindmaps.$inferSelect;

export const insertUserSettingsSchema = createInsertSchema(userSettings).omit({
  id: true,
  updatedAt: true,
});

export const updateUserSettingsSchema = z.object({
  aiProvider: z.string().optional(),
  aiEnabled: z.enum(["true", "false"]).optional(),
  suggestionCount: z.string().optional(),
});

export type InsertUserSettings = z.infer<typeof insertUserSettingsSchema>;
export type UserSettings = typeof userSettings.$inferSelect;

export const nodeColors = [
  "#3B82F6",
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#EC4899",
  "#06B6D4",
  "#84CC16",
];

export const aiSuggestRequestSchema = z.object({
  nodeId: z.string(),
  nodeText: z.string(),
  mindmapTitle: z.string().optional(),
  mindmapDescription: z.string().optional(),
  allNodes: z.array(z.object({
    id: z.string(),
    text: z.string(),
  })).optional(),
  connectedNodes: z.array(z.object({
    id: z.string(),
    text: z.string(),
    relationship: z.enum(["parent", "child"]),
  })).optional(),
  provider: z.string().optional(),
  suggestionCount: z.number().min(1).max(10).optional(),
});

export type AiSuggestRequest = z.infer<typeof aiSuggestRequestSchema>;

export interface AiSuggestion {
  text: string;
  reasoning?: string;
}

export interface AiSuggestResponse {
  suggestions: AiSuggestion[];
}
