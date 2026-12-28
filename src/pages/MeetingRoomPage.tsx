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
    <div className="relative flex-1 overflow-hidden rounded-2xl border border-border bg-secondary/40">
      {/* Remote participant / screen share */}
      {primaryRemote && primaryRemote.publication?.track ? (
        <VideoTrack
          trackRef={primaryRemote}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full min-h-[320px] flex-col items-center justify-center p-6 text-center text-muted-foreground">
          <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-secondary">
            <Camera className="h-7 w-7 opacity-60" />
          </div>
          <p className="text-sm font-medium text-foreground">Waiting for the other participant</p>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            Share the meeting link. Their video will appear here and you will hear only their
            AI-translated voice.
          </p>
        </div>
      )}

      {primaryRemote && (
        <div className="absolute bottom-4 left-4 rounded-lg bg-background/80 px-3 py-1.5 text-xs font-medium backdrop-blur">
          {primaryRemote.participant.name || primaryRemote.participant.identity}
          {primaryRemote.source === Track.Source.ScreenShare ? " (Screen)" : ""}
        </div>
      )}

      {/* Live Subtitles Overlay */}
      {captionsEnabled && latestCaption && (
        <div className="pointer-events-none absolute inset-x-4 bottom-28 z-10 flex justify-center sm:bottom-16">
          <div className="max-w-xl rounded-xl border border-white/10 bg-black/75 px-4 py-2 text-center text-white shadow-lg backdrop-blur-md">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-300">
              {latestCaption.speakerName}
            </p>
            <p className="mt-0.5 text-xs leading-snug sm:text-sm">{latestCaption.text}</p>
          </div>
        </div>
      )}

      {/* Local video PiP */}
      <div className="absolute bottom-3 right-3 h-24 w-32 overflow-hidden rounded-xl border border-border bg-card shadow-lg sm:bottom-4 sm:right-4 sm:h-32 sm:w-48 lg:h-36 lg:w-52">
        {localCamera && localCamera.publication?.track ? (
          <VideoTrack
            trackRef={localCamera}
            className="h-full w-full -scale-x-100 object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
            Camera Off
          </div>
        )}
        <div className="absolute bottom-1.5 left-2 rounded bg-background/80 px-2 py-0.5 text-[10px] font-medium backdrop-blur">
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
    <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-border bg-card px-3 py-2.5 shadow-sm sm:justify-between sm:gap-3 sm:px-4 sm:py-3">
      <div className="hidden items-center gap-2 text-xs md:flex">
        <Badge
          variant={
            connectionState === ConnectionState.Connected
              ? "success"
              : connectionState === ConnectionState.Reconnecting
              ? "warning"
              : "outline"
          }
          className="whitespace-nowrap"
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
          className="h-8 rounded-lg border border-input bg-background px-2 text-xs"
          aria-label="Translation direction"
        >
          <option value="tanglish->en">Tanglish → English</option>
          <option value="ta->en">Tamil → English</option>
          <option value="hi->en">Hindi → English</option>
          <option value="te->en">Telugu → English</option>
          <option value="ml->en">Malayalam → English</option>
          <option value="kn->en">Kannada → English</option>
          <option value="en->ta">English → Tamil</option>
          <option value="en->hi">English → Hindi</option>
          <option value="en->te">English → Telugu</option>
          <option value="en->ml">English → Malayalam</option>
          <option value="en->kn">English → Kannada</option>
        </select>
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5">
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
          title="Toggle screen sharing"
        >
          <MonitorUp className="h-4 w-4 sm:h-5 sm:w-5" />
        </Button>

        <Button
          size="icon"
          variant={speakerMuted ? "destructive" : "secondary"}
          className="h-10 w-10 rounded-full sm:h-11 sm:w-11"
          onClick={onToggleSpeaker}
          title={speakerMuted ? "Unmute translated audio" : "Mute translated audio"}
        >
          {speakerMuted ? <VolumeX className="h-4 w-4 sm:h-5 sm:w-5" /> : <Volume2 className="h-4 w-4 sm:h-5 sm:w-5" />}
        </Button>

        <Button
          size="icon"
          variant={captionsEnabled ? "default" : "secondary"}
          className="h-10 w-10 rounded-full sm:h-11 sm:w-11"
          onClick={() => setCaptionsEnabled(!captionsEnabled)}
          title={captionsEnabled ? "Hide live subtitles" : "Show live subtitles"}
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
              ? "Push-to-Talk ON (hold Spacebar to speak)"
              : "Enable Push-to-Talk (hold Spacebar to speak)"
          }
        >
          <Hand className="h-4 w-4 sm:h-5 sm:w-5" />
        </Button>

        <Button
          variant="destructive"
          className="h-10 rounded-full px-4 text-xs sm:h-11 sm:px-5 sm:text-sm"
          onClick={onLeave}
        >
          <PhoneOff className="h-4 w-4" />
          <span className="hidden xs:inline sm:inline">Leave</span>
        </Button>
      </div>

      <div className="flex w-full items-center justify-center gap-2 border-t border-border/60 pt-2 text-xs text-muted-foreground md:w-auto md:border-0 md:pt-0">
        <select
          value={`${inputLanguage}->${outputLanguage}`}
          onChange={(e) => {
            const [i, o] = e.target.value.split("->") as [SupportedLanguage, SupportedLanguage];
            onSwitchLanguage(i, o);
          }}
          className="h-7 rounded-lg border border-input bg-background px-2 text-[11px] md:hidden"
          aria-label="Translation direction mobile"
        >
          <option value="tanglish->en">Tanglish → English</option>
          <option value="ta->en">Tamil → English</option>
          <option value="hi->en">Hindi → English</option>
          <option value="te->en">Telugu → English</option>
          <option value="ml->en">Malayalam → English</option>
          <option value="kn->en">Kannada → English</option>
          <option value="en->ta">English → Tamil</option>
          <option value="en->hi">English → Hindi</option>
          <option value="en->te">English → Telugu</option>
          <option value="en->ml">English → Malayalam</option>
          <option value="en->kn">English → Kannada</option>
        </select>
        <span className="hidden sm:inline">
          Speaking <span className="font-semibold text-foreground">{languageLabel(inputLanguage)}</span>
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
  } = useMeetingStore();

  const [lkToken, setLkToken] = useState<LiveKitTokenResponse | null>(null);
  const [lkError, setLkError] = useState<string | null>(null);
  const [micEnabled, setMicEnabled] = useState(devices.microphoneEnabled);
  const [cameraEnabled, setCameraEnabled] = useState(devices.cameraEnabled);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  const [copied, setCopied] = useState(false);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  // Redirect back to pre-join if user refreshed without active participant session
  useEffect(() => {
    if (!meeting || !participant) {
      navigate(`/join/${meetingCode}`, { replace: true });
    }
  }, [meeting, participant, meetingCode, navigate]);

  // Request LiveKit room token (server enforces video/screenshare ONLY — no mic publish grant)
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

  // Meeting timer
  useEffect(() => {
    const id = window.setInterval(() => setDuration((d) => d + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  // STRICT AI-only audio translation pipeline (NEVER publishes raw mic to LiveKit)
  const { updateLanguages, flushUtterance } = useTranslationAudio({
    meetingId: meeting?.id,
    participantId: participant?.participant_id,
    microphoneEnabled: micEnabled,
    microphoneDeviceId: devices.microphoneId,
    speakerDeviceId: devices.speakerId,
    speakerMuted,
  });

  // Push-to-Talk: hold Spacebar to speak, release to flush utterance immediately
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
    <div className="flex h-screen flex-col bg-background text-foreground">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card/80 px-4 backdrop-blur">
        <div className="flex items-center gap-3">
          <Logo />
          <Badge variant="outline" className="hidden font-mono sm:inline-flex">
            {meeting.meeting_code}
          </Badge>
          <Button variant="ghost" size="sm" onClick={handleCopyInvite}>
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Link
              </>
            )}
          </Button>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <Badge variant="success" className="hidden whitespace-nowrap md:inline-flex">
            <ShieldCheck className="h-3 w-3" />
            AI-Only Voice Privacy Active
          </Badge>
          <span className="flex items-center gap-1 font-mono text-[11px] text-muted-foreground sm:text-xs">
            <Clock className="h-3.5 w-3.5" />
            {formatDuration(duration)}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="lg:hidden"
            onClick={() => setMobilePanelOpen((v) => !v)}
            aria-label="Toggle live translation panel"
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Live AI</span>
          </Button>
          <ThemeToggle />
        </div>
      </header>

      {/* Error Banner */}
      {(errorBanner || lkError) && (
        <div className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2 text-xs text-destructive">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              {errorBanner?.message || lkError}
              {errorBanner?.originalAudioBlocked && (
                <strong className="ml-1">(Original audio was blocked for privacy.)</strong>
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

      {/* Main Content */}
      <main className="relative flex flex-1 flex-col gap-3 overflow-hidden p-3 sm:gap-4 sm:p-4 lg:flex-row">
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
                ? "LiveKit video server is unreachable. Start LiveKit (`docker compose up -d livekit`) to enable video. AI translation panel remains active."
                : "Connecting to LiveKit video room..."}
            </div>
            <div className="flex items-center justify-center gap-3 rounded-2xl border border-border bg-card p-3">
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
          <div className="fixed inset-0 z-40 flex justify-end bg-background/60 backdrop-blur-sm lg:hidden">
            <div className="h-full w-full max-w-sm p-2 sm:p-3">
              <LiveTranslationPanel onClose={() => setMobilePanelOpen(false)} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
