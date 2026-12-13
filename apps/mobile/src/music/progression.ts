// Derives a section's chord progression from its chords in reading order.

function collapse(chords: string[]): string[] {
  const seq: string[] = [];
  for (const raw of chords) {
    const c = raw.trim();
    if (c && seq[seq.length - 1] !== c) seq.push(c);
  }
  return seq;
}

function period(seq: string[]): number {
  for (let p = 1; p <= seq.length; p++) {
    if (seq.every((c, i) => c === seq[i % p])) return p;
  }
  return seq.length;
}

/**
 * Collapses consecutive duplicates, then returns the smallest repeating cycle
 * (a trailing partial repeat is allowed): [Am, F, C, G, Am, F] → [Am, F, C, G].
 */
export function deriveProgression(chordsInOrder: string[]): string[] {
  const seq = collapse(chordsInOrder);
  return seq.slice(0, period(seq));
}

/** How many complete times the derived cycle is played: [Am, F, Am, F] → 2; [Am, F, C, G, Am, F] → 1. */
export function repeatCount(chordsInOrder: string[]): number {
  const seq = collapse(chordsInOrder);
  if (!seq.length) return 0;
  return Math.floor(seq.length / period(seq));
}
