# Dynamic Translation System Specification

## 1. Goal
Provide a high-performance, real-time interface for administrators to modify application text (translations) without code changes or redeployments.

## 2. Architecture: Bootstrap + Hydrate
To ensure maximum speed, the system uses a tiered loading strategy:

1.  **Bootstrap (0ms):** The application loads with hardcoded `.ts` dictionary files bundled in the build.
2.  **Hydrate (Background):** The `I18nProvider` fetches dynamic overrides from the server in the background and merges them into the local dictionary.
3.  **Live Updates (Real-time):** When an admin saves a change, it is broadcasted via Redis Pub/Sub to all active sessions, updating the UI instantly without a refresh.

## 3. Data Strategy

### 3.1 Persistence (PostgreSQL)
A new model `TranslationOverride` stores the user-defined changes permanently.

```prisma
model TranslationOverride {
  id        String   @id @default(cuid())
  key       String   // e.g., "common.actions.save"
  locale    String   // "en" or "pt"
  value     String   // The custom text
  updatedAt DateTime @updatedAt

  @@unique([key, locale])
}
```

### 3.2 Performance Layer (Redis)
To avoid database hits on every request:
*   Merged translations for each locale are stored as a flat JSON string in Redis: `i18n:overrides:{locale}`.
*   Lookup speed is sub-millisecond.

### 3.3 Communication Layer (Pub/Sub)
*   **Channel:** `service:i18n-updates`
*   **Payload:** `{ "key": "...", "locale": "...", "value": "..." }`

## 4. Implementation Steps

### Phase 1: Infrastructure
- [ ] Add `TranslationOverride` model to `prisma/schema/active/models/translation.prisma`.
- [ ] Merge Prisma schema and generate client.
- [ ] Update `lib/redis/pubsub.ts` with `I18N_UPDATES` channel.

### Phase 2: Backend Service
- [ ] Create `lib/services/i18n-service.ts`:
    - `getOverrides(locale)`: Fetches from Redis (fallback to DB).
    - `updateOverride(key, locale, value)`: Updates DB, Redis, and Publishes update.
    - `resetOverride(key, locale)`: Deletes from DB/Redis.

### Phase 3: GraphQL API
- [ ] Define `Translation` types and inputs.
- [ ] Implement `translationOverrides(locale)` query.
- [ ] Implement `updateTranslationOverride` mutation.
- [ ] Implement `translationUpdated` subscription.

### Phase 4: Frontend Hydration
- [ ] Update `I18nProvider` to fetch overrides on mount.
- [ ] Implement real-time listener for `translationUpdated` subscription.
- [ ] Update `translate` function to prioritize overrides.

### Phase 5: Administration UI
- [ ] Create `app/(dashboard)/system/translations/page.tsx`.
- [ ] Implement a searchable table for all translation keys.
- [ ] Add inline editing and "Reset to Default" functionality.

## 5. Performance Targets
*   **Initial Load Delay:** 0ms (uses bundled files).
*   **Hydration Fetch:** < 200ms (cached at edge/Redis).
*   **Update Broadcast:** < 500ms (end-to-end).
