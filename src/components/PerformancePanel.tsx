import { Activity, Gauge, Wifi, X } from "lucide-react";
import { useMeetingStore } from "@/stores/meetingStore";

export function PerformancePanel() {
  const perfPanelOpen = useMeetingStore((s) => s.perfPanelOpen);
  const setPerfPanelOpen = useMeetingStore((s) => s.setPerfPanelOpen);
  const videoStats = useMeetingStore((s) => s.videoStats);
  const latestLatency = useMeetingStore((s) => s.latestLatency);
  const wsRttMs = useMeetingStore((s) => s.wsRttMs);

  if (!perfPanelOpen) return null;

  const tierLabel =
    videoStats?.qualityTier === "high"
      ? "720p · 30fps (Good)"
      : videoStats?.qualityTier === "medium"
      ? "480p · 24fps (Average)"
      : videoStats?.qualityTier === "low"
      ? "360p · 18fps (Poor)"
      : "Measuring...";

  return (
    <div className="fixed bottom-20 left-3 z-30 w-72 rounded-2xl border border-border bg-card/95 p-3.5 text-xs shadow-2xl backdrop-blur-md sm:left-4">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold">
          <Gauge className="h-3.5 w-3.5 text-primary" />
          Live Performance Monitor
        </span>
        <button
          type="button"
          onClick={() => setPerfPanelOpen(false)}
          className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
          aria-label="Close performance monitor"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Video WebRTC Metrics */}
      <div className="space-y-1.5 rounded-xl border border-border/70 bg-secondary/40 p-2.5">
        <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          <Wifi className="h-3 w-3 text-accent" />
          Video (Live WebRTC Stats)
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px]">
          <span className="text-muted-foreground">Resolution</span>
          <span className="text-right font-semibold">{videoStats?.resolution ?? "—"}</span>
          <span className="text-muted-foreground">Actual FPS</span>
          <span className="text-right font-semibold">{videoStats ? `${videoStats.fps} fps` : "—"}</span>
          <span className="text-muted-foreground">In Bitrate</span>
          <span className="text-right font-semibold">
            {videoStats ? `${videoStats.incomingBitrateKbps} kbps` : "—"}
          </span>
          <span className="text-muted-foreground">Out Bitrate</span>
          <span className="text-right font-semibold">
            {videoStats ? `${videoStats.outgoingBitrateKbps} kbps` : "—"}
          </span>
          <span className="text-muted-foreground">Packet Loss</span>
          <span
            className={`text-right font-semibold ${
              (videoStats?.packetLossPct ?? 0) > 4 ? "text-destructive" : "text-emerald-500"
            }`}
          >
            {videoStats ? `${videoStats.packetLossPct}%` : "—"}
          </span>
          <span className="text-muted-foreground">Jitter / RTT</span>
          <span className="text-right font-semibold">
            {videoStats ? `${videoStats.jitterMs}ms / ${videoStats.rttMs}ms` : "—"}
          </span>
          <span className="text-muted-foreground">Adaptive Tier</span>
          <span className="text-right font-semibold text-primary">{tierLabel}</span>
          <span className="text-muted-foreground">Quality</span>
          <span className="text-right font-semibold capitalize">
            {videoStats?.connectionQuality ?? "—"}
          </span>
        </div>
      </div>

      {/* Audio Translation Pipeline Metrics */}
      <div className="mt-2.5 space-y-1.5 rounded-xl border border-border/70 bg-secondary/40 p-2.5">
        <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          <Activity className="h-3 w-3 text-primary" />
          Audio Translation (Actual)
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px]">
          <span className="text-muted-foreground">WS Ping RTT</span>
          <span className="text-right font-semibold">
            {wsRttMs !== null ? `${wsRttMs} ms` : "—"}
          </span>
          <span className="text-muted-foreground">Capture</span>
          <span className="text-right font-semibold">
            {latestLatency?.capture_ms ? `${Math.round(latestLatency.capture_ms)} ms` : "—"}
          </span>
          <span className="text-muted-foreground">STT (Groq)</span>
          <span className="text-right font-semibold">
            {latestLatency ? `${Math.round(latestLatency.stt_ms)} ms` : "—"}
          </span>
          <span className="text-muted-foreground">Translate</span>
          <span className="text-right font-semibold">
            {latestLatency ? `${Math.round(latestLatency.translation_ms)} ms` : "—"}
          </span>
          <span className="text-muted-foreground">TTS Voice</span>
          <span className="text-right font-semibold">
            {latestLatency ? `${Math.round(latestLatency.tts_ms)} ms` : "—"}
          </span>
          <span className="text-muted-foreground">Total E2E</span>
          <span className="text-right font-bold text-primary">
            {latestLatency ? `${(latestLatency.total_ms / 1000).toFixed(2)} s` : "—"}
          </span>
        </div>
      </div>
    </div>
  );
}
