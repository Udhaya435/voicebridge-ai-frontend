import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  Check,
  Copy,
  Download,
  Radio,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { api } from "@/services/api";
import { useMeetingStore } from "@/stores/meetingStore";
import { languageLabel } from "@/utils/meeting";
import type { ProcessingStage } from "@/types/meeting";

function stageLabel(stage: ProcessingStage): string {
  switch (stage) {
    case "stt":
      return "Transcribing...";
    case "translating":
      return "Translating...";
    case "synthesizing":
      return "Generating voice...";
    case "listening":
      return "Listening...";
    default:
      return "Ready";
  }
}

export function LiveTranslationPanel({
  onClose,
  onTestSound,
}: {
  onClose?: () => void;
  onTestSound?: () => void;
}) {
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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcripts.length]);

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

  const handleSummarize = async () => {
    if (!meeting || transcripts.length === 0) return;
    setSummarizing(true);
    setSummaryError(null);
    try {
      const payload = transcripts.map((t) => ({ speaker: t.speakerName, text: t.text }));
      const res = await api.summarizeMeeting(meeting.meeting_code, payload);
      setSummary(res.summary);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : "Could not generate AI summary.");
    } finally {
      setSummarizing(false);
    }
  };

  return (
    <aside className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl shadow-black/10 lg:w-[372px] lg:shrink-0">
      {/* Header */}
      <div className="border-b border-border/80 bg-card/90 p-3.5 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <h2 className="font-display text-sm font-bold tracking-tight">Live Translation</h2>
          </div>
          <div className="flex items-center gap-1.5">
            <Badge variant={wsConnected ? "success" : "warning"} className="whitespace-nowrap text-[10px]">
              <Radio className="h-2.5 w-2.5" />
              {wsConnected ? "Live" : "Reconnecting"}
            </Badge>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground lg:hidden"
                aria-label="Close translation panel"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Direction pill */}
        <div className="mt-3 flex items-center justify-between rounded-xl border border-border/70 bg-secondary/50 px-3 py-2 text-xs">
          <span className="font-medium text-muted-foreground">Active route</span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            {languageLabel(inputLanguage)}
            <ArrowRight className="h-3 w-3 text-primary" />
            <span className="text-primary">{languageLabel(outputLanguage)}</span>
          </span>
        </div>

        {/* Status micro-bar */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1 text-emerald-500">
            <ShieldCheck className="h-3 w-3" />
            Mic private
          </span>
          <span className="text-border">•</span>
          <span className="inline-flex items-center gap-1">
            <Activity className="h-3 w-3 text-primary" />
            {stageLabel(processingStage)}
          </span>
          {isPlayingTranslatedAudio && (
            <>
              <span className="text-border">•</span>
              <span className="inline-flex items-center gap-1 font-medium text-primary">
                <Volume2 className="h-3 w-3 animate-pulse" />
                Speaking
              </span>
            </>
          )}
        </div>
      </div>

      {/* Transcript stream */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5 sm:p-4">
        {transcripts.length === 0 ? (
          <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-secondary">
              <Sparkles className="h-5 w-5 text-muted-foreground/70" />
            </div>
            <p className="font-display text-sm font-semibold">Ready to translate</p>
            <p className="mt-1 max-w-[240px] text-xs leading-relaxed text-muted-foreground">
              Speak naturally. Your recognized text stays private here while only AI-translated speech is heard remotely.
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
                    ? "rounded-xl border border-border/80 bg-secondary/45 p-3"
                    : "rounded-xl border border-primary/25 bg-primary/10 p-3"
                }
              >
                <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                  <span className={`font-semibold ${isLocal ? "text-foreground" : "text-primary"}`}>
                    {entry.speakerName}
                  </span>
                  <span className="font-mono">
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </span>
                </div>
                <p className="text-[13px] leading-relaxed text-foreground">{entry.text}</p>
                <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>
                    {languageLabel(entry.sourceLanguage)} → {languageLabel(entry.targetLanguage)}
                    {entry.ttsProvider ? ` · ${entry.ttsProvider}` : ""}
                  </span>
                  {entry.latency && (
                    <span className="rounded bg-background/70 px-1.5 py-0.5 font-mono">
                      {Math.round(entry.latency.total_ms)}ms
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* AI Summary Drawer Card */}
      {(summary || summaryError) && (
        <div className="border-t border-primary/25 bg-primary/5 px-4 py-3 text-xs">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-display font-bold text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              AI Meeting Summary
            </span>
            <button
              type="button"
              onClick={() => {
                setSummary(null);
                setSummaryError(null);
              }}
              className="rounded p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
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

      {/* Bottom Controls + Latency */}
      <div className="border-t border-border/80 bg-secondary/25 px-3.5 py-3 text-[11px] sm:px-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-medium text-muted-foreground">AI voice</span>
            {onTestSound && (
              <button
                type="button"
                onClick={onTestSound}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:bg-secondary"
                title="Play a test chime to confirm speaker output works"
              >
                <Volume2 className="h-2.5 w-2.5 text-primary" />
                Test
              </button>
            )}
          </div>
          <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
            {[0.8, 1.0, 1.25].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => setPlaybackRate(rate)}
                className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold transition-all ${
                  playbackRate === rate
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSummarize}
              disabled={transcripts.length === 0 || summarizing}
              className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/20 disabled:opacity-40"
              title="Generate AI summary via Gemini"
            >
              <Sparkles className="h-3 w-3" />
              {summarizing ? "Thinking..." : "Summary"}
            </button>
            <button
              type="button"
              onClick={handleCopyTranscript}
              disabled={transcripts.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:bg-secondary disabled:opacity-40"
              title="Copy transcript"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={handleDownloadTranscript}
              disabled={transcripts.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:bg-secondary disabled:opacity-40"
              title="Download transcript (.txt)"
            >
              <Download className="h-3 w-3" />
              Export
            </button>
          </div>

          <button
            type="button"
            onClick={clearTranscripts}
            disabled={transcripts.length === 0}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
            title="Clear transcript"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {latestLatency && (
          <div className="mt-2.5 grid grid-cols-4 gap-1.5 rounded-lg border border-border/60 bg-background/60 px-2.5 py-1.5 text-center font-mono text-[10px]">
            <div>
              <span className="block text-[9px] text-muted-foreground">STT</span>
              <span className="font-semibold">{Math.round(latestLatency.stt_ms)}ms</span>
            </div>
            <div>
              <span className="block text-[9px] text-muted-foreground">LLM</span>
              <span className="font-semibold">{Math.round(latestLatency.translation_ms)}ms</span>
            </div>
            <div>
              <span className="block text-[9px] text-muted-foreground">TTS</span>
              <span className="font-semibold">{Math.round(latestLatency.tts_ms)}ms</span>
            </div>
            <div>
              <span className="block text-[9px] text-primary">Total</span>
              <span className="font-bold text-primary">
                {(latestLatency.total_ms / 1000).toFixed(2)}s
              </span>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
