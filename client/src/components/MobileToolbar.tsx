import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Plus,
  Sparkles,
  Undo2,
  Redo2,
  Trash2,
  MoreHorizontal,
  Download,
  Upload,
  Palette,
  Loader2,
  HelpCircle,
  Bold,
  Italic,
  Square,
  Circle,
  Diamond,
  Minus,
  ArrowLeftRight,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMindMapStore } from "@/store/mindMapStore";
import { nodeColors, nodeShapes, borderStyles } from "@shared/schema";
import type { AiSuggestResponse, UserSettings, AiProvider } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useMutation, useQuery } from "@tanstack/react-query";
import { HelpOverlay, useHelpOverlay } from "./HelpOverlay";
import { BranchStylePopover } from "./BranchStylePopover";
import {
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";

interface MobileToolbarProps {
  mindmapTitle?: string;
  mindmapDescription?: string;
}

export function MobileToolbar({ mindmapTitle, mindmapDescription }: MobileToolbarProps = {}) {
  const {
    addNode,
    deleteNode,
    deleteConnection,
    reverseConnection,
    selectedNodeId,
    selectedConnectionId,
    nodes,
    connections,
    undo,
    redo,
    historyIndex,
    history,
    exportState,
    importState,
    updateNode,
  } = useMindMapStore();
  
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const { showHelp, setShowHelp } = useHelpOverlay();
  
  const selectedNode = nodes.find((n) => n.id === selectedNodeId);

  const { data: settings } = useQuery<UserSettings>({
    queryKey: ["/api/settings"],
  });
  
  const aiMutation = useMutation({
    mutationFn: async (nodeData: { nodeId: string; nodeText: string }) => {
      const provider = settings?.aiProvider || undefined;
      const suggestionCount = parseInt(settings?.suggestionCount || "5", 10);

      const connectedNodes = connections
        .filter(c => c.fromNodeId === nodeData.nodeId || c.toNodeId === nodeData.nodeId)
        .map(c => {
          const isParent = c.toNodeId === nodeData.nodeId;
          const relatedNodeId = isParent ? c.fromNodeId : c.toNodeId;
          const relatedNode = nodes.find(n => n.id === relatedNodeId);
          return relatedNode ? {
            id: relatedNode.id,
            text: relatedNode.text,
            relationship: isParent ? "parent" as const : "child" as const,
          } : null;
        })
        .filter(Boolean);

      const response = await apiRequest("POST", "/api/ai-suggest", {
        nodeId: nodeData.nodeId,
        nodeText: nodeData.nodeText,
        mindmapTitle,
        mindmapDescription,
        allNodes: nodes.map(n => ({ id: n.id, text: n.text })),
        connectedNodes,
        provider,
        suggestionCount,
      });
      
      const data = await response.json();
      if (data.error) {
        throw new Error(data.error);
      }
      return data as AiSuggestResponse;
    },
    onSuccess: (data) => {
      if (!selectedNode) return;
      
      const suggestions = data.suggestions;
      const angleStep = (Math.PI / 3) / Math.max(1, suggestions.length - 1);
      const startAngle = -Math.PI / 6;
      
      suggestions.forEach((suggestion, index) => {
        const angle = startAngle + angleStep * index;
        const distance = 150 + index * 15;
        const x = selectedNode.x + selectedNode.width + Math.cos(angle) * distance;
        const y = selectedNode.y + Math.sin(angle) * distance;
        addNode(x, y, suggestion.text, selectedNode.id);
      });
      
      const answeredBy = data.model && data.model !== (settings?.aiProvider || "openai/gpt-oss-120b")
        ? ` (via ${data.model.split("/").pop()})`
        : "";
      toast({
        title: "Ideas Generated",
        description: `Added ${suggestions.length} new ideas${answeredBy}`,
      });
    },
    onError: (error: Error) => {
      const message = error.message || "Failed to generate AI suggestions.";
      toast({
        title: "Error",
        description: message,
        variant: "destructive",
      });
    },
  });
  
  const handleAddNode = useCallback(() => {
    const { stagePosition, stageScale } = useMindMapStore.getState();
    const viewportCenterX = window.innerWidth / 2;
    const viewportCenterY = window.innerHeight / 2;
    const stageX = (viewportCenterX - stagePosition.x) / stageScale - 70;
    const stageY = (viewportCenterY - stagePosition.y) / stageScale - 25;
    addNode(stageX, stageY);
  }, [addNode]);
  
  const handleAiSuggest = useCallback(() => {
    if (!selectedNode) {
      toast({
        title: "Select a Node",
        description: "Please select a node first.",
      });
      return;
    }
    
    aiMutation.mutate({
      nodeId: selectedNode.id,
      nodeText: selectedNode.text,
    });
  }, [selectedNode, aiMutation, toast]);
  
  const handleDelete = useCallback(() => {
    if (selectedNodeId) {
      deleteNode(selectedNodeId);
    } else if (selectedConnectionId) {
      deleteConnection(selectedConnectionId);
    }
  }, [selectedNodeId, selectedConnectionId, deleteNode, deleteConnection]);
  
  const handleReverseConnection = useCallback(() => {
    if (selectedConnectionId) {
      reverseConnection(selectedConnectionId);
    }
  }, [selectedConnectionId, reverseConnection]);
  
  const selectedConnection = connections.find((c) => c.id === selectedConnectionId);
  
  const handleExport = useCallback(() => {
    const state = exportState();
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mindmap-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Exported", description: "Mind map saved." });
  }, [exportState, toast]);
  
  const handleImport = useCallback(() => {
    fileInputRef.current?.click();
  }, []);
  
  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const state = JSON.parse(event.target?.result as string);
          if (state.nodes && state.connections) {
            importState(state);
            toast({ title: "Imported", description: "Mind map loaded." });
          }
        } catch {
          toast({ title: "Error", description: "Invalid file.", variant: "destructive" });
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    },
    [importState, toast]
  );
  
  const handleColorChange = useCallback(
    (color: string) => {
      if (selectedNodeId) {
        updateNode(selectedNodeId, { color });
        setShowColorPicker(false);
      }
    },
    [selectedNodeId, updateNode]
  );
  
  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;
  
  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 pb-safe">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        onChange={handleFileChange}
        className="hidden"
        data-testid="input-import-file-mobile"
      />
      
      <div className="flex items-center justify-around p-2 bg-background/95 backdrop-blur-sm border-t border-border">
        <Button
          size="icon"
          variant="ghost"
          onClick={handleAddNode}
          className="h-11 w-11"
          data-testid="button-add-node-mobile"
        >
          <Plus className="h-5 w-5" />
        </Button>
        
        <Button
          size="icon"
          variant="default"
          onClick={handleAiSuggest}
          disabled={!selectedNodeId || aiMutation.isPending}
          className="h-11 w-11"
          data-testid="button-ai-suggest-mobile"
        >
          {aiMutation.isPending ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Sparkles className="h-5 w-5 animate-twinkle motion-reduce:animate-none" />
          )}
        </Button>

        <BranchStylePopover
          node={selectedNode}
          onUpdateNodeText={(text, skipHistory) =>
            selectedNode && updateNode(selectedNode.id, { text }, skipHistory)
          }
          onBranch={handleAiSuggest}
          branchPending={aiMutation.isPending}
          triggerClassName="h-11 w-11"
        />
        
        <Button
          size="icon"
          variant="ghost"
          onClick={undo}
          disabled={!canUndo}
          className="h-11 w-11"
          data-testid="button-undo-mobile"
        >
          <Undo2 className="h-5 w-5" />
        </Button>
        
        <Button
          size="icon"
          variant="ghost"
          onClick={redo}
          disabled={!canRedo}
          className="h-11 w-11"
          data-testid="button-redo-mobile"
        >
          <Redo2 className="h-5 w-5" />
        </Button>
        
        <Button
          size="icon"
          variant="ghost"
          onClick={handleDelete}
          disabled={!selectedNodeId && !selectedConnectionId}
          className="h-11 w-11"
          data-testid="button-delete-mobile"
        >
          <Trash2 className="h-5 w-5" />
        </Button>
        
        <Button
          size="icon"
          variant="ghost"
          onClick={handleReverseConnection}
          disabled={!selectedConnectionId}
          className="h-11 w-11"
          data-testid="button-reverse-mobile"
        >
          <ArrowLeftRight className="h-5 w-5" />
        </Button>
        
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              className="h-11 w-11"
              data-testid="button-more-mobile"
            >
              <MoreHorizontal className="h-5 w-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem
              onClick={() => setShowColorPicker(!showColorPicker)}
              disabled={!selectedNodeId}
              data-testid="menu-item-color"
            >
              <Palette className="h-4 w-4 mr-2" />
              Node Color
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                if (selectedNode) {
                  const newWeight = selectedNode.fontWeight === "bold" ? "normal" : "bold";
                  updateNode(selectedNodeId!, { fontWeight: newWeight });
                }
              }}
              disabled={!selectedNodeId}
              data-testid="menu-item-bold"
            >
              <Bold className="h-4 w-4 mr-2" />
              {selectedNode?.fontWeight === "bold" ? "Remove Bold" : "Bold"}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                if (selectedNode) {
                  const newStyle = selectedNode.fontStyle === "italic" ? "normal" : "italic";
                  updateNode(selectedNodeId!, { fontStyle: newStyle });
                }
              }}
              disabled={!selectedNodeId}
              data-testid="menu-item-italic"
            >
              <Italic className="h-4 w-4 mr-2" />
              {selectedNode?.fontStyle === "italic" ? "Remove Italic" : "Italic"}
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger disabled={!selectedNodeId}>
                <Square className="h-4 w-4 mr-2" />
                Shape
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {nodeShapes.map((shape) => (
                  <DropdownMenuItem
                    key={shape.value}
                    onClick={() => updateNode(selectedNodeId!, { shape: shape.value })}
                    data-testid={`menu-shape-mobile-${shape.value}`}
                  >
                    {shape.label}
                    {(selectedNode?.shape || "rounded") === shape.value && " *"}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger disabled={!selectedNodeId}>
                <Minus className="h-4 w-4 mr-2" />
                Border
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {borderStyles.map((style) => (
                  <DropdownMenuItem
                    key={style.value}
                    onClick={() => updateNode(selectedNodeId!, { borderStyle: style.value })}
                    data-testid={`menu-border-mobile-${style.value}`}
                  >
                    {style.label}
                    {(selectedNode?.borderStyle || "solid") === style.value && " *"}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleExport} data-testid="menu-item-export">
              <Download className="h-4 w-4 mr-2" />
              Export JSON
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleImport} data-testid="menu-item-import">
              <Upload className="h-4 w-4 mr-2" />
              Import JSON
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setShowHelp(true)} data-testid="menu-item-help">
              <HelpCircle className="h-4 w-4 mr-2" />
              Help
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      
      {showColorPicker && selectedNodeId && (
        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 p-3 bg-background border border-border rounded-xl shadow-lg flex gap-2">
          {nodeColors.map((color) => (
            <button
              key={color}
              onClick={() => handleColorChange(color)}
              className="w-8 h-8 rounded-full transition-transform active:scale-95 focus:outline-none focus:ring-2 focus:ring-ring"
              style={{ backgroundColor: color }}
              data-testid={`button-color-mobile-${color}`}
            />
          ))}
        </div>
      )}
      
      <HelpOverlay open={showHelp} onOpenChange={setShowHelp} />
    </div>
  );
}
