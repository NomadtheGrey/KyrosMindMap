import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Plus,
  Sparkles,
  Undo2,
  Redo2,
  Download,
  Upload,
  Trash2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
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
  Settings,
} from "lucide-react";
import { useMindMapStore } from "@/store/mindMapStore";
import { nodeColors, nodeShapes, borderStyles } from "@shared/schema";
import type { NodeShape, BorderStyle, FontWeight, FontStyle, AiProvider } from "@shared/schema";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { AiSuggestResponse, UserSettings } from "@shared/schema";
import { HelpOverlay, useHelpOverlay } from "./HelpOverlay";
import { BranchStylePopover } from "./BranchStylePopover";
import { useLocation } from "wouter";

interface ToolbarProps {
  mindmapTitle?: string;
  mindmapDescription?: string;
}

export function Toolbar({ mindmapTitle, mindmapDescription }: ToolbarProps = {}) {
  const {
    addNode,
    deleteNode,
    deleteConnection,
    reverseConnection,
    selectedNodeId,
    selectedConnectionId,
    nodes,
    connections,
    stageScale,
    setStageScale,
    setStagePosition,
    undo,
    redo,
    historyIndex,
    history,
    exportState,
    importState,
    updateNode,
  } = useMindMapStore();
  
  const { toast } = useToast();
  const [, setLocation] = useLocation();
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
        const distance = 180 + index * 20;
        const x = selectedNode.x + selectedNode.width + Math.cos(angle) * distance;
        const y = selectedNode.y + Math.sin(angle) * distance;
        addNode(x, y, suggestion.text, selectedNode.id);
      });
      
      const answeredBy = data.model && data.model !== (settings?.aiProvider || "openai/gpt-oss-120b")
        ? ` (via ${data.model.split("/").pop()})`
        : "";
      toast({
        title: "Ideas Generated",
        description: `Added ${suggestions.length} new ideas connected to "${selectedNode.text}"${answeredBy}`,
      });
    },
    onError: (error: Error) => {
      const message = error.message || "Failed to generate AI suggestions.";
      toast({
        title: "AI Unavailable",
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
        description: "Please select a node to generate related ideas.",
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
  
  const handleZoomIn = useCallback(() => {
    setStageScale(stageScale * 1.2);
  }, [stageScale, setStageScale]);
  
  const handleZoomOut = useCallback(() => {
    setStageScale(stageScale / 1.2);
  }, [stageScale, setStageScale]);
  
  const handleResetView = useCallback(() => {
    setStageScale(1);
    setStagePosition({ x: 0, y: 0 });
  }, [setStageScale, setStagePosition]);
  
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
    
    toast({
      title: "Exported",
      description: "Mind map saved to file.",
    });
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
            toast({
              title: "Imported",
              description: "Mind map loaded successfully.",
            });
          }
        } catch {
          toast({
            title: "Error",
            description: "Invalid file format.",
            variant: "destructive",
          });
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
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1 p-1.5 bg-background/95 backdrop-blur-sm border border-border rounded-xl shadow-lg">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        onChange={handleFileChange}
        className="hidden"
        data-testid="input-import-file"
      />
      
      <div className="flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={handleAddNode}
              data-testid="button-add-node"
            >
              <Plus className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Add Node</TooltipContent>
        </Tooltip>
        
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="default"
              onClick={handleAiSuggest}
              disabled={!selectedNodeId || aiMutation.isPending}
              data-testid="button-ai-suggest"
            >
              {aiMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 animate-twinkle motion-reduce:animate-none" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent>AI Suggest Ideas</TooltipContent>
        </Tooltip>

        <BranchStylePopover
          node={selectedNode}
          onUpdateNodeText={(text, skipHistory) =>
            selectedNode && updateNode(selectedNode.id, { text }, skipHistory)
          }
          onBranch={handleAiSuggest}
          branchPending={aiMutation.isPending}
        />
      </div>
      
      <div className="w-px h-6 bg-border mx-1" />
      
      <div className="flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={undo}
              disabled={!canUndo}
              data-testid="button-undo"
            >
              <Undo2 className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Undo</TooltipContent>
        </Tooltip>
        
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={redo}
              disabled={!canRedo}
              data-testid="button-redo"
            >
              <Redo2 className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Redo</TooltipContent>
        </Tooltip>
      </div>
      
      <div className="w-px h-6 bg-border mx-1" />
      
      <div className="flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={handleZoomOut}
              data-testid="button-zoom-out"
            >
              <ZoomOut className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Zoom Out</TooltipContent>
        </Tooltip>
        
        <span className="text-xs text-muted-foreground w-12 text-center" data-testid="text-zoom-level">
          {Math.round(stageScale * 100)}%
        </span>
        
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={handleZoomIn}
              data-testid="button-zoom-in"
            >
              <ZoomIn className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Zoom In</TooltipContent>
        </Tooltip>
        
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={handleResetView}
              data-testid="button-reset-view"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Reset View</TooltipContent>
        </Tooltip>
      </div>
      
      <div className="w-px h-6 bg-border mx-1" />
      
      <div className="flex items-center gap-1 relative">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setShowColorPicker(!showColorPicker)}
              disabled={!selectedNodeId}
              data-testid="button-color-picker"
            >
              <Palette className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Node Color</TooltipContent>
        </Tooltip>
        
        {showColorPicker && selectedNodeId && (
          <div className="absolute top-full mt-2 left-0 p-2 bg-background border border-border rounded-lg shadow-lg flex gap-1.5 flex-wrap w-36">
            {nodeColors.map((color) => (
              <button
                key={color}
                onClick={() => handleColorChange(color)}
                className="w-6 h-6 rounded-full transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                style={{ backgroundColor: color }}
                data-testid={`button-color-${color}`}
              />
            ))}
          </div>
        )}
        
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => {
                if (selectedNode) {
                  const newWeight = selectedNode.fontWeight === "bold" ? "normal" : "bold";
                  updateNode(selectedNodeId!, { fontWeight: newWeight });
                }
              }}
              disabled={!selectedNodeId}
              className={selectedNode?.fontWeight === "bold" ? "bg-accent" : ""}
              data-testid="button-bold"
            >
              <Bold className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Bold</TooltipContent>
        </Tooltip>
        
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => {
                if (selectedNode) {
                  const newStyle = selectedNode.fontStyle === "italic" ? "normal" : "italic";
                  updateNode(selectedNodeId!, { fontStyle: newStyle });
                }
              }}
              disabled={!selectedNodeId}
              className={selectedNode?.fontStyle === "italic" ? "bg-accent" : ""}
              data-testid="button-italic"
            >
              <Italic className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Italic</TooltipContent>
        </Tooltip>
        
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={!selectedNodeId}
                  data-testid="button-shape"
                >
                  <Square className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>Shape</TooltipContent>
          </Tooltip>
          <DropdownMenuContent>
            <DropdownMenuLabel>Node Shape</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {nodeShapes.map((shape) => (
              <DropdownMenuItem
                key={shape.value}
                onClick={() => updateNode(selectedNodeId!, { shape: shape.value })}
                data-testid={`menu-shape-${shape.value}`}
              >
                {shape.value === "rounded" && <Square className="h-4 w-4 mr-2" />}
                {shape.value === "rectangle" && <Square className="h-4 w-4 mr-2" />}
                {shape.value === "ellipse" && <Circle className="h-4 w-4 mr-2" />}
                {shape.value === "diamond" && <Diamond className="h-4 w-4 mr-2" />}
                {shape.label}
                {selectedNode?.shape === shape.value && " *"}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={!selectedNodeId}
                  data-testid="button-border"
                >
                  <Minus className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>Border Style</TooltipContent>
          </Tooltip>
          <DropdownMenuContent>
            <DropdownMenuLabel>Border Style</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {borderStyles.map((style) => (
              <DropdownMenuItem
                key={style.value}
                onClick={() => updateNode(selectedNodeId!, { borderStyle: style.value })}
                data-testid={`menu-border-${style.value}`}
              >
                {style.label}
                {(selectedNode?.borderStyle || "solid") === style.value && " *"}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={handleDelete}
              disabled={!selectedNodeId && !selectedConnectionId}
              data-testid="button-delete"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{selectedConnectionId ? "Delete Connection" : "Delete Node"}</TooltipContent>
        </Tooltip>
        
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={handleReverseConnection}
              disabled={!selectedConnectionId}
              data-testid="button-reverse-connection"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Reverse Connection</TooltipContent>
        </Tooltip>
      </div>
      
      <div className="w-px h-6 bg-border mx-1" />
      
      <div className="flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={handleExport}
              data-testid="button-export"
            >
              <Download className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Export JSON</TooltipContent>
        </Tooltip>
        
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={handleImport}
              data-testid="button-import"
            >
              <Upload className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Import JSON</TooltipContent>
        </Tooltip>
        
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setShowHelp(true)}
              data-testid="button-help"
            >
              <HelpCircle className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Help</TooltipContent>
        </Tooltip>
      </div>
      
      <HelpOverlay open={showHelp} onOpenChange={setShowHelp} />
    </div>
  );
}
