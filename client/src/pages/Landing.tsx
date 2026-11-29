import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Sparkles, Share2, Save, Loader2 } from "lucide-react";

export default function Landing() {
  const [, setLocation] = useLocation();
  const [username, setUsername] = useState("");
  const { login, isLoggingIn, loginError } = useAuth();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = username.trim();
    
    if (trimmed.length < 2) {
      toast({ title: "Username too short", description: "Please enter at least 2 characters", variant: "destructive" });
      return;
    }
    
    if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
      toast({ title: "Invalid username", description: "Username can only contain letters, numbers, and underscores", variant: "destructive" });
      return;
    }
    
    login(trimmed, {
      onSuccess: () => {
        setLocation("/");
      },
      onError: (error: Error) => {
        toast({ title: "Login failed", description: error.message, variant: "destructive" });
      },
    });
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="border-b bg-card">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between gap-4">
          <h1 className="text-xl font-semibold">MindMap</h1>
        </div>
      </header>

      <main className="flex-1 container mx-auto px-4 py-16 flex flex-col items-center justify-center">
        <div className="max-w-md w-full mb-12">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-bold mb-2">
              Organize Your Ideas Visually
            </h2>
            <p className="text-muted-foreground">
              Create beautiful mind maps with an infinite canvas
            </p>
          </div>
          
          <Card>
            <CardHeader>
              <CardTitle className="text-center">Get Started</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="username">Choose a username</Label>
                  <Input
                    id="username"
                    type="text"
                    placeholder="Enter your username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    disabled={isLoggingIn}
                    autoFocus
                    data-testid="input-username"
                  />
                  <p className="text-xs text-muted-foreground">
                    Letters, numbers, and underscores only
                  </p>
                </div>
                <Button 
                  type="submit" 
                  className="w-full" 
                  disabled={isLoggingIn || !username.trim()}
                  data-testid="button-login"
                >
                  {isLoggingIn ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Logging in...
                    </>
                  ) : (
                    "Continue"
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 sm:grid-cols-3 max-w-4xl w-full">
          <Card>
            <CardContent className="pt-6 text-center">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <Sparkles className="h-6 w-6 text-primary" />
              </div>
              <h3 className="font-semibold mb-2">AI Suggestions</h3>
              <p className="text-sm text-muted-foreground">
                Get intelligent idea suggestions to expand your thinking
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6 text-center">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <Save className="h-6 w-6 text-primary" />
              </div>
              <h3 className="font-semibold mb-2">Cloud Storage</h3>
              <p className="text-sm text-muted-foreground">
                Your mind maps are saved securely and accessible anywhere
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6 text-center">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <Share2 className="h-6 w-6 text-primary" />
              </div>
              <h3 className="font-semibold mb-2">Export & Share</h3>
              <p className="text-sm text-muted-foreground">
                Export your maps as JSON and share with others
              </p>
            </CardContent>
          </Card>
        </div>
      </main>

      <footer className="border-t py-6 text-center text-sm text-muted-foreground">
        Built with React & Konva
      </footer>
    </div>
  );
}
