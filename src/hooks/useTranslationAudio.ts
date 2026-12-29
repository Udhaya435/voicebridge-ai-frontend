/**
 * useTranslationAudio
 *
 * CRITICAL AUDIO PRIVACY ARCHITECTURE:
 * 1. Captures the user's microphone locally via getUserMedia().
 * 2. NEVER attaches or publishes the original microphone track to LiveKit.
 * 3. Batches downsampled 16kHz PCM16 audio into ~250ms chunks with client-side
 *    silence gating (0 bytes/sec sent during silence) to protect CPU and bandwidth.
 * 4. Sends chunks strictly to `/ws/translation/{meetingId}/{participantId}` with
 *    backpressure guard (`ws.bufferedAmount`) and heartbeat RTT monitoring.
 * 5. Gates microphone capture while playing translated TTS audio to prevent feedback.
 * 6. Deduplicates utterance IDs and plays translated WAV audio sequentially via a queue.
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

const TARGET_SAMPLE_RATE = 16000;
const BATCH_SAMPLES = 4000; // 250ms @ 16kHz mono
const SILENCE_RMS_THRESHOLD = 0.008;
const SILENCE_HANGOVER_MS = 850;
const MAX_WS_BUFFERED_BYTES = 262_144; // 256 KB backpressure guard
const HEARTBEAT_INTERVAL_MS = 12_000;

function downsampleToInt16AndRms(
  float32: Float32Array,
  inputSampleRate: number
): { samples: Int16Array; rms: number } {
  const ratio = inputSampleRate / TARGET_SAMPLE_RATE;
  const newLength = inputSampleRate === TARGET_SAMPLE_RATE
    ? float32.length
    : Math.max(1, Math.round(float32.length / ratio));

  const out = new Int16Array(newLength);
  let sumSq = 0;

  if (inputSampleRate === TARGET_SAMPLE_RATE) {
    for (let i = 0; i < newLength; i++) {
      const s = Math.max(-1, Math.min(1, float32[i]));
      sumSq += s * s;
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
  } else {
    for (let i = 0; i < newLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(float32.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let acc = 0;
      for (let j = start; j < end; j++) acc += float32[j];
      const s = Math.max(-1, Math.min(1, acc / (end - start)));
      sumSq += s * s;
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
  }

  return { samples: out, rms: Math.sqrt(sumSq / newLength) };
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

  const setWsConnected = useMeetingStore((s) => s.setWsConnected);
  const setProcessingStage = useMeetingStore((s) => s.setProcessingStage);
  const setIsPlayingTranslatedAudio = useMeetingStore((s) => s.setIsPlayingTranslatedAudio);
  const setLatestLatency = useMeetingStore((s) => s.setLatestLatency);
  const addTranscript = useMeetingStore((s) => s.addTranscript);
  const setErrorBanner = useMeetingStore((s) => s.setErrorBanner);
  const setWsRttMs = useMeetingStore((s) => s.setWsRttMs);
  const playbackRate = useMeetingStore((s) => s.playbackRate);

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
  const heartbeatTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const unmountedRef = useRef(false);

  // Batching & silence gate state
  const pcmBatchRef = useRef<Int16Array>(new Int16Array(0));
  const lastVoiceTsRef = useRef<number>(0);

  micEnabledRef.current = microphoneEnabled;
  speakerMutedRef.current = speakerMuted;
  speakerDeviceIdRef.current = speakerDeviceId;
  playbackRateRef.current = playbackRate;

  const flushPcmBatch = useCallback(() => {
    const ws = wsRef.current;
    const batch = pcmBatchRef.current;
    pcmBatchRef.current = new Int16Array(0);
    if (!batch.length || !ws || ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > MAX_WS_BUFFERED_BYTES) return; // Backpressure guard
    ws.send(batch.buffer);
  }, []);

  const playNextInQueue = useCallback(async () => {
    if (isPlayingRef.current || playbackQueueRef.current.length === 0) return;

    const item = playbackQueueRef.current.shift();
    if (!item) return;

    if (playedIdsRef.current.has(item.utteranceId)) {
      playNextInQueue();
      return;
    }
    playedIdsRef.current.add(item.utteranceId);
    if (playedIdsRef.current.size > 500) {
      playedIdsRef.current.clear();
    }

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
    flushPcmBatch();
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
  }, [flushPcmBatch]);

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
          sampleRate: 16000,
        },
        video: false,
      });

      if (unmountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      // Prefer 16kHz AudioContext directly so downsampling overhead drops to near-zero
      const ctx = new AudioContext({ sampleRate: 16000 });
      audioCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      // Larger buffer (4096 @ 16kHz = 256ms) cuts main-thread callback rate from 11.6Hz to 3.9Hz
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (event) => {
        if (!micEnabledRef.current) return;
        // Echo/feedback guard: do NOT capture microphone while playing translated TTS audio
        if (isPlayingRef.current) return;
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;

        const inputData = event.inputBuffer.getChannelData(0);
        const { samples, rms } = downsampleToInt16AndRms(inputData, ctx.sampleRate);
        const now = performance.now();

        if (rms >= SILENCE_RMS_THRESHOLD) {
          lastVoiceTsRef.current = now;
        }
        // Client-side silence gate: do not transmit endless silence frames
        if (now - lastVoiceTsRef.current > SILENCE_HANGOVER_MS) {
          return;
        }

        // Append into ~250ms batch
        const prev = pcmBatchRef.current;
        const merged = new Int16Array(prev.length + samples.length);
        merged.set(prev, 0);
        merged.set(samples, prev.length);
        pcmBatchRef.current = merged;

        if (pcmBatchRef.current.length >= BATCH_SAMPLES) {
          flushPcmBatch();
        }
      };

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
  }, [microphoneEnabled, microphoneDeviceId, stopMicCapture, flushPcmBatch, setErrorBanner]);

  const connectWebSocket = useCallback(() => {
    if (!meetingId || !participantId || unmountedRef.current) return;

    const url = buildWebSocketUrl(meetingId, participantId);
    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;

    ws.onopen = () => {
      reconnectAttemptRef.current = 0;
      setWsConnected(true);
      if (heartbeatTimerRef.current) window.clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping", client_ts: Date.now() }));
        }
      }, HEARTBEAT_INTERVAL_MS);
    };

    ws.onclose = () => {
      setWsConnected(false);
      setWsRttMs(null);
      setProcessingStage("idle");
      if (heartbeatTimerRef.current) {
        window.clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = null;
      }
      if (!unmountedRef.current) {
        const delay = Math.min(10000, 1500 * Math.pow(1.6, reconnectAttemptRef.current));
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connectWebSocket, delay);
      }
    };

    ws.onerror = () => {
      setWsConnected(false);
      setErrorBanner({
        code: "WS_CONNECTION_ERROR",
        message: "Translation connection interrupted. Reconnecting...",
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
          case "pong":
            if (typeof msg.client_ts === "number") {
              setWsRttMs(Math.max(0, Math.round(Date.now() - msg.client_ts)));
            }
            break;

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
    setWsRttMs,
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
    flushPcmBatch();
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "flush" }));
    }
  }, [flushPcmBatch]);

  useEffect(() => {
    unmountedRef.current = false;
    connectWebSocket();
    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (heartbeatTimerRef.current) window.clearInterval(heartbeatTimerRef.current);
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
