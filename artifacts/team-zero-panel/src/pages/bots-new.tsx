import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useGetMe, useCreateBot, getListBotsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Box, Code2 } from "lucide-react";

export default function NewBot() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { data: user, isLoading: isAuthLoading, error: authError } = useGetMe({ query: { retry: false } });
  const createBot = useCreateBot();
  const { toast } = useToast();

  const [name, setName] = useState("");
  const [type, setType] = useState<"nodejs" | "python">("nodejs");

  useEffect(() => {
    if (authError) {
      setLocation("/login");
    }
  }, [authError, setLocation]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createBot.mutate(
      { data: { name, type } },
      {
        onSuccess: (bot) => {
          queryClient.invalidateQueries({ queryKey: getListBotsQueryKey() });
          toast({ title: "Bot created successfully!" });
          setLocation(`/bots/${bot.id}`);
        },
        onError: () => {
          toast({ title: "Failed to create bot", variant: "destructive" });
        }
      }
    );
  };

  if (isAuthLoading || !user) return <div className="min-h-screen bg-background dark" />;

  return (
    <Layout>
      <div className="container mx-auto px-4 py-8 max-w-2xl">
        <div className="mb-6">
          <Button variant="ghost" className="mb-4 pl-0 text-muted-foreground hover:text-foreground" asChild>
            <Link href="/dashboard">
              <ArrowLeft className="w-4 h-4 mr-2" /> Back to Dashboard
            </Link>
          </Button>
          <h1 className="text-3xl font-bold tracking-tight">Deploy New Bot</h1>
          <p className="text-muted-foreground mt-1">Configure your new instance</p>
        </div>

        <div className="bg-card border border-border p-6 rounded-lg">
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="name" className="text-base">Bot Name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="my-awesome-bot"
                required
                className="bg-background font-mono"
              />
            </div>

            <div className="space-y-3">
              <Label className="text-base">Runtime Environment</Label>
              <RadioGroup value={type} onValueChange={(val: any) => setType(val)} className="grid grid-cols-2 gap-4">
                <div>
                  <RadioGroupItem value="nodejs" id="nodejs" className="peer sr-only" />
                  <Label
                    htmlFor="nodejs"
                    className="flex flex-col items-center justify-between rounded-md border-2 border-border bg-background p-4 hover:bg-muted/50 hover:text-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary cursor-pointer"
                  >
                    <Box className="mb-3 h-8 w-8 text-primary" />
                    <span className="font-bold">Node.js</span>
                  </Label>
                </div>
                <div>
                  <RadioGroupItem value="python" id="python" className="peer sr-only" />
                  <Label
                    htmlFor="python"
                    className="flex flex-col items-center justify-between rounded-md border-2 border-border bg-background p-4 hover:bg-muted/50 hover:text-foreground peer-data-[state=checked]:border-secondary [&:has([data-state=checked])]:border-secondary cursor-pointer"
                  >
                    <Code2 className="mb-3 h-8 w-8 text-secondary" />
                    <span className="font-bold">Python</span>
                  </Label>
                </div>
              </RadioGroup>
            </div>

            <div className="pt-4 border-t border-border">
              <Button type="submit" size="lg" className="w-full font-bold" disabled={createBot.isPending}>
                {createBot.isPending ? "Deploying..." : "Create Bot"}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </Layout>
  );
}
