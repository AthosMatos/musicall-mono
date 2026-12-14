# Migration test

Builds real databases with each previous schema (`v1/`, `v2/` are frozen
copies of `src/db/schemas.ts` at that version), makes the pre-upgrade backup
the way the app does, upgrades them with the current schema +
`src/db/migrations.ts`, and checks that every object and field survived, the
backup opens with its old schema, and reopening changes nothing.
Run it before shipping any schema change:

```bash
./scripts/migration-test/run.sh
```

Cases: v1 → current in one open, and v2 → current.

When the schema moves past v3, copy the then-current `src/db/schemas.ts` to
`v3/schemas.ts` **before** editing it, and add a `v3 → current` case to
`run.ts` (keep the older cases: a phone can skip versions).
