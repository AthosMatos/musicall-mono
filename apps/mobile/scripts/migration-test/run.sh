#!/bin/sh
# Compiles and runs the migration test against a throwaway database.
set -e
cd "$(dirname "$0")/../.."
OUT="$(mktemp -d)"
npx tsc --outDir "$OUT/out" --module commonjs --target es2020 --esModuleInterop --skipLibCheck --strict false scripts/migration-test/run.ts >/dev/null 2>&1 || true
ln -sf "$PWD/node_modules" "$OUT/node_modules"
node "$OUT/out/scripts/migration-test/run.js" "$OUT"
