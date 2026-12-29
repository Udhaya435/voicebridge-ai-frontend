export type SupportedLanguage = "ta" | "tanglish" | "hi" | "te" | "ml" | "kn" | "en";
export type AudioQuality = "low" | "standard" | "high";
export type ProcessingStage = "idle" | "listening" | "stt" | "translating" | "synthesizing";

export interface MeetingConfiguration {
  id: string;
  meeting_id: string;
  translation_enabled: boolean;
  audio_quality: AudioQuality;
  created_at: string;
  updated_at: string;
}

export interface Meeting {
  id: string;
  meeting_code: string;
  status: string;
  created_at: string;
  started_at?: string | null;
  ended_at?: string | null;
  configuration?: MeetingConfiguration | null;
  active_participant_count: number;
}

export interface Participant {
  id: string;
  meeting_id: string;
  participant_id: string;
  display_name: string;
  role: string;
  input_language: SupportedLanguage;
  output_language: SupportedLanguage;
  joined_at: string;
  left_at?: string | null;
  connection_status: string;
}

export interface TranslationPreference {
  id: string;
  participant_id: string;
  source_language: SupportedLanguage;
  target_language: SupportedLanguage;
  voice_provider: string;
  created_at: string;
  updated_at: string;
}

export interface MeetingJoinResponse {
  meeting: Meeting;
  participant: Participant;
  translation_preference: TranslationPreference;
}

export interface LiveKitTokenResponse {
  token: string;
  url: string;
  room_name: string;
  participant_identity: string;
  display_name: string;
}

export interface HealthResponse {
  status: "healthy" | "degraded";
  database: "connected" | "disconnected";
  gemini_configured: boolean;
  groq_configured: boolean;
  english_tts_provider: string;
  tamil_tts_provider: string;
  livekit_url: string;
  timestamp: string;
}

export interface PipelineLatency {
  capture_ms?: number;
  ws_tx_ms?: number;
  stt_ms: number;
  translation_ms: number;
  tts_ms: number;
  total_ms: number;
}

export type VideoQualityTier = "high" | "medium" | "low";

export interface VideoPerfStats {
  resolution: string;
  fps: number;
  incomingBitrateKbps: number;
  outgoingBitrateKbps: number;
  packetLossPct: number;
  jitterMs: number;
  rttMs: number;
  qualityTier: VideoQualityTier;
  connectionQuality: string;
  wsRttMs: number | null;
}

export interface TranscriptEntry {
  id: string;
  kind: "local_original" | "remote_translated";
  speakerName: string;
  text: string;
  sourceLanguage: string;
  targetLanguage: string;
  timestamp: number;
  latency?: PipelineLatency;
  ttsProvider?: string;
}

export interface AppErrorBanner {
  code: string;
  stage?: string;
  message: string;
  originalAudioBlocked?: boolean;
  timestamp: number;
}
