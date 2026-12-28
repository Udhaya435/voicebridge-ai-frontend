import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CameraOff,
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

  // Verify meeting exists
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

  // Enumerate devices & start local preview (NEVER sent to any remote participant)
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

  const getLanguagePair = (): { input: SupportedLanguage; output: SupportedLanguage } => {
    const [input, output] = direction.split("->") as [SupportedLanguage, SupportedLanguage];
    return { input, output };
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim() || !meeting) return;
    setMeetingError(null);
    setJoining(true);

    const { input, output } = getLanguagePair();

    try {
      const res = await api.joinMeeting(meeting.meeting_code, {
        display_name: displayName.trim(),
        input_language: input,
        output_language: output,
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
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <Logo />
          </div>
          <div className="flex items-center gap-3">
            <Badge variant="outline" className="font-mono">
              {meetingCode}
            </Badge>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-5">
          {/* Camera preview */}
          <div className="space-y-4 lg:col-span-3">
            <div className="relative aspect-video overflow-hidden rounded-2xl border border-border bg-secondary">
              {cameraEnabled ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full -scale-x-100 object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center text-muted-foreground">
                  <CameraOff className="mb-2 h-10 w-10" />
                  <p className="text-sm font-medium">Camera is off</p>
                </div>
              )}

              <div className="absolute left-3 top-3">
                <Badge variant="success" className="bg-background/80 backdrop-blur">
                  <ShieldCheck className="h-3 w-3" />
                  Local preview — audio never shared raw
                </Badge>
              </div>

              <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-3">
                <Button
                  type="button"
                  size="icon"
                  variant={micEnabled ? "secondary" : "destructive"}
                  className="h-12 w-12 rounded-full shadow-md"
                  onClick={() => setMicEnabled((v) => !v)}
                  title={micEnabled ? "Mute microphone" : "Unmute microphone"}
                >
                  {micEnabled ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant={cameraEnabled ? "secondary" : "destructive"}
                  className="h-12 w-12 rounded-full shadow-md"
                  onClick={() => setCameraEnabled((v) => !v)}
                  title={cameraEnabled ? "Turn off camera" : "Turn on camera"}
                >
                  {cameraEnabled ? <Camera className="h-5 w-5" /> : <CameraOff className="h-5 w-5" />}
                </Button>
              </div>
            </div>

            {permissionError && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-400">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{permissionError}</span>
              </div>
            )}

            {/* Device selectors */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Camera className="h-3.5 w-3.5" /> Camera
                </label>
                <select
                  value={selectedCamera}
                  onChange={(e) => setSelectedCamera(e.target.value)}
                  className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs"
                >
                  <option value="">Default camera</option>
                  {cameras.map((c) => (
                    <option key={c.deviceId} value={c.deviceId}>
                      {c.label || `Camera ${c.deviceId.slice(0, 6)}`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Mic className="h-3.5 w-3.5" /> Microphone
                </label>
                <select
                  value={selectedMic}
                  onChange={(e) => setSelectedMic(e.target.value)}
                  className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs"
                >
                  <option value="">Default microphone</option>
                  {mics.map((m) => (
                    <option key={m.deviceId} value={m.deviceId}>
                      {m.label || `Mic ${m.deviceId.slice(0, 6)}`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Volume2 className="h-3.5 w-3.5" /> Speaker
                </label>
                <select
                  value={selectedSpeaker}
                  onChange={(e) => setSelectedSpeaker(e.target.value)}
                  className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs"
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

          {/* Join form */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Ready to join?</CardTitle>
              <CardDescription>
                Choose your display name and speaking language for real-time AI translation.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleJoin} className="space-y-5">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Your display name</label>
                  <Input
                    placeholder="e.g. Arun or Sarah"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    maxLength={80}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-medium">Speaking language direction</label>
                  <select
                    value={direction}
                    onChange={(e) => setDirection(e.target.value as SpeakerDirection)}
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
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
                  <p className="text-[11px] text-muted-foreground">
                    Your original microphone audio is never transmitted directly — only AI-translated speech is heard by the other participant.
                  </p>
                </div>

                {meetingError && (
                  <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{meetingError}</span>
                  </div>
                )}

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={joining || !meeting || !displayName.trim()}
                >
                  {joining ? "Joining..." : "Join Meeting"}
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
