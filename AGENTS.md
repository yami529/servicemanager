# Agent Notes

## Prisma Schema Workflow

This project is migrating to split Prisma schemas under `prisma/schema/active/`.
The monolithic `prisma/schema.prisma` is generated from those split files by
`scripts/merge-prisma-schema.mjs`.

**Always use the npm scripts that run the merge step first.** Do not run raw
`prisma` commands directly unless you are intentionally bypassing the merge
because `prisma/schema.prisma` is already correct.

```bash
# Push schema changes to the database and regenerate the client
npm run db:push

# Force push (accepts data loss)
npm run db:push:force

# Regenerate the Prisma client after schema changes
npm run prisma:generate
```

`npm run db:push` and `npm run prisma:generate` automatically call
`npm run prisma:merge` first, which writes `prisma/schema.prisma` from the
split schema files.

### Why this matters

The generated `@prisma/client` is **not committed** (it is inside
`node_modules`). If `prisma/schema.prisma` has newer models than the generated
client, the TypeScript build will fail with errors like:

```
Module '"@prisma/client"' has no exported member 'Provider'.
```

Running the npm scripts ensures the split schemas are merged and the client is
regenerated from the merged file.

### Bypassing the merge

If you are sure `prisma/schema.prisma` is already the correct merged file and
only need to regenerate the client, you can run:

```bash
npx prisma generate --schema=prisma/schema.prisma
```

This is useful when the split schemas are incomplete or out of sync with the
merged file, but the merged file is known to be correct.

## Region-Aware Core Banking

- Malawi implementation: `lib/services/mwi/core-banking.ts`
- Mozambique (IRIS) implementation: `lib/services/moz/core-banking.ts`

Application code should import from `lib/services/core-banking.ts` and use
`getActiveCoreService()` to get the correct implementation for the active
region.

## IRIS Notes

- The IRIS statement endpoint currently returns
  `STATEMENT.ID - MANDATORY INPUT` in the test environment. `getStatement`
  calls the endpoint directly and propagates the error rather than falling back
  to recent transactions.
- Manual IRIS probes can be run with `npx tsx scripts/manual-test-iris.ts <account>`.
