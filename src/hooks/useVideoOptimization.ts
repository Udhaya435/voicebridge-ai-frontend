/**
 * useVideoOptimization
 *
 * Monitors real WebRTC `getStats()` from the active LiveKit room and automatically
 * adapts outgoing video bitrate, framerate, and scaleDownResolutionBy WITHOUT
 * disconnecting the room or recreating the camera track:
 *   - Good network    (loss < 2%, RTT < 160ms) : 720p @ 30fps, 1.5 Mbps
 *   - Average network (loss 2-6% or RTT 160-320ms) : 480p @ 24fps, 750 kbps
 *   - Poor network    (loss > 6% or RTT > 320ms)   : 360p @ 18fps, 400 kbps
 *
 * Publishes real measured metrics into Zustand for the Performance Monitor panel.
 */
import { useEffect, useRef } from "react";
import { useRoomContext, useLocalParticipant } from "@livekit/components-react";
import { Track } from "livekit-client";
import { useMeetingStore } from "@/stores/meetingStore";
import type { VideoQualityTier } from "@/types/meeting";

const TIER_PROFILES: Record<
  VideoQualityTier,
  { maxBitrate: number; maxFramerate: number; scaleDown: number }
> = {
  high: { maxBitrate: 1_500_000, maxFramerate: 30, scaleDown: 1.0 },
  medium: { maxBitrate: 750_000, maxFramerate: 24, scaleDown: 1.5 },
  low: { maxBitrate: 400_000, maxFramerate: 18, scaleDown: 2.0 },
};

export function useVideoOptimization() {
  const room = useRoomContext();
  const { localParticipant } = useLocalParticipant();
  const setVideoStats = useMeetingStore((s) => s.setVideoStats);

  const prevSampleRef = useRef<{
    ts: number;
    bytesIn: number;
    bytesOut: number;
    packetsLost: number;
    packetsReceived: number;
  } | null>(null);
  const currentTierRef = useRef<VideoQualityTier>("high");
  const stableGoodCountRef = useRef(0);

  useEffect(() => {
    const timer = window.setInterval(async () => {
      try {
        const engine = (room as unknown as {
          engine?: {
            pcManager?: {
              publisher?: { pc?: RTCPeerConnection };
              subscriber?: { pc?: RTCPeerConnection };
            };
          };
        }).engine;

        const pubPc = engine?.pcManager?.publisher?.pc;
        const subPc = engine?.pcManager?.subscriber?.pc;

        let bytesOut = 0;
        let bytesIn = 0;
        let packetsLost = 0;
        let packetsReceived = 0;
        let jitterMs = 0;
        let rttMs = 0;
        let fps = 0;
        let width = 0;
        let height = 0;

        if (pubPc && typeof pubPc.getStats === "function") {
          const stats = await pubPc.getStats();
          stats.forEach((report) => {
            if (report.type === "outbound-rtp" && report.kind === "video") {
              bytesOut += report.bytesSent ?? 0;
              if (report.framesPerSecond) fps = Math.max(fps, Math.round(report.framesPerSecond));
              if (report.frameWidth) width = Math.max(width, report.frameWidth);
              if (report.frameHeight) height = Math.max(height, report.frameHeight);
            }
            if (report.type === "candidate-pair" && report.state === "succeeded" && report.currentRoundTripTime) {
              rttMs = Math.round(report.currentRoundTripTime * 1000);
            }
          });
        }

        if (subPc && typeof subPc.getStats === "function") {
          const stats = await subPc.getStats();
          stats.forEach((report) => {
            if (report.type === "inbound-rtp" && report.kind === "video") {
              bytesIn += report.bytesReceived ?? 0;
              packetsLost += report.packetsLost ?? 0;
              packetsReceived += report.packetsReceived ?? 0;
              if (typeof report.jitter === "number") {
                jitterMs = Math.max(jitterMs, Math.round(report.jitter * 1000));
              }
              if (report.framesPerSecond && !fps) fps = Math.round(report.framesPerSecond);
              if (report.frameWidth && !width) width = report.frameWidth;
              if (report.frameHeight && !height) height = report.frameHeight;
            }
          });
        }

        const now = performance.now();
        let incomingBitrateKbps = 0;
        let outgoingBitrateKbps = 0;
        let packetLossPct = 0;

        const prev = prevSampleRef.current;
        if (prev && now > prev.ts) {
          const dtSec = (now - prev.ts) / 1000;
          incomingBitrateKbps = Math.max(0, Math.round(((bytesIn - prev.bytesIn) * 8) / (dtSec * 1000)));
          outgoingBitrateKbps = Math.max(0, Math.round(((bytesOut - prev.bytesOut) * 8) / (dtSec * 1000)));

          const dLost = Math.max(0, packetsLost - prev.packetsLost);
          const dRecv = Math.max(0, packetsReceived - prev.packetsReceived);
          if (dLost + dRecv > 0) {
            packetLossPct = Math.round((dLost / (dLost + dRecv)) * 1000) / 10;
          }
        }
        prevSampleRef.current = { ts: now, bytesIn, bytesOut, packetsLost, packetsReceived };

        // Determine desired video quality tier with hysteresis
        let targetTier: VideoQualityTier = currentTierRef.current;
        if (packetLossPct > 6 || rttMs > 320) {
          targetTier = "low";
          stableGoodCountRef.current = 0;
        } else if (packetLossPct > 2 || rttMs > 160) {
          targetTier = "medium";
          stableGoodCountRef.current = 0;
        } else {
          stableGoodCountRef.current += 1;
          if (stableGoodCountRef.current >= 3) {
            targetTier = "high"; // Restore quality smoothly after 3 consecutive good samples
          }
        }

        if (targetTier !== currentTierRef.current) {
          currentTierRef.current = targetTier;
          const profile = TIER_PROFILES[targetTier];
          const camPub = localParticipant.getTrackPublication(Track.Source.Camera);
          const sender = (camPub?.track as unknown as { sender?: RTCRtpSender } | undefined)?.sender;
          if (sender && typeof sender.getParameters === "function") {
            const params = sender.getParameters();
            if (params.encodings && params.encodings.length > 0) {
              params.encodings.forEach((enc) => {
                enc.maxBitrate = profile.maxBitrate;
                enc.maxFramerate = profile.maxFramerate;
                enc.scaleResolutionDownBy = Math.max(1, profile.scaleDown);
              });
              sender.setParameters(params).catch(() => undefined);
            }
          }
        }

        const wsRttMs = useMeetingStore.getState().wsRttMs;
        setVideoStats({
          resolution: width && height ? `${width}x${height}` : "—",
          fps,
          incomingBitrateKbps,
          outgoingBitrateKbps,
          packetLossPct,
          jitterMs,
          rttMs,
          qualityTier: currentTierRef.current,
          connectionQuality: String(localParticipant.connectionQuality ?? "unknown"),
          wsRttMs,
        });
      } catch {
        // Ignore transient stats errors while negotiating
      }
    }, 2000);

    return () => {
      window.clearInterval(timer);
      setVideoStats(null);
    };
  }, [room, localParticipant, setVideoStats]);
}
