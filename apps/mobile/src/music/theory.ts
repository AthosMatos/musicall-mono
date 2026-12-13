// Harmony analysis: key detection, roman numerals, functions, substitutions, modes and moods.

import { chordPcs, hasSeventh, parseChordLoose, QUALITIES, triadKind, type ParsedChord, type TriadKind } from "./chords";
import { keyPrefersFlats, mod12, notePt, parseNotePrefix, spell, spellWithLetter } from "./notes";
import { deriveProgression } from "./progression";

// ─── Keys ────────────────────────────────────────────────────────────────────

export type Mode = "major" | "minor";
export interface Key {
  tonic: number;
  mode: Mode;
}
export type HarmonicFunction = "T" | "SD" | "D" | "borrowed";

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11];
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

const MAJOR_TONIC_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const MINOR_TONIC_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];

/** Conventional spelling of the key's tonic (Db major, G# minor, F# major…). */
export function keyTonicName(key: Key): string {
  return (key.mode === "minor" ? MINOR_TONIC_NAMES : MAJOR_TONIC_NAMES)[mod12(key.tonic)];
}

/** "G", "Em", "Bb". */
export function keyName(key: Key): string {
  return keyTonicName(key) + (key.mode === "minor" ? "m" : "");
}

/** "Sol maior", "Mi menor", "Si♭ maior". */
export function keyLabelPt(key: Key): string {
  return notePt(keyTonicName(key)) + (key.mode === "minor" ? " menor" : " maior");
}

const SOLFEGE: Array<[RegExp, number]> = [
  [/^d[oó]/i, 0],
  [/^r[eé]/i, 2],
  [/^mi/i, 4],
  [/^f[aá]/i, 5],
  [/^sol/i, 7],
  [/^l[aá]/i, 9],
  [/^si/i, 11],
];

/** Parses "G", "Em", "C#m", "Bb", "A minor", "Sol maior", "Lá menor", "Mi♭"… Returns null if unrecognized. */
export function parseKey(text: string | null | undefined): Key | null {
  if (!text) return null;
  const t = text.trim().replace(/♯/g, "#").replace(/♭/g, "b");
  let tonic: number | null = null;
  let rest = "";
  for (const [re, p] of SOLFEGE) {
    const m = re.exec(t);
    if (m) {
      let i = m[0].length;
      let acc = 0;
      while (t[i] === "#" || t[i] === "b") acc += t[i++] === "#" ? 1 : -1;
      tonic = mod12(p + acc);
      rest = t.slice(i);
      break;
    }
  }
  if (tonic === null) {
    const n = parseNotePrefix(t);
    if (!n) return null;
    tonic = n.pc;
    rest = t.slice(n.length);
  }
  if (rest.trim() === "M") return { tonic, mode: "major" };
  const r = rest.trim().toLowerCase();
  if (r === "" || r === "maior" || r === "major" || r === "maj") return { tonic, mode: "major" };
  if (r === "m" || r === "min" || r === "menor" || r === "minor" || r === "-") return { tonic, mode: "minor" };
  return null;
}

/** Pitch classes of the key's scale (natural minor for minor keys). */
export function scaleOf(key: Key): number[] {
  return (key.mode === "minor" ? MINOR_SCALE : MAJOR_SCALE).map((iv) => mod12(key.tonic + iv));
}

// Interval from the tonic → [degree index, accidental]. Minor keys use the same
// parallel-major numerals (i–bVII–bVI), except the tritone, read as bV.
const DEGREE_MAJOR: Array<[number, string]> = [
  [0, ""], [1, "b"], [1, ""], [2, "b"], [2, ""], [3, ""], [3, "#"], [4, ""], [5, "b"], [5, ""], [6, "b"], [6, ""],
];
function degreeOf(interval: number, mode: Mode): [number, string] {
  const i = mod12(interval);
  if (mode === "minor" && i === 6) return [4, "b"];
  return DEGREE_MAJOR[i];
}

function tonicLetter(key: Key): number {
  return parseNotePrefix(keyTonicName(key))?.letter ?? 0;
}

const AWKWARD = ["Cb", "Fb", "E#", "B#"];

/**
 * Spells `pitch` on a given letter. Chord names (default) avoid double accidentals and Cb/Fb/E#/B#,
 * falling back to the key's sharp/flat preference; `strict` (scale display) keeps E#/B#/Cb/Fb.
 */
function letterSpell(letter: number, pitch: number, key: Key, strict = false): string {
  const s = spellWithLetter(letter, pitch);
  if (s && s.length <= 2 && (strict || !AWKWARD.includes(s))) return s;
  return spell(pitch, keyPrefersFlats(key.tonic, key.mode === "minor"));
}

/** Spells a pitch class by its scale degree in the key (bVI of G → Eb, vii of E → D#). */
export function spellInKey(pitch: number, key: Key): string {
  const [deg] = degreeOf(pitch - key.tonic, key.mode);
  return letterSpell(tonicLetter(key) + deg, pitch, key);
}

/** Chord name spelled for the key. */
export function chordNameInKey(root: number, quality: string, key: Key, bass?: number): string {
  const slash = bass !== undefined && mod12(bass) !== mod12(root) ? "/" + spellInKey(bass, key) : "";
  return spellInKey(root, key) + quality + slash;
}

/**
 * All chord tones belong to the key's scale. In minor keys the V and vii° of the
 * harmonic minor (E7 and G#dim in A minor) also count.
 */
export function isDiatonic(chord: string, key: Key): boolean {
  const p = parseChordLoose(chord);
  if (!p) return false;
  const pcs = chordPcs(chord);
  const scale = scaleOf(key);
  if (pcs.every((x) => scale.includes(x))) return true;
  if (key.mode === "minor") {
    const i = mod12(p.root - key.tonic);
    if (i === 7 || i === 11) {
      const hm = HARMONIC_MINOR.map((iv) => mod12(key.tonic + iv));
      return pcs.every((x) => hm.includes(x));
    }
  }
  return false;
}

function romanSuffix(quality: string, kind: TriadKind): string {
  switch (quality) {
    case "":
    case "m":
      return "";
    case "dim":
      return "°";
    case "dim7":
      return "°7";
    case "m7b5":
      return "ø";
    case "aug":
      return "+";
    default:
      return kind === "minor" && quality.startsWith("m") ? quality.slice(1) : quality;
  }
}

/** "IV", "vi", "vii°", "bVII", "V7", "IVmaj7", "iiø"… Upper case for major-family chords. "?" if unparseable. */
export function romanNumeral(chord: string, key: Key): string {
  const p = parseChordLoose(chord);
  if (!p) return "?";
  const [deg, acc] = degreeOf(p.root - key.tonic, key.mode);
  const kind = triadKind(p.quality);
  const base = kind === "minor" || kind === "dim" ? ROMAN[deg].toLowerCase() : ROMAN[deg];
  return acc + base + romanSuffix(p.quality, kind);
}

/** Roman numeral without quality marks ("V7" → "V", "vii°" → "vii"). */
function romanCore(chord: string, key: Key): string {
  const p = parseChordLoose(chord);
  if (!p) return "?";
  const [deg, acc] = degreeOf(p.root - key.tonic, key.mode);
  const kind = triadKind(p.quality);
  return acc + (kind === "minor" || kind === "dim" ? ROMAN[deg].toLowerCase() : ROMAN[deg]);
}

const FN_MAJOR: Record<number, HarmonicFunction> = { 0: "T", 2: "SD", 4: "T", 5: "SD", 7: "D", 9: "T", 11: "D" };
const FN_MINOR: Record<number, HarmonicFunction> = { 0: "T", 2: "SD", 3: "T", 5: "SD", 7: "D", 8: "SD", 10: "D", 11: "D" };

/** T (repouso), SD (afastamento), D (tensão) for diatonic chords; "borrowed" for anything outside the key. */
export function harmonicFunction(chord: string, key: Key): HarmonicFunction {
  const p = parseChordLoose(chord);
  if (!p || !isDiatonic(chord, key)) return "borrowed";
  const table = key.mode === "minor" ? FN_MINOR : FN_MAJOR;
  return table[mod12(p.root - key.tonic)] ?? "borrowed";
}

/** PT-BR names of the functions, as shown in the UI. */
export const FUNCTION_LABELS: Record<HarmonicFunction, string> = {
  T: "repouso",
  SD: "afastamento",
  D: "tensão",
  borrowed: "emprestado",
};

export interface ChordOrigin {
  kind: "diatonic" | "secondary" | "borrowed" | "chromatic";
  /** PT-BR explanation, e.g. "dominante secundária (V do ii)", "emprestado de Sol menor". */
  label: string;
}

/** Where a chord comes from relative to the key. */
export function chordOrigin(chord: string, key: Key): ChordOrigin {
  const p = parseChordLoose(chord);
  if (!p) return { kind: "chromatic", label: "desconhecido" };
  if (isDiatonic(chord, key)) return { kind: "diatonic", label: "do tom" };
  const iv = QUALITIES[p.quality];
  const secondary = (): ChordOrigin | null => {
    if (!iv.includes(4) || iv.includes(11) || iv.includes(8)) return null;
    const target = mod12(p.root + 5);
    const ti = mod12(target - key.tonic);
    const scale = key.mode === "minor" ? MINOR_SCALE : MAJOR_SCALE;
    const d = scale.indexOf(ti);
    if (d < 0 || ti === 0 || triadOn(scale, d) === "dim") return null;
    const name = spellInKey(target, key) + triadOn(scale, d);
    return { kind: "secondary", label: `dominante secundária (V do ${romanNumeral(name, key)})` };
  };
  const pcs = chordPcs(chord);
  const tonicPt = notePt(keyTonicName(key));
  const borrowed = (modes: number[]): ChordOrigin | null => {
    for (const m of modes) {
      const sc = MODES[m].intervals.map((x) => mod12(key.tonic + x));
      if (!pcs.every((x) => sc.includes(x))) continue;
      if (m === 4) return { kind: "borrowed", label: `emprestado de ${tonicPt} menor` };
      if (m === 1) return { kind: "borrowed", label: `emprestado de ${tonicPt} maior` };
      return { kind: "borrowed", label: `emprestado do modo ${MODES[m].name.split(" ")[0].toLowerCase()}` };
    }
    return null;
  };
  // Dominant sevenths read first as secondary dominants (D7 in C = V do V); plain triads first as
  // modal borrowing (D in C = II lídio, D in Am = IV dórico).
  const common = key.mode === "minor" ? [3, 1, 5] : [4, 2, 3, 5, 0];
  const rare = key.mode === "minor" ? [2, 0, 6] : [6];
  const isDom7 = iv.includes(4) && iv.includes(10);
  return (
    (isDom7 ? secondary() ?? borrowed(common) : borrowed(common) ?? secondary()) ??
    borrowed(rare) ?? { kind: "chromatic", label: "cromático" }
  );
}

/** 0–1 harmonic tension: tonic low, subdominant mid, dominant high, borrowed mid-high. */
export function tension(chord: string, key: Key): number {
  const p = parseChordLoose(chord);
  if (!p) return 0.5;
  const fn = harmonicFunction(chord, key);
  const i = mod12(p.root - key.tonic);
  let t: number;
  if (fn === "T") t = i === 0 ? 0.1 : 0.25;
  else if (fn === "SD") t = 0.45;
  else if (fn === "D") t = i === 7 ? 0.8 : i === 11 ? 0.85 : 0.65;
  else t = chordOrigin(chord, key).kind === "secondary" ? 0.7 : 0.6;
  const q = p.quality;
  if (fn === "D" && hasSeventh(q)) t += 0.1;
  if (["dim", "dim7", "aug", "7#9", "7b9"].includes(q)) t += 0.1;
  if (triadKind(q) === "sus") t += 0.05;
  return Math.round(Math.min(1, Math.max(0, t)) * 100) / 100;
}

// ─── Key detection ───────────────────────────────────────────────────────────

export interface KeyCandidate {
  tonic: number;
  mode: Mode;
  score: number;
  /** score / (score + best competing score), 0–1. */
  confidence: number;
}

/**
 * Ranks all 24 keys for a list of chords: +2 per diatonic chord (−2 per chord outside), +3 if the last chord is the tonic,
 * +1 if the first is, +3 per V→I cadence, +1 per dominant 7th on V. Unparseable chords are ignored; [] when none parse.
 */
export function detectKey(chords: string[]): KeyCandidate[] {
  const parsed = chords
    .map((name) => ({ name, p: parseChordLoose(name) }))
    .filter((x): x is { name: string; p: ParsedChord } => x.p !== null);
  if (!parsed.length) return [];
  const results: Array<KeyCandidate & { seen: boolean }> = [];
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const mode of ["major", "minor"] as Mode[]) {
      const key: Key = { tonic, mode };
      let score = 0;
      let seen = false;
      parsed.forEach((x, i) => {
        const dia = isDiatonic(x.name, key);
        score += dia ? 2 : -2;
        const isTonic = dia && x.p.root === tonic;
        if (!isTonic) return;
        seen = true;
        if (i === parsed.length - 1) score += 3;
        if (i === 0) score += 1;
        const prev = i > 0 ? parsed[i - 1].p : null;
        if (prev && mod12(prev.root - tonic) === 7 && triadKind(prev.quality) === "major") score += 3;
      });
      // A dominant 7th on the key's V is strong evidence for that key.
      score += parsed.filter((x) => mod12(x.p.root - tonic) === 7 && QUALITIES[x.p.quality].includes(4) && QUALITIES[x.p.quality].includes(10)).length;
      results.push({ tonic, mode, score, confidence: 0, seen });
    }
  }
  results.sort(
    (a, b) =>
      b.score - a.score || Number(b.seen) - Number(a.seen) || (a.mode === b.mode ? 0 : a.mode === "major" ? -1 : 1) || a.tonic - b.tonic,
  );
  return results.map((r, i) => {
    const mine = Math.max(0, r.score);
    const other = Math.max(0, i === 0 ? results[1].score : results[0].score);
    const confidence = mine + other > 0 ? Math.round((mine / (mine + other)) * 100) / 100 : 0;
    return { tonic: r.tonic, mode: r.mode, score: r.score, confidence };
  });
}

/** The 7 diatonic chords of a key (natural minor for minor keys), as triads or sevenths. */
export function diatonicChords(key: Key, sevenths = false): Array<{ chord: string; roman: string; fn: HarmonicFunction }> {
  const scale = key.mode === "minor" ? MINOR_SCALE : MAJOR_SCALE;
  const letter = tonicLetter(key);
  return scale.map((iv, d) => {
    const q = sevenths ? seventhOn(scale, d) : triadOn(scale, d);
    const chord = letterSpell(letter + d, key.tonic + iv, key) + q;
    return { chord, roman: romanNumeral(chord, key), fn: harmonicFunction(chord, key) };
  });
}

// ─── Feelings → substitutions ────────────────────────────────────────────────

export const FEELINGS: Array<{ id: string; label: string }> = [
  { id: "triste", label: "Mais triste" },
  { id: "alegre", label: "Mais alegre" },
  { id: "tensao", label: "Mais tensão" },
  { id: "calmo", label: "Mais calmo" },
  { id: "brilho", label: "Mais brilho" },
  { id: "sombrio", label: "Sombrio" },
  { id: "nostalgico", label: "Nostálgico" },
  { id: "esperancoso", label: "Esperançoso" },
  { id: "sonhador", label: "Sonhador" },
  { id: "romantico", label: "Romântico" },
  { id: "misterioso", label: "Misterioso" },
  { id: "epico", label: "Épico" },
  { id: "pesado", label: "Pesado" },
  { id: "blues", label: "Blues" },
  { id: "jazz", label: "Jazz" },
  { id: "bossa", label: "Bossa nova" },
  { id: "surpresa", label: "Surpresa" },
];

export interface Substitution {
  chord: string;
  roman: string;
  title: string;
  why: string;
  inKey: boolean;
}

interface SubCtx {
  r: number;
  q: string;
  kind: TriadKind;
  key: Key;
  /** PT-BR tonic name ("Sol"). */
  tonicPt: string;
}
type Txt = string | ((c: SubCtx) => string);
interface SubRule {
  /** Offset from the selected chord's root ("chord") or from the key's tonic ("key"). */
  at: "chord" | "key";
  off: number;
  q: string | ((c: SubCtx) => string);
  title: Txt;
  why: Txt;
  only?: Mode;
  when?: (c: SubCtx) => boolean;
}
type RuleOpts = Pick<SubRule, "only" | "when">;
const onChord = (off: number, q: SubRule["q"], title: Txt, why: Txt, o: RuleOpts = {}): SubRule => ({ at: "chord", off, q, title, why, ...o });
const onKey = (off: number, q: SubRule["q"], title: Txt, why: Txt, o: RuleOpts = {}): SubRule => ({ at: "key", off, q, title, why, ...o });
const MAJ: RuleOpts = { only: "major" };
const MIN: RuleOpts = { only: "minor" };
const isMinorChord = (c: SubCtx): boolean => c.kind === "minor";
const isMajorChord = (c: SubCtx): boolean => c.kind === "major";
const notMinorChord = (c: SubCtx): boolean => c.kind !== "minor" && c.kind !== "dim";
const byThird = (maj: string, min: string) => (c: SubCtx): string => (c.kind === "minor" ? min : maj);

const RULES: Record<string, SubRule[]> = {
  triste: [
    onChord(0, "m", "Versão menor", "Troca a 3ª maior pela menor: mesmo lugar, cor mais melancólica.", { when: notMinorChord }),
    onChord(9, "m", "Relativa menor", "Mesmas notas quase todas, mas com centro menor: mais introspectivo.", { when: isMajorChord }),
    onKey(5, "m", "iv menor emprestado", (c) => `Vem do ${c.tonicPt} menor. Clássico agridoce de balada.`, MAJ),
    onKey(9, "m", "vi no lugar", "Leva o trecho para o lado menor do tom.", MAJ),
    onKey(5, "m", "iv menor", "O iv do tom menor: clássico agridoce de balada.", MIN),
    onKey(0, "m", "i no lugar", "Pousa na tônica menor: o ponto mais introspectivo do tom.", MIN),
    onChord(0, "m7", "Menor com 7ª", "A 7ª deixa a tristeza mais macia, quase resignada.", { when: isMinorChord }),
  ],
  alegre: [
    onChord(0, "", "Versão maior", "Troca a 3ª menor pela maior: mesmo lugar, cor mais luminosa.", { when: isMinorChord }),
    onChord(0, "6", "Com 6ª", "Doce e ensolarado, pop clássico.", { when: notMinorChord }),
    onChord(0, byThird("add9", "madd9"), "Com 9ª", "Abre o acorde e deixa tudo mais leve."),
    onKey(5, "", "IV no lugar", "Sai do drama e fica no “dia claro” do tom.", MAJ),
    onKey(3, "", "bIII (relativo maior)", "Vai para o relativo maior: o céu abre sem sair do tom.", MIN),
    onKey(5, "", "IV maior (dórico)", "O iv vira maior, emprestado do dórico: a música sorri.", MIN),
  ],
  tensao: [
    onChord(
      0,
      "7",
      (c) => (c.kind === "minor" ? "Vira dominante (7)" : "Com 7ª"),
      (c) =>
        c.kind === "minor"
          ? "3ª maior e 7ª menor: cria vontade de andar para o próximo acorde."
          : "A 7ª menor cria vontade de andar para o próximo acorde.",
      { when: (c) => c.kind !== "dim" },
    ),
    onChord(0, "7sus4", "Suspenso com 7ª", "Segura a resolução: fica no ar antes de cair."),
    onKey(11, "dim", "vii° no lugar", "Faz o papel do V sem a fundamental: mais instável, pede resolução."),
    onKey(7, "7", "V7 no lugar", "A dominante com 7ª: a maior tensão do tom, pede a volta para casa.", MAJ),
    onKey(7, "7", "V7 (menor harmônica)", "O V maior com 7ª puxa com força de volta para a tônica menor.", MIN),
  ],
  calmo: [
    onChord(0, "sus2", "sus2", "Sem a tensão da terça: tranquilo."),
    onKey(0, "maj7", "Imaj7", "Repouso total, macio.", MAJ),
    onKey(4, "m7", "iii7", "Suave, sem pressa.", MAJ),
    onKey(0, "m7", "i7", "Repouso macio na tônica menor.", MIN),
    onKey(3, "maj7", "bIIImaj7", "Suave e aberto, sem pressa.", MIN),
  ],
  brilho: [
    onChord(0, "sus2", "Sem terça (sus2)", "Nem maior nem menor: aberto, moderno, “indie”."),
    onChord(0, byThird("add9", "madd9"), "Com 9ª", "Adiciona brilho sem mudar a função do acorde."),
    onKey(2, "", "II maior (cor lídia)", "Empresta do modo lídio: soa sonhador, flutuante.", MAJ),
    onKey(5, "", "IV maior (cor dórica)", "Empresta do modo dórico: o iv vira maior e a cor clareia.", MIN),
  ],
  sombrio: [
    onKey(1, "", "bII (frígio)", "Meio tom acima da tônica: drama, sombra."),
    onChord(0, "dim", "Diminuto", "Tira o chão: soa ameaçador."),
    onKey(8, "m", "bvi menor", "Escuro, de trilha de suspense."),
  ],
  nostalgico: [
    onKey(5, "m", "iv menor", "O maior que vira menor: saudade pura.", MAJ),
    onKey(5, "m6", "iv com 6ª", "O iv com a 6ª maior do dórico: saudade com um raio de luz.", MIN),
    onChord(0, byThird("maj7", "m7"), (c) => (c.kind === "minor" ? "Com 7ª" : "Com 7ª maior"), "Doce e saudoso, cara de fim de tarde."),
    onKey(8, "maj7", "bVImaj7", "Memória distante, comum em baladas."),
  ],
  esperancoso: [
    onKey(5, "add9", "IVadd9", "Abre como um nascer do sol.", MAJ),
    onKey(3, "add9", "bIIIadd9", "O relativo maior com 9ª: abre como um nascer do sol.", MIN),
    onKey(10, "", "bVII", "Levanta, sensação de “vai dar certo”."),
    onChord(0, "sus4", "sus4 que resolve", "Segura e solta: alívio."),
  ],
  sonhador: [
    onKey(2, "", "II maior (lídio)", "A 4ª aumentada tira o chão: flutua.", MAJ),
    onKey(5, "", "IV maior (dórico)", "A 6ª maior do dórico clareia o menor: flutua.", MIN),
    onChord(0, "sus2", "sus2", "Sem terça: etéreo, aberto."),
    onKey(4, "m7", "iii7", "Suave e nebuloso.", MAJ),
    onKey(3, "maj7", "bIIImaj7", "Suave e nebuloso.", MIN),
  ],
  romantico: [
    onChord(0, byThird("maj7", "m7"), (c) => (c.kind === "minor" ? "Menor com 7ª" : "Com 7ª maior"), "Aveludado, de canção de amor."),
    onKey(9, "m7", "vi7", "Íntimo, “olhos nos olhos”.", MAJ),
    onKey(3, "maj7", "bIIImaj7", "O relativo maior com 7ª maior: íntimo, “olhos nos olhos”.", MIN),
    onKey(4, "7", "III7 (V do vi)", "Puxa para o vi: clássico de bolero e balada.", MAJ),
    onKey(7, "7", "V7 (menor harmônica)", "Puxa de volta para a tônica: clássico de bolero e tango.", MIN),
  ],
  misterioso: [
    onChord(0, "sus4", "sus4", "Não resolve: deixa uma pergunta no ar."),
    onChord(0, "aug", "Aumentado", "Estranho, de suspense."),
    onKey(3, "m", "biii menor", "Fora do lugar esperado: enigmático.", MAJ),
    onKey(11, "dim7", "vii°7", "Diminuto simétrico: ninguém sabe para onde vai.", MIN),
  ],
  epico: [
    onKey(10, "", "bVII emprestado", "Do modo mixolídio/menor: rock, épico, “vitória”.", MAJ),
    onKey(8, "", "bVI emprestado", "Grandioso, de trilha sonora. Ótimo antes do bVII → I.", MAJ),
    onKey(3, "", "bIII emprestado", "Outro empréstimo do menor: grandioso, de hino.", MAJ),
    onKey(10, "", "bVII", "O VII do menor natural: rock, épico, “vitória”.", MIN),
    onKey(8, "", "bVI", "Grandioso, de trilha sonora. Ótimo antes do bVII → i.", MIN),
    onKey(0, "", "I maior (picardia)", "Troca a tônica menor pela maior: soa como vitória.", MIN),
  ],
  pesado: [
    onChord(0, "5", "Power chord", "Só fundamental e 5ª: direto, pede distorção."),
    onKey(1, "5", "bII5", "Meio tom acima: metal."),
    onKey(3, "5", "bIII5", "Riff de rock pesado."),
  ],
  blues: [
    onChord(0, "7", "Dominante (7)", "No blues todo acorde vira dominante."),
    onKey(5, "7", "IV7", "O IV com 7ª: puro blues.", MAJ),
    onKey(5, "m7", "iv7", "O iv com 7ª: o blues menor.", MIN),
    onChord(0, "7#9", "7(#9)", "O acorde “Hendrix”: sujo e pesado."),
  ],
  jazz: [
    onChord(
      0,
      (c) => (c.kind === "minor" ? "m9" : isDiatonic(spell(c.r) + "maj7", c.key) ? "maj9" : "9"),
      "Com 9ª",
      "Cor de jazz e soul sem mudar a função.",
    ),
    onKey(2, "m7", "ii7 (preparação)", "Troca a força do V pela suavidade do ii7: cara de jazz.", MAJ),
    onKey(2, "m7b5", "iiø (preparação)", "Prepara o V como no jazz menor: iiø – V – i.", MIN),
    onChord(0, "13", "Com 13ª", "Cheio de cor, bem sofisticado.", { when: notMinorChord }),
  ],
  bossa: [
    onChord(0, byThird("6/9", "m6"), byThird("6/9", "m6"), (c) =>
      c.kind === "minor" ? "Menor com 6ª: cor típica da bossa, macia." : "Assinatura da bossa nova: macio e aberto.",
    ),
    onChord(0, byThird("9", "m9"), byThird("7(9)", "m7(9)"), "Balanço de samba e bossa."),
    onKey(11, "m7b5", "viiø (meio-diminuto)", "Passagem típica de bossa.", MAJ),
    onKey(2, "m7b5", "iiø (meio-diminuto)", "Passagem típica de bossa em tom menor.", MIN),
  ],
  surpresa: [
    onChord(6, "7", "Substituto tritonal", "Divide as notas-guia com o original e resolve por meio tom."),
    onChord(4, "", "Mediante cromática", "Salta uma 3ª maior: mudança de cor súbita, sem perder o chão."),
    onKey(3, "", "bIII emprestado", "Virada inesperada, muito usada no pop e no rock.", MAJ),
    onKey(1, "", "bII (napolitano)", "Virada inesperada: o acorde napolitano, meio tom acima da tônica.", MIN),
  ],
};

/**
 * Up to 3 substitutions for `chordName` in `key` that push toward a feeling (see FEELINGS).
 * Deduped; the original chord is never suggested. [] for an unknown feeling or chord.
 */
export function substitutions(chordName: string, key: Key, feelingId: string): Substitution[] {
  const p = parseChordLoose(chordName);
  const rules = RULES[feelingId];
  if (!p || !rules) return [];
  const ctx: SubCtx = { r: p.root, q: p.quality, kind: triadKind(p.quality), key, tonicPt: notePt(keyTonicName(key)) };
  const norm = chordName.trim().replace(/♯/g, "#").replace(/♭/g, "b");
  const typed = parseNotePrefix(norm);
  const rootText =
    typed && Math.abs(typed.accidental) <= 1 ? norm[0].toUpperCase() + norm.slice(1, typed.length) : spellInKey(p.root, key);
  const seen = new Set<string>([`${p.root}:${p.quality}`]);
  const out: Substitution[] = [];
  for (const rule of rules) {
    if (out.length >= 3) break;
    if (rule.only && rule.only !== key.mode) continue;
    if (rule.when && !rule.when(ctx)) continue;
    const root = mod12((rule.at === "chord" ? p.root : key.tonic) + rule.off);
    const q = typeof rule.q === "function" ? rule.q(ctx) : rule.q;
    const id = `${root}:${q}`;
    if (seen.has(id)) continue;
    seen.add(id);
    // Same root as the chord being replaced: keep the user's spelling (F stays F even in F# minor).
    const chord = (root === p.root ? rootText : spellInKey(root, key)) + q;
    out.push({
      chord,
      roman: romanNumeral(chord, key),
      title: typeof rule.title === "function" ? rule.title(ctx) : rule.title,
      why: typeof rule.why === "function" ? rule.why(ctx) : rule.why,
      inKey: isDiatonic(chord, key),
    });
  }
  return out;
}

// ─── Modes (brightness) ──────────────────────────────────────────────────────

export interface ModeInfo {
  id: string;
  name: string;
  short: string;
  intervals: number[];
  mood: string;
  tip: string;
}

/** Bright → dark. */
export const MODES: ModeInfo[] = [
  {
    id: "lydian",
    name: "Lídio",
    short: "Líd",
    intervals: [0, 2, 4, 6, 7, 9, 11],
    mood: "sonhador, flutuante",
    tip: "A nota que define é a 4ª aumentada. O acorde-assinatura é o II maior: experimente trocar o IV por ele.",
  },
  {
    id: "ionian",
    name: "Jônio (maior)",
    short: "Maior",
    intervals: [0, 2, 4, 5, 7, 9, 11],
    mood: "alegre, resolvido",
    tip: "O tom maior “normal”, a referência: tudo resolve na tônica.",
  },
  {
    id: "mixolydian",
    name: "Mixolídio",
    short: "Mixo",
    intervals: [0, 2, 4, 5, 7, 9, 10],
    mood: "solar, rock, despreocupado",
    tip: "A 7ª abaixa meio tom: o V vira menor e a resolução fica menos “obrigatória”. Muito usado no rock.",
  },
  {
    id: "dorian",
    name: "Dórico",
    short: "Dór",
    intervals: [0, 2, 3, 5, 7, 9, 10],
    mood: "melancólico com esperança",
    tip: "Menor, mas o IV continua maior. Soa triste e com groove ao mesmo tempo.",
  },
  {
    id: "aeolian",
    name: "Eólio (menor)",
    short: "Menor",
    intervals: [0, 2, 3, 5, 7, 8, 10],
    mood: "triste, introspectivo",
    tip: "O tom menor natural: tudo escurece, iv e v ficam menores.",
  },
  {
    id: "phrygian",
    name: "Frígio",
    short: "Frí",
    intervals: [0, 1, 3, 5, 7, 8, 10],
    mood: "sombrio, tenso, flamenco",
    tip: "A 2ª menor dá o sabor espanhol/metal. O V vira diminuto.",
  },
  {
    id: "locrian",
    name: "Lócrio",
    short: "Lóc",
    intervals: [0, 1, 3, 5, 6, 8, 10],
    mood: "instável, inquietante",
    tip: "O próprio I é diminuto: não tem casa firme. Use como cor, raramente como base.",
  },
];

/** Index in MODES of the key's own mode (Jônio for major, Eólio for minor). */
export function modeIndexOf(key: Key): number {
  return key.mode === "minor" ? 4 : 1;
}

/** The mode's tip with the key's actual notes filled in ("…4ª aumentada (C#)…" for G). */
export function modeTip(key: Key, modeIndex: number): string {
  const L = tonicLetter(key);
  const n = (iv: number, deg: number): string => letterSpell(L + deg, key.tonic + iv, key, true);
  switch (modeIndex) {
    case 0:
      return `A nota que define é a 4ª aumentada (${n(6, 3)}). O acorde-assinatura é o II maior (${n(2, 1)}): experimente trocar o ${n(5, 3)} por ${n(2, 1)}.`;
    case 2:
      return `A 7ª abaixa (${n(11, 6)}→${n(10, 6)}): o V vira menor e a resolução fica menos “obrigatória”. Muito usado no rock.`;
    case 3:
      return `Menor, mas o IV continua maior (${n(5, 3)}). Soa triste e com groove ao mesmo tempo.`;
    case 5:
      return `A 2ª menor (${n(1, 1)}) dá o sabor espanhol/metal. O V vira diminuto.`;
    default:
      return MODES[modeIndex]?.tip ?? "";
  }
}

function triadOn(scale: number[], d: number): string {
  const r = scale[d];
  const t3 = mod12(scale[(d + 2) % 7] - r);
  const t5 = mod12(scale[(d + 4) % 7] - r);
  if (t3 === 4) return t5 === 8 ? "aug" : "";
  return t5 === 6 ? "dim" : "m";
}

function seventhOn(scale: number[], d: number): string {
  const t = triadOn(scale, d);
  const t7 = mod12(scale[(d + 6) % 7] - scale[d]);
  if (t === "") return t7 === 11 ? "maj7" : "7";
  if (t === "m") return t7 === 10 ? "m7" : "m";
  if (t === "dim") return t7 === 10 ? "m7b5" : "dim7";
  return t;
}

export interface ReharmonizedChord {
  chord: string;
  roman: string;
  changed: boolean;
}

/**
 * Rewrites a progression in another mode with the same tonic, keeping each chord's scale degree.
 * Only degrees whose chord differs between the key's mode and the new one are rewritten (as triads, or
 * diatonic sevenths when the original had a 7th; power chords stay power chords). Chromatic chords are kept.
 */
export function reharmonizeDetailed(chords: string[], key: Key, modeIndex: number): ReharmonizedChord[] {
  const base = key.mode === "minor" ? MINOR_SCALE : MAJOR_SCALE;
  const target = MODES[modeIndex]?.intervals ?? base;
  const L = tonicLetter(key);
  return chords.map((chord) => {
    const p = parseChordLoose(chord);
    if (!p) return { chord, roman: "?", changed: false };
    const d = base.indexOf(mod12(p.root - key.tonic));
    const seventh = hasSeventh(p.quality);
    const shape = (sc: number[]): string => (seventh ? seventhOn(sc, d) : triadOn(sc, d));
    if (d < 0 || (base[d] === target[d] && shape(base) === shape(target))) {
      return { chord, roman: romanNumeral(chord, key), changed: false };
    }
    const root = mod12(key.tonic + target[d]);
    const q = p.quality === "5" ? "5" : shape(target);
    let bassText = "";
    let bass: number | undefined;
    if (p.bass !== undefined) {
      const bd = base.indexOf(mod12(p.bass - key.tonic));
      bass = bd >= 0 ? mod12(key.tonic + target[bd]) : p.bass;
      bassText = "/" + (bd >= 0 ? letterSpell(L + bd, bass, key) : spellInKey(bass, key));
    }
    const name = letterSpell(L + d, root, key) + q + bassText;
    const changed = root !== p.root || q !== p.quality || bass !== p.bass;
    return { chord: name, roman: romanNumeral(name, key), changed };
  });
}

/** Chord names of `chords` rewritten in MODES[modeIndex] (same tonic, same degrees). */
export function reharmonize(chords: string[], key: Key, modeIndex: number): string[] {
  return reharmonizeDetailed(chords, key, modeIndex).map((c) => c.chord);
}

/** The 7 notes of the key's tonic in MODES[modeIndex]; `changed` marks notes that differ from the key's own scale. */
export function modeScale(key: Key, modeIndex: number): Array<{ note: string; changed: boolean }> {
  const base = key.mode === "minor" ? MINOR_SCALE : MAJOR_SCALE;
  const target = MODES[modeIndex]?.intervals ?? base;
  const L = tonicLetter(key);
  return target.map((iv, d) => ({ note: letterSpell(L + d, key.tonic + iv, key, true), changed: iv !== base[d] }));
}

// ─── Progression mood ────────────────────────────────────────────────────────

export interface ProgressionMood {
  tags: string[];
  text: string;
  /** Matched pattern ("I–V–vi–IV"…) or null for the generic description. */
  pattern: string | null;
}

const PATTERNS: Array<{ seq: string[]; tags: string[]; text: string }> = [
  { seq: ["I", "V", "vi", "IV"], tags: ["pop", "otimista", "emotivo"], text: "A progressão de mil hits do pop: alegre, mas com uma pontada de emoção no vi." },
  { seq: ["vi", "IV", "I", "V"], tags: ["pop", "melancólico", "épico"], text: "Os mesmos acordes do I–V–vi–IV começando no vi: mais melancólico e grandioso." },
  { seq: ["i", "bVI", "bIII", "bVII"], tags: ["melancólico", "épico", "rock"], text: "O lado menor dos “quatro acordes do pop”: melancólico e épico, cara de rock alternativo." },
  { seq: ["I", "vi", "IV", "V"], tags: ["anos 50", "nostálgico", "doce"], text: "A progressão “doo-wop” dos anos 50: doce, nostálgica e romântica." },
  { seq: ["I", "vi", "ii", "V"], tags: ["jazz", "nostálgico", "circular"], text: "O turnaround clássico: gira em círculo e sempre volta para o I com suavidade." },
  { seq: ["ii", "V", "I"], tags: ["jazz", "sofisticado", "resolvido"], text: "A cadência do jazz e da bossa: prepara, tensiona e resolve com suavidade." },
  { seq: ["ii", "V", "i"], tags: ["jazz", "dramático", "resolvido"], text: "O ii–V–i menor: cadência de jazz e bolero, tensa até resolver no i." },
  { seq: ["IV", "V", "I"], tags: ["resolvido", "cadência", "satisfatório"], text: "Cadência perfeita: afasta, tensiona e chega em casa. Soa como um final." },
  { seq: ["I", "IV", "V"], tags: ["clássico", "resolvido", "otimista"], text: "A base mais clássica do rock e do folk: sai de casa, se afasta e volta com força." },
  { seq: ["i", "bVII", "bVI"], tags: ["épico", "sombrio", "rock"], text: "Descida pelo menor natural: épica e dramática, comum no rock e em trilhas." },
  { seq: ["i", "bVI", "bVII"], tags: ["épico", "heroico", "trilha"], text: "Sobe do bVI ao bVII e volta ao i: heroico, de trilha sonora." },
  { seq: ["i", "iv", "V"], tags: ["dramático", "clássico", "menor"], text: "Menor com V maior: drama clássico, a tensão volta com força para o i." },
  { seq: ["i", "iv", "v"], tags: ["triste", "introspectivo", "folk"], text: "Tudo menor: soa melancólico e introspectivo, sem a força do V maior." },
];

const join = (seq: string[]): string => seq.join("–");

function containsRun(seq: string[], run: string[], cyclic: boolean): boolean {
  const n = seq.length;
  if (!n || run.length > n) return false;
  const limit = cyclic ? n : n - run.length + 1;
  for (let i = 0; i < limit; i++) {
    if (run.every((r, k) => seq[(i + k) % n] === r)) return true;
  }
  return false;
}

/** Short PT-BR mood tags + one explanatory sentence for a progression in a key. */
export function progressionMood(chords: string[], key: Key): ProgressionMood {
  const valid = chords.filter((c) => parseChordLoose(c) !== null);
  if (!valid.length) return { tags: [], text: "Adicione acordes para ver a cara da progressão.", pattern: null };
  const romans = valid.map((c) => romanCore(c, key));
  const cores = deriveProgression(romans);
  const seqAll: string[] = [];
  for (const r of romans) if (seqAll[seqAll.length - 1] !== r) seqAll.push(r);

  // 12-bar-ish blues: only I, IV, V moving like a blues.
  const dom7 = valid.filter((c) => {
    const p = parseChordLoose(c);
    return !!p && ["7", "9", "13", "7#9"].includes(p.quality);
  }).length;
  if (
    seqAll.length >= 5 &&
    seqAll.every((r) => r === "I" || r === "IV" || r === "V") &&
    (containsRun(seqAll, ["I", "IV", "I", "V"], false) || containsRun(seqAll, ["V", "IV", "I"], false)) &&
    (dom7 >= 1 || containsRun(seqAll, ["I", "IV", "I", "V", "IV", "I"], false))
  ) {
    return {
      tags: ["blues", "groove", "rock’n’roll"],
      text: "Cara de blues de 12 compassos: I, IV e V se revezando, de preferência com 7ª.",
      pattern: "12 compassos",
    };
  }

  const passes: Array<(seq: string[]) => boolean> = [
    (seq) => join(cores) === join(seq),
    (seq) => cores.length === seq.length && containsRun(cores, seq, true),
    (seq) => containsRun(seqAll, seq, false),
    (seq) => cores.length >= seq.length && containsRun(cores, seq, true),
  ];
  for (const pass of passes) {
    const hit = PATTERNS.find((pt) => pass(pt.seq));
    if (hit) return { tags: hit.tags, text: hit.text, pattern: join(hit.seq) };
  }

  // Generic description from the harmonic functions.
  const fns = deriveProgression(valid).map((c) => harmonicFunction(c, key));
  const first = fns[0];
  const last = fns[fns.length - 1];
  const borrowed = fns.filter((f) => f === "borrowed").length;
  const dShare = fns.filter((f) => f === "D").length / fns.length;
  const tags: string[] = [key.mode === "minor" ? "melancólico" : "luminoso"];
  if (last === "T") tags.push("resolvido");
  else if (last === "D") tags.push("em suspense");
  else tags.push("aberto");
  if (borrowed) tags.push("colorido");
  if (dShare >= 0.4) tags.push("tenso");
  else if (!fns.includes("D")) tags.push("calmo");
  const START: Record<HarmonicFunction, string> = { T: "no repouso", SD: "no afastamento", D: "na tensão", borrowed: "fora do tom" };
  const END: Record<HarmonicFunction, string> = {
    T: "termina em repouso, soando resolvida",
    SD: "termina no afastamento, soando aberta e em movimento",
    D: "termina na tensão, pedindo para voltar para casa",
    borrowed: "termina fora do tom, soando inesperada",
  };
  const extra = borrowed ? `, com ${borrowed} acorde${borrowed > 1 ? "s" : ""} de fora do tom dando cor` : "";
  return { tags: tags.slice(0, 4), text: `Começa ${START[first]} e ${END[last]}${extra}.`, pattern: null };
}

// ─── Scales & circle of fifths ───────────────────────────────────────────────

/** Scales to improvise over the key, PT-BR ("G maior pentatônica", "E menor pentatônica", "G maior (jônio)"…). */
export function scaleSuggestions(key: Key, chords: string[] = []): string[] {
  const T = keyTonicName(key);
  const parsed = chords.map((c) => ({ c, p: parseChordLoose(c) }));
  const find = (interval: number, kind: TriadKind): string | null => {
    const hit = parsed.find((x) => x.p && mod12(x.p.root - key.tonic) === interval && triadKind(x.p.quality) === kind);
    return hit ? hit.c : null;
  };
  const dom7 = parsed.filter((x) => x.p && ["7", "9", "13", "7#9"].includes(x.p.quality)).length;
  const out: string[] = [];
  if (key.mode === "major") {
    const rel = spellInKey(key.tonic + 9, key);
    out.push(`${T} maior pentatônica`, `${rel} menor pentatônica`, `${T} maior (jônio)`);
    const bVII = find(10, "major");
    if (bVII) out.push(`${T} mixolídio (por causa do ${bVII})`);
    const II = parsed.find((x) => x.p && mod12(x.p.root - key.tonic) === 2 && triadKind(x.p.quality) === "major" && !hasSeventh(x.p.quality));
    if (II) out.push(`${T} lídio (por causa do ${II.c})`);
  } else {
    const rel = spellInKey(key.tonic + 3, key);
    out.push(`${T} menor pentatônica`, `${rel} maior pentatônica`, `${T} menor natural (eólio)`);
    const IV = find(5, "major");
    if (IV) out.push(`${T} dórico (por causa do ${IV})`);
    const V = find(7, "major");
    if (V) out.push(`${T} menor harmônica (por causa do ${V})`);
  }
  if (dom7 >= 2) out.push(`${T} blues`);
  return out;
}

export interface CircleChord {
  name: string;
  pc: number;
  inKey: boolean;
  tonic: boolean;
  inProgression: boolean;
}
export interface CircleEntry {
  /** Position on the circle, 0 = C at the top, clockwise by fifths. */
  index: number;
  major: CircleChord;
  minor: CircleChord;
}

/** Circle of fifths (12 majors + relative minors) with flags for the key and, optionally, a progression. */
export function circleOfFifths(key: Key, chords: string[] = []): CircleEntry[] {
  const parsed = chords.map(parseChordLoose).filter((p): p is NonNullable<typeof p> => p !== null);
  const inProg = (root: number, minor: boolean): boolean =>
    parsed.some((p) => p.root === root && (minor ? triadKind(p.quality) === "minor" : triadKind(p.quality) === "major"));
  const entry = (root: number, minor: boolean): CircleChord => {
    const name = keyName({ tonic: root, mode: minor ? "minor" : "major" });
    return {
      name,
      pc: root,
      inKey: isDiatonic(name, key),
      tonic: key.tonic === root && (key.mode === "minor") === minor,
      inProgression: inProg(root, minor),
    };
  };
  return Array.from({ length: 12 }, (_, index) => {
    const root = mod12(index * 7);
    return { index, major: entry(root, false), minor: entry(mod12(root + 9), true) };
  });
}
