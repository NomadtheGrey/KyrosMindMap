import { z } from "zod";

// Storage is Cloudflare R2 JSON objects now (see worker/store.ts for the
// key layout). This file holds only plain types + Zod validation — no ORM,
// no Postgres. The R2 object for a mind map IS its Mindmap record below.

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

// A user. Login is username-only by design (no password): find-or-create
// by username, then a session token in R2.
export interface User {
  id: string;
  username: string;
  firstName?: string | null;
  lastName?: string | null;
}

// A login session, stored as one R2 object per token.
export interface Session {
  userId: string;
  username: string;
  expiresAt: string; // ISO date
}

// A mind map record — stored whole as one R2 JSON object.
export interface Mindmap {
  id: string;
  userId: string;
  name: string;
  description: string;
  data: MindMapState;
  createdAt: string; // ISO date
  updatedAt: string; // ISO date
}

// User settings — one R2 JSON object per user.
export interface UserSettings {
  userId: string;
  aiProvider: string;
  aiEnabled: string; // "true" | "false"
  suggestionCount: string;
  updatedAt: string; // ISO date
}

export const updateMindmapSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  data: z.object({
    nodes: z.array(z.any()),
    connections: z.array(z.any()),
  }).optional(),
});

export const updateUserSettingsSchema = z.object({
  aiProvider: z.string().optional(),
  aiEnabled: z.enum(["true", "false"]).optional(),
  suggestionCount: z.string().optional(),
});

export type UpdateUserSettings = z.infer<typeof updateUserSettingsSchema>;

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

// AI Provider type - now accepts any string for dynamic model support
export type AiProvider = string;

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
  // Which model answered — set when the server auto-rotated or fell back.
  model?: string;
}
