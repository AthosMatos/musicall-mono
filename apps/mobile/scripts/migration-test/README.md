# Migration test

Builds a real database with the previous schema, upgrades it with the
current schema + `src/db/migrations.ts`, and checks nothing was lost.
Run it before shipping any schema change:

```bash
./scripts/migration-test/run.sh
```

When the schema moves past v2, snapshot the then-current `src/db/schemas.ts`
next to `v1/` and add a step for it.
