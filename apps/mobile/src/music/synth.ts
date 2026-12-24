/**
 * Chord preview audio, rendered offline in plain JS to a 16-bit PCM mono WAV (React Native has no
 * Web Audio). The app writes the bytes to a cache file (wavToBase64 + expo-file-system) and plays
 * it with expo-audio.
 *
 * Voicing: bass MIDI = 40 + ((root − 4 + 12) % 12) (E2..D#3); upper notes = bass + 12 + interval,
 * folded down by octaves while > 76; strummed low → high (28 ms per string for guitars, 10 ms
 * piano, 0 synth). A chord is damped when the next one starts; the last one rings out.
 *
 * Instruments:
 * - acoustic: Karplus-Strong pluck (damping 0.4985), gain 0.16 → 0.001 over 1.9 s.
 * - electric: Karplus-Strong (0.4994) → one-pole low-pass 2.6 kHz.
 * - dist: power chord (bass, +7, +12), KS 0.4994 → soft clipper (1+k)x/(1+k|x|), k = 30
 *         → low-pass 3.2 kHz, lower gain.
 * - piano: additive partials (1, .45, .25, .12, .06, .03) an octave above the voicing, 6 ms
 *          attack, exponential decay to silence by 1.8 s (upper partials die sooner).
 * - synth: two band-limited saws ±7 cents → resonant 2-pole low-pass 1.7 kHz; 120 ms attack,
 *          hold, release ending at 1.5 s.
 * The mix is normalized to a −1 dBFS peak. Noise comes from a seeded PRNG: same input, same bytes.
 */

export type Instrument = 'acoustic' | 'electric' | 'dist' | 'piano' | 'synth';

/** A chord to play: root pitch class (0 = C) and intervals in semitones above it (e.g. [0, 4, 7]). */
export interface SynthChord {
	root: number;
	intervals: number[];
	/** Exact MIDI notes to play (low to high), e.g. from a chord shape on the neck; overrides root/intervals. */
	midi?: number[];
	/** Start time in seconds; default: index × secondsPerChord. */
	start?: number;
}

export interface RenderOptions {
	instrument: Instrument;
	/** Default 22050. Clamped to 8000..48000. */
	sampleRate?: number;
	/** Default 1.15. */
	secondsPerChord?: number;
	/** Let every note ring instead of damping it when the next chord starts (arpeggios, tabs). */
	ring?: boolean;
	/** Exact output length in seconds (cuts or pads the tail), e.g. for a seamless loop. */
	totalSeconds?: number;
}

interface Voice {
	strumMs: number;
	/** Natural note length (s). */
	seconds: number;
	/** Fade (s) when the next chord damps this one; 0 = no damping. */
	damp: number;
	gain: number;
}

const VOICES: Record<Instrument, Voice> = {
	acoustic: { strumMs: 28, seconds: 1.9, damp: 0.06, gain: 0.16 },
	electric: { strumMs: 28, seconds: 2.0, damp: 0.06, gain: 0.15 },
	dist: { strumMs: 28, seconds: 2.0, damp: 0.05, gain: 0.08 },
	piano: { strumMs: 10, seconds: 1.8, damp: 0.15, gain: 0.1 },
	synth: { strumMs: 0, seconds: 1.5, damp: 0, gain: 0.06 },
};

const PIANO_PARTIALS = [1, 0.45, 0.25, 0.12, 0.06, 0.03];
const PEAK = Math.pow(10, -1 / 20); // −1 dBFS
const SEED = 0x2f6b3a1d;

export function midiToFreq(midi: number): number {
	return 440 * Math.pow(2, (midi - 69) / 12);
}

/** MIDI notes played for a chord, low to high. */
export function voiceChord(root: number, intervals: number[], instrument: Instrument): number[] {
	const pc = (((Math.round(root) || 0) % 12) + 12) % 12;
	const bass = 40 + ((pc - 4 + 12) % 12);
	if (instrument === 'dist') return [bass, bass + 7, bass + 12];
	const notes = new Set<number>([bass]);
	for (const iv of intervals) {
		if (!Number.isFinite(iv)) continue;
		let m = bass + 12 + Math.round(iv);
		while (m > 76) m -= 12;
		notes.add(m);
	}
	return Array.from(notes).sort((a, b) => a - b);
}

function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * Karplus-Strong plucked string, raw (no envelope): noise-seeded ring buffer, two-point averaging
 * scaled by `damping` (0.5 = no loss), first-order all-pass for the fractional part of the period
 * so high strings stay in tune.
 */
export function ksPluck(freq: number, samples: number, sampleRate: number, damping: number, seed = SEED): Float32Array {
	const out = new Float32Array(Math.max(0, samples));
	// loop delay = N − 0.5 (averaging) + frac (all-pass) = sampleRate / freq
	const d = sampleRate / freq + 0.5;
	let n = Math.floor(d);
	let frac = d - n;
	if (frac < 0.1 && n > 2) {
		n -= 1;
		frac += 1;
	}
	if (n < 2) return out;
	const c = (1 - frac) / (1 + frac);
	const buf = new Float32Array(n);
	const rnd = mulberry32(seed);
	let mean = 0;
	for (let i = 0; i < n; i++) {
		buf[i] = rnd() * 2 - 1;
		mean += buf[i];
	}
	mean /= n;
	for (let i = 0; i < n; i++) buf[i] -= mean;
	let idx = 0;
	let apIn = 0;
	let apOut = 0;
	for (let i = 0; i < out.length; i++) {
		const next = idx + 1 === n ? 0 : idx + 1;
		const x = buf[idx];
		const avg = damping * (x + buf[next]);
		apOut = c * avg + apIn - c * apOut;
		apIn = avg;
		buf[idx] = apOut;
		out[i] = x;
		idx = next;
	}
	return out;
}

/** Gain of the damping fade: 1 until `chokeAt`, then linear down to 0 at `len`. */
function chokeGain(n: number, chokeAt: number, len: number): number {
	return n < chokeAt ? 1 : (len - n) / (len - chokeAt);
}

function pluckInto(
	out: Float32Array,
	start: number,
	len: number,
	chokeAt: number,
	fullLen: number,
	freq: number,
	sr: number,
	damping: number,
	gain: number,
	seed: number,
): void {
	const raw = ksPluck(freq, len, sr, damping, seed);
	const r = Math.pow(0.001 / gain, 1 / fullLen);
	let env = gain;
	const end = Math.min(len, out.length - start);
	for (let n = 0; n < end; n++) {
		out[start + n] += raw[n] * env * chokeGain(n, chokeAt, len);
		env *= r;
	}
}

function distChordInto(
	out: Float32Array,
	notes: number[],
	start: number,
	strum: number,
	noteLen: number,
	chokeAt: number,
	damp: number,
	sr: number,
	gain: number,
	seed: number,
): void {
	const fullLen = strum * (notes.length - 1) + noteLen;
	const len = Math.min(fullLen, chokeAt + damp);
	if (len <= 0) return;
	const bus = new Float32Array(len);
	notes.forEach((m, i) => {
		const off = i * strum;
		if (off >= len) return;
		const raw = ksPluck(midiToFreq(m), len - off, sr, 0.4994, seed + i * 7919);
		for (let n = 0; n < raw.length; n++) bus[off + n] += raw[n] * 0.6;
	});
	const k = 30;
	const end = Math.min(len, out.length - start);
	for (let n = 0; n < end; n++) {
		const x = bus[n];
		const y = ((1 + k) * x) / (1 + k * Math.abs(x));
		const t = 1 - n / fullLen; // the clipper sustains; this shapes the fade to silence
		out[start + n] += y * gain * t * t * chokeGain(n, chokeAt, len);
	}
}

function pianoInto(out: Float32Array, start: number, len: number, chokeAt: number, fullLen: number, midi: number, sr: number, gain: number): void {
	const f0 = midiToFreq(midi + 12);
	const tone = new Float32Array(len);
	const base = Math.pow(0.001, 1 / fullLen);
	for (let p = 0; p < PIANO_PARTIALS.length; p++) {
		const f = f0 * (p + 1);
		if (f >= 0.45 * sr) break;
		const w = (2 * Math.PI * f) / sr;
		const c2 = 2 * Math.cos(w);
		const decay = Math.pow(base, 1 + 0.35 * p);
		let amp = PIANO_PARTIALS[p];
		let y0 = 0;
		let y1 = Math.sin(w);
		for (let n = 0; n < len; n++) {
			tone[n] += amp * y0;
			const y2 = c2 * y1 - y0;
			y0 = y1;
			y1 = y2;
			amp *= decay;
		}
	}
	const attack = Math.max(1, Math.round(0.006 * sr));
	const end = Math.min(len, out.length - start);
	for (let n = 0; n < end; n++) {
		const a = n < attack ? n / attack : 1;
		out[start + n] += tone[n] * gain * a * chokeGain(n, chokeAt, len);
	}
}

/** PolyBLEP residual for a band-limited saw. */
function blep(t: number, dt: number): number {
	if (t < dt) {
		const x = t / dt;
		return x + x - x * x - 1;
	}
	if (t > 1 - dt) {
		const x = (t - 1) / dt;
		return x * x + x + x + 1;
	}
	return 0;
}

function synthInto(out: Float32Array, start: number, len: number, midi: number, sr: number, gain: number, rnd: () => number): void {
	const f = midiToFreq(midi);
	const dt1 = (f * Math.pow(2, 7 / 1200)) / sr;
	const dt2 = (f * Math.pow(2, -7 / 1200)) / sr;
	let p1 = rnd();
	let p2 = rnd();
	const attack = Math.round(0.12 * sr);
	const release = Math.round(0.45 * sr);
	const holdEnd = len - release;
	const end = Math.min(len, out.length - start);
	for (let n = 0; n < end; n++) {
		const env = n < attack ? n / attack : n < holdEnd ? 1 : (len - n) / release;
		const s = 2 * p1 - 1 - blep(p1, dt1) + (2 * p2 - 1 - blep(p2, dt2));
		out[start + n] += s * env * gain;
		p1 += dt1;
		if (p1 >= 1) p1 -= 1;
		p2 += dt2;
		if (p2 >= 1) p2 -= 1;
	}
}

function onePoleLowPass(x: Float32Array, fc: number, sr: number): void {
	const a = 1 - Math.exp((-2 * Math.PI * fc) / sr);
	let y = 0;
	for (let n = 0; n < x.length; n++) {
		y += a * (x[n] - y);
		x[n] = y;
	}
}

/** RBJ biquad low-pass, transposed direct form II. */
function biquadLowPass(x: Float32Array, fc: number, q: number, sr: number): void {
	const w0 = (2 * Math.PI * fc) / sr;
	const cw = Math.cos(w0);
	const alpha = Math.sin(w0) / (2 * q);
	const a0 = 1 + alpha;
	const b0 = (1 - cw) / 2 / a0;
	const b1 = (1 - cw) / a0;
	const b2 = b0;
	const a1 = (-2 * cw) / a0;
	const a2 = (1 - alpha) / a0;
	let z1 = 0;
	let z2 = 0;
	for (let n = 0; n < x.length; n++) {
		const v = x[n];
		const y = b0 * v + z1;
		z1 = b1 * v - a1 * y + z2;
		z2 = b2 * v - a2 * y;
		x[n] = y;
	}
}

function resolveOptions(opts: RenderOptions): { inst: Instrument; sr: number; spc: number } {
	const inst: Instrument = VOICES[opts.instrument] ? opts.instrument : 'acoustic';
	const rate = opts.sampleRate;
	const sr = rate && Number.isFinite(rate) ? Math.round(Math.min(48000, Math.max(8000, rate))) : 22050;
	const s = opts.secondsPerChord;
	const spc = s && Number.isFinite(s) && s > 0 ? s : 1.15;
	return { inst, sr, spc };
}

/** One stroke of a strumming pattern over a chord. */
export interface SynthStroke extends SynthChord {
	start: number;
	/** When the chord ends (s): its strings are damped there. */
	end: number;
	/** `whole` = a single slow strum of the chord, as without a pattern. */
	stroke: 'down' | 'accent' | 'up' | 'mute' | 'whole';
	/** Index of the chord: strokes of the same chord replay the same strings. */
	chord: number;
}

const STROKE_GAIN: Record<SynthStroke['stroke'], number> = { whole: 1, accent: 1, down: 0.72, up: 0.5, mute: 0.6 };
/** Time between strings (ms); a pattern strums faster than a single chord. */
const STROKE_MS: Record<Instrument, { down: number; up: number }> = {
	acoustic: { down: 11, up: 8 },
	electric: { down: 11, up: 8 },
	dist: { down: 0, up: 0 },
	piano: { down: 4, up: 4 },
	synth: { down: 0, up: 0 },
};
/** Strings an up stroke reaches, from the highest. */
const UP_STRINGS = 4;
const MUTE_SECONDS = 0.09;

/**
 * Renders strumming patterns. A string rings until the pattern plays it again or its chord ends.
 * Each note is synthesized once (two takes, so repeats don't sound mechanical) and mixed at every
 * stroke, which keeps a whole song quick to prepare.
 */
export function renderStrokes(strokes: SynthStroke[], opts: RenderOptions): Float32Array {
	const { inst, sr } = resolveOptions(opts);
	if (!strokes.length) return new Float32Array(0);
	const v = VOICES[inst];
	const noteLen = Math.round(v.seconds * sr);
	const damp = Math.max(1, Math.round((v.damp || 0.06) * sr));
	const lastEnd = Math.max(...strokes.map((s) => s.end));
	const total = Math.round((opts.totalSeconds && opts.totalSeconds > 0 ? opts.totalSeconds : lastEnd + v.seconds * 0.6) * sr);
	const out = new Float32Array(total);
	const rnd = mulberry32(SEED);

	const cache = new Map<string, Float32Array>();
	/** A full-length note (a whole power chord for `dist`, which clips the strings together). */
	const sound = (notes: number[], mute: boolean, take: number): Float32Array => {
		const key = `${notes.join()}${mute ? 'x' : ''}:${take}`;
		const hit = cache.get(key);
		if (hit) return hit;
		const len = mute ? Math.round(MUTE_SECONDS * sr) : noteLen;
		const buf = new Float32Array(len);
		const seed = (SEED + notes[0] * 104729 + take * 7919) >>> 0;
		const m = notes[0];
		if (inst === 'dist') distChordInto(buf, notes, 0, 0, len, Infinity, 0, sr, v.gain, seed);
		else if (inst === 'piano') pianoInto(buf, 0, len, Infinity, len, m, sr, v.gain);
		else if (inst === 'synth') {
			if (!mute) synthInto(buf, 0, len, m, sr, v.gain, rnd);
		} else pluckInto(buf, 0, len, Infinity, len, midiToFreq(m), sr, mute ? 0.47 : inst === 'acoustic' ? 0.4985 : 0.4994, v.gain, seed);
		cache.set(key, buf);
		return buf;
	};

	// Per string: when it is played, and what.
	interface Hit { at: number; end: number; buf: Float32Array; gain: number }
	const strings = new Map<string, Hit[]>();
	const ordered = [...strokes].sort((a, b) => a.start - b.start);
	const lastChord = ordered[ordered.length - 1].chord;
	ordered.forEach((s, si) => {
		const notes = s.midi?.length ? [...s.midi].sort((a, b) => a - b) : voiceChord(s.root, s.intervals ?? [], inst);
		const groups = inst === 'dist' ? [notes] : notes.map((m) => [m]);
		const up = s.stroke === 'up';
		const mute = s.stroke === 'mute';
		const ms = s.stroke === 'whole' ? (inst === 'dist' ? 0 : v.strumMs) : up ? STROKE_MS[inst].up : STROKE_MS[inst].down;
		const from = up && groups.length > UP_STRINGS ? groups.length - UP_STRINGS : 0;
		// The last chord of a sequence that doesn't loop rings out.
		const end = s.chord === lastChord && !opts.totalSeconds ? total : Math.round(s.end * sr);
		for (let g = from; g < groups.length; g++) {
			const order = up ? groups.length - 1 - g : g;
			const key = `${s.chord}:${g}`;
			const list = strings.get(key) ?? [];
			list.push({ at: Math.round((s.start + (order * ms) / 1000) * sr), end, buf: sound(groups[g], mute, si % 2), gain: STROKE_GAIN[s.stroke] });
			strings.set(key, list);
		}
	});
	for (const hits of strings.values())
		hits.forEach((h, i) => {
			const stop = Math.min(h.end, hits[i + 1]?.at ?? Infinity) - h.at;
			const len = Math.min(h.buf.length, stop + damp, out.length - h.at);
			for (let n = 0; n < len; n++) out[h.at + n] += h.buf[n] * h.gain * (n < stop ? 1 : 1 - (n - stop) / damp);
		});
	return finish(out, inst, sr);
}

/** 16-bit WAV of renderStrokes. */
export function renderStrokesWav(strokes: SynthStroke[], opts: RenderOptions): Uint8Array {
	return encodeWav16(renderStrokes(strokes, opts), resolveOptions(opts).sr);
}

/** Renders a progression to mono float samples in [-1, 1], peak normalized to −1 dBFS. */
export function renderProgression(chords: SynthChord[], opts: RenderOptions): Float32Array {
	const { inst, sr, spc } = resolveOptions(opts);
	if (!chords.length) return new Float32Array(0);
	const v = VOICES[inst];
	const voicings = chords.map((c) => (c.midi?.length ? [...c.midi].sort((a, b) => a - b) : voiceChord(c.root, c.intervals ?? [], inst)));
	const strum = Math.round((v.strumMs / 1000) * sr);
	const noteLen = Math.round(v.seconds * sr);
	const damp = opts.ring ? 0 : Math.round(v.damp * sr);
	const chordStart = (i: number) => {
		const at = chords[i].start;
		return Math.round((at !== undefined && Number.isFinite(at) && at >= 0 ? at : i * spc) * sr);
	};
	const last = voicings.length - 1;
	const natural = chordStart(last) + strum * Math.max(0, voicings[last].length - 1) + noteLen + Math.round(0.02 * sr);
	const fixed = opts.totalSeconds !== undefined && Number.isFinite(opts.totalSeconds) && opts.totalSeconds > 0 ? Math.round(opts.totalSeconds * sr) : 0;
	const total = fixed || natural;
	const out = new Float32Array(total);
	const rnd = mulberry32(SEED);

	voicings.forEach((notes, ci) => {
		const start = chordStart(ci);
		// damped when the next chord starts (no damping for the last chord or the synth)
		const stopAt = ci < last && damp > 0 ? chordStart(ci + 1) : Infinity;
		const seed = (SEED + ci * 104729) >>> 0;
		if (inst === 'dist') {
			distChordInto(out, notes, start, strum, noteLen, stopAt - start, damp, sr, v.gain, seed);
			return;
		}
		notes.forEach((m, ni) => {
			const s0 = start + ni * strum;
			const chokeAt = stopAt - s0;
			const len = Math.min(noteLen, chokeAt + damp);
			if (len <= 0) return;
			if (inst === 'piano') pianoInto(out, s0, len, chokeAt, noteLen, m, sr, v.gain);
			else if (inst === 'synth') synthInto(out, s0, len, m, sr, v.gain, rnd);
			else pluckInto(out, s0, len, chokeAt, noteLen, midiToFreq(m), sr, inst === 'acoustic' ? 0.4985 : 0.4994, v.gain, seed + ni * 7919);
		});
	});
	return finish(out, inst, sr);
}

/** Tone filter, a short fade at the very end and peak normalization, in place. */
function finish(out: Float32Array, inst: Instrument, sr: number): Float32Array {
	if (inst === 'electric') onePoleLowPass(out, 2600, sr);
	else if (inst === 'dist') onePoleLowPass(out, 3200, sr);
	else if (inst === 'synth') biquadLowPass(out, 1700, 2.5, sr);

	const fade = Math.min(out.length, Math.round(0.01 * sr));
	for (let n = 0; n < fade; n++) out[out.length - 1 - n] *= n / fade;

	let peak = 0;
	for (let n = 0; n < out.length; n++) {
		const a = Math.abs(out[n]);
		if (a > peak) peak = a;
	}
	if (peak > 1e-9) {
		const g = PEAK / peak;
		for (let n = 0; n < out.length; n++) out[n] *= g;
	}
	return out;
}

function writeAscii(b: Uint8Array, at: number, s: string): void {
	for (let i = 0; i < s.length; i++) b[at + i] = s.charCodeAt(i);
}

/** 16-bit PCM mono WAV: 44-byte header + little-endian samples (clamped, NaN → 0). */
export function encodeWav16(samples: Float32Array, sampleRate: number): Uint8Array {
	const sr = Math.round(sampleRate);
	const dataSize = samples.length * 2;
	const bytes = new Uint8Array(44 + dataSize);
	const dv = new DataView(bytes.buffer);
	writeAscii(bytes, 0, 'RIFF');
	dv.setUint32(4, 36 + dataSize, true);
	writeAscii(bytes, 8, 'WAVE');
	writeAscii(bytes, 12, 'fmt ');
	dv.setUint32(16, 16, true); // fmt chunk size
	dv.setUint16(20, 1, true); // PCM
	dv.setUint16(22, 1, true); // mono
	dv.setUint32(24, sr, true);
	dv.setUint32(28, sr * 2, true); // byte rate
	dv.setUint16(32, 2, true); // block align
	dv.setUint16(34, 16, true); // bits per sample
	writeAscii(bytes, 36, 'data');
	dv.setUint32(40, dataSize, true);
	for (let i = 0, o = 44; i < samples.length; i++, o += 2) {
		let x = samples[i];
		if (!(x === x)) x = 0;
		else if (x > 1) x = 1;
		else if (x < -1) x = -1;
		const s = Math.round(x * 32767);
		bytes[o] = s & 0xff;
		bytes[o + 1] = (s >> 8) & 0xff;
	}
	return bytes;
}

/** Renders a chord progression to WAV bytes (16-bit PCM mono). Empty input gives a 44-byte, 0-sample WAV. */
export function renderProgressionWav(chords: SynthChord[], opts: RenderOptions): Uint8Array {
	return encodeWav16(renderProgression(chords, opts), resolveOptions(opts).sr);
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Standard base64 (with padding) without Buffer/btoa. */
export function wavToBase64(bytes: Uint8Array): string {
	const lut = new Uint8Array(64);
	for (let i = 0; i < 64; i++) lut[i] = B64.charCodeAt(i);
	const n = bytes.length;
	const codes = new Uint8Array(Math.ceil(n / 3) * 4);
	const full = n - (n % 3);
	let j = 0;
	for (let i = 0; i < full; i += 3) {
		const v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
		codes[j++] = lut[v >> 18];
		codes[j++] = lut[(v >> 12) & 63];
		codes[j++] = lut[(v >> 6) & 63];
		codes[j++] = lut[v & 63];
	}
	if (n - full === 1) {
		const v = bytes[full] << 16;
		codes[j++] = lut[v >> 18];
		codes[j++] = lut[(v >> 12) & 63];
		codes[j++] = 61; // '='
		codes[j++] = 61;
	} else if (n - full === 2) {
		const v = (bytes[full] << 16) | (bytes[full + 1] << 8);
		codes[j++] = lut[v >> 18];
		codes[j++] = lut[(v >> 12) & 63];
		codes[j++] = lut[(v >> 6) & 63];
		codes[j++] = 61;
	}
	const parts: string[] = [];
	const CHUNK = 4096;
	for (let i = 0; i < codes.length; i += CHUNK) {
		parts.push(String.fromCharCode.apply(null, codes.subarray(i, i + CHUNK) as unknown as number[]));
	}
	return parts.join('');
}
