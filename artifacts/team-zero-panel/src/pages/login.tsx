import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useLogin, useGetMe, getGetMeQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Layout } from "@/components/layout";
import { TerminalSquare } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { FullPageLoader } from "@/components/full-page-loader";

export default function Login() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { data: user, isLoading } = useGetMe();
  const login = useLogin();
  const { toast } = useToast();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    const joined = localStorage.getItem("tz_channel_joined");
    if (joined !== "true") {
      setLocation("/");
    }
  }, [setLocation]);

  useEffect(() => {
    if (user && !isLoading) {
      setLocation("/dashboard");
    }
  }, [user, isLoading, setLocation]);

  if (isLoading) return <FullPageLoader text="Checking session..." />;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    login.mutate(
      { data: { username, password } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
          setLocation("/dashboard");
        },
        onError: () => {
          toast({
            title: "Login failed",
            description: "Invalid credentials. Try again.",
            variant: "destructive"
          });
        }
      }
    );
  };

  return (
    <Layout hideNav>
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-sm space-y-6">
          <div className="text-center">
            <TerminalSquare className="w-12 h-12 text-primary mx-auto mb-4" />
            <h1 className="text-3xl font-bold tracking-tight">Access Panel</h1>
            <p className="text-muted-foreground mt-2">Enter your credentials to continue</p>
          </div>

          <div className="bg-card border border-border p-6 rounded-lg shadow-xl shadow-black/50">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="username">Username</Label>
                <Input
                  id="username"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  required
                  className="bg-background border-border focus-visible:ring-primary"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  className="bg-background border-border focus-visible:ring-primary"
                />
              </div>
              <Button type="submit" className="w-full font-bold" disabled={login.isPending}>
                {login.isPending ? "Authenticating..." : "Login"}
              </Button>
            </form>
          </div>

          <p className="text-center text-sm text-muted-foreground">
            Need an account?{" "}
            <Link href="/register" className="text-primary hover:underline">
              Register here
            </Link>
          </p>
        </div>
      </div>
    </Layout>
  );
}
