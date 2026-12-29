import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CameraOff,
  Languages,
  Mic,
  MicOff,
  ShieldCheck,
  Volume2,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { api, ApiError } from "@/services/api";
import { useMeetingStore } from "@/stores/meetingStore";
import { languageLabel } from "@/utils/meeting";
import type { Meeting, SupportedLanguage } from "@/types/meeting";

type SpeakerDirection =
  | "tanglish->en"
  | "ta->en"
  | "hi->en"
  | "te->en"
  | "ml->en"
  | "kn->en"
  | "en->ta"
  | "en->hi"
  | "en->te"
  | "en->ml"
  | "en->kn";

export function PreJoinPage() {
  const { meetingCode = "" } = useParams();
  const navigate = useNavigate();
  const { setSession, setDevices } = useMeetingStore();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [direction, setDirection] = useState<SpeakerDirection>("tanglish->en");

  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [speakers, setSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamera, setSelectedCamera] = useState("");
  const [selectedMic, setSelectedMic] = useState("");
  const [selectedSpeaker, setSelectedSpeaker] = useState("");

  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [meetingError, setMeetingError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!meetingCode) return;
    api
      .getMeeting(meetingCode)
      .then((m) => {
        if (m.status === "ended") {
          setMeetingError("This meeting has already ended.");
        } else {
          setMeeting(m);
        }
      })
      .catch((err) => {
        setMeetingError(
          err instanceof ApiError ? err.message : "Meeting not found or backend unavailable."
        );
      });
  }, [meetingCode]);

  useEffect(() => {
    let active = true;

    async function setupPreview() {
      setPermissionError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: cameraEnabled
            ? { deviceId: selectedCamera ? { exact: selectedCamera } : undefined }
            : false,
          audio: micEnabled
            ? { deviceId: selectedMic ? { exact: selectedMic } : undefined }
            : false,
        });

        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
        }
        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = cameraEnabled ? stream : null;
        }

        const list = await navigator.mediaDevices.enumerateDevices();
        if (!active) return;
        setCameras(list.filter((d) => d.kind === "videoinput"));
        setMics(list.filter((d) => d.kind === "audioinput"));
        setSpeakers(list.filter((d) => d.kind === "audiooutput"));
      } catch (err) {
        if (!active) return;
        if (err instanceof Error && err.name === "NotAllowedError") {
          setPermissionError(
            "Camera or microphone permission was denied. Please grant permission in your browser settings."
          );
        } else {
          setPermissionError(
            "Could not access camera/microphone. Verify your devices are connected and not in use."
          );
        }
      }
    }

    if (cameraEnabled || micEnabled) {
      setupPreview();
    } else if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    }

    return () => {
      active = false;
    };
  }, [cameraEnabled, micEnabled, selectedCamera, selectedMic]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const [inLang, outLang] = direction.split("->") as [SupportedLanguage, SupportedLanguage];
  const translationEnabled = meeting?.configuration?.translation_enabled ?? true;

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim() || !meeting) return;
    setMeetingError(null);
    setJoining(true);

    try {
      const res = await api.joinMeeting(meeting.meeting_code, {
        display_name: displayName.trim(),
        input_language: inLang,
        output_language: outLang,
      });

      setDevices({
        cameraId: selectedCamera,
        microphoneId: selectedMic,
        speakerId: selectedSpeaker,
        cameraEnabled,
        microphoneEnabled: micEnabled,
      });
      setSession(res.meeting, res.participant);

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }

      navigate(`/room/${res.meeting.meeting_code}`);
    } catch (err) {
      setMeetingError(
        err instanceof ApiError ? err.message : "Failed to join meeting. Please try again."
      );
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="hero-surface min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0"
              onClick={() => navigate("/")}
              aria-label="Back to dashboard"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <Logo compact className="sm:hidden" />
            <Logo className="hidden sm:flex" />
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <Badge variant="outline" className="shrink-0 whitespace-nowrap font-mono text-[10px] sm:text-[11px]">
              {meetingCode}
            </Badge>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="grid items-start gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Camera preview studio */}
          <div className="space-y-4 lg:col-span-7">
            <div className="relative aspect-video overflow-hidden rounded-2xl border border-border bg-secondary shadow-xl shadow-black/15">
              {cameraEnabled ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full -scale-x-100 object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-card text-muted-foreground">
                  <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-secondary">
                    <CameraOff className="h-7 w-7 opacity-70" />
                  </div>
                  <p className="text-sm font-medium">Camera is turned off</p>
                </div>
              )}

              <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3 sm:p-4">
                <Badge
                  variant={translationEnabled ? "success" : "default"}
                  className={
                    translationEnabled
                      ? "border-emerald-500/40 bg-black/60 text-emerald-300 backdrop-blur-md"
                      : "border-primary/40 bg-black/60 text-indigo-200 backdrop-blur-md"
                  }
                >
                  <ShieldCheck className="h-3 w-3" />
                  {translationEnabled
                    ? "Private preview — raw mic blocked"
                    : "Normal call — direct voice enabled"}
                </Badge>
              </div>

              {/* Floating control pill */}
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-white/10 bg-black/55 px-3 py-2 backdrop-blur-md sm:bottom-4">
                <Button
                  type="button"
                  size="icon"
                  variant={micEnabled ? "secondary" : "destructive"}
                  className="h-10 w-10 rounded-full sm:h-11 sm:w-11"
                  onClick={() => setMicEnabled((v) => !v)}
                  title={micEnabled ? "Mute microphone" : "Unmute microphone"}
                >
                  {micEnabled ? <Mic className="h-4 w-4 sm:h-5 sm:w-5" /> : <MicOff className="h-4 w-4 sm:h-5 sm:w-5" />}
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant={cameraEnabled ? "secondary" : "destructive"}
                  className="h-10 w-10 rounded-full sm:h-11 sm:w-11"
                  onClick={() => setCameraEnabled((v) => !v)}
                  title={cameraEnabled ? "Turn off camera" : "Turn on camera"}
                >
                  {cameraEnabled ? <Camera className="h-4 w-4 sm:h-5 sm:w-5" /> : <CameraOff className="h-4 w-4 sm:h-5 sm:w-5" />}
                </Button>
              </div>
            </div>

            {permissionError && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-500">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{permissionError}</span>
              </div>
            )}

            {/* Device selectors */}
            <div className="grid gap-3 rounded-2xl border border-border bg-card/80 p-3.5 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <Camera className="h-3.5 w-3.5 text-primary" /> Camera
                </label>
                <select
                  value={selectedCamera}
                  onChange={(e) => setSelectedCamera(e.target.value)}
                  className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">Default camera</option>
                  {cameras.map((c) => (
                    <option key={c.deviceId} value={c.deviceId}>
                      {c.label || `Camera ${c.deviceId.slice(0, 6)}`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <Mic className="h-3.5 w-3.5 text-primary" /> Microphone
                </label>
                <select
                  value={selectedMic}
                  onChange={(e) => setSelectedMic(e.target.value)}
                  className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">Default microphone</option>
                  {mics.map((m) => (
                    <option key={m.deviceId} value={m.deviceId}>
                      {m.label || `Mic ${m.deviceId.slice(0, 6)}`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <Volume2 className="h-3.5 w-3.5 text-primary" /> Speaker
                </label>
                <select
                  value={selectedSpeaker}
                  onChange={(e) => setSelectedSpeaker(e.target.value)}
                  className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">Default speaker</option>
                  {speakers.map((s) => (
                    <option key={s.deviceId} value={s.deviceId}>
                      {s.label || `Speaker ${s.deviceId.slice(0, 6)}`}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Join card */}
          <Card className="border-border/80 bg-card/95 shadow-xl shadow-black/10 lg:col-span-5">
            <CardHeader className="pb-4">
              <CardTitle className="font-display text-2xl">Ready to join?</CardTitle>
              <CardDescription>
                {translationEnabled
                  ? "Enter your display name and pick your speaking language direction."
                  : "Enter your display name to join this Normal Call with direct natural voice."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleJoin} className="space-y-5">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Your display name</label>
                  <Input
                    placeholder="e.g. Arun, Priya, or Sarah"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    maxLength={80}
                    className="h-11"
                    required
                  />
                </div>

                {translationEnabled ? (
                  <div className="space-y-2">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Languages className="h-3.5 w-3.5 text-primary" />
                      Translation direction
                    </label>
                    <select
                      value={direction}
                      onChange={(e) => setDirection(e.target.value as SpeakerDirection)}
                      className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      <optgroup label="Speak Indian Language → Other hears English">
                        <option value="tanglish->en">Tanglish → English</option>
                        <option value="ta->en">Tamil (தமிழ்) → English</option>
                        <option value="hi->en">Hindi (हिन्दी) → English</option>
                        <option value="te->en">Telugu (తెలుగు) → English</option>
                        <option value="ml->en">Malayalam (മലയാളം) → English</option>
                        <option value="kn->en">Kannada (ಕನ್ನಡ) → English</option>
                      </optgroup>
                      <optgroup label="Speak English → Other hears Indian Language">
                        <option value="en->ta">English → Tamil (தமிழ்)</option>
                        <option value="en->hi">English → Hindi (हिन्दी)</option>
                        <option value="en->te">English → Telugu (తెలుగు)</option>
                        <option value="en->ml">English → Malayalam (മലയാളം)</option>
                        <option value="en->kn">English → Kannada (ಕನ್ನಡ)</option>
                      </optgroup>
                    </select>

                    {/* Live direction preview pill */}
                    <div className="flex items-center justify-between rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-xs">
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-muted-foreground">
                          You speak
                        </span>
                        <span className="font-semibold text-foreground">{languageLabel(inLang)}</span>
                      </div>
                      <ArrowRight className="h-4 w-4 text-primary" />
                      <div className="text-right">
                        <span className="block text-[10px] uppercase tracking-wider text-muted-foreground">
                          They hear (AI)
                        </span>
                        <span className="font-semibold text-primary">{languageLabel(outLang)}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-xl border border-primary/25 bg-primary/5 p-3.5 text-xs">
                    <Volume2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div>
                      <p className="font-semibold text-foreground">Normal Call Mode</p>
                      <p className="mt-0.5 text-muted-foreground">
                        AI translation is off. Both participants will hear each other&apos;s natural voice directly.
                      </p>
                    </div>
                  </div>
                )}

                {meetingError && (
                  <div className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{meetingError}</span>
                  </div>
                )}

                <Button
                  type="submit"
                  size="lg"
                  className="h-12 w-full text-sm font-semibold shadow-md shadow-primary/20 sm:text-base"
                  disabled={joining || !meeting || !displayName.trim()}
                >
                  {joining ? "Joining meeting..." : "Join Meeting Now"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
