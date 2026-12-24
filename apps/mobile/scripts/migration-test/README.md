# Migration test

Builds real databases with each previous schema (`v1/`, `v2/`, `v3/` are frozen
copies of `src/db/schemas.ts` at that version), makes the pre-upgrade backup
the way the app does, upgrades them with the current schema +
`src/db/migrations.ts`, and checks that every object and field survived, the
backup opens with its old schema, and reopening changes nothing.
Run it before shipping any schema change:

```bash
./scripts/migration-test/run.sh
```

Cases: v1 → current in one open, v2 → current, and v3 → current (also the
parts' Sheets: `saveSheet`, `startPartSheet` and `restoreSheets`).

When the schema moves past v4, copy the then-current `src/db/schemas.ts` to
`v4/schemas.ts` **before** editing it, and add a `v4 → current` case to
`run.ts` (keep the older cases: a phone can skip versions).
