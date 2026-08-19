# Duplicate Implementation Fixes

- [x] 1. `availableBillers` resolver — hardcoded list duplicating `BILLER_DEFINITIONS` → use `BILLER_DEFINITIONS.filter(b => b.isActive)`
- [x] 2. `BillerEsbService.getSupportedBillers()` — hardcoded array duplicating `BILLER_DEFINITIONS` → derive from constants
- [ ] 3. Two transaction resolver files — `lib/graphql/resolvers/transactions.ts` wraps `lib/graphql/schema/resolvers/transaction.ts` via proxy aliases → the wrapper adds T24-fetch + wallet logic to `accountTransactions`; needs merging into main resolver then removing the wrapper file (more invasive, do last)
- [x] 4. Airtime in two places — `lib/services/airtime/` (full impl) vs `lib/services/billers/mno-biller-service.ts` (duplicate XML impl) → mno-biller-service now delegates to AirtimeService
- [x] 5. Fund reservation duplicated — inline in `resolvers/billers.ts` vs `FundReservationService` → resolver now uses the service; added `reserveFunds`/`reverseFunds` to service
- [x] 6. `lib/db/redis.ts` thin wrapper over `lib/redis/client.ts` → added `redis`/`getRedis` exports to client, updated all 5 consumers to import from canonical source, wrapper now just re-exports with deprecation notice
