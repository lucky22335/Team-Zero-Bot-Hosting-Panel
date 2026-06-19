import { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useGetMe, useLogout, getGetMeQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, TerminalSquare } from "lucide-react";
import { Button } from "./ui/button";

interface LayoutProps {
  children: ReactNode;
  hideNav?: boolean;
}

export function Layout({ children, hideNav = false }: LayoutProps) {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { data: user } = useGetMe({ query: { retry: false } });
  const logout = useLogout();

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
        setLocation("/login");
      },
    });
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-background text-foreground dark">
      {!hideNav && (
        <header className="border-b border-border bg-card/50 backdrop-blur">
          <div className="container mx-auto px-4 h-16 flex items-center justify-between">
            <Link href={user ? "/dashboard" : "/login"} className="flex items-center gap-2 text-primary font-bold text-xl tracking-tight">
              <TerminalSquare className="w-6 h-6" />
              Team Zero
            </Link>

            {user && (
              <div className="flex items-center gap-4">
                <span className="text-sm text-muted-foreground">{user.username}</span>
                <Button variant="ghost" size="icon" onClick={handleLogout} className="text-muted-foreground hover:text-destructive">
                  <LogOut className="w-5 h-5" />
                </Button>
              </div>
            )}
          </div>
        </header>
      )}

      <main className="flex-1 flex flex-col">
        {children}
      </main>

      <footer className="border-t border-border py-6 text-center">
        <p className="text-sm text-muted-foreground font-mono">
          Powered By Rana Usman
        </p>
      </footer>
    </div>
  );
}
