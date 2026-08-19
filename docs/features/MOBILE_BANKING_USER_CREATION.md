# Mobile Banking User Creation - Implementation Summary

## Overview

The registration-requests feature now creates **Mobile Banking users automatically** after successful T24 validation, eliminating the need for the Elixir service dependency.

## What Changed

### Previous Flow (with Elixir)
```
Registration → Validation → APPROVED → Elixir Cron → User Created → COMPLETED
```

### New Flow (Direct Creation)
```
Registration → Validation → User Creation → COMPLETED
```

## Implementation Details

### File Modified
- **`lib/services/registration-processor.ts`**

### Process Flow

#### Stage 1-3: Validation (Unchanged)
1. **Duplicate Check**: Checks for existing users
2. **T24 Lookup**: Fetches customer accounts from T24
3. **Account Validation**: Validates account data

#### Stage 4: User Creation (NEW)
Creates the complete user in a single transaction:

```typescript
const userCreationResult = await prisma.$transaction(async (tx) => {
  // 1. Create MobileUser
  const user = await tx.mobileUser.create({
    data: {
      context: "MOBILE_BANKING",
      customerNumber: registration.customerNumber,
      phoneNumber: registration.phoneNumber,
      username: registration.phoneNumber,
      isActive: true,
      smsNotifications: true,
      emailNotifications: true,
      pushNotifications: true,
    },
  });

  // 2. Create MobileUserProfile (if data available)
  if (registration.firstName || registration.lastName || registration.emailAddress) {
    await tx.mobileUserProfile.create({
      data: {
        mobileUserId: user.id,
        firstName: registration.firstName,
        lastName: registration.lastName,
        email: registration.emailAddress,
        phone: registration.phoneNumber,
      },
    });
  }

  // 3. Link T24 Accounts
  for (let i = 0; i < accountsResult.accounts.length; i++) {
    const t24Account = accountsResult.accounts[i];
    
    await tx.mobileUserAccount.create({
      data: {
        mobileUserId: user.id,
        context: "MOBILE_BANKING",
        accountNumber: t24Account.accountId,
        accountName: t24Account.title,
        accountType: t24Account.category,
        currency: t24Account.currency || "MWK",
        isPrimary: i === 0, // First account is primary
        isActive: true,
      },
    });
  }

  // 4. Create MobileUserKYC record
  await tx.mobileUserKYC.create({
    data: {
      mobileUserId: user.id,
      kycComplete: false,
    },
  });

  return { user, accountsLinked };
});
```

#### Stage 5: Status Update
- Updates registration status to **COMPLETED**
- Links the created user via `mobileUserId`
- Publishes real-time update via Redis Pub/Sub

## Database Records Created

For each successful registration, the following records are created:

| Table | Description | Required Fields |
|-------|-------------|----------------|
| `MobileUser` | Core user record | `context`, `customerNumber`, `phoneNumber` |
| `MobileUserProfile` | User profile info | `firstName`, `lastName`, `email` (optional) |
| `MobileUserAccount` | Linked T24 accounts | `accountNumber`, `context`, `isPrimary` |
| `MobileUserKYC` | KYC record | `mobileUserId`, `kycComplete: false` |

## Error Handling

### User Creation Failure
If user creation fails:
1. Registration status → **FAILED**
2. Error message saved to `errorMessage` field
3. Retry counter incremented
4. Redis notification sent with error details

### Transaction Safety
- All user creation steps wrapped in `prisma.$transaction()`
- If any step fails, entire transaction is rolled back
- Ensures data consistency (no partial user creation)

## Real-Time Updates

The system publishes updates at key stages:

```typescript
// During processing
await registrationPubSub.publishStageUpdate(
  registrationId, 
  "user_creation", 
  "started"
);

// On completion
await registrationPubSub.publishFinalStatus(
  registrationId,
  RegistrationStatus.COMPLETED,
  "User created successfully with 3 accounts",
  {
    userId: user.id,
    accountsLinked: 3
  }
);
```

## API Response Changes

### Previous Response (APPROVED status)
```json
{
  "status": "APPROVED",
  "message": "Customer validated successfully. Found 3 accounts.",
  "accountsFound": 3
}
```

### New Response (COMPLETED status)
```json
{
  "status": "COMPLETED",
  "message": "User created successfully with 3 accounts",
  "userId": 42,
  "accountsLinked": 3
}
```

## Migration from Elixir

### What Was Removed
- ❌ Elixir cron job dependency
- ❌ `elixirUserId` field usage (kept for backward compatibility)
- ❌ APPROVED → COMPLETED transition delay

### What Was Added
- ✅ Immediate user creation after validation
- ✅ Account linking during registration
- ✅ Transactional user creation
- ✅ Enhanced error handling

## Testing

### Manual Testing

1. **Create a registration request** (via third-party API):
```bash
POST /api/registrations
{
  "phone_number": "260971234567",
  "customer_number": "C123456",
  "first_name": "John",
  "last_name": "Doe",
  "email_address": "john@example.com"
}
```

2. **Check SSE stream** for real-time updates:
```bash
GET /api/registrations/updates/stream
```

3. **Verify user created**:
```sql
SELECT * FROM fdh_mobile_users WHERE customer_number = 'C123456';
SELECT * FROM fdh_mobile_user_profiles WHERE mobile_user_id = ?;
SELECT * FROM fdh_mobile_user_accounts WHERE mobile_user_id = ?;
```

### Expected Stages
1. `duplicate_check` → started → completed
2. `t24_lookup` → started → completed
3. `account_validation` → started → completed
4. `user_creation` → started → completed ✨ (NEW)
5. `status_update` → started → completed

## Benefits

### Performance
- **Faster onboarding**: Users created immediately after validation
- **No polling**: No need for cron job to check for APPROVED registrations
- **Real-time feedback**: Instant status updates via SSE

### Reliability
- **Atomic operations**: Transaction ensures all-or-nothing creation
- **Better error handling**: Immediate failure detection and retry
- **No service dependencies**: Eliminates Elixir service as single point of failure

### Maintainability
- **Single codebase**: All logic in Node.js/TypeScript
- **Easier debugging**: Complete flow in one service
- **Simplified deployment**: One less service to manage

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│  POST /api/registrations                                    │
│  (Third-Party API)                                          │
└────────────────┬────────────────────────────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────────────────────────────┐
│  autoProcessRegistration()                                  │
│  lib/services/registration-processor.ts                     │
├─────────────────────────────────────────────────────────────┤
│  1. Duplicate Check                                         │
│  2. T24 Account Lookup                                      │
│  3. Account Validation                                      │
│  4. User Creation ⭐ (NEW)                                   │
│     ├─ MobileUser                                           │
│     ├─ MobileUserProfile                                    │
│     ├─ MobileUserAccount (N accounts)                       │
│     └─ MobileUserKYC                                        │
│  5. Status Update → COMPLETED                               │
└────────────────┬────────────────────────────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────────────────────────────┐
│  Redis Pub/Sub                                              │
│  registrationPubSub.publishFinalStatus()                    │
└────────────────┬────────────────────────────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────────────────────────────┐
│  SSE Stream                                                 │
│  GET /api/registrations/updates/stream                      │
│  (Real-time UI updates)                                     │
└─────────────────────────────────────────────────────────────┘
```

## Future Enhancements

- [ ] Add password generation/reset flow for new users
- [ ] Send welcome SMS/email after user creation
- [ ] Implement account sync service to keep balances updated
- [ ] Add webhook notification for third-party systems
- [ ] Create admin panel action to manually trigger user creation for FAILED registrations

## Related Files

- **Main Implementation**: [`lib/services/registration-processor.ts`](file:///home/fdh/servicemanager/lib/services/registration-processor.ts)
- **API Endpoint**: [`app/api/registrations/route.ts`](file:///home/fdh/servicemanager/app/api/registrations/route.ts)
- **Process Endpoint**: [`app/api/registrations/[id]/process/route.ts`](file:///home/fdh/servicemanager/app/api/registrations/%5Bid%5D/process/route.ts)
- **Pub/Sub Service**: [`lib/redis/registration-pubsub.ts`](file:///home/fdh/servicemanager/lib/redis/registration-pubsub.ts)
- **Database Schema**: [`prisma/schema/active/models/RequestedRegistration.prisma`](file:///home/fdh/servicemanager/prisma/schema/active/models/RequestedRegistration.prisma)
- **User Schema**: [`prisma/schema/active/models/MobileUser.prisma`](file:///home/fdh/servicemanager/prisma/schema/active/models/MobileUser.prisma)

---

**Last Updated**: 2026-02-01  
**Implementation Status**: ✅ Complete
