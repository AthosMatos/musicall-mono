/**
 * Plain node test (no jest): compile with tsc to CommonJS and run the output with node.
 * Throws (exit code 1) when any check fails. Prints render timings.
 */
import {
	encodeWav16,
	ksPluck,
	midiToFreq,
	renderProgression,
	renderProgressionWav,
	voiceChord,
	wavToBase64,
	type Instrument,
	type SynthChord,
} from '../synth';

let passed = 0;
const failures: string[] = [];

function test(name: string, fn: () => void): void {
	try {
		fn();
		passed++;
	} catch (e) {
		failures.push(`✗ ${name}\n    ${(e as Error).message}`);
	}
}

function assert(cond: unknown, msg: string): void {
	if (!cond) throw new Error(msg);
}

function eq(actual: unknown, expected: unknown, msg: string): void {
	const a = JSON.stringify(actual);
	const b = JSON.stringify(expected);
	if (a !== b) throw new Error(`${msg}\n    expected: ${b}\n    actual:   ${a}`);
}

const INSTRUMENTS: Instrument[] = ['acoustic', 'electric', 'dist', 'piano', 'synth'];
// C – G – Am – F
const PROG: SynthChord[] = [
	{ root: 0, intervals: [0, 4, 7] },
	{ root: 7, intervals: [0, 4, 7] },
	{ root: 9, intervals: [0, 3, 7] },
	{ root: 5, intervals: [0, 4, 7] },
];

function ascii(b: Uint8Array, at: number, n: number): string {
	return String.fromCharCode(...Array.from(b.subarray(at, at + n)));
}

function binaryString(b: Uint8Array): string {
	let s = '';
	for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode(...Array.from(b.subarray(i, i + 4096)));
	return s;
}

/** Pitch (Hz) by autocorrelation with parabolic peak interpolation. */
function estimatePitch(x: Float32Array, sr: number, f: number, from: number, to: number): number {
	const expected = sr / f;
	const lo = Math.floor(expected * 0.8);
	const hi = Math.ceil(expected * 1.2);
	const r = (lag: number) => {
		let s = 0;
		for (let n = from; n < to; n++) s += x[n] * x[n + lag];
		return s;
	};
	let best = lo;
	let bestV = -Infinity;
	for (let lag = lo; lag <= hi; lag++) {
		const v = r(lag);
		if (v > bestV) {
			bestV = v;
			best = lag;
		}
	}
	const a = r(best - 1);
	const c = r(best + 1);
	const shift = (0.5 * (a - c)) / (a - 2 * bestV + c);
	return sr / (best + shift);
}

test('voicing: bass 40 + ((root − 4 + 12) % 12), upper = bass + 12 + interval folded below 77', () => {
	eq(voiceChord(4, [0, 4, 7], 'acoustic'), [40, 52, 56, 59], 'E major');
	eq(voiceChord(0, [0, 4, 7], 'piano'), [48, 60, 64, 67], 'C major');
	// Eb13: bass 51; 63+14 = 77 → 65, 63+17 = 80 → 68, 63+21 = 84 → 72
	eq(voiceChord(3, [0, 4, 7, 10, 14, 17, 21], 'synth'), [51, 63, 65, 67, 68, 70, 72, 73], 'Eb13 folded');
});

test('voicing: dist plays a power chord', () => {
	eq(voiceChord(9, [0, 3, 7, 10], 'dist'), [45, 52, 57], 'A power chord');
});

test('Karplus-Strong stays in tune (fractional delay)', () => {
	for (const midi of [45, 64, 76]) {
		const f = midiToFreq(midi);
		const x = ksPluck(f, 6000, 22050, 0.4985, 1);
		const est = estimatePitch(x, 22050, f, 1000, 4000);
		const cents = 1200 * Math.log2(est / f);
		assert(Math.abs(cents) < 5, `MIDI ${midi}: ${est.toFixed(2)} Hz vs ${f.toFixed(2)} Hz (${cents.toFixed(1)} cents)`);
	}
});

const timings: string[] = [];

for (const instrument of INSTRUMENTS) {
	test(`${instrument}: WAV header, length, samples, peak, render time`, () => {
		const sr = 22050;
		const t0 = performance.now();
		const wav = renderProgressionWav(PROG, { instrument });
		const ms = performance.now() - t0;
		const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
		eq(ascii(wav, 0, 4), 'RIFF', 'RIFF');
		eq(dv.getUint32(4, true), wav.length - 8, 'RIFF chunk size');
		eq(ascii(wav, 8, 4), 'WAVE', 'WAVE');
		eq(ascii(wav, 12, 4), 'fmt ', 'fmt ');
		eq(dv.getUint32(16, true), 16, 'fmt size');
		eq(dv.getUint16(20, true), 1, 'PCM');
		eq(dv.getUint16(22, true), 1, 'mono');
		eq(dv.getUint32(24, true), sr, 'sample rate');
		eq(dv.getUint32(28, true), sr * 2, 'byte rate');
		eq(dv.getUint16(32, true), 2, 'block align');
		eq(dv.getUint16(34, true), 16, 'bits');
		eq(ascii(wav, 36, 4), 'data', 'data');
		const dataSize = dv.getUint32(40, true);
		eq(wav.length, 44 + dataSize, 'file length = 44 + data size');
		const samples = dataSize / 2;
		const seconds = samples / sr;
		// 3 chord steps of 1.15 s + the last chord ringing out (1.5–2.0 s + strum)
		assert(seconds > 3 * 1.15 + 1.4 && seconds < 3 * 1.15 + 2.3, `duration ${seconds.toFixed(2)} s`);

		const pcm = renderProgression(PROG, { instrument });
		eq(pcm.length, samples, 'float and WAV sample counts');
		let peak = 0;
		let bad = 0;
		for (let i = 0; i < pcm.length; i++) {
			if (!Number.isFinite(pcm[i])) bad++;
			else peak = Math.max(peak, Math.abs(pcm[i]));
		}
		eq(bad, 0, 'NaN/Infinity samples');
		assert(peak > 0.88 && peak < 0.9, `peak ${peak.toFixed(4)} should be ≈ −1 dBFS (0.891)`);
		let peak16 = 0;
		for (let i = 0; i < samples; i++) peak16 = Math.max(peak16, Math.abs(dv.getInt16(44 + i * 2, true)));
		assert(peak16 > 28800 && peak16 < 29500, `int16 peak ${peak16}`);
		// every chord is audible
		for (let c = 0; c < PROG.length; c++) {
			const a = Math.round(c * 1.15 * sr);
			const b = a + Math.round(0.5 * sr);
			let e = 0;
			for (let i = a; i < b; i++) e += pcm[i] * pcm[i];
			const rms = Math.sqrt(e / (b - a));
			assert(rms > 0.02, `chord ${c + 1} RMS ${rms.toFixed(4)}`);
		}
		eq(Array.from(renderProgressionWav(PROG, { instrument })), Array.from(wav), 'deterministic output');
		assert(ms < 1000, `render took ${ms.toFixed(1)} ms`);
		timings.push(`  ${instrument.padEnd(8)} ${ms.toFixed(1).padStart(6)} ms  (${seconds.toFixed(2)} s audio, ${wav.length} bytes)`);
	});
}

test('options: sample rate and seconds per chord', () => {
	const wav = renderProgressionWav(PROG.slice(0, 2), { instrument: 'piano', sampleRate: 44100, secondsPerChord: 0.5 });
	const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
	eq(dv.getUint32(24, true), 44100, 'sample rate');
	eq(dv.getUint32(28, true), 88200, 'byte rate');
	const seconds = dv.getUint32(40, true) / 2 / 44100;
	assert(seconds > 0.5 + 1.8 && seconds < 0.5 + 1.9, `duration ${seconds.toFixed(3)} s`);
});

test('empty progression → 44-byte WAV with no samples', () => {
	const wav = renderProgressionWav([], { instrument: 'acoustic' });
	eq(wav.length, 44, 'length');
	eq(new DataView(wav.buffer).getUint32(40, true), 0, 'data size');
});

test('encodeWav16 clamps and maps NaN to 0', () => {
	const wav = encodeWav16(new Float32Array([0, 1, -1, 2, -2, NaN, 0.5]), 8000);
	const dv = new DataView(wav.buffer);
	eq([0, 1, 2, 3, 4, 5, 6].map((i) => dv.getInt16(44 + i * 2, true)), [0, 32767, -32767, 32767, -32767, 0, 16384], 'samples');
});

test('wavToBase64 matches btoa', () => {
	for (const bytes of [[], [0], [0, 1], [0, 1, 2], [255, 254, 253, 252], [77, 97, 110, 0, 255]]) {
		const b = new Uint8Array(bytes);
		eq(wavToBase64(b), btoa(binaryString(b)), `bytes ${JSON.stringify(bytes)}`);
	}
	const wav = renderProgressionWav(PROG, { instrument: 'acoustic' });
	const t0 = performance.now();
	const b64 = wavToBase64(wav);
	const ms = performance.now() - t0;
	eq(b64, btoa(binaryString(wav)), 'full WAV');
	timings.push(`  base64   ${ms.toFixed(1).padStart(6)} ms  (${b64.length} chars)`);
});

console.log(`synth: ${passed} passed, ${failures.length} failed`);
if (timings.length) console.log(`render timings (4 chords @ 22050 Hz):\n${timings.join('\n')}`);
if (failures.length) {
	console.log(failures.join('\n'));
	throw new Error(`synth: ${failures.length} test(s) failed`);
}
