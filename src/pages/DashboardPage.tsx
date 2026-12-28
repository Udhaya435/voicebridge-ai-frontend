import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Check,
  Copy,
  Globe,
  Headphones,
  Mic,
  ShieldCheck,
  Sparkles,
  Video,
  Zap,
  AlertCircle,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { api, ApiError } from "@/services/api";
import { extractMeetingCode } from "@/utils/meeting";
import type { HealthResponse, Meeting } from "@/types/meeting";

export function DashboardPage() {
  const navigate = useNavigate();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [createdMeeting, setCreatedMeeting] = useState<Meeting | null>(null);
  const [joinInput, setJoinInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  const shareUrl = createdMeeting
    ? `${window.location.origin}/join/${createdMeeting.meeting_code}`
    : "";

  const handleCreateMeeting = async () => {
    setError(null);
    setCreating(true);
    try {
      const meeting = await api.createMeeting({
        translation_enabled: true,
        audio_quality: "standard",
      });
      setCreatedMeeting(meeting);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Cannot reach backend server. Ensure FastAPI and PostgreSQL are running."
      );
    } finally {
      setCreating(false);
    }
  };

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = extractMeetingCode(joinInput);
    if (!code) {
      setError("Please enter a valid meeting ID or shareable link.");
      return;
    }

    setJoining(true);
    try {
      const meeting = await api.getMeeting(code);
      if (meeting.status === "ended") {
        setError("This meeting has already ended.");
        return;
      }
      navigate(`/join/${meeting.meeting_code}`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not validate meeting. Please try again."
      );
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-2 sm:gap-3">
            {health ? (
              <Badge
                variant={health.database === "connected" ? "success" : "warning"}
                className="whitespace-nowrap"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    health.database === "connected" ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                {health.database === "connected" ? "System Online" : "DB Disconnected"}
              </Badge>
            ) : (
              <Badge variant="outline" className="whitespace-nowrap">
                Backend offline
              </Badge>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-20">
        {/* Hero */}
        <section className="mx-auto max-w-3xl text-center">
          <Badge variant="default" className="mb-4">
            <Sparkles className="h-3 w-3" />
            Tamil • Tanglish • Hindi • Telugu • Malayalam • Kannada ↔ English
          </Badge>
          <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
            Speak Freely.{" "}
            <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              Understand Everyone.
            </span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base text-muted-foreground sm:text-lg">
            Host live video meetings without signup. Your original voice stays private and local —
            the other participant hears only natural AI-translated speech in real time.
          </p>
        </section>

        {/* Action Panel */}
        <section className="mx-auto mt-10 grid max-w-4xl gap-6 md:grid-cols-2">
          {/* Create Meeting */}
          <Card className="relative overflow-hidden border-primary/25">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Video className="h-5 w-5 text-primary" />
                Start a New Meeting
              </CardTitle>
              <CardDescription>
                Create an instant room with two-way AI voice translation. No account required.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!createdMeeting ? (
                <Button
                  size="lg"
                  className="w-full"
                  onClick={handleCreateMeeting}
                  disabled={creating}
                >
                  {creating ? "Creating meeting..." : "Create Meeting"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-lg border border-border bg-secondary/50 p-3">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Shareable Meeting Link
                    </p>
                    <p className="mt-1 truncate font-mono text-xs text-foreground">{shareUrl}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      ID: <span className="font-mono font-semibold text-foreground">{createdMeeting.meeting_code}</span>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" className="flex-1" onClick={handleCopyLink}>
                      {copied ? (
                        <>
                          <Check className="h-4 w-4 text-emerald-500" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          Copy Link
                        </>
                      )}
                    </Button>
                    <Button
                      className="flex-1"
                      onClick={() => navigate(`/join/${createdMeeting.meeting_code}`)}
                    >
                      Enter Meeting
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Join Meeting */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Headphones className="h-5 w-5 text-accent" />
                Join an Existing Meeting
              </CardTitle>
              <CardDescription>
                Paste a meeting ID or full invite link shared by the host.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleJoinSubmit} className="space-y-4">
                <Input
                  placeholder="Enter meeting ID (e.g. abc-1234-xyz) or link"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="lg"
                  className="w-full"
                  disabled={joining || !joinInput.trim()}
                >
                  {joining ? "Validating..." : "Join Meeting"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            </CardContent>
          </Card>
        </section>

        {error && (
          <div className="mx-auto mt-4 flex max-w-4xl items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Language Support */}
        <section className="mx-auto mt-16 max-w-4xl">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="text-xl font-semibold">Two-Way Language Support</h2>
            <Badge variant="outline">
              <Globe className="h-3 w-3" />
              Technical terms preserved
            </Badge>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Person A Speaks</p>
                  <p className="mt-1 text-base font-semibold">Tamil / Tanglish</p>
                </div>
                <ArrowRight className="h-5 w-5 text-primary" />
                <div className="text-right">
                  <p className="text-xs font-medium text-muted-foreground">Person B Hears</p>
                  <p className="mt-1 text-base font-semibold">AI English Voice</p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Person B Speaks</p>
                  <p className="mt-1 text-base font-semibold">English</p>
                </div>
                <ArrowRight className="h-5 w-5 text-accent" />
                <div className="text-right">
                  <p className="text-xs font-medium text-muted-foreground">Person A Hears</p>
                  <p className="mt-1 text-base font-semibold">AI Tamil Voice</p>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* How it works */}
        <section className="mx-auto mt-16 max-w-5xl">
          <h2 className="mb-6 text-center text-2xl font-semibold">How VoiceBridge AI Works</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "01",
                icon: Mic,
                title: "Local Capture",
                desc: "Mic audio is captured locally and never published to LiveKit.",
              },
              {
                step: "02",
                icon: Zap,
                title: "Groq Whisper STT",
                desc: "Voice Activity Detection sends clean utterances to Whisper.",
              },
              {
                step: "03",
                icon: Sparkles,
                title: "Gemini Translation",
                desc: "Natural Tamil/Tanglish ↔ English keeping tech terms intact.",
              },
              {
                step: "04",
                icon: ShieldCheck,
                title: "Private AI Voice",
                desc: "Piper / Indic-TTS audio is routed solely to the remote listener.",
              },
            ].map((item) => (
              <Card key={item.step}>
                <CardHeader className="pb-2">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <item.icon className="h-4 w-4" />
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">{item.step}</span>
                  </div>
                  <CardTitle className="text-base">{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs leading-relaxed text-muted-foreground">{item.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </main>

      <footer className="mt-16 border-t border-border py-8 text-center text-xs text-muted-foreground">
        <p>VoiceBridge AI — Privacy-First Real-Time Voice Translation • No login required • No raw audio stored</p>
      </footer>
    </div>
  );
}
