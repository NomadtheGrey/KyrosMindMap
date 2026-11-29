import { useEffect, useRef, useCallback, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import { MindMapCanvas } from "@/components/MindMapCanvas";
import { Toolbar } from "@/components/Toolbar";
import { MobileToolbar } from "@/components/MobileToolbar";
import { useIsMobile } from "@/hooks/use-mobile";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useMindMapStore } from "@/store/mindMapStore";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { isUnauthorizedError } from "@/lib/auth-utils";
import { ArrowLeft, Loader2, Check, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Label } from "@/components/ui/label";
import type { Mindmap } from "@shared/schema";

export default function MindMapEditor() {
  const params = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const isMobile = useIsMobile();
  const { toast } = useToast();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const { nodes, connections, setNodes, setConnections, clearHistory } = useMindMapStore();
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastSavedRef = useRef<string>("");
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const isMountedRef = useRef(true);

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, []);

  // Redirect if not authenticated
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      setLocation("/");
    }
  }, [authLoading, isAuthenticated, setLocation]);

  const { data: mindmap, isLoading, error } = useQuery<Mindmap>({
    queryKey: ["/api/mindmaps", params.id],
    enabled: !!params.id && isAuthenticated,
    retry: (failureCount, error) => {
      if (isUnauthorizedError(error as Error)) return false;
      return failureCount < 3;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async ({ name, description, data }: { name?: string; description?: string; data?: { nodes: any[]; connections: any[] } }) => {
      const response = await apiRequest("PATCH", `/api/mindmaps/${params.id}`, { name, description, data });
      return response.json();
    },
    onSuccess: () => {
      // Don't invalidate queries - we're managing local state and don't want to overwrite user changes
    },
    onError: (error: Error) => {
      if (!isMountedRef.current) return;
      if (isUnauthorizedError(error)) {
        queryClient.setQueryData(["/api/auth/user"], null);
        setLocation("/");
        return;
      }
      toast({ title: "Error", description: "Failed to save changes", variant: "destructive" });
    },
  });

  // Load mindmap data on initial fetch only (not on refetches)
  useEffect(() => {
    if (mindmap?.data && !isDataLoaded) {
      setNodes(mindmap.data.nodes || []);
      setConnections(mindmap.data.connections || []);
      clearHistory();
      lastSavedRef.current = JSON.stringify({ nodes: mindmap.data.nodes, connections: mindmap.data.connections });
      setIsDataLoaded(true);
    }
  }, [mindmap, setNodes, setConnections, clearHistory, isDataLoaded]);

  // Auto-save on changes (debounced)
  const saveChanges = useCallback(async () => {
    if (!isMountedRef.current || !isDataLoaded) return;
    
    const currentState = JSON.stringify({ nodes, connections });
    if (currentState !== lastSavedRef.current && nodes.length > 0) {
      try {
        await saveMutation.mutateAsync({ data: { nodes, connections } });
        lastSavedRef.current = currentState;
      } catch (e) {
        // Error handled in mutation
      }
    }
  }, [nodes, connections, saveMutation, isDataLoaded]);

  useEffect(() => {
    if (!isDataLoaded) return;
    
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(saveChanges, 2000);

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [nodes, connections, saveChanges, isDataLoaded]);

  const handleBack = useCallback(async () => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    await saveChanges();
    setLocation("/");
  }, [saveChanges, setLocation]);

  const handleNameChange = useCallback((e: React.FocusEvent<HTMLInputElement>) => {
    const newName = e.target.value.trim();
    if (newName && newName !== mindmap?.name) {
      saveMutation.mutate({ name: newName });
    }
  }, [mindmap?.name, saveMutation]);

  const handleDescriptionChange = useCallback((e: React.FocusEvent<HTMLTextAreaElement>) => {
    const newDescription = e.target.value;
    if (newDescription !== mindmap?.description) {
      saveMutation.mutate({ description: newDescription });
    }
  }, [mindmap?.description, saveMutation]);

  // Handle auth loading
  if (authLoading) {
    return (
      <div className="h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Handle unauthorized
  if (error && isUnauthorizedError(error as Error)) {
    queryClient.setQueryData(["/api/auth/user"], null);
    return (
      <div className="h-screen flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold mb-2">Session expired</h2>
          <Button onClick={() => setLocation("/")} data-testid="button-back-home">
            Go to login
          </Button>
        </div>
      </div>
    );
  }

  // Handle not found
  if (error) {
    return (
      <div className="h-screen flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold mb-2">Mind map not found</h2>
          <Button onClick={() => setLocation("/")} data-testid="button-back-home">
            Go back
          </Button>
        </div>
      </div>
    );
  }

  // Handle loading
  if (isLoading || !isDataLoaded) {
    return (
      <div className="h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden relative" data-testid="page-mindmap-editor">
      <MindMapCanvas />
      
      {/* Header bar */}
      <div className="fixed top-0 left-0 right-0 h-12 bg-background/80 backdrop-blur-sm border-b border-border z-50 flex items-center px-3 gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={handleBack}
          disabled={saveMutation.isPending}
          data-testid="button-back"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        
        <Input
          ref={nameInputRef}
          defaultValue={mindmap?.name || "Untitled"}
          onBlur={handleNameChange}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.currentTarget.blur();
            }
          }}
          className="max-w-xs h-8 bg-transparent border-none focus-visible:ring-1"
          data-testid="input-mindmap-name"
        />
        
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              data-testid="button-description"
            >
              <FileText className="h-4 w-4 mr-1" />
              <span className="hidden sm:inline">
                {mindmap?.description ? "Edit Description" : "Add Description"}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80" align="start">
            <div className="space-y-2">
              <Label htmlFor="description">
                Description
              </Label>
              <p className="text-xs text-muted-foreground">
                Help the AI understand your mindmap's purpose for better suggestions
              </p>
              <Textarea
                id="description"
                defaultValue={mindmap?.description || ""}
                placeholder="What is this mindmap about? What are you trying to explore or accomplish?"
                onBlur={handleDescriptionChange}
                className="min-h-[80px]"
                data-testid="input-description"
              />
            </div>
          </PopoverContent>
        </Popover>
        
        <div className="flex items-center gap-2 ml-auto">
          {saveMutation.isPending ? (
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>Saving...</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Check className="h-3 w-3" />
              <span>Saved</span>
            </div>
          )}
        </div>
      </div>
      
      {/* Toolbar positioned below header */}
      <div className="pt-12">
        {isMobile ? (
          <MobileToolbar mindmapTitle={mindmap?.name} mindmapDescription={mindmap?.description || ""} />
        ) : (
          <Toolbar mindmapTitle={mindmap?.name} mindmapDescription={mindmap?.description || ""} />
        )}
      </div>
      
      {!isMobile && (
        <div className="fixed bottom-4 left-4 text-xs text-muted-foreground bg-background/80 backdrop-blur-sm px-3 py-2 rounded-lg border border-border">
          <div data-testid="text-help-hint">
            <span className="font-medium">Tip:</span> Scroll to zoom, drag canvas to pan, double-click node to edit
          </div>
        </div>
      )}
    </div>
  );
}
