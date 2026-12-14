import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useEffect, useMemo, useState } from "react";

/**
 * Plays a `MediaAsset` straight off the device — the URI is a local file in the
 * app's document directory, so there is nothing to fetch or sign.
 */
export function useAudioPlayback(uri: string, initialDurationSec: number | null) {
  const source = useMemo(() => ({ uri }), [uri]);
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);
  const [error, setError] = useState(false);
  const duration = status.duration || initialDurationSec || 0;

  // Back to the start when a take ends, ready to play again.
  useEffect(() => {
    if (!status.didJustFinish) return;
    player.pause();
    void player.seekTo(0).catch(() => undefined);
  }, [status.didJustFinish, player]);

  /** Jumps to a fraction (0–1) of the track; works before the first play too. */
  async function seek(ratio: number) {
    try {
      await player.seekTo(Math.min(1, Math.max(0, ratio)) * duration);
    } catch {
      setError(true);
    }
  }

  async function toggle() {
    try {
      if (status.playing) {
        player.pause();
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true });
      player.play();
    } catch {
      setError(true);
    }
  }

  return {
    isPlaying: status.playing,
    elapsed: status.currentTime,
    duration,
    error,
    progress: duration ? status.currentTime / duration : 0,
    toggle,
    seek,
  };
}
