import { useEffect, useRef } from "react";
import { Activity, ShieldCheck, Volume2, Radio, Sparkles, ArrowRight, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useMeetingStore } from "@/stores/meetingStore";
import { languageLabel } from "@/utils/meeting";
import type { ProcessingStage } from "@/types/meeting";

function stageLabel(stage: ProcessingStage): string {
  switch (stage) {
    case "stt":
      return "Transcribing speech...";
    case "translating":
      return "Translating with Gemini...";
    case "synthesizing":
      return "Generating AI voice...";
    case "listening":
      return "Listening...";
    default:
      return "Ready";
  }
}

export function LiveTranslationPanel({ onClose }: { onClose?: () => void }) {
  const {
    transcripts,
    processingStage,
    isPlayingTranslatedAudio,
    latestLatency,
    inputLanguage,
    outputLanguage,
    wsConnected,
  } = useMeetingStore();

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcripts.length]);

  return (
    <aside className="flex h-full w-full flex-col rounded-xl border border-border bg-card shadow-sm lg:w-96 lg:shrink-0">
      {/* Header */}
      <div className="border-b border-border p-3.5 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">Live Translation</h2>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={wsConnected ? "success" : "warning"} className="whitespace-nowrap">
              <Radio className="h-3 w-3" />
              {wsConnected ? "AI Connected" : "Reconnecting"}
            </Badge>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground lg:hidden"
                aria-label="Close translation panel"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between rounded-lg bg-secondary/60 px-3 py-2 text-xs">
          <span className="font-medium text-muted-foreground">Direction</span>
          <span className="flex items-center gap-1.5 font-semibold">
            {languageLabel(inputLanguage)}
            <ArrowRight className="h-3 w-3 text-primary" />
            {languageLabel(outputLanguage)}
          </span>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 text-emerald-500">
            <ShieldCheck className="h-3.5 w-3.5" />
            Raw mic blocked
          </span>
          <span>•</span>
          <span className="inline-flex items-center gap-1">
            <Activity className="h-3.5 w-3.5 text-primary" />
            {stageLabel(processingStage)}
          </span>
          {isPlayingTranslatedAudio && (
            <>
              <span>•</span>
              <span className="inline-flex items-center gap-1 text-primary">
                <Volume2 className="h-3.5 w-3.5" />
                Playing AI voice
              </span>
            </>
          )}
        </div>
      </div>

      {/* Transcript stream */}
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {transcripts.length === 0 ? (
          <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-lg border border-dashed border-border p-6 text-center">
            <Sparkles className="mb-2 h-6 w-6 text-muted-foreground/60" />
            <p className="text-sm font-medium">No speech translated yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Start speaking. Your recognized text appears privately here, and only the AI-translated
              voice is sent to the other participant.
            </p>
          </div>
        ) : (
          transcripts.map((entry) => {
            const isLocal = entry.kind === "local_original";
            return (
              <div
                key={entry.id}
                className={
                  isLocal
                    ? "rounded-lg border border-border bg-secondary/40 p-3"
                    : "rounded-lg border border-primary/25 bg-primary/10 p-3"
                }
              >
                <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="font-semibold text-foreground">{entry.speakerName}</span>
                  <span>
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </span>
                </div>
                <p className="text-sm leading-relaxed">{entry.text}</p>
                <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>
                    {languageLabel(entry.sourceLanguage)} → {languageLabel(entry.targetLanguage)}
                    {entry.ttsProvider ? ` • ${entry.ttsProvider}` : ""}
                  </span>
                  {entry.latency && (
                    <span className="font-mono">{Math.round(entry.latency.total_ms)} ms</span>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Latency Footer */}
      {latestLatency && (
        <div className="border-t border-border bg-secondary/30 px-4 py-2.5 text-[11px]">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Last end-to-end latency</span>
            <span className="font-mono font-semibold text-foreground">
              {(latestLatency.total_ms / 1000).toFixed(2)}s
            </span>
          </div>
          <div className="mt-1 grid grid-cols-3 gap-2 font-mono text-[10px] text-muted-foreground">
            <span>STT: {Math.round(latestLatency.stt_ms)}ms</span>
            <span>LLM: {Math.round(latestLatency.translation_ms)}ms</span>
            <span>TTS: {Math.round(latestLatency.tts_ms)}ms</span>
          </div>
        </div>
      )}
    </aside>
  );
}
