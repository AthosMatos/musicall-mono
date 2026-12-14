/**
 * Plays chord / progression previews. React Native has no Web Audio, so the
 * sound is synthesized in JS into a WAV (see music/synth.ts), written to the
 * cache directory and played with expo-av. Everything stays offline.
 */
import { chordPcs, parseChord } from "@/music/chords";
import { type Instrument, renderProgressionWav } from "@/music/synth";
import { Audio } from "expo-av";
import { File, Paths } from "expo-file-system";

export const INSTRUMENTS: { id: Instrument; label: string }[] = [
  { id: "acoustic", label: "Violão" },
  { id: "electric", label: "Guitarra" },
  { id: "dist", label: "Distorção" },
  { id: "piano", label: "Piano" },
  { id: "synth", label: "Synth" },
];

let current: Audio.Sound | null = null;
let counter = 0;

/** Stops whatever preview is playing. */
export async function stopPreview(): Promise<void> {
  const sound = current;
  current = null;
  if (sound) {
    await sound.stopAsync().catch(() => undefined);
    await sound.unloadAsync().catch(() => undefined);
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
  // A fresh name each time: expo-av may cache a URI it has already loaded.
  const file = new File(Paths.cache, `preview-${Date.now()}-${counter++}.wav`);
  file.create({ overwrite: true });
  file.write(bytes);
  await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, allowsRecordingIOS: false });
  const { sound } = await Audio.Sound.createAsync({ uri: file.uri }, { shouldPlay: true });
  current = sound;
  sound.setOnPlaybackStatusUpdate((status) => {
    if (status.isLoaded && status.didJustFinish) {
      void sound.unloadAsync().catch(() => undefined);
      try {
        file.delete();
      } catch {
        // cache cleanup is best-effort
      }
      if (current === sound) current = null;
    }
  });
}
