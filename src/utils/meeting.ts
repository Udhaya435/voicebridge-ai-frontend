import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import type { SupportedLanguage } from "@/types/meeting";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Extracts a normalized meeting code from either a raw meeting ID
 * (e.g., "abc-1234-xyz") or a full shareable URL (e.g., "http://localhost:5173/join/abc-1234-xyz").
 */
export function extractMeetingCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";

  try {
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      const url = new URL(trimmed);
      const parts = url.pathname.split("/").filter(Boolean);
      const code = parts[parts.length - 1] ?? "";
      return code.trim().toLowerCase();
    }
  } catch {
    // Fallback to raw parsing
  }

  const slashParts = trimmed.split("/").filter(Boolean);
  return (slashParts[slashParts.length - 1] ?? trimmed).trim().toLowerCase();
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function languageLabel(lang: SupportedLanguage | string): string {
  switch (lang) {
    case "ta":
      return "Tamil";
    case "tanglish":
      return "Tanglish";
    case "hi":
      return "Hindi";
    case "te":
      return "Telugu";
    case "ml":
      return "Malayalam";
    case "kn":
      return "Kannada";
    case "en":
      return "English";
    default:
      return lang.toUpperCase();
  }
}

export function buildWebSocketUrl(meetingId: string, participantId: string): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const envBase = import.meta.env.VITE_WS_BASE_URL as string | undefined;
  if (envBase) {
    return `${envBase.replace(/\/$/, "")}/ws/translation/${meetingId}/${participantId}`;
  }
  return `${protocol}//${window.location.host}/ws/translation/${meetingId}/${participantId}`;
}
