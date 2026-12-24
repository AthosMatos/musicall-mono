/**
 * Plays a song, a section, a progression or a tab at the song's tempo, for the
 * "tocar com agulha" feature.
 *
 * The whole sequence is synthesized into one WAV (music/synth.ts) and played
 * with a single expo-audio player, so the sound never drifts from the clock
 * the needle follows. Screens subscribe with usePlayback() and read where the
 * needle is with playbackPosition().
 */
import { chordPcs, parseChord } from "@/music/chords";
import { strokesOf } from "@/music/strum";
import { type Instrument, renderProgressionWav, renderStrokesWav, type SynthChord, type SynthStroke } from "@/music/synth";
import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import { stopPreview } from "./preview-sound";

/** One step of a sequence: a chord (or a tab column) lasting `beats` beats. */
export interface PlayStep {
  /** Chord name to show; null for a tab column or a rest. */
  chord: string | null;
  /** Exact notes (MIDI), e.g. from the song's chord shape or a tab column; else voiced from `chord`. */
  midi?: number[];
  beats: number;
  /** Strumming pattern (music/strum.ts); none = the chord is strummed once. */
  strum?: string | null;
  /** Eighths into the pattern where this step starts. */
  phase?: number;
  /** Where the step lives on screen; opaque to this module (e.g. a word ref or a column index). */
  ref?: unknown;
}

export interface Playing {
  /** What is playing, chosen by the screen: e.g. "sheet:all", "sheet:2", "prog:1", "tab:<id>". */
  id: string;
  label: string;
  steps: (PlayStep & { start: number; dur: number })[];
  /** Seconds. */
  total: number;
  bpm: number;
  loop: boolean;
  /** Date.now() when the sound started; 0 while preparing. */
  startedAt: number;
}

export interface PlaybackSettings {
  /** Beats each chord lasts: 2 = ½ bar, 4 = 1 bar, 8 = 2 bars. */
  beatsPerChord: number;
  /** Tempo override for this session; null = the song's BPM. */
  bpm: number | null;
  loop: boolean;
}

interface State {
  playing: Playing | null;
  settings: PlaybackSettings;
}

let state: State = { playing: null, settings: { beatsPerChord: 4, bpm: null, loop: false } };
const listeners = new Set<() => void>();
function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

let player: AudioPlayer | null = null;
let file: File | null = null;
let endTimer: ReturnType<typeof setTimeout> | null = null;
let counter = 0;

function cleanup() {
  if (endTimer) clearTimeout(endTimer);
  endTimer = null;
  try {
    player?.pause();
    player?.remove();
  } catch {
    // already released
  }
  player = null;
  try {
    file?.delete();
  } catch {
    // cache cleanup is best-effort
  }
  file = null;
}

/** The id of what is playing (or being prepared), if anything. */
export function currentPlaybackId(): string | null {
  return state.playing?.id ?? null;
}

/** Stops playback (and the needle). */
export function stopPlayback(): void {
  cleanup();
  if (state.playing) set({ playing: null });
}

export function setPlaybackSettings(patch: Partial<PlaybackSettings>): void {
  set({ settings: { ...state.settings, ...patch } });
  if (patch.loop !== undefined && player) player.loop = patch.loop;
  if (state.playing && patch.loop !== undefined) set({ playing: { ...state.playing, loop: patch.loop } });
}

function toSynth(step: PlayStep, start: number): SynthChord | null {
  if (step.midi?.length) return { root: 0, intervals: [], midi: step.midi, start };
  if (!step.chord) return null;
  const parsed = parseChord(step.chord);
  const pcs = parsed ? chordPcs(step.chord) : null;
  if (!parsed || !pcs) return null;
  return { root: parsed.root, intervals: pcs.map((p) => (p - parsed.root + 12) % 12).sort((a, b) => a - b), start };
}

const STROKES = { D: "down", A: "accent", U: "up", X: "mute" } as const;

/** Every stroke of a sequence that has strumming patterns. */
function toStrokes(steps: (PlayStep & { start: number; dur: number })[]): SynthStroke[] {
  return steps.flatMap((s, chord): SynthStroke[] => {
    const c = toSynth(s, s.start);
    if (!c) return [];
    const end = s.start + s.dur;
    if (!s.strum) return [{ ...c, start: s.start, end, stroke: "whole", chord }];
    const beat = s.dur / s.beats;
    return strokesOf(s.strum, s.phase ?? 0, s.beats).map((x) => ({ ...c, start: s.start + x.at * beat, end, stroke: STROKES[x.stroke], chord }));
  });
}

/**
 * Starts playing `steps` at `bpm` (the session override wins). `ring` lets
 * notes sustain (tabs). Replaces whatever was playing.
 */
export async function playSequence(opts: { id: string; label: string; steps: PlayStep[]; bpm: number; instrument: string; ring?: boolean }): Promise<void> {
  cleanup();
  await stopPreview();
  const bpm = state.settings.bpm ?? opts.bpm;
  const beat = 60 / Math.max(30, Math.min(300, bpm));
  let t = 0;
  const steps = opts.steps.map((s) => {
    const dur = Math.max(0.05, s.beats * beat);
    const out = { ...s, start: t, dur };
    t += dur;
    return out;
  });
  if (!steps.length) return;
  const loop = state.settings.loop;
  const playing: Playing = { id: opts.id, label: opts.label, steps, total: t, bpm, loop, startedAt: 0 };
  set({ playing });

  // Long sequences render at a lower rate to keep the wait short.
  const sampleRate = t > 90 ? 16000 : 22050;
  const instrument = (opts.instrument as Instrument) || "acoustic";
  // A loop must be exactly the sequence long so it comes round on the beat.
  const totalSeconds = loop ? t : undefined;
  let bytes: Uint8Array;
  if (steps.some((s) => s.strum)) {
    const strokes = toStrokes(steps);
    if (!strokes.length) return stopPlayback();
    bytes = renderStrokesWav(strokes, { instrument, sampleRate, totalSeconds });
  } else {
    const chords = steps.map((s) => toSynth(s, s.start)).filter((c): c is SynthChord => c !== null);
    if (!chords.length) return stopPlayback();
    bytes = renderProgressionWav(chords, { instrument, sampleRate, ring: opts.ring, totalSeconds });
  }
  if (state.playing !== playing) return; // stopped or replaced while rendering

  const f = new File(Paths.cache, `play-${Date.now()}-${counter++}.wav`);
  f.create({ overwrite: true });
  f.write(bytes);
  file = f;
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
  if (state.playing !== playing) return cleanup();
  const p = createAudioPlayer({ uri: f.uri });
  p.loop = loop;
  player = p;
  p.play();
  set({ playing: { ...playing, startedAt: Date.now() } });
  if (!loop) {
    endTimer = setTimeout(() => {
      if (state.playing?.id === playing.id && !state.playing.loop) stopPlayback();
    }, t * 1000 + 600);
  }
}

/** Where the needle is now: the step index and how far through it (0..1). */
export function playbackPosition(p: Playing | null = state.playing): { index: number; progress: number; elapsed: number } | null {
  if (!p || !p.startedAt) return null;
  let elapsed = (Date.now() - p.startedAt) / 1000;
  if (p.loop) elapsed %= p.total;
  else if (elapsed >= p.total) return { index: p.steps.length - 1, progress: 1, elapsed: p.total };
  let lo = 0;
  let hi = p.steps.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (p.steps[mid].start <= elapsed) lo = mid;
    else hi = mid - 1;
  }
  const s = p.steps[lo];
  return { index: lo, progress: Math.min(1, Math.max(0, (elapsed - s.start) / s.dur)), elapsed };
}

/** The current playback and settings; re-renders when they change (not on every needle tick). */
export function usePlayback(): State {
  return useSyncExternalStore(subscribe, () => state);
}

/** The strumming pattern sounding now and which of its eighths; null when there is none. */
export function strumPosition(p: Playing | null = state.playing): { pattern: string; slot: number } | null {
  const pos = playbackPosition(p);
  const step = p && pos ? p.steps[pos.index] : null;
  if (!pos || !step?.strum) return null;
  const eighths = Math.min(step.beats * 2 - 1, Math.floor(pos.progress * step.beats * 2 + 1e-6));
  return { pattern: step.strum, slot: ((step.phase ?? 0) + eighths) % step.strum.length };
}
