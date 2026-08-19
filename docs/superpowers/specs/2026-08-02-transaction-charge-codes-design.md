# Transaction Charge Codes — Design

## Status

Approved for implementation.

## Context

The backend already has a `TransactionType` enum (`TRANSFER`, `BILL_PAYMENT`, `AIRTIME`, `QR_PAYMENT`, etc.) and T24 integration uses transaction/commission codes. There is no central place to manage charge codes and their default charges. This feature creates a reference-data entity and an admin configuration page so operators can define and maintain charge codes independently of the code that will eventually consume them.

## Goal

Provide a simple, auditable admin CRUD page for transaction charge codes. Each code is a unique combination of `transactionType` + `code` and carries a default charge that is either a flat amount or a percentage.

## Out of Scope

- Applying charge codes to actual transactions (consumers will be designed later).
- Multi-tier or time-banded pricing.
- Currency conversion for charges.

## Data Model

### New enum: `ChargeType`

```prisma
enum ChargeType {
  FLAT
  PERCENTAGE
}
```

### New model: `TransactionChargeCode`

```prisma
model TransactionChargeCode {
  id              String          @id @default(cuid())
  transactionType TransactionType @map("transaction_type")
  code            String          @db.VarChar(50)
  name            String          @db.VarChar(100)
  description     String?         @db.Text
  chargeType      ChargeType      @map("charge_type")
  chargeValue     Decimal         @map("charge_value") @db.Decimal(19, 4)
  currency        String          @default("MWK") @db.VarChar(3)
  isActive        Boolean         @default(true) @map("is_active")
  createdAt       DateTime        @default(now()) @map("created_at")
  updatedAt       DateTime        @updatedAt @map("updated_at")

  @@unique([transactionType, code])
  @@map("transaction_charge_codes")
}
```

### Field meanings

| Field | Description |
|-------|-------------|
| `transactionType` | Internal transaction type this code belongs to. |
| `code` | Short unique identifier for the charge code, e.g. `TRANSFER_FEE`, `LWB_CONVENIENCE`. |
| `name` | Human-readable label. |
| `description` | Optional longer explanation. |
| `chargeType` | `FLAT` or `PERCENTAGE`. |
| `chargeValue` | Decimal value of the charge. |
| `currency` | Currency for flat charges; informational for percentage charges. |
| `isActive` | Whether the code can be selected/used by future consumers. |

## Backend Server Actions

File: `app/(dashboard)/system/transaction-charges/actions.ts`

### Functions

- `getTransactionChargeCodes()`
  - Returns all records ordered by `transactionType` asc, `code` asc.
  - Returns `{ success, data?, message? }`.

- `createTransactionChargeCode(data)`
  - Validates input.
  - Checks `ApprovalRequestType.TRANSACTION_CHARGE_CODE_CREATE`.
  - Creates record, writes audit log.
  - Returns `{ success, data?, message?, approvalRequired? }`.

- `updateTransactionChargeCode(id, data)`
  - Validates input.
  - Checks `ApprovalRequestType.TRANSACTION_CHARGE_CODE_UPDATE`.
  - Updates record, writes audit log.
  - Returns `{ success, data?, message?, approvalRequired? }`.

- `deleteTransactionChargeCode(id)`
  - Checks `ApprovalRequestType.TRANSACTION_CHARGE_CODE_DELETE`.
  - Deletes record, writes audit log.
  - Returns `{ success, message?, approvalRequired? }`.

- `upsertTransactionChargeCode(prevState, formData)`
  - Form action wrapper used by the dialog.
  - Parses `FormData`, calls create or update.

### Validation rules

- `transactionType`, `code`, `name`, `chargeType`, `chargeValue` are required.
- `code` must match `^[A-Z0-9_]+$` and be coerced to uppercase on save.
- `chargeValue >= 0`.
- If `chargeType === PERCENTAGE`, `chargeValue <= 100`.
- Duplicate `(transactionType, code)` violates `@@unique` and returns a clean validation message.

## Admin UI

### Route

`/system/transaction-charges`

### Files

- `app/(dashboard)/system/transaction-charges/page.tsx`
  - Server component.
  - Calls `getTransactionChargeCodes()`.
  - Serializes Decimal values to numbers and dates to ISO strings for client compatibility.
  - Renders `TransactionChargeCodesClientView`.

- `app/(dashboard)/system/transaction-charges/client-view.tsx`
  - Client component.
  - Data table with columns: Transaction Type, Code, Name, Charge, Currency, Status, Actions.
  - Summary cards: total codes, active codes.
  - Create/edit/delete handlers.

- `app/(dashboard)/system/transaction-charges/transaction-charge-dialog.tsx`
  - Form dialog for create/edit.
  - Fields:
    - Transaction Type (Select from `TransactionType` enum values)
    - Code (text input, uppercase)
    - Name (text input)
    - Description (textarea)
    - Charge Type (Select: Flat / Percentage)
    - Charge Value (number input)
    - Currency (text input, default "MWK")
    - Is Active (switch)

### Navigation

Add under the **Configuration** sidebar section in `lib/navigation/admin-sidebar-nav.ts`:

```ts
{
  kind: "link",
  href: "/system/transaction-charges",
  icon: Receipt,
  labelKey: "sidebar.transactionChargeCodes",
  permission: { resource: "system_config", action: "read" },
},
```

Also add `/system/transaction-charges` to the `activePrefixes` array of the `configuration` section.

## Audit & Approvals

- Mutations log `AuditEventType.ADMIN_CONFIG_CHANGED` with entity type `TransactionChargeCode`.
- Create/update/delete actions check the appropriate `ApprovalRequestType` and return `approvalRequired: true` when an approval workflow is configured.
- `revalidatePath("/system/transaction-charges")` is called after successful mutations.

## Error Handling

- Server actions catch Prisma unique-constraint errors (`P2002`) and return a user-friendly message keyed by `transactionChargeCodes.messages.duplicateCode`.
- Unexpected errors return a generic failure message and are logged to the console.
- The dialog displays toast notifications for success, error, and approval-required outcomes.

## Testing

- Server action test file: `__tests__/app/(dashboard)/system/transaction-charges/actions.test.ts`
  - Create a valid flat charge code.
  - Create a valid percentage charge code.
  - Reject duplicate `(transactionType, code)`.
  - Reject negative charge values.
  - Reject percentage values over 100.
  - Update and delete flows.

## Open Questions for Future Consumers

- How will charge codes be selected at transaction time (workflow step config, account category config, hard-coded mapping)?
- Should the charge be computed against the transaction amount or a fixed base?
- Should tax/VAT be applied on top of the charge?

These questions are intentionally deferred; this design only establishes the reference-data layer.
