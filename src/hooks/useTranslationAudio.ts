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
 * 5. Plays ONLY AI-generated translated WAV audio bytes via an unlocked Web Audio API
 *    AudioContext (with HTMLAudio fallback) so mobile Chrome / Safari play reliably.
 * 6. Shows an explicit "Tap to enable AI voice" prompt if browser autoplay blocks playback
 *    and immediately replays queued translated clips on unlock.
 * 7. Deduplicates clips by `${fromParticipantId}:${utteranceId}:${byteLength}` so a sender
 *    reconnecting never causes future clips to be silently dropped.
 * 8. NEVER plays original audio as a fallback if translation or TTS fails.
 */
import { useCallback, useEffect, useRef } from "react";
import { useMeetingStore } from "@/stores/meetingStore";
import { buildWebSocketUrl } from "@/utils/meeting";
import type { PipelineLatency, SupportedLanguage } from "@/types/meeting";

interface PendingAudioMeta {
  utterance_id: number;
  from_participant_id?: string;
  from_display_name: string;
  translated_text: string;
  source_language: string;
  target_language: string;
  tts_provider: string;
  mime_type: string;
  byte_length?: number;
  latency?: PipelineLatency;
}

interface QueuedPlayback {
  dedupeKey: string;
  arrayBuffer: ArrayBuffer;
  mimeType: string;
}

const TARGET_SAMPLE_RATE = 16000;
const BATCH_SAMPLES = 4000; // 250ms @ 16kHz mono
const SILENCE_RMS_THRESHOLD = 0.02;
const SILENCE_HANGOVER_MS = 950;
const MAX_WS_BUFFERED_BYTES = 262_144; // 256 KB backpressure guard
const HEARTBEAT_INTERVAL_MS = 12_000;

function downsampleToInt16AndRms(
  float32: Float32Array,
  inputSampleRate: number
): { samples: Int16Array; rms: number } {
  const ratio = inputSampleRate / TARGET_SAMPLE_RATE;
  const newLength =
    inputSampleRate === TARGET_SAMPLE_RATE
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
  const setAudioBlocked = useMeetingStore((s) => s.setAudioBlocked);
  const setAudioNotice = useMeetingStore((s) => s.setAudioNotice);
  const playbackRate = useMeetingStore((s) => s.playbackRate);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const captureAudioCtxRef = useRef<AudioContext | null>(null);
  const playbackAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const pendingMetaRef = useRef<PendingAudioMeta | null>(null);
  const playbackQueueRef = useRef<QueuedPlayback[]>([]);
  const playedKeysRef = useRef<Set<string>>(new Set());
  const isPlayingRef = useRef(false);
  const micEnabledRef = useRef(microphoneEnabled);
  const speakerMutedRef = useRef(speakerMuted);
  const speakerDeviceIdRef = useRef(speakerDeviceId);
  const playbackRateRef = useRef(playbackRate);
  const currentAudioElRef = useRef<HTMLAudioElement | null>(null);
  const currentSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const unmountedRef = useRef(false);
  const noticeTimerRef = useRef<number | null>(null);

  // Batching & silence gate state
  const pcmBatchRef = useRef<Int16Array>(new Int16Array(0));
  const lastVoiceTsRef = useRef<number>(0);

  micEnabledRef.current = microphoneEnabled;
  speakerMutedRef.current = speakerMuted;
  speakerDeviceIdRef.current = speakerDeviceId;
  playbackRateRef.current = playbackRate;

  const ensurePlaybackContext = useCallback(() => {
    if (!playbackAudioCtxRef.current || playbackAudioCtxRef.current.state === "closed") {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      playbackAudioCtxRef.current = new AudioCtx();
    }
    return playbackAudioCtxRef.current;
  }, []);

  const showTransientNotice = useCallback(
    (msg: string, durationMs = 5000) => {
      setAudioNotice(msg);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = window.setTimeout(() => setAudioNotice(null), durationMs);
    },
    [setAudioNotice]
  );

  const flushPcmBatch = useCallback(() => {
    const ws = wsRef.current;
    const batch = pcmBatchRef.current;
    pcmBatchRef.current = new Int16Array(0);
    if (!batch.length || !ws || ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > MAX_WS_BUFFERED_BYTES) return;
    ws.send(batch.buffer);
  }, []);

  const playNextInQueue = useCallback(async () => {
    if (isPlayingRef.current || playbackQueueRef.current.length === 0) return;

    const item = playbackQueueRef.current.shift();
    if (!item) return;

    if (playedKeysRef.current.has(item.dedupeKey)) {
      playNextInQueue();
      return;
    }

    if (speakerMutedRef.current) {
      playedKeysRef.current.add(item.dedupeKey);
      playNextInQueue();
      return;
    }

    let done = false;
    let safetyTimer: number | null = null;
    const finishPlayback = () => {
      if (done) return;
      done = true;
      if (safetyTimer) window.clearTimeout(safetyTimer);
      isPlayingRef.current = false;
      setIsPlayingTranslatedAudio(false);
      playNextInQueue();
    };

    // Attempt Web Audio API playback first (most reliable on Android Chrome & iOS Safari)
    const canUseWebAudio = !speakerDeviceIdRef.current; // Use HTMLAudio when explicit setSinkId speaker selected
    if (canUseWebAudio) {
      try {
        const ctx = ensurePlaybackContext();
        if (ctx.state === "suspended") {
          try {
            await ctx.resume();
          } catch {
            playbackQueueRef.current.unshift(item);
            setAudioBlocked(true);
            return;
          }
        }
        if (ctx.state !== "running") {
          playbackQueueRef.current.unshift(item);
          setAudioBlocked(true);
          return;
        }

        const copy = item.arrayBuffer.slice(0);
        const audioBuffer = await ctx.decodeAudioData(copy);

        playedKeysRef.current.add(item.dedupeKey);
        if (playedKeysRef.current.size > 500) playedKeysRef.current.clear();

        isPlayingRef.current = true;
        setAudioBlocked(false);
        setIsPlayingTranslatedAudio(true);

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.playbackRate.value = playbackRateRef.current;
        source.connect(ctx.destination);
        currentSourceRef.current = source;

        // Hard safety timer so isPlayingRef can NEVER get stuck true on mobile browser quirks
        const expectedMs = Math.max(
          1500,
          Math.ceil((audioBuffer.duration / Math.max(0.5, playbackRateRef.current)) * 1000) + 1200
        );
        safetyTimer = window.setTimeout(() => {
          if (currentSourceRef.current === source) currentSourceRef.current = null;
          finishPlayback();
        }, expectedMs);

        source.onended = () => {
          if (currentSourceRef.current === source) currentSourceRef.current = null;
          finishPlayback();
        };

        source.start(0);
        console.debug("[VoiceBridge Audio] Playing via WebAudio:", item.arrayBuffer.byteLength, "bytes");
        return;
      } catch (err) {
        console.debug("Web Audio decode/play fallback to HTMLAudio:", err);
      }
    }

    // Fallback: HTMLAudioElement (supports setSinkId on desktop Chrome)
    const blob = new Blob([item.arrayBuffer], { type: item.mimeType || "audio/wav" });
    const objectUrl = URL.createObjectURL(blob);
    const audio = new Audio(objectUrl);
    audio.volume = 1.0;
    audio.muted = false;
    audio.setAttribute("playsinline", "true");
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
      if (currentAudioElRef.current === audio) currentAudioElRef.current = null;
      finishPlayback();
    };

    audio.onended = cleanup;
    audio.onerror = cleanup;

    try {
      await audio.play();
      playedKeysRef.current.add(item.dedupeKey);
      if (playedKeysRef.current.size > 500) playedKeysRef.current.clear();
      isPlayingRef.current = true;
      setAudioBlocked(false);
      setIsPlayingTranslatedAudio(true);
      safetyTimer = window.setTimeout(cleanup, 20000);
      console.debug("[VoiceBridge Audio] Playing via HTMLAudio:", item.arrayBuffer.byteLength, "bytes");
    } catch (err) {
      URL.revokeObjectURL(objectUrl);
      if (currentAudioElRef.current === audio) currentAudioElRef.current = null;
      const isAutoplayBlock = err instanceof Error && err.name === "NotAllowedError";
      if (isAutoplayBlock) {
        playbackQueueRef.current.unshift(item);
        setAudioBlocked(true);
      } else {
        console.warn("Translated audio playback failed:", err);
        finishPlayback();
      }
    }
  }, [ensurePlaybackContext, setAudioBlocked, setIsPlayingTranslatedAudio]);

  // Unlock playback audio context on explicit user gesture & drain waiting queue
  const unlockAudio = useCallback(async () => {
    try {
      const ctx = ensurePlaybackContext();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      // Play a 1-sample silent tick to firmly unlock iOS/Android Safari audio pipeline
      const buffer = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.start(0);

      if (ctx.state === "running") {
        setAudioBlocked(false);
        playNextInQueue();
      }
    } catch (err) {
      console.debug("Audio unlock error:", err);
    }
  }, [ensurePlaybackContext, setAudioBlocked, playNextInQueue]);

  // Auto-unlock audio on the user's first tap/click/keypress inside the meeting
  useEffect(() => {
    const onGesture = () => {
      if (playbackAudioCtxRef.current?.state === "running" && !useMeetingStore.getState().audioBlocked) {
        return;
      }
      unlockAudio();
    };
    window.addEventListener("pointerdown", onGesture, { passive: true });
    window.addEventListener("keydown", onGesture, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
    };
  }, [unlockAudio]);

  const stopMicCapture = useCallback(() => {
    flushPcmBatch();
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (captureAudioCtxRef.current) {
      captureAudioCtxRef.current.close().catch(() => undefined);
      captureAudioCtxRef.current = null;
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
        },
        video: false,
      });

      if (unmountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      let ctx: AudioContext;
      try {
        ctx = new AudioContext({ sampleRate: 16000 });
      } catch {
        ctx = new AudioContext();
      }
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => undefined);
      }
      captureAudioCtxRef.current = ctx;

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
        const { samples, rms } = downsampleToInt16AndRms(inputData, ctx.sampleRate);
        const now = performance.now();

        if (rms >= SILENCE_RMS_THRESHOLD) {
          lastVoiceTsRef.current = now;
        }
        if (now - lastVoiceTsRef.current > SILENCE_HANGOVER_MS) {
          return;
        }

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
        if (!meta || event.data.byteLength <= 44) return;

        const dedupeKey = `${meta.from_participant_id ?? meta.from_display_name}:${meta.utterance_id}:${event.data.byteLength}`;
        playbackQueueRef.current.push({
          dedupeKey,
          arrayBuffer: event.data,
          mimeType: meta.mime_type || "audio/wav",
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
            if (msg.recipients === 0) {
              showTransientNotice(
                "Translated! Waiting for the other participant (make sure they selected the opposite language direction)."
              );
            }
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
    showTransientNotice,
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
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (currentSourceRef.current) {
        try {
          currentSourceRef.current.stop();
        } catch {
          // ignore
        }
        currentSourceRef.current = null;
      }
      if (currentAudioElRef.current) {
        currentAudioElRef.current.pause();
        currentAudioElRef.current = null;
      }
      if (playbackAudioCtxRef.current) {
        playbackAudioCtxRef.current.close().catch(() => undefined);
        playbackAudioCtxRef.current = null;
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

  // Plays a short soft chime so user can verify phone/laptop speaker output in 1 tap
  const playTestChime = useCallback(async () => {
    try {
      const ctx = ensurePlaybackContext();
      if (ctx.state === "suspended") await ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
      osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.14); // E5
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
      setAudioBlocked(false);
      showTransientNotice("Speaker test chime played! AI voice audio is unlocked.", 3000);
    } catch {
      setAudioBlocked(true);
    }
  }, [ensurePlaybackContext, setAudioBlocked, showTransientNotice]);

  return { updateLanguages, flushUtterance, unlockAudio, playTestChime };
}
