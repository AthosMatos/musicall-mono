// Tiny test harness (no jest): run compiled files with node; a failure throws at done().

let passed = 0;
let failed = 0;

export function test(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
  } catch (e) {
    failed++;
    console.log(`  ✗ ${name}\n    ${e instanceof Error ? e.message : String(e)}`);
  }
}

export function ok(cond: unknown, msg = "expected truthy"): void {
  if (!cond) throw new Error(msg);
}

export function eq<T>(actual: T, expected: T, msg = ""): void {
  if (actual !== expected) throw new Error(`${msg} expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a as object).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b as object).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

export function deepEq(actual: unknown, expected: unknown, msg = ""): void {
  if (!deepEqual(actual, expected)) throw new Error(`${msg} expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

export function done(suite: string): void {
  console.log(`${suite}: ${passed} passed, ${failed} failed`);
  if (failed) throw new Error(`${suite}: ${failed} test(s) failed`);
}
