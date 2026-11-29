import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Plus, Trash2, FileText, LogOut, Loader2, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { isUnauthorizedError } from "@/lib/auth-utils";
import type { Mindmap } from "@shared/schema";
import { formatDistanceToNow } from "date-fns";

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const { user, logout, isLoggingOut } = useAuth();
  const { toast } = useToast();

  const { data: mindmaps, isLoading } = useQuery<Mindmap[]>({
    queryKey: ["/api/mindmaps"],
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/mindmaps", {
        name: "Untitled Mind Map",
        data: {
          nodes: [
            {
              id: "root",
              x: 400,
              y: 300,
              text: "Central Idea",
              width: 140,
              height: 50,
              color: "#3B82F6",
            },
          ],
          connections: [],
        },
      });
      return response.json();
    },
    onSuccess: (data: Mindmap) => {
      queryClient.invalidateQueries({ queryKey: ["/api/mindmaps"] });
      setLocation(`/mindmap/${data.id}`);
    },
    onError: (error: Error) => {
      if (isUnauthorizedError(error)) {
        queryClient.setQueryData(["/api/auth/user"], null);
        return;
      }
      toast({ title: "Error", description: "Failed to create mind map", variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest("DELETE", `/api/mindmaps/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/mindmaps"] });
      toast({ title: "Deleted", description: "Mind map deleted successfully" });
    },
    onError: (error: Error) => {
      if (isUnauthorizedError(error)) {
        queryClient.setQueryData(["/api/auth/user"], null);
        return;
      }
      toast({ title: "Error", description: "Failed to delete mind map", variant: "destructive" });
    },
  });

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between gap-4">
          <h1 className="text-xl font-semibold">MindMap</h1>
          <div className="flex items-center gap-3">
            {user && (
              <span className="text-sm text-muted-foreground" data-testid="text-username">
                {(user as any).username || "User"}
              </span>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setLocation("/settings")}
              data-testid="button-settings"
            >
              <Settings className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => logout()}
              disabled={isLoggingOut}
              data-testid="button-logout"
            >
              <LogOut className="h-4 w-4 mr-2" />
              Log out
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="flex items-center justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl font-bold">Your Mind Maps</h2>
            <p className="text-muted-foreground">Create and manage your visual ideas</p>
          </div>
          <Button
            onClick={() => createMutation.mutate()}
            disabled={createMutation.isPending}
            data-testid="button-new-mindmap"
          >
            {createMutation.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Plus className="h-4 w-4 mr-2" />
            )}
            New Mind Map
          </Button>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : mindmaps && mindmaps.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {mindmaps.map((mindmap) => (
              <Card
                key={mindmap.id}
                className="hover-elevate cursor-pointer group"
                onClick={() => setLocation(`/mindmap/${mindmap.id}`)}
                data-testid={`card-mindmap-${mindmap.id}`}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base truncate flex-1">{mindmap.name}</CardTitle>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm("Delete this mind map?")) {
                          deleteMutation.mutate(mindmap.id);
                        }
                      }}
                      disabled={deleteMutation.isPending}
                      data-testid={`button-delete-${mindmap.id}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <CardDescription>
                    Updated {formatDistanceToNow(new Date(mindmap.updatedAt), { addSuffix: true })}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <FileText className="h-4 w-4" />
                    <span>{mindmap.data?.nodes?.length || 0} nodes</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card className="text-center py-12">
            <CardContent>
              <FileText className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">No mind maps yet</h3>
              <p className="text-muted-foreground mb-4">
                Create your first mind map to start organizing your ideas
              </p>
              <Button
                onClick={() => createMutation.mutate()}
                disabled={createMutation.isPending}
                data-testid="button-create-first"
              >
                {createMutation.isPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4 mr-2" />
                )}
                Create Mind Map
              </Button>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
