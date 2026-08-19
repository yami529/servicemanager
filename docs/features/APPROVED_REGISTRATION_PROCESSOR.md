# Approved Registration Processor - Cron Job

## Overview

Background service that automatically processes APPROVED registrations that haven't been converted to Mobile Banking users yet.

## Purpose

Handles edge cases where user creation didn't happen automatically:
- Legacy APPROVED registrations (from before automatic user creation was implemented)
- Registrations where user creation failed mid-process
- Edge cases where user creation was skipped for any reason

## Implementation

### Service Class

**File**: [`lib/services/background/approved-registration-processor.ts`](file:///home/fdh/servicemanager/lib/services/background/approved-registration-processor.ts)

**Pattern**: Follows project conventions for background services:
- Class-based with singleton export
- `start()` and `stop()` methods
- Uses `node-cron` for scheduling
- `isProcessing` flag prevents overlapping runs
- Redis locks prevent concurrent processing of same registration

### Schedule

```typescript
cron.schedule("*/5 * * * *", async () => { ... })
```

**Runs**: Every 5 minutes

### How It Works

1. **Query**: Finds up to 10 `APPROVED` registrations with `mobileUserId = null`
2. **Lock Check**: For each registration, checks Redis key `PROCESSING_REGISTRATION:{id}`
3. **Skip if locked**: Prevents duplicate processing if another instance is handling it
4. **Process**: Creates MobileUser, profile, accounts, and KYC records
5. **Password**: Generates 6-digit temporary password and sends via SMS/email
6. **Update**: Sets registration status to `COMPLETED` with `mobileUserId`
7. **Cleanup**: Removes Redis processing lock

### User Creation Steps

For each approved registration:

1. **Validate**:
   - Check registration status is `APPROVED`
   - Check `mobileUserId` is `null`
   - Extract accounts from `validationData`

2. **Generate Credentials**:
   ```typescript
   const username = generateUsername(firstName, lastName, phoneNumber);
   const tempPassword = Math.floor(100000 + Math.random() * 900000).toString();
   const passwordHash = await bcrypt.hash(tempPassword, 12);
   ```

3. **Transaction** (atomic):
   - Create `MobileUser` with passwordHash
   - Create `MobileUserProfile`
   - Create `MobileUserAccount` records for all T24 accounts
   - Create `MobileUserKYC` record

4. **Post-Creation**:
   - Set Redis `RESET_PASSWORD:{userId}` = "true"
   - Send SMS with username and temp password
   - Send email with welcome template
   - Update registration to `COMPLETED`

### Error Handling

- **Processing Lock**: 5-minute Redis timeout prevents indefinite locks
- **Transaction Safety**: All DB changes in Prisma transaction (rollback on failure)
- **Status Updates**: Failed registrations marked as `FAILED` with error message
- **Notification Failures**: Logged but don't fail user creation
- **Retry Count**: Incremented on each failure for tracking

### Redis Keys

```typescript
PROCESSING_REGISTRATION:{registrationId}  // 5-minute lock
RESET_PASSWORD:{userId}                   // Temporal password flag
```

## Startup

**File**: [`instrumentation.ts`](file:///home/fdh/servicemanager/instrumentation.ts)

```typescript
const { approvedRegistrationProcessor } = await import('@/lib/services/background/approved-registration-processor');
approvedRegistrationProcessor.start();
```

**Runs**: Automatically on application startup (Next.js instrumentation hook)

## Monitoring

**Logs** include:
- `📋 Found X approved registration(s) to process`
- `🔄 Processing registration #X (customerNumber)`  
- `✅ Created user #X with Y accounts`
- `⏭️  Registration #X is already being processed`
- `❌ Error processing registration #X`

## Testing

To test the cron job:

1. **Create test registration**:
   ```sql
   UPDATE "RequestedRegistration"
   SET status = 'APPROVED',
       "mobileUserId" = NULL
   WHERE id = <test_id>;
   ```

2. **Wait 5 minutes** or restart the application to trigger immediately

3. **Verify**:
   - Check logs for processing messages
   - Verify `MobileUser` created
   - Verify registration status is `COMPLETED`
   - Check SMS/email notifications sent
   - Verify Redis `RESET_PASSWORD:{userId}` exists

4. **Test locking**:
   - Manually set `PROCESSING_REGISTRATION:{id}` in Redis
   - Verify registration is skipped with "already being processed" message

## Production Deployment

✅ **No crontab needed** - runs automatically via Next.js instrumentation  
✅ **Scalable** - Redis locks prevent duplicate processing across instances  
✅ **Resilient** - Processing locks auto-expire after 5 minutes  
✅ **Observable** - All operations logged to console  

---

**Created**: 2026-02-01  
**Status**: ✅ Complete - Running automatically
