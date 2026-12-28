/**
 * useTranslationAudio
 *
 * CRITICAL AUDIO PRIVACY ARCHITECTURE:
 * 1. Captures the user's microphone locally via getUserMedia().
 * 2. NEVER attaches or publishes the original microphone track to LiveKit.
 * 3. Streams downsampled 16kHz PCM16 chunks strictly to our backend WebSocket
 *    `/ws/translation/{meetingId}/{participantId}`.
 * 4. Receives ONLY AI-generated translated WAV audio bytes intended for this participant.
 * 5. Gates microphone capture while playing translated TTS audio to prevent echo/feedback loops.
 * 6. Deduplicates utterance IDs and plays translated audio clips sequentially via a queue.
 * 7. NEVER plays original audio as a fallback if translation or TTS fails.
 */
import { useCallback, useEffect, useRef } from "react";
import { useMeetingStore } from "@/stores/meetingStore";
import { buildWebSocketUrl } from "@/utils/meeting";
import type { PipelineLatency, SupportedLanguage } from "@/types/meeting";

interface PendingAudioMeta {
  utterance_id: number;
  from_display_name: string;
  translated_text: string;
  source_language: string;
  target_language: string;
  tts_provider: string;
  mime_type: string;
  latency?: PipelineLatency;
}

interface QueuedPlayback {
  utteranceId: number;
  blob: Blob;
}

function downsampleToInt16(
  float32: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): ArrayBuffer {
  if (inputSampleRate === targetSampleRate) {
    const out = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) {
      const s = Math.max(-1, Math.min(1, float32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out.buffer;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const newLength = Math.round(float32.length / ratio);
  const out = new Int16Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const offset = Math.min(Math.floor(i * ratio), float32.length - 1);
    const s = Math.max(-1, Math.min(1, float32[offset]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out.buffer;
}

export function useTranslationAudio(params: {
  meetingId: string | undefined;
  participantId: string | undefined;
  microphoneEnabled: boolean;
  microphoneDeviceId: string;
  speakerDeviceId: string;
  speakerMuted: boolean;
}) {
  const {
    meetingId,
    participantId,
    microphoneEnabled,
    microphoneDeviceId,
    speakerDeviceId,
    speakerMuted,
  } = params;

  const {
    setWsConnected,
    setProcessingStage,
    setIsPlayingTranslatedAudio,
    setLatestLatency,
    addTranscript,
    setErrorBanner,
    playbackRate,
  } = useMeetingStore();

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const pendingMetaRef = useRef<PendingAudioMeta | null>(null);
  const playbackQueueRef = useRef<QueuedPlayback[]>([]);
  const playedIdsRef = useRef<Set<number>>(new Set());
  const isPlayingRef = useRef(false);
  const micEnabledRef = useRef(microphoneEnabled);
  const speakerMutedRef = useRef(speakerMuted);
  const speakerDeviceIdRef = useRef(speakerDeviceId);
  const playbackRateRef = useRef(playbackRate);
  const currentAudioElRef = useRef<HTMLAudioElement | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);

  micEnabledRef.current = microphoneEnabled;
  speakerMutedRef.current = speakerMuted;
  speakerDeviceIdRef.current = speakerDeviceId;
  playbackRateRef.current = playbackRate;

  const playNextInQueue = useCallback(async () => {
    if (isPlayingRef.current || playbackQueueRef.current.length === 0) return;

    const item = playbackQueueRef.current.shift();
    if (!item) return;

    if (playedIdsRef.current.has(item.utteranceId)) {
      playNextInQueue();
      return;
    }
    playedIdsRef.current.add(item.utteranceId);

    if (speakerMutedRef.current) {
      playNextInQueue();
      return;
    }

    isPlayingRef.current = true;
    setIsPlayingTranslatedAudio(true);

    const objectUrl = URL.createObjectURL(item.blob);
    const audio = new Audio(objectUrl);
    audio.playbackRate = playbackRateRef.current;
    currentAudioElRef.current = audio;

    // Route output to chosen speaker device if browser supports setSinkId
    const sinkCapable = audio as HTMLAudioElement & {
      setSinkId?: (id: string) => Promise<void>;
    };
    if (speakerDeviceIdRef.current && typeof sinkCapable.setSinkId === "function") {
      try {
        await sinkCapable.setSinkId(speakerDeviceIdRef.current);
      } catch {
        // Fallback to default output device silently
      }
    }

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
      if (currentAudioElRef.current === audio) {
        currentAudioElRef.current = null;
      }
      isPlayingRef.current = false;
      setIsPlayingTranslatedAudio(false);
      playNextInQueue();
    };

    audio.onended = cleanup;
    audio.onerror = cleanup;

    try {
      await audio.play();
    } catch {
      cleanup();
    }
  }, [setIsPlayingTranslatedAudio]);

  const stopMicCapture = useCallback(() => {
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const startMicCapture = useCallback(async () => {
    stopMicCapture();
    if (!microphoneEnabled) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: microphoneDeviceId ? { exact: microphoneDeviceId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });

      if (unmountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (event) => {
        if (!micEnabledRef.current) return;
        // Echo/feedback guard: do NOT capture microphone while playing translated TTS audio
        if (isPlayingRef.current) return;
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;

        const inputData = event.inputBuffer.getChannelData(0);
        const pcm16 = downsampleToInt16(inputData, ctx.sampleRate, 16000);
        ws.send(pcm16);
      };

      // Route through a silent gain node so script processor runs without local playback
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);
    } catch (err) {
      const message =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Microphone permission denied. Please allow microphone access in your browser."
          : "Unable to access microphone device. Check that a microphone is connected.";
      setErrorBanner({
        code: "MIC_PERMISSION_ERROR",
        message,
        timestamp: Date.now(),
      });
    }
  }, [microphoneEnabled, microphoneDeviceId, stopMicCapture, setErrorBanner]);

  const connectWebSocket = useCallback(() => {
    if (!meetingId || !participantId || unmountedRef.current) return;

    const url = buildWebSocketUrl(meetingId, participantId);
    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
    };

    ws.onclose = () => {
      setWsConnected(false);
      setProcessingStage("idle");
      if (!unmountedRef.current) {
        reconnectTimerRef.current = window.setTimeout(connectWebSocket, 2500);
      }
    };

    ws.onerror = () => {
      setWsConnected(false);
      setErrorBanner({
        code: "WS_CONNECTION_ERROR",
        message: "Lost connection to the AI translation service. Reconnecting...",
        originalAudioBlocked: true,
        timestamp: Date.now(),
      });
    };

    ws.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        const meta = pendingMetaRef.current;
        pendingMetaRef.current = null;
        if (!meta) return;

        const blob = new Blob([event.data], { type: meta.mime_type || "audio/wav" });
        playbackQueueRef.current.push({
          utteranceId: meta.utterance_id,
          blob,
        });
        playNextInQueue();
        return;
      }

      if (typeof event.data !== "string") return;
      try {
        const msg = JSON.parse(event.data);
        switch (msg.type) {
          case "processing_status":
            setProcessingStage(msg.stage ?? "idle");
            break;

          case "source_transcript":
            if (msg.latency) setLatestLatency(msg.latency);
            addTranscript({
              id: `local-${msg.utterance_id}-${Date.now()}`,
              kind: "local_original",
              speakerName: "You (Original)",
              text: msg.text,
              sourceLanguage: msg.source_language,
              targetLanguage: msg.target_language,
              timestamp: Date.now(),
              latency: msg.latency,
            });
            break;

          case "translated_audio_meta":
            pendingMetaRef.current = msg as PendingAudioMeta;
            if (msg.latency) setLatestLatency(msg.latency);
            addTranscript({
              id: `remote-${msg.utterance_id}-${Date.now()}`,
              kind: "remote_translated",
              speakerName: `${msg.from_display_name} (Translated)`,
              text: msg.translated_text,
              sourceLanguage: msg.source_language,
              targetLanguage: msg.target_language,
              timestamp: Date.now(),
              latency: msg.latency,
              ttsProvider: msg.tts_provider,
            });
            break;

          case "translation_delivered":
            if (msg.latency) setLatestLatency(msg.latency);
            break;

          case "error":
            setErrorBanner({
              code: msg.code ?? "TRANSLATION_ERROR",
              stage: msg.stage,
              message: msg.message ?? "Translation error occurred.",
              originalAudioBlocked: Boolean(msg.original_audio_blocked),
              timestamp: Date.now(),
            });
            break;

          default:
            break;
        }
      } catch {
        // Ignore malformed server message
      }
    };
  }, [
    meetingId,
    participantId,
    playNextInQueue,
    setWsConnected,
    setProcessingStage,
    setLatestLatency,
    addTranscript,
    setErrorBanner,
  ]);

  const updateLanguages = useCallback(
    (inputLanguage: SupportedLanguage, outputLanguage: SupportedLanguage) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "update_languages",
            input_language: inputLanguage,
            output_language: outputLanguage,
          })
        );
      }
    },
    []
  );

  const flushUtterance = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "flush" }));
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    connectWebSocket();
    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (currentAudioElRef.current) {
        currentAudioElRef.current.pause();
        currentAudioElRef.current = null;
      }
      stopMicCapture();
    };
  }, [connectWebSocket, stopMicCapture]);

  useEffect(() => {
    if (microphoneEnabled) {
      startMicCapture();
    } else {
      flushUtterance();
      stopMicCapture();
    }
  }, [microphoneEnabled, microphoneDeviceId, startMicCapture, stopMicCapture, flushUtterance]);

  return { updateLanguages, flushUtterance };
}
