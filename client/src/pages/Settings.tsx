import { useEffect } from "react";
import { useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ArrowLeft, Loader2, Sparkles, Zap } from "lucide-react";
import type { UserSettings } from "@shared/schema";

interface AIModel {
  id: string;
  name: string;
  description: string;
  provider: string;
  isDefault?: boolean;
  isFast?: boolean;
}

interface ModelsResponse {
  models: AIModel[];
  defaultModelId: string;
}

export default function Settings() {
  const [, setLocation] = useLocation();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const { toast } = useToast();

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      setLocation("/");
    }
  }, [authLoading, isAuthenticated, setLocation]);

  const { data: settings, isLoading: settingsLoading } = useQuery<UserSettings>({
    queryKey: ["/api/settings"],
    enabled: isAuthenticated,
  });

  const { data: modelsData, isLoading: modelsLoading } = useQuery<ModelsResponse>({
    queryKey: ["/api/models"],
  });

  const updateMutation = useMutation({
    mutationFn: async (updates: Partial<UserSettings>) => {
      const response = await apiRequest("PATCH", "/api/settings", updates);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings"] });
      toast({ title: "Settings saved" });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to save settings", variant: "destructive" });
    },
  });

  const isLoading = authLoading || settingsLoading || modelsLoading;

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const models = modelsData?.models || [];
  const defaultModelId = modelsData?.defaultModelId || models[0]?.id || "";
  // Show the stored model only if it still exists in the live list;
  // a retired id (like the old llama default) displays the live
  // default instead of a blank picker.
  const currentModel = models.some((m) => m.id === settings?.aiProvider)
    ? settings!.aiProvider
    : defaultModelId;

  return (
    <div className="min-h-screen bg-background" data-testid="page-settings">
      <div className="max-w-2xl mx-auto p-6">
        <div className="flex items-center gap-4 mb-8">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setLocation("/")}
            data-testid="button-back"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1 className="text-2xl font-semibold">Settings</h1>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5" />
                AI Suggestions
              </CardTitle>
              <CardDescription>
                Configure how AI generates creative ideas for your mind maps. 
                AI analyzes your mindmap's title, description, and existing nodes to provide contextual suggestions.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label>Enable AI Suggestions</Label>
                  <p className="text-sm text-muted-foreground">
                    Turn on contextual AI-powered idea generation
                  </p>
                </div>
                <Switch
                  checked={settings?.aiEnabled === "true"}
                  onCheckedChange={(checked) =>
                    updateMutation.mutate({ aiEnabled: checked ? "true" : "false" })
                  }
                  data-testid="switch-ai-enabled"
                />
              </div>

              <div className="space-y-2">
                <Label>AI Model</Label>
                <Select
                  value={currentModel}
                  onValueChange={(value) =>
                    updateMutation.mutate({ aiProvider: value })
                  }
                >
                  <SelectTrigger data-testid="select-ai-provider">
                    <SelectValue placeholder="Select a model" />
                  </SelectTrigger>
                  <SelectContent>
                    {models.map((model) => (
                      <SelectItem key={model.id} value={model.id}>
                        <div className="flex items-center gap-2">
                          {model.isFast && <Zap className="h-3 w-3 text-yellow-500" />}
                          <span>{model.name}</span>
                          {model.isDefault && (
                            <span className="text-xs text-muted-foreground">(default)</span>
                          )}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Models marked with a lightning bolt are faster. Larger models like 70B provide better quality but may be slower.
                </p>
              </div>

              <div className="space-y-2">
                <Label>Number of Suggestions</Label>
                <Select
                  value={settings?.suggestionCount || "5"}
                  onValueChange={(value) =>
                    updateMutation.mutate({ suggestionCount: value })
                  }
                >
                  <SelectTrigger data-testid="select-suggestion-count">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[3, 5, 7, 10].map((count) => (
                      <SelectItem key={count} value={String(count)}>
                        {count} suggestions
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>How to Use AI Suggestions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <p>
                <strong className="text-foreground">1. Add a description</strong> - Click "Add Description" in the editor 
                header to explain what your mindmap is about. This helps the AI understand the context.
              </p>
              <p>
                <strong className="text-foreground">2. Select a node</strong> - Click on any node in your mindmap that 
                you want to expand with new ideas.
              </p>
              <p>
                <strong className="text-foreground">3. Click the sparkle icon</strong> - In the toolbar, click the 
                sparkle button to generate AI suggestions based on your selected node and the overall mindmap context.
              </p>
              <p>
                <strong className="text-foreground">4. Review and organize</strong> - New idea nodes will be created 
                and connected to your selected node. Drag them to organize, edit their text, or delete ones you don't need.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
