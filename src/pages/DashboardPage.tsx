import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  FileText,
  Globe,
  Headphones,
  Lock,
  Mic,
  ShieldCheck,
  Sparkles,
  Video,
  Zap,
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

const INDIC_LANGUAGES = [
  { code: "TA", name: "Tamil", native: "தமிழ்" },
  { code: "TG", name: "Tanglish", native: "Tamil + EN" },
  { code: "HI", name: "Hindi", native: "हिन्दी" },
  { code: "TE", name: "Telugu", native: "తెలుగు" },
  { code: "ML", name: "Malayalam", native: "മലയാളം" },
  { code: "KN", name: "Kannada", native: "ಕನ್ನಡ" },
];

export function DashboardPage() {
  const navigate = useNavigate();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(true);
  const [creating, setCreating] = useState(false);
  const [translationMode, setTranslationMode] = useState(true);
  const [joining, setJoining] = useState(false);
  const [createdMeeting, setCreatedMeeting] = useState<Meeting | null>(null);
  const [joinInput, setJoinInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch(() => setHealth(null))
      .finally(() => setCheckingHealth(false));
  }, []);

  const shareUrl = createdMeeting
    ? `${window.location.origin}/join/${createdMeeting.meeting_code}`
    : "";

  const handleCreateMeeting = async () => {
    setError(null);
    setCreating(true);
    try {
      const meeting = await api.createMeeting({
        translation_enabled: translationMode,
        audio_quality: "standard",
      });
      setCreatedMeeting(meeting);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Cannot reach backend server. If on free tier, wait ~30 seconds for wake-up and retry."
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
    <div className="hero-surface min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-2 sm:gap-3">
            {checkingHealth ? (
              <Badge variant="outline" className="whitespace-nowrap">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-muted-foreground" />
                <span className="hidden xs:inline sm:inline">Connecting...</span>
              </Badge>
            ) : health ? (
              <Badge
                variant={health.database === "connected" ? "success" : "warning"}
                className="whitespace-nowrap"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    health.database === "connected" ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                {health.database === "connected" ? "System Online" : "DB Issue"}
              </Badge>
            ) : (
              <Badge variant="outline" className="whitespace-nowrap">
                Backend waking up
              </Badge>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-16 lg:pt-20">
        {/* Hero */}
        <section className="mx-auto max-w-3xl text-center">
          <div className="mb-5 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3.5 py-1.5 text-xs font-medium text-primary">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Real-Time All-India AI Voice Translation • No Signup</span>
          </div>

          <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
            Speak Freely.{" "}
            <span className="bg-gradient-to-r from-primary via-indigo-400 to-accent bg-clip-text text-transparent">
              Understand Everyone.
            </span>
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:mt-5 sm:text-base lg:text-lg">
            Host live HD video meetings in Tamil, Tanglish, Hindi, Telugu, Malayalam, Kannada, and
            English. Your original voice stays strictly private — the other participant hears only
            natural AI-translated speech.
          </p>

          {/* Trust strip */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              Raw mic blocked
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-primary" />
              No login required
            </span>
            <span className="inline-flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-accent" />
              Live subtitles & AI summary
            </span>
          </div>
        </section>

        {/* Action Cards */}
        <section className="mx-auto mt-10 grid max-w-4xl gap-5 md:grid-cols-2 lg:mt-12">
          {/* Create Meeting */}
          <Card className="relative overflow-hidden border-primary/30 bg-card/90 shadow-lg shadow-primary/5 backdrop-blur">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent" />
            <CardHeader className="pb-4">
              <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <Video className="h-5 w-5" />
              </div>
              <CardTitle className="font-display text-xl">Start a New Meeting</CardTitle>
              <CardDescription>
                Generate an instant private room with two-way AI voice translation and share the link.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!createdMeeting ? (
                <>
                  {/* Mode Selector: AI Translation vs Normal Call */}
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-secondary/50 p-1">
                    <button
                      type="button"
                      onClick={() => setTranslationMode(true)}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                        translationMode
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      AI Translation
                    </button>
                    <button
                      type="button"
                      onClick={() => setTranslationMode(false)}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                        !translationMode
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Normal Call
                    </button>
                  </div>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {translationMode
                      ? "Original mic stays private — the other person hears only AI-translated speech."
                      : "Standard Google Meet mode — both participants hear each other's natural voice directly."}
                  </p>
                  <Button
                    size="lg"
                    className="h-12 w-full text-sm font-semibold shadow-md shadow-primary/20 sm:text-base"
                    onClick={handleCreateMeeting}
                    disabled={creating}
                  >
                    {creating ? "Creating meeting room..." : "Create Meeting"}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Shareable Invite Link
                      </span>
                      <span className="rounded-md bg-background px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
                        {createdMeeting.meeting_code}
                      </span>
                    </div>
                    <p className="mt-1.5 truncate font-mono text-xs text-foreground">{shareUrl}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Button variant="outline" className="h-11" onClick={handleCopyLink}>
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
                      className="h-11"
                      onClick={() => navigate(`/join/${createdMeeting.meeting_code}`)}
                    >
                      Enter Room
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Join Meeting */}
          <Card className="bg-card/90 shadow-sm backdrop-blur">
            <CardHeader className="pb-4">
              <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent">
                <Headphones className="h-5 w-5" />
              </div>
              <CardTitle className="font-display text-xl">Join an Existing Meeting</CardTitle>
              <CardDescription>
                Paste a meeting code (e.g. <span className="font-mono">abc-1234-xyz</span>) or full invite URL.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleJoinSubmit} className="space-y-3.5">
                <Input
                  placeholder="Enter meeting ID or paste invite link"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  className="h-12 font-mono text-xs sm:text-sm"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="lg"
                  className="h-12 w-full text-sm font-semibold sm:text-base"
                  disabled={joining || !joinInput.trim()}
                >
                  {joining ? "Validating meeting..." : "Join Meeting"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            </CardContent>
          </Card>
        </section>

        {error && (
          <div className="mx-auto mt-5 flex max-w-4xl items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Language Matrix */}
        <section className="mx-auto mt-16 max-w-5xl lg:mt-20">
          <div className="mb-6 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight sm:text-2xl">
                All-India Language Support
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Every language translates two-way with English while preserving technical terms.
              </p>
            </div>
            <Badge variant="outline" className="whitespace-nowrap">
              <Globe className="h-3 w-3 text-primary" />
              7 Languages Supported
            </Badge>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {INDIC_LANGUAGES.map((lang) => (
              <div
                key={lang.code}
                className="group rounded-xl border border-border bg-card/80 p-3.5 transition-all hover:border-primary/40 hover:bg-card"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-semibold text-primary">
                    {lang.code} ↔ EN
                  </span>
                </div>
                <p className="mt-2 font-display text-sm font-bold">{lang.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{lang.native}</p>
              </div>
            ))}
          </div>
        </section>

        {/* How It Works */}
        <section className="mx-auto mt-16 max-w-5xl lg:mt-20">
          <div className="mb-8 text-center">
            <h2 className="font-display text-xl font-bold tracking-tight sm:text-2xl">
              Privacy-First Translation Pipeline
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Original microphone audio is never published to LiveKit or transmitted to the other participant.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "01",
                icon: Mic,
                title: "Local Capture",
                desc: "Mic audio stays local and streams securely over WebSocket with VAD.",
              },
              {
                step: "02",
                icon: Zap,
                title: "Groq Whisper STT",
                desc: "Fast multilingual speech recognition handles Indian accents and code-switching.",
              },
              {
                step: "03",
                icon: Sparkles,
                title: "Gemini Translation",
                desc: "Context-aware translation preserving React, Python, API, and cloud terms.",
              },
              {
                step: "04",
                icon: ShieldCheck,
                title: "Private AI Voice",
                desc: "Piper & Indic TTS audio is routed strictly to the intended listener only.",
              },
            ].map((item) => (
              <Card key={item.step} className="bg-card/80 transition-colors hover:border-border/90 hover:bg-card">
                <CardHeader className="pb-2">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <item.icon className="h-[18px] w-[18px]" />
                    </span>
                    <span className="font-mono text-xs font-semibold text-muted-foreground/70">
                      {item.step}
                    </span>
                  </div>
                  <CardTitle className="font-display text-base">{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs leading-relaxed text-muted-foreground">{item.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Bottom privacy callout */}
        <section className="mx-auto mt-16 max-w-5xl">
          <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-5 sm:flex-row sm:items-center sm:p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-sm font-bold sm:text-base">
                  Zero Original-Audio Fallback Guarantee
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                  If STT, translation, or TTS encounters an issue, original microphone audio is strictly blocked — never leaked.
                </p>
              </div>
            </div>
            <Badge variant="success" className="whitespace-nowrap">
              JWT Enforced
            </Badge>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/70 py-8 text-center text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
          <p className="font-medium text-foreground/80">VoiceBridge AI</p>
          <p>Privacy-First Real-Time Voice Translation • No login • No raw audio stored</p>
        </div>
      </footer>
    </div>
  );
}
