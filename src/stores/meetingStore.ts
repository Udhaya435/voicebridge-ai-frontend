import { create } from "zustand";
import type {
  AppErrorBanner,
  Meeting,
  Participant,
  PipelineLatency,
  ProcessingStage,
  SupportedLanguage,
  TranscriptEntry,
  VideoPerfStats,
} from "@/types/meeting";

interface DeviceSelection {
  cameraId: string;
  microphoneId: string;
  speakerId: string;
  cameraEnabled: boolean;
  microphoneEnabled: boolean;
}

interface MeetingState {
  theme: "dark" | "light";
  meeting: Meeting | null;
  participant: Participant | null;
  devices: DeviceSelection;
  inputLanguage: SupportedLanguage;
  outputLanguage: SupportedLanguage;
  processingStage: ProcessingStage;
  wsConnected: boolean;
  isPlayingTranslatedAudio: boolean;
  latestLatency: PipelineLatency | null;
  transcripts: TranscriptEntry[];
  errorBanner: AppErrorBanner | null;
  captionsEnabled: boolean;
  playbackRate: number;
  pushToTalkEnabled: boolean;
  wsRttMs: number | null;
  videoStats: VideoPerfStats | null;
  perfPanelOpen: boolean;
  audioBlocked: boolean;
  audioNotice: string | null;

  toggleTheme: () => void;
  setSession: (meeting: Meeting, participant: Participant) => void;
  clearSession: () => void;
  setDevices: (partial: Partial<DeviceSelection>) => void;
  setLanguages: (input: SupportedLanguage, output: SupportedLanguage) => void;
  setProcessingStage: (stage: ProcessingStage) => void;
  setWsConnected: (connected: boolean) => void;
  setIsPlayingTranslatedAudio: (playing: boolean) => void;
  setLatestLatency: (latency: PipelineLatency | null) => void;
  addTranscript: (entry: TranscriptEntry) => void;
  clearTranscripts: () => void;
  setErrorBanner: (err: AppErrorBanner | null) => void;
  setCaptionsEnabled: (enabled: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  setPushToTalkEnabled: (enabled: boolean) => void;
  setWsRttMs: (ms: number | null) => void;
  setVideoStats: (stats: VideoPerfStats | null) => void;
  setPerfPanelOpen: (open: boolean) => void;
  setAudioBlocked: (blocked: boolean) => void;
  setAudioNotice: (notice: string | null) => void;
}

export const useMeetingStore = create<MeetingState>((set) => ({
  theme: "dark",
  meeting: null,
  participant: null,
  devices: {
    cameraId: "",
    microphoneId: "",
    speakerId: "",
    cameraEnabled: true,
    microphoneEnabled: true,
  },
  inputLanguage: "ta",
  outputLanguage: "en",
  processingStage: "idle",
  wsConnected: false,
  isPlayingTranslatedAudio: false,
  latestLatency: null,
  transcripts: [],
  errorBanner: null,
  captionsEnabled: true,
  playbackRate: 1.0,
  pushToTalkEnabled: false,
  wsRttMs: null,
  videoStats: null,
  perfPanelOpen: false,
  audioBlocked: false,
  audioNotice: null,

  toggleTheme: () =>
    set((state) => {
      const next = state.theme === "dark" ? "light" : "dark";
      document.documentElement.classList.toggle("dark", next === "dark");
      return { theme: next };
    }),

  setSession: (meeting, participant) =>
    set({
      meeting,
      participant,
      inputLanguage: participant.input_language,
      outputLanguage: participant.output_language,
      transcripts: [],
      errorBanner: null,
    }),

  clearSession: () =>
    set({
      meeting: null,
      participant: null,
      processingStage: "idle",
      wsConnected: false,
      isPlayingTranslatedAudio: false,
      latestLatency: null,
      transcripts: [],
      errorBanner: null,
    }),

  setDevices: (partial) =>
    set((state) => ({ devices: { ...state.devices, ...partial } })),

  setLanguages: (inputLanguage, outputLanguage) =>
    set({ inputLanguage, outputLanguage }),

  setProcessingStage: (processingStage) => set({ processingStage }),
  setWsConnected: (wsConnected) => set({ wsConnected }),
  setIsPlayingTranslatedAudio: (isPlayingTranslatedAudio) =>
    set({ isPlayingTranslatedAudio }),
  setLatestLatency: (latestLatency) => set({ latestLatency }),

  addTranscript: (entry) =>
    set((state) => ({
      transcripts: [...state.transcripts.slice(-99), entry],
    })),

  clearTranscripts: () => set({ transcripts: [] }),
  setErrorBanner: (errorBanner) => set({ errorBanner }),
  setCaptionsEnabled: (captionsEnabled) => set({ captionsEnabled }),
  setPlaybackRate: (playbackRate) => set({ playbackRate }),
  setPushToTalkEnabled: (pushToTalkEnabled) => set({ pushToTalkEnabled }),
  setWsRttMs: (wsRttMs) => set({ wsRttMs }),
  setVideoStats: (videoStats) => set({ videoStats }),
  setPerfPanelOpen: (perfPanelOpen) => set({ perfPanelOpen }),
  setAudioBlocked: (audioBlocked) => set({ audioBlocked }),
  setAudioNotice: (audioNotice) => set({ audioNotice }),
}));
