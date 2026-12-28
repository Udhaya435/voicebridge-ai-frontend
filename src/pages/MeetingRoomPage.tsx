import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  LiveKitRoom,
  VideoTrack,
  useLocalParticipant,
  useTracks,
  useConnectionState,
} from "@livekit/components-react";
import { Track, ConnectionState } from "livekit-client";
import {
  AlertCircle,
  Camera,
  CameraOff,
  Check,
  Clock,
  Copy,
  Hand,
  Mic,
  MicOff,
  MonitorUp,
  MessageSquareText,
  PhoneOff,
  ShieldCheck,
  Subtitles,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LiveTranslationPanel } from "@/components/LiveTranslationPanel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api, ApiError } from "@/services/api";
import { useMeetingStore } from "@/stores/meetingStore";
import { useTranslationAudio } from "@/hooks/useTranslationAudio";
import { formatDuration, languageLabel } from "@/utils/meeting";
import type { LiveKitTokenResponse, SupportedLanguage } from "@/types/meeting";

const DIRECTION_OPTIONS = [
  { value: "tanglish->en", label: "Tanglish → English" },
  { value: "ta->en", label: "Tamil → English" },
  { value: "hi->en", label: "Hindi → English" },
  { value: "te->en", label: "Telugu → English" },
  { value: "ml->en", label: "Malayalam → English" },
  { value: "kn->en", label: "Kannada → English" },
  { value: "en->ta", label: "English → Tamil" },
  { value: "en->hi", label: "English → Hindi" },
  { value: "en->te", label: "English → Telugu" },
  { value: "en->ml", label: "English → Malayalam" },
  { value: "en->kn", label: "English → Kannada" },
] as const;

function MeetingVideoStage() {
  const { captionsEnabled, transcripts } = useMeetingStore();
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false }
  );

  const remoteTracks = tracks.filter((t) => !t.participant.isLocal);
  const localCamera = tracks.find(
    (t) => t.participant.isLocal && t.source === Track.Source.Camera
  );
  const screenShareTrack = tracks.find((t) => t.source === Track.Source.ScreenShare);

  const primaryRemote = screenShareTrack ?? remoteTracks[0];
  const latestCaption =
    transcripts.length > 0 ? transcripts[transcripts.length - 1] : null;

  return (
    <div className="relative flex-1 overflow-hidden rounded-2xl border border-border bg-secondary/40 shadow-inner">
      {/* Remote participant / screen share */}
      {primaryRemote && primaryRemote.publication?.track ? (
        <VideoTrack trackRef={primaryRemote} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full min-h-[260px] flex-col items-center justify-center p-6 text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-card shadow-sm">
            <Camera className="h-7 w-7 text-muted-foreground/70" />
          </div>
          <p className="font-display text-base font-bold">Waiting for the other participant</p>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
            Share the meeting link above. Their HD video appears here and you will hear only their
            AI-translated voice.
          </p>
        </div>
      )}

      {primaryRemote && (
        <div className="absolute left-3 top-3 rounded-lg border border-white/10 bg-black/60 px-3 py-1 text-xs font-medium text-white backdrop-blur-md sm:left-4 sm:top-4">
          {primaryRemote.participant.name || primaryRemote.participant.identity}
          {primaryRemote.source === Track.Source.ScreenShare ? " · Screen" : ""}
        </div>
      )}

      {/* Live Subtitles Overlay */}
      {captionsEnabled && latestCaption && (
        <div className="pointer-events-none absolute inset-x-3 bottom-28 z-10 flex justify-center sm:inset-x-6 sm:bottom-6">
          <div className="max-w-xl rounded-xl border border-white/15 bg-black/75 px-4 py-2 text-center text-white shadow-2xl backdrop-blur-md">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
              {latestCaption.speakerName}
            </p>
            <p className="mt-0.5 text-xs leading-snug sm:text-sm">{latestCaption.text}</p>
          </div>
        </div>
      )}

      {/* Local video PiP */}
      <div className="absolute bottom-3 right-3 h-24 w-32 overflow-hidden rounded-xl border border-white/15 bg-card shadow-2xl sm:bottom-4 sm:right-4 sm:h-32 sm:w-44 lg:h-36 lg:w-52">
        {localCamera && localCamera.publication?.track ? (
          <VideoTrack
            trackRef={localCamera}
            className="h-full w-full -scale-x-100 object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground">
            <CameraOff className="h-4 w-4 opacity-60" />
            <span>Camera Off</span>
          </div>
        )}
        <div className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur">
          You
        </div>
      </div>
    </div>
  );
}

function MeetingControlsBar({
  micEnabled,
  cameraEnabled,
  speakerMuted,
  onToggleMic,
  onToggleCamera,
  onToggleSpeaker,
  onLeave,
  onSwitchLanguage,
}: {
  micEnabled: boolean;
  cameraEnabled: boolean;
  speakerMuted: boolean;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onToggleSpeaker: () => void;
  onLeave: () => void;
  onSwitchLanguage: (input: SupportedLanguage, output: SupportedLanguage) => void;
}) {
  const { localParticipant } = useLocalParticipant();
  const connectionState = useConnectionState();
  const {
    inputLanguage,
    outputLanguage,
    captionsEnabled,
    setCaptionsEnabled,
    pushToTalkEnabled,
    setPushToTalkEnabled,
  } = useMeetingStore();
  const [screenSharing, setScreenSharing] = useState(false);

  const handleToggleScreenShare = async () => {
    try {
      const next = !screenSharing;
      await localParticipant.setScreenShareEnabled(next);
      setScreenSharing(next);
    } catch {
      setScreenSharing(false);
    }
  };

  useEffect(() => {
    localParticipant.setCameraEnabled(cameraEnabled).catch(() => undefined);
  }, [cameraEnabled, localParticipant]);

  return (
    <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-border bg-card/95 px-3 py-2.5 shadow-lg shadow-black/10 backdrop-blur sm:justify-between sm:gap-3 sm:px-4">
      {/* Left status + desktop selector */}
      <div className="hidden items-center gap-2.5 md:flex">
        <Badge
          variant={
            connectionState === ConnectionState.Connected
              ? "success"
              : connectionState === ConnectionState.Reconnecting
              ? "warning"
              : "outline"
          }
          className="whitespace-nowrap text-[10px]"
        >
          <Wifi className="h-3 w-3" />
          {connectionState}
        </Badge>
        <select
          value={`${inputLanguage}->${outputLanguage}`}
          onChange={(e) => {
            const [i, o] = e.target.value.split("->") as [SupportedLanguage, SupportedLanguage];
            onSwitchLanguage(i, o);
          }}
          className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
          aria-label="Translation direction"
        >
          {DIRECTION_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Floating pill center dock */}
      <div className="flex items-center gap-1.5 rounded-full border border-border/80 bg-secondary/50 p-1 sm:gap-2">
        <Button
          size="icon"
          variant={micEnabled ? "secondary" : "destructive"}
          className="h-10 w-10 rounded-full sm:h-11 sm:w-11"
          onClick={onToggleMic}
          title={micEnabled ? "Mute microphone" : "Unmute microphone"}
        >
          {micEnabled ? <Mic className="h-4 w-4 sm:h-5 sm:w-5" /> : <MicOff className="h-4 w-4 sm:h-5 sm:w-5" />}
        </Button>

        <Button
          size="icon"
          variant={cameraEnabled ? "secondary" : "destructive"}
          className="h-10 w-10 rounded-full sm:h-11 sm:w-11"
          onClick={onToggleCamera}
          title={cameraEnabled ? "Turn off camera" : "Turn on camera"}
        >
          {cameraEnabled ? <Camera className="h-4 w-4 sm:h-5 sm:w-5" /> : <CameraOff className="h-4 w-4 sm:h-5 sm:w-5" />}
        </Button>

        <Button
          size="icon"
          variant={screenSharing ? "default" : "secondary"}
          className="hidden h-10 w-10 rounded-full sm:inline-flex sm:h-11 sm:w-11"
          onClick={handleToggleScreenShare}
          title="Share screen"
        >
          <MonitorUp className="h-4 w-4 sm:h-5 sm:w-5" />
        </Button>

        <Button
          size="icon"
          variant={speakerMuted ? "destructive" : "secondary"}
          className="h-10 w-10 rounded-full sm:h-11 sm:w-11"
          onClick={onToggleSpeaker}
          title={speakerMuted ? "Unmute AI voice" : "Mute AI voice"}
        >
          {speakerMuted ? <VolumeX className="h-4 w-4 sm:h-5 sm:w-5" /> : <Volume2 className="h-4 w-4 sm:h-5 sm:w-5" />}
        </Button>

        <Button
          size="icon"
          variant={captionsEnabled ? "default" : "secondary"}
          className="h-10 w-10 rounded-full sm:h-11 sm:w-11"
          onClick={() => setCaptionsEnabled(!captionsEnabled)}
          title={captionsEnabled ? "Hide subtitles" : "Show subtitles"}
        >
          <Subtitles className="h-4 w-4 sm:h-5 sm:w-5" />
        </Button>

        <Button
          size="icon"
          variant={pushToTalkEnabled ? "default" : "secondary"}
          className="hidden h-10 w-10 rounded-full md:inline-flex md:h-11 md:w-11"
          onClick={() => setPushToTalkEnabled(!pushToTalkEnabled)}
          title={
            pushToTalkEnabled
              ? "Push-to-Talk ON (hold Spacebar)"
              : "Enable Push-to-Talk (hold Spacebar)"
          }
        >
          <Hand className="h-4 w-4 sm:h-5 sm:w-5" />
        </Button>

        <Button
          variant="destructive"
          className="h-10 rounded-full px-3.5 text-xs font-semibold sm:h-11 sm:px-5 sm:text-sm"
          onClick={onLeave}
        >
          <PhoneOff className="h-4 w-4" />
          <span className="hidden sm:inline">Leave</span>
        </Button>
      </div>

      {/* Right mobile selector / desktop speaking label */}
      <div className="flex w-full items-center justify-center gap-2 border-t border-border/60 pt-2 text-xs text-muted-foreground md:w-auto md:border-0 md:pt-0">
        <select
          value={`${inputLanguage}->${outputLanguage}`}
          onChange={(e) => {
            const [i, o] = e.target.value.split("->") as [SupportedLanguage, SupportedLanguage];
            onSwitchLanguage(i, o);
          }}
          className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs md:hidden"
          aria-label="Translation direction mobile"
        >
          {DIRECTION_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <span className="hidden text-xs lg:inline">
          Speaking <strong className="text-foreground">{languageLabel(inputLanguage)}</strong>
        </span>
      </div>
    </div>
  );
}

export function MeetingRoomPage() {
  const { meetingCode = "" } = useParams();
  const navigate = useNavigate();

  const {
    meeting,
    participant,
    devices,
    errorBanner,
    setErrorBanner,
    setLanguages,
    clearSession,
    pushToTalkEnabled,
    transcripts,
  } = useMeetingStore();

  const [lkToken, setLkToken] = useState<LiveKitTokenResponse | null>(null);
  const [lkError, setLkError] = useState<string | null>(null);
  const [micEnabled, setMicEnabled] = useState(devices.microphoneEnabled);
  const [cameraEnabled, setCameraEnabled] = useState(devices.cameraEnabled);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  const [copied, setCopied] = useState(false);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  useEffect(() => {
    if (!meeting || !participant) {
      navigate(`/join/${meetingCode}`, { replace: true });
    }
  }, [meeting, participant, meetingCode, navigate]);

  useEffect(() => {
    if (!meeting || !participant) return;
    api
      .getLiveKitToken(meeting.meeting_code, participant.participant_id)
      .then(setLkToken)
      .catch((err) => {
        setLkError(
          err instanceof ApiError
            ? err.message
            : "Could not obtain LiveKit token. Video may be unavailable."
        );
      });
  }, [meeting, participant]);

  useEffect(() => {
    const id = window.setInterval(() => setDuration((d) => d + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const { updateLanguages, flushUtterance } = useTranslationAudio({
    meetingId: meeting?.id,
    participantId: participant?.participant_id,
    microphoneEnabled: micEnabled,
    microphoneDeviceId: devices.microphoneId,
    speakerDeviceId: devices.speakerId,
    speakerMuted,
  });

  useEffect(() => {
    if (!pushToTalkEnabled) return;
    setMicEnabled(false);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      setMicEnabled(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      flushUtterance();
      setMicEnabled(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [pushToTalkEnabled, flushUtterance]);

  const handleCopyInvite = async () => {
    await navigator.clipboard.writeText(`${window.location.origin}/join/${meetingCode}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSwitchLanguage = (input: SupportedLanguage, output: SupportedLanguage) => {
    setLanguages(input, output);
    updateLanguages(input, output);
  };

  const handleLeave = async () => {
    if (meeting && participant) {
      await api.leaveMeeting(meeting.meeting_code, participant.participant_id).catch(() => undefined);
    }
    clearSession();
    navigate("/");
  };

  if (!meeting || !participant) return null;

  return (
    <div className="flex h-[100dvh] flex-col bg-background text-foreground">
      {/* Top Studio Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-card/85 px-3 backdrop-blur-md sm:px-4">
        <div className="flex items-center gap-2 sm:gap-3">
          <Logo compact className="sm:hidden" />
          <Logo className="hidden sm:flex" />
          <button
            type="button"
            onClick={handleCopyInvite}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/50 px-2.5 py-1 font-mono text-[11px] font-medium transition-colors hover:bg-secondary"
            title="Copy shareable invite link"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-500" />
                <span className="text-emerald-500">Copied</span>
              </>
            ) : (
              <>
                <span>{meeting.meeting_code}</span>
                <Copy className="h-3 w-3 text-muted-foreground" />
              </>
            )}
          </button>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <Badge variant="success" className="hidden whitespace-nowrap md:inline-flex">
            <ShieldCheck className="h-3 w-3" />
            AI-Only Privacy
          </Badge>
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/40 px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
            <Clock className="h-3 w-3" />
            {formatDuration(duration)}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="relative lg:hidden"
            onClick={() => setMobilePanelOpen((v) => !v)}
            aria-label="Toggle live translation panel"
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Live AI</span>
            {transcripts.length > 0 && (
              <span className="ml-0.5 rounded-full bg-primary px-1.5 py-0.2 text-[10px] font-bold text-primary-foreground">
                {transcripts.length}
              </span>
            )}
          </Button>
          <ThemeToggle />
        </div>
      </header>

      {/* Error Banner */}
      {(errorBanner || lkError) && (
        <div className="mx-3 mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-xs text-destructive sm:mx-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              {errorBanner?.message || lkError}
              {errorBanner?.originalAudioBlocked && (
                <strong className="ml-1">(Original audio blocked for privacy.)</strong>
              )}
            </span>
          </div>
          {errorBanner && (
            <button onClick={() => setErrorBanner(null)} className="hover:opacity-75">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Main Studio Area */}
      <main className="relative flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3 sm:gap-4 sm:p-4 lg:flex-row">
        {lkToken ? (
          <LiveKitRoom
            token={lkToken.token}
            serverUrl={lkToken.url}
            connect={true}
            audio={false} /* CRITICAL: NEVER publish original microphone audio through LiveKit */
            video={cameraEnabled}
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden sm:gap-4"
            onError={(err) =>
              setErrorBanner({
                code: "LIVEKIT_ERROR",
                message: `LiveKit connection issue: ${err.message}`,
                timestamp: Date.now(),
              })
            }
          >
            <MeetingVideoStage />
            <MeetingControlsBar
              micEnabled={micEnabled}
              cameraEnabled={cameraEnabled}
              speakerMuted={speakerMuted}
              onToggleMic={() => setMicEnabled((v) => !v)}
              onToggleCamera={() => setCameraEnabled((v) => !v)}
              onToggleSpeaker={() => setSpeakerMuted((v) => !v)}
              onLeave={handleLeave}
              onSwitchLanguage={handleSwitchLanguage}
            />
          </LiveKitRoom>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-3 sm:gap-4">
            <div className="flex flex-1 items-center justify-center rounded-2xl border border-border bg-secondary/40 p-6 text-center text-sm text-muted-foreground">
              {lkError
                ? "LiveKit video server is unreachable. AI translation panel remains active."
                : "Connecting to LiveKit HD video room..."}
            </div>
            <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-border bg-card p-3">
              <Button
                size="icon"
                variant={micEnabled ? "secondary" : "destructive"}
                className="h-11 w-11 rounded-full"
                onClick={() => setMicEnabled((v) => !v)}
              >
                {micEnabled ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
              </Button>
              <Button
                size="icon"
                variant={speakerMuted ? "destructive" : "secondary"}
                className="h-11 w-11 rounded-full"
                onClick={() => setSpeakerMuted((v) => !v)}
              >
                {speakerMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              </Button>
              <Button variant="destructive" className="h-11 rounded-full px-5" onClick={handleLeave}>
                <PhoneOff className="h-4 w-4" />
                Leave
              </Button>
            </div>
          </div>
        )}

        {/* Desktop sidebar */}
        <div className="hidden lg:flex lg:h-full">
          <LiveTranslationPanel />
        </div>

        {/* Mobile / Tablet slide-over drawer */}
        {mobilePanelOpen && (
          <div className="fixed inset-0 z-40 flex justify-end bg-black/55 backdrop-blur-sm lg:hidden">
            <div className="h-full w-full max-w-sm p-2.5 sm:p-3">
              <LiveTranslationPanel onClose={() => setMobilePanelOpen(false)} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
