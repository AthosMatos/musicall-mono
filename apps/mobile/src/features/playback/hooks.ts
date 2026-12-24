import { type Playing, playbackPosition, strumPosition, usePlayback } from "@/media/playback";
import { useEffect, useState } from "react";

/**
 * The step playing now for playback `id` (or any id that starts with
 * `prefix` when id ends with "*"), as { index, step, startedAt }. Re-renders
 * only when the step changes, not on every clock tick.
 */
export function usePlayingStep(id: string): { playing: Playing; index: number } | null {
  const { playing } = usePlayback();
  const match = !!playing && (id.endsWith("*") ? playing.id.startsWith(id.slice(0, -1)) : playing.id === id);
  const [index, setIndex] = useState(-1);
  useEffect(() => {
    if (!match || !playing?.startedAt) {
      setIndex(-1);
      return;
    }
    const tick = () => setIndex(playbackPosition(playing)?.index ?? -1);
    tick();
    const t = setInterval(tick, 40);
    return () => clearInterval(t);
  }, [match, playing]);
  return match && playing && index >= 0 ? { playing, index } : null;
}

/** How far into the current step we are (seconds left), for starting the needle's glide. */
export function remainingInStep(playing: Playing, index: number): number {
  const pos = playbackPosition(playing);
  const step = playing.steps[index];
  if (!pos || !step) return 0;
  return Math.max(0, step.dur * (1 - (pos.index === index ? pos.progress : 0)));
}

/** The strumming pattern sounding in playback with this id prefix, and the current stroke. Re-renders on each eighth. */
export function useStrumPosition(prefix: string): { pattern: string; slot: number } | null {
  const { playing } = usePlayback();
  const mine = playing?.startedAt && playing.id.startsWith(prefix) ? playing : null;
  const [at, setAt] = useState<{ pattern: string; slot: number } | null>(null);
  useEffect(() => {
    if (!mine) return;
    const tick = () =>
      setAt((prev) => {
        const next = strumPosition(mine);
        return prev && next && prev.slot === next.slot && prev.pattern === next.pattern ? prev : next;
      });
    tick();
    const id = setInterval(tick, 30);
    return () => clearInterval(id);
  }, [mine]);
  return mine ? at : null;
}
