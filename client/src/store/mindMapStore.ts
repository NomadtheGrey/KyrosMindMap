import { create } from "zustand";
import { v4 as uuidv4 } from "uuid";
import type { MindMapNode, Connection, HistoryEntry, MindMapState } from "@shared/schema";
import { nodeColors } from "@shared/schema";

interface MindMapStore {
  nodes: MindMapNode[];
  connections: Connection[];
  selectedNodeId: string | null;
  selectedConnectionId: string | null;
  stagePosition: { x: number; y: number };
  stageScale: number;
  isConnecting: boolean;
  connectingFromId: string | null;
  history: HistoryEntry[];
  historyIndex: number;
  
  setNodes: (nodes: MindMapNode[]) => void;
  setConnections: (connections: Connection[]) => void;
  addNode: (x: number, y: number, text?: string, parentId?: string) => MindMapNode;
  updateNode: (id: string, updates: Partial<MindMapNode>, skipHistory?: boolean) => void;
  deleteNode: (id: string) => void;
  selectNode: (id: string | null) => void;
  
  addConnection: (fromNodeId: string, toNodeId: string) => void;
  deleteConnection: (id: string) => void;
  selectConnection: (id: string | null) => void;
  reverseConnection: (id: string) => void;
  
  setStagePosition: (position: { x: number; y: number }) => void;
  setStageScale: (scale: number) => void;
  
  startConnecting: (fromId: string) => void;
  finishConnecting: (toId: string | null) => void;
  cancelConnecting: () => void;
  
  undo: () => void;
  redo: () => void;
  saveToHistory: () => void;
  clearHistory: () => void;
  
  importState: (state: MindMapState) => void;
  exportState: () => MindMapState;
  
  toggleNodeCollapse: (id: string) => void;
  getChildNodes: (nodeId: string) => MindMapNode[];
}

const getRandomColor = () => nodeColors[Math.floor(Math.random() * nodeColors.length)];

const createInitialNode = (): MindMapNode => ({
  id: uuidv4(),
  x: 400,
  y: 300,
  text: "Main Idea",
  width: 150,
  height: 60,
  color: "#3B82F6",
});

const initialNode = createInitialNode();

export const useMindMapStore = create<MindMapStore>((set, get) => ({
  nodes: [initialNode],
  connections: [],
  selectedNodeId: null,
  selectedConnectionId: null,
  stagePosition: { x: 0, y: 0 },
  stageScale: 1,
  isConnecting: false,
  connectingFromId: null,
  history: [{ nodes: [initialNode], connections: [] }],
  historyIndex: 0,
  
  setNodes: (nodes) => set({ nodes }),
  setConnections: (connections) => set({ connections }),
  
  addNode: (x, y, text = "New Idea", parentId) => {
    const newNode: MindMapNode = {
      id: uuidv4(),
      x,
      y,
      text,
      width: 140,
      height: 50,
      color: getRandomColor(),
    };
    
    set((state) => {
      const newNodes = [...state.nodes, newNode];
      const newConnections = parentId 
        ? [...state.connections, { id: uuidv4(), fromNodeId: parentId, toNodeId: newNode.id }]
        : state.connections;
      
      return { nodes: newNodes, connections: newConnections };
    });
    
    get().saveToHistory();
    return newNode;
  },
  
  updateNode: (id, updates, skipHistory = false) => {
    set((state) => ({
      nodes: state.nodes.map((node) =>
        node.id === id ? { ...node, ...updates } : node
      ),
    }));
    if (!skipHistory) {
      get().saveToHistory();
    }
  },
  
  deleteNode: (id) => {
    set((state) => {
      const remainingConnections = state.connections.filter(
        (conn) => conn.fromNodeId !== id && conn.toNodeId !== id
      );
      const connectionStillExists = state.selectedConnectionId 
        ? remainingConnections.some((c) => c.id === state.selectedConnectionId)
        : true;
      
      return {
        nodes: state.nodes.filter((node) => node.id !== id),
        connections: remainingConnections,
        selectedNodeId: state.selectedNodeId === id ? null : state.selectedNodeId,
        selectedConnectionId: connectionStillExists ? state.selectedConnectionId : null,
      };
    });
    get().saveToHistory();
  },
  
  selectNode: (id) => set({ selectedNodeId: id, selectedConnectionId: null }),
  
  addConnection: (fromNodeId, toNodeId) => {
    if (fromNodeId === toNodeId) return;
    
    const existingConnection = get().connections.find(
      (c) => 
        (c.fromNodeId === fromNodeId && c.toNodeId === toNodeId) ||
        (c.fromNodeId === toNodeId && c.toNodeId === fromNodeId)
    );
    
    if (existingConnection) return;
    
    set((state) => ({
      connections: [
        ...state.connections,
        { id: uuidv4(), fromNodeId, toNodeId },
      ],
    }));
    get().saveToHistory();
  },
  
  deleteConnection: (id) => {
    set((state) => ({
      connections: state.connections.filter((conn) => conn.id !== id),
      selectedConnectionId: state.selectedConnectionId === id ? null : state.selectedConnectionId,
    }));
    get().saveToHistory();
  },
  
  selectConnection: (id) => set({ selectedConnectionId: id, selectedNodeId: null }),
  
  reverseConnection: (id) => {
    const connection = get().connections.find((c) => c.id === id);
    if (!connection) return;
    
    const existingReverse = get().connections.find(
      (c) => c.fromNodeId === connection.toNodeId && c.toNodeId === connection.fromNodeId
    );
    if (existingReverse) return;
    
    set((state) => ({
      connections: state.connections.map((conn) =>
        conn.id === id
          ? { ...conn, fromNodeId: conn.toNodeId, toNodeId: conn.fromNodeId }
          : conn
      ),
    }));
    get().saveToHistory();
  },
  
  setStagePosition: (position) => set({ stagePosition: position }),
  setStageScale: (scale) => set({ stageScale: Math.max(0.1, Math.min(3, scale)) }),
  
  startConnecting: (fromId) => set({ isConnecting: true, connectingFromId: fromId }),
  
  finishConnecting: (toId) => {
    const { connectingFromId } = get();
    if (connectingFromId && toId && connectingFromId !== toId) {
      get().addConnection(connectingFromId, toId);
    }
    set({ isConnecting: false, connectingFromId: null });
  },
  
  cancelConnecting: () => set({ isConnecting: false, connectingFromId: null }),
  
  saveToHistory: () => {
    const { nodes, connections, historyIndex, history } = get();
    const newEntry = { 
      nodes: JSON.parse(JSON.stringify(nodes)), 
      connections: JSON.parse(JSON.stringify(connections)) 
    };
    
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(newEntry);
    
    if (newHistory.length > 50) {
      newHistory.shift();
    }
    
    set({ history: newHistory, historyIndex: newHistory.length - 1 });
  },
  
  clearHistory: () => {
    const { nodes, connections } = get();
    set({ 
      history: [{ nodes: JSON.parse(JSON.stringify(nodes)), connections: JSON.parse(JSON.stringify(connections)) }], 
      historyIndex: 0 
    });
  },
  
  undo: () => {
    const { historyIndex, history } = get();
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      const entry = history[newIndex];
      set({
        nodes: JSON.parse(JSON.stringify(entry.nodes)),
        connections: JSON.parse(JSON.stringify(entry.connections)),
        historyIndex: newIndex,
      });
    }
  },
  
  redo: () => {
    const { historyIndex, history } = get();
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      const entry = history[newIndex];
      set({
        nodes: JSON.parse(JSON.stringify(entry.nodes)),
        connections: JSON.parse(JSON.stringify(entry.connections)),
        historyIndex: newIndex,
      });
    }
  },
  
  importState: (state) => {
    set({ nodes: state.nodes, connections: state.connections, selectedNodeId: null, selectedConnectionId: null });
    get().saveToHistory();
  },
  
  exportState: () => {
    const { nodes, connections } = get();
    return { nodes, connections };
  },
  
  toggleNodeCollapse: (id) => {
    set((state) => ({
      nodes: state.nodes.map((node) =>
        node.id === id ? { ...node, collapsed: !node.collapsed } : node
      ),
    }));
    get().saveToHistory();
  },
  
  getChildNodes: (nodeId) => {
    const { nodes, connections } = get();
    const childIds = connections
      .filter((c) => c.fromNodeId === nodeId)
      .map((c) => c.toNodeId);
    return nodes.filter((n) => childIds.includes(n.id));
  },
}));
