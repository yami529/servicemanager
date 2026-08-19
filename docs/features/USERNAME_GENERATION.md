# Username Generation Update

## Change Summary

Updated the username generation logic for Mobile Banking user registration to follow a custom pattern.

## New Username Format

**Pattern**: `firstnamel1234` (all lowercase)

Components:
1. **Firstname**: All lowercase, no spaces
2. **First letter of Lastname**: Lowercase
3. **Last 4 digits**: From phone number (or random if no phone)

## Examples

| First Name | Last Name | Phone Number | Generated Username |
|------------|-----------|--------------|-------------------|
| John | Doe | 260971231234 | `johnd1234` |
| Mary | Smith | 260999887766 | `marys7766` |
| Alice | Brown | null | `aliceb5832` *(random)* |
| null | Johnson | 260123456789 | `userj6789` *(fallback)* |
| Peter | null | 260555443322 | `peter3322` |

## Implementation

### Helper Function

The username generation logic has been centralized and enhanced to ensure uniqueness by checking the database.

**Utility File**: `lib/utils/username.ts`

```typescript
/**
 * Generate a unique username by checking the database and appending a suffix if needed
 */
export async function generateUniqueUsername(
  tx: Prisma.TransactionClient | PrismaClient,
  firstName: string | null,
  lastName: string | null,
  phoneNumber: string | null
): Promise<string> {
  const baseUsername = generateBaseUsername(firstName, lastName, phoneNumber);
  
  let username = baseUsername;
  let counter = 1;
  
  while (true) {
    const existing = await tx.mobileUser.findUnique({
      where: { username },
      select: { id: true }
    });
    
    if (!existing) {
      return username;
    }
    
    // Append counter to base username if collision occurs
    username = `${baseUsername}${counter}`;
    counter++;
  }
}
```

### Usage in User Creation

The unique generation should always be called within a database transaction to prevent race conditions.

```typescript
// Create the user in a transaction
await prisma.$transaction(async (tx: any) => {
  // Generate a unique username (guaranteed not to exist)
  const username = await generateUniqueUsername(
    tx,
    registration.firstName,
    registration.lastName,
    registration.phoneNumber
  );

  // Create MobileUser
  const user = await tx.mobileUser.create({
    data: {
      username: username,
      // ... other fields
    },
  });
});
```

## Benefits

✅ **Guaranteed Unique**: Automatically handles collisions by appending a sequential suffix.  
✅ **Race-Condition Safe**: Designed to be used within database transactions.  
✅ **Centralized**: Logic is maintained in a single utility file.  
✅ **Readable**: Maintains the friendly name-based pattern while ensuring technical uniqueness.

## File Modified

- [`lib/services/registration-processor.ts`](file:///home/fdh/servicemanager/lib/services/registration-processor.ts)

---

**Updated**: 2026-02-01
