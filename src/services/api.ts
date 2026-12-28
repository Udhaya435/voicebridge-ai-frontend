import type {
  AudioQuality,
  HealthResponse,
  LiveKitTokenResponse,
  Meeting,
  MeetingJoinResponse,
  Participant,
  SupportedLanguage,
} from "@/types/meeting";

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") || "";

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!res.ok) {
    let code = "HTTP_ERROR";
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.code) code = data.code;
      if (data?.message) message = data.message;
      else if (typeof data?.detail === "string") message = data.detail;
      else if (data?.detail?.message) {
        code = data.detail.code ?? code;
        message = data.detail.message;
      }
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(code, message, res.status);
  }

  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthResponse>("/api/health"),

  createMeeting: (options?: { translation_enabled?: boolean; audio_quality?: AudioQuality }) =>
    request<Meeting>("/api/meetings", {
      method: "POST",
      body: JSON.stringify(options ?? { translation_enabled: true, audio_quality: "standard" }),
    }),

  getMeeting: (meetingCode: string) =>
    request<Meeting>(`/api/meetings/${encodeURIComponent(meetingCode)}`),

  joinMeeting: (
    meetingCode: string,
    payload: {
      display_name: string;
      input_language: SupportedLanguage;
      output_language: SupportedLanguage;
      role?: "host" | "participant";
    }
  ) =>
    request<MeetingJoinResponse>(`/api/meetings/${encodeURIComponent(meetingCode)}/join`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  leaveMeeting: (meetingCode: string, participantId: string) =>
    request<Participant>(`/api/meetings/${encodeURIComponent(meetingCode)}/leave`, {
      method: "POST",
      body: JSON.stringify({ participant_id: participantId }),
    }),

  getParticipants: (meetingCode: string) =>
    request<Participant[]>(`/api/meetings/${encodeURIComponent(meetingCode)}/participants`),

  getLiveKitToken: (meetingCode: string, participantId: string) =>
    request<LiveKitTokenResponse>(
      `/api/meetings/${encodeURIComponent(meetingCode)}/livekit-token?participant_id=${encodeURIComponent(
        participantId
      )}`
    ),

  summarizeMeeting: (
    meetingCode: string,
    transcript: { speaker: string; text: string }[]
  ) =>
    request<{ meeting_code: string; summary: string }>(
      `/api/meetings/${encodeURIComponent(meetingCode)}/summarize`,
      {
        method: "POST",
        body: JSON.stringify({ transcript }),
      }
    ),
};
