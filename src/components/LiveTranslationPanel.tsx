import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ShieldCheck,
  Volume2,
  Radio,
  Sparkles,
  ArrowRight,
  X,
  Download,
  Copy,
  Check,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { api } from "@/services/api";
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
    clearTranscripts,
    meeting,
    playbackRate,
    setPlaybackRate,
  } = useMeetingStore();

  const [copied, setCopied] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const handleSummarize = async () => {
    if (!meeting || transcripts.length === 0) return;
    setSummarizing(true);
    setSummaryError(null);
    try {
      const payload = transcripts.map((t) => ({
        speaker: t.speakerName,
        text: t.text,
      }));
      const res = await api.summarizeMeeting(meeting.meeting_code, payload);
      setSummary(res.summary);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : "Could not generate AI summary.");
    } finally {
      setSummarizing(false);
    }
  };

  const formatTranscriptText = () =>
    transcripts
      .map((entry) => {
        const time = new Date(entry.timestamp).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
        return `[${time}] ${entry.speakerName} (${languageLabel(entry.sourceLanguage)} -> ${languageLabel(entry.targetLanguage)}):\n${entry.text}`;
      })
      .join("\n\n");

  const handleCopyTranscript = async () => {
    if (transcripts.length === 0) return;
    await navigator.clipboard.writeText(formatTranscriptText());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadTranscript = () => {
    if (transcripts.length === 0) return;
    const header = `VoiceBridge AI Meeting Transcript\nMeeting ID: ${meeting?.meeting_code ?? "session"}\nExported: ${new Date().toLocaleString()}\n${"-".repeat(48)}\n\n`;
    const blob = new Blob([header + formatTranscriptText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `voicebridge-transcript-${meeting?.meeting_code ?? "meeting"}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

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

      {/* AI Summary card */}
      {(summary || summaryError) && (
        <div className="border-t border-primary/25 bg-primary/5 px-4 py-3 text-xs">
          <div className="mb-1 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 font-semibold text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              AI Meeting Summary
            </span>
            <button
              type="button"
              onClick={() => {
                setSummary(null);
                setSummaryError(null);
              }}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {summaryError ? (
            <p className="text-destructive">{summaryError}</p>
          ) : (
            <p className="max-h-36 overflow-y-auto whitespace-pre-line leading-relaxed text-foreground/90">
              {summary}
            </p>
          )}
        </div>
      )}

      {/* Latency Footer + Export Controls */}
      <div className="border-t border-border bg-secondary/30 px-4 py-2.5 text-[11px]">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-muted-foreground">AI voice speed</span>
          <div className="flex items-center gap-1">
            {[0.8, 1.0, 1.25].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => setPlaybackRate(rate)}
                className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-medium transition-colors ${
                  playbackRate === rate
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-background text-muted-foreground hover:bg-secondary"
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleSummarize}
              disabled={transcripts.length === 0 || summarizing}
              className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/20 disabled:opacity-40"
              title="Generate AI meeting summary via Gemini"
            >
              <Sparkles className="h-3 w-3" />
              {summarizing ? "Summarizing..." : "AI Summary"}
            </button>
            <button
              type="button"
              onClick={handleCopyTranscript}
              disabled={transcripts.length === 0}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium hover:bg-secondary disabled:opacity-40"
              title="Copy transcript"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={handleDownloadTranscript}
              disabled={transcripts.length === 0}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium hover:bg-secondary disabled:opacity-40"
              title="Download transcript as .txt"
            >
              <Download className="h-3 w-3" />
              Export
            </button>
          </div>
          <button
            type="button"
            onClick={clearTranscripts}
            disabled={transcripts.length === 0}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
            title="Clear local transcript"
          >
            <Trash2 className="h-3 w-3" />
            Clear
          </button>
        </div>

        {latestLatency && (
          <div className="mt-2 border-t border-border/60 pt-2">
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
      </div>
    </aside>
  );
}
