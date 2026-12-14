/**
 * Plays chord / progression previews. React Native has no Web Audio, so the
 * sound is synthesized in JS into a WAV (see music/synth.ts), written to the
 * cache directory and played with expo-audio. Everything stays offline.
 */
import { chordPcs, parseChord } from "@/music/chords";
import { type Instrument, renderProgressionWav } from "@/music/synth";
import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { File, Paths } from "expo-file-system";

export const INSTRUMENTS: { id: Instrument; label: string }[] = [
  { id: "acoustic", label: "Violão" },
  { id: "electric", label: "Guitarra" },
  { id: "dist", label: "Distorção" },
  { id: "piano", label: "Piano" },
  { id: "synth", label: "Synth" },
];

let current: AudioPlayer | null = null;
let counter = 0;

/** Stops whatever preview is playing. */
export async function stopPreview(): Promise<void> {
  const player = current;
  current = null;
  if (player) {
    try {
      player.pause();
      player.remove();
    } catch {
      // already released
    }
  }
}

/** Plays chord names one after another (≈1.15 s each). Unknown names are skipped. */
export async function playChords(names: string[], instrument: string): Promise<void> {
  const chords = names
    .map((name) => {
      const parsed = parseChord(name);
      if (!parsed) return null;
      const pcs = chordPcs(name);
      if (!pcs) return null;
      const intervals = pcs.map((p) => (p - parsed.root + 12) % 12).sort((a, b) => a - b);
      return { root: parsed.root, intervals };
    })
    .filter((c): c is { root: number; intervals: number[] } => c !== null);
  if (chords.length === 0) return;

  await stopPreview();
  const bytes = renderProgressionWav(chords, { instrument: (instrument as Instrument) || "acoustic" });
  // A fresh name each time, so a cached player never serves an old preview.
  const file = new File(Paths.cache, `preview-${Date.now()}-${counter++}.wav`);
  file.create({ overwrite: true });
  file.write(bytes);
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
  const player = createAudioPlayer({ uri: file.uri });
  current = player;
  const sub = player.addListener("playbackStatusUpdate", (status) => {
    if (!status.didJustFinish) return;
    sub.remove();
    if (current === player) current = null;
    try {
      player.remove();
      file.delete();
    } catch {
      // cache cleanup is best-effort
    }
  });
  player.play();
}
