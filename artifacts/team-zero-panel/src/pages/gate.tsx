import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { TerminalSquare, ExternalLink, Check } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Gate() {
  const [, setLocation] = useLocation();
  const [clicked, setClicked] = useState(() => sessionStorage.getItem("tz_link_clicked") === "true");

  useEffect(() => {
    const joined = localStorage.getItem("tz_channel_joined");
    if (joined === "true") {
      setLocation("/login");
    }
  }, [setLocation]);

  const handleJoinClick = () => {
    window.open("https://whatsapp.com/channel/0029Vb7CHRO96H4QS1ynKI1J", "_blank");
    sessionStorage.setItem("tz_link_clicked", "true");
    setClicked(true);
  };

  const handleJoined = () => {
    localStorage.setItem("tz_channel_joined", "true");
    sessionStorage.removeItem("tz_link_clicked");
    setLocation("/login");
  };

  return (
    <div className="min-h-[100dvh] bg-background text-foreground flex flex-col items-center justify-center p-4 dark">
      <div className="max-w-md w-full bg-card border border-border p-8 flex flex-col items-center text-center rounded-lg shadow-xl shadow-black/50">
        <TerminalSquare className="w-16 h-16 text-primary mb-6" />
        <h1 className="text-2xl font-bold mb-2">Team Zero</h1>
        <p className="text-muted-foreground mb-8">
          Join our WhatsApp Channel to access the panel
        </p>

        <div className="flex flex-col w-full gap-4">
          <Button
            size="lg"
            className="w-full text-primary-foreground font-bold"
            onClick={handleJoinClick}
          >
            Join Channel <ExternalLink className="w-4 h-4 ml-2" />
          </Button>

          {clicked && (
            <Button
              size="lg"
              variant="outline"
              className="w-full border-primary text-primary hover:bg-primary/10"
              onClick={handleJoined}
            >
              I Have Joined <Check className="w-4 h-4 ml-2" />
            </Button>
          )}
        </div>
      </div>
      <footer className="mt-8 text-center">
        <p className="text-sm text-muted-foreground font-mono">
          Powered By Rana Usman
        </p>
      </footer>
    </div>
  );
}
