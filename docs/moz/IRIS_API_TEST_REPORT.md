# FDH MOZ IRIS API Test Report

**Date:** 2026-06-23  
**Environment:** T24 Mock A, R25 — `http://88.99.26.15:9090`  
**T24 Business Date:** 2026-03-10 (frozen — all date fields must use this date)  
**Total APIs Tested:** 41 (17 Reference + 16 Order/Payment + 8 Holdings)  
**Auth:** No credentials required in test environment (Postman env vars are empty)

---

## Summary

| Container | Total | Pass | Partial | Fail | Skip |
|-----------|-------|------|---------|------|------|
| Reference (GET) | 17 | 13 | 3 | 1 | 0 |
| Order/Payment | 16 | 8 | 3 | 4 | 1 |
| Holdings | 8 | 1 | 0 | 7 | 0 |
| **Total** | **41** | **22** | **6** | **12** | **1** |

> **Key finding:** Most failures are **data/environment issues**, not API defects. The Holdings container failures are due to missing required product codes in Postman templates. The T24 business date being frozen at 2026-03-10 caused initial funds transfer failures until the correct date was used.

---

## 5. Reference APIs (fdh-reference-container)

Base path: `http://88.99.26.15:9090/fdh-reference-container/api/v1.0.0/reference`

| # | API | Method | Status | HTTP | Notes |
|---|-----|--------|--------|------|-------|
| 5.1 | getAccountDetailsAc | GET | ✅ PASS | 200 | Account 10000448 (HAZEL SHUMBA), balance 3,011,240.29 MZN |
| 5.2 | getCustomerDetailsCus | GET | ❌ FAIL | 500 | `TGVCP-006 System Failure` for `/customers/details/{customerId}` — T24 enquiry issue |
| 5.3 | getPaymentOrderStatus | GET | ⚠️ PARTIAL | 400 | `Either Payment Order Reference or Payment System Reference is mandatory` — test payment order P1260400C89LHVPV is stale/expired |
| 5.4 | getAccountStatement | GET | ✅ PASS | 200 | Account 10000629: 9 transactions, closing balance 545,395.05 MZN |
| 5.5 | getAccountRecentTransactions | GET | ✅ PASS | 200 | Account 10000629: 5 recent transactions returned |
| 5.6 | getCustomerLoans | GET | ✅ PASS | 200 | Customer 310821: 3 loans (2x Personal Consumer, 1x Staff Consumer) |
| 5.7 | getCustomerLoanHoldings | GET | ✅ PASS | 200 | Customer 310821: 3 arrangements returned |
| 5.8 | getStandingOrders | GET | ✅ PASS | 200 | Account 10000629: 11 standing orders |
| 5.9 | getStandingOrderss | GET | ✅ PASS | 200 | Account 10000629: 11 standing orders (v1.1.0 variant) |
| 5.10 | getCardIssue | GET | ✅ PASS | 200 | Account 10000629: 2 cards issued |
| 5.11 | getCustomerDetail | GET | ✅ PASS | 200 | Arrangement AA260377GSF6: customer detail returned |
| 5.12 | getAccountBalanceToday | GET | ✅ PASS | 200 | Account 10000629: working balance 45,352.05 MZN |
| 5.13 | getCustomerSignature | GET | ✅ PASS | 200 | Account 10000505: 5 signature images returned |
| 5.14 | getCustomerDetails | GET | ✅ PASS | 200 | Customer 310821: HAZEL SHUMBA, Industry Agriculture |
| 5.15 | getBeneficiaryDetails | GET | ✅ PASS | 200 | Customer 310821: 15 beneficiaries listed |
| 5.16 | getDebitCollections | GET | ⚠️ PARTIAL | 200/404 | HTTP 200 with account 10000629 (8 records); HTTP 404 with original test account 10000505 |
| 5.17 | getLoanHistory | GET | ⚠️ PARTIAL | 404 | `No records were found` for AA26037MD8KQ — consistent with test doc (no activity expected) |

### Reference API Findings

- **5.2 failure** is a T24 server-side issue with the `CUS.API.FDH.CUSTOMER.1.0.0` enquiry. The alternative `5.14 getCustomerDetails` endpoint (`/customers/customers/details/{customerId}`) works correctly and returns the same data. Recommend using `5.14` instead.
- **5.3** requires a currently valid payment order ID. The test document's `P1260400C89LHVPV` was from Feb 2026 and has expired. Test with a freshly created payment order ID.
- **5.16** works correctly — the original test used account 10000505 which no longer has debit collection records. Tested successfully with 10000629.
- **5.17** returning empty results is expected — the test document itself documented this as the correct behavior.

---

## 4. Order/Payment APIs (fdh-order-container)

Base path: `http://88.99.26.15:9090/fdh-order-container/api/v1.0.0/order`

| # | API | Method | Status | HTTP | Notes |
|---|-----|--------|--------|------|-------|
| 4.1 | createFundsTransfer | POST | ✅ PASS | 200 | Live — id=FT26069RYR6G. **Use T24 business date (20260310), not real date** |
| 4.2 | createPaymentOrder | POST | ❌ FAIL | 200 | `E-119247: Either Beneficiary account number or Beneficiary IBAN is mandatory` — beneficiaryId must reference a beneficiary with a linked accountId/IBAN |
| 4.3 | createStandingOrder | POST | ❌ FAIL | 200 | ID returned (10000521.1) but empty body — T24 validation error not surfaced |
| 4.4 | cancelPaymentOrder | PUT | ⏭️ SKIP | — | Skipped: no valid payment order ID (depends on 4.2) |
| 4.5 | cancelDebitCollectionOrder | PUT | ⚠️ PARTIAL | — | State conflict: collection order 10000599 in non-cancellable state after 4.13 test |
| 4.6 | createChequeIssue | POST | ✅ PASS | 200 | Live — id=CURR.10000448.0000002 |
| 4.7 | uploadBulkMasterPayment | POST | ✅ PASS | 200 | Unapproved/CREATED — id=BKM2606900001 |
| 4.8 | createBulkFundsTransfer | POST | ❌ FAIL | 200 | Empty response body — possible endpoint mismatch or T24 template issue |
| 4.9 | createBeneficiary | POST | ✅ PASS | 200 | Live — id=BEN2606900001 (created successfully) |
| 4.10 | createCardIssue | POST | ✅ PASS | 200 | Live — id=VISA.248135 |
| 4.11 | initiateRepayment | POST | ❌ FAIL | 200 | Error — loan arrangement AA26040V4NCP not found or in wrong state |
| 4.12 | updateBulkMasterPayment | PUT | ✅ PASS | 200 | Unapproved → READY — id=BKM2606900001 |
| 4.13 | initiateDebitCollectionOrder | POST | ✅ PASS | 200 | Live — id=10000599 |
| 4.14 | updateDebitCollectionOrder | PUT | ⚠️ PARTIAL | 200 | Error — 10000599 state changed to AwaitingAck by 4.13; update requires different state |
| 4.15 | deleteBeneficiary | DELETE | ✅ PASS | 200 | Reversed — id=BEN2606900001 deleted successfully |
| 4.16 | updateBeneficiary | PUT | ⚠️ PARTIAL | 200 | Error on new beneficiary BEN2606900002 — update body format may need categoryId populated |

### Order API Findings

1. **Critical: T24 business date is frozen at 2026-03-10.** All date fields in requests must use `"20260310"` (YYYYMMDD format), not the real current date. Using a real future date causes `transactionStatus: "Error"` with no diagnostic.

2. **4.2 createPaymentOrder:** The `beneficiaryId` referenced must have a linked `beneficiaryAccountId` or `beneficiaryIBAN`. Creating a beneficiary via 4.9 without account details won't work for payment orders. Must create beneficiary with account number: add `"beneficiaryAccountId": "<account>"` to the createBeneficiary body first.

3. **4.8 createBulkFundsTransfer:** Returned empty body. Suspect the endpoint may differ from the Postman collection. Original test doc showed it working — investigate if `FundsTransfers/` vs `fundsTransfers/` (case) matters.

4. **4.11 initiateRepayment:** Loan arrangement `AA26040V4NCP` appears to no longer exist in the test environment. A valid loan arrangement ID is required.

5. **Transaction flow dependencies:** Some APIs form a chain (4.7→4.12, 4.13→4.14, 4.9→4.2). Tests must run in order and capture returned IDs.

---

## 6. Holdings APIs (fdh-holdings-container)

Base path: `http://88.99.26.15:9090/fdh-holdings-container/api/v1.0.0`

| # | API | Method | Status | HTTP | Notes |
|---|-----|--------|--------|------|-------|
| 6.1 | createCustomer | POST | ✅ PASS | 200 | Unapproved — id=316242 (unique mnemonic required; "Q1122" already exists) |
| 6.2 | createAaAccount | POST | ❌ FAIL | 200 | `TGVCP-009: product must be specified` — Postman template has empty productId |
| 6.3 | createTermDeposit | POST | ❌ FAIL | 200 | Missing required product/party data in template |
| 6.4 | createStaffLoan | POST | ❌ FAIL | 200 | Missing required product/party data in template |
| 6.5 | createPersonalLoan | POST | ❌ FAIL | 200 | Missing required product/party data in template |
| 6.6 | simulateStaffLoans | POST | ❌ FAIL | 200 | Missing required product/party data in template |
| 6.7 | simulatePersonalLoans | POST | ❌ FAIL | 200 | Missing required product/party data in template |
| 6.8 | createIndividualLcyTermDeposits | POST | ❌ FAIL | 200 | Missing required product/party data in template |

### Holdings API Findings

**All 7 failures (6.2–6.8) are due to missing test data in the Postman collection templates, not API defects.**

The Postman collection ships with empty placeholder bodies (`productId: ""`, `parties: []`). The test doc shows the specific T24 product codes and party structures needed:
- `createAaAccount`: needs `productId` (e.g., `"CA.INDIVIDUAL"`), `customerId`, `currency`, `branchId`
- Loan APIs: need `parties` array with customer/account references, `activityId`, `productId`
- Loan simulations: need `simulationId` and `productId`

**To populate these, pull working test data from Section 6 of the IRIS Unit Test Document which shows exact request bodies.** The APIs themselves are confirmed reachable and return proper business validation errors.

---

## Critical Integration Notes

### 1. T24 Business Date
The IRIS test environment (Mock A) has a **frozen business date of 2026-03-10**. All date parameters must use this date:
- YYYYMMDD format: `"20260310"`
- ISO format: `"2026-03-10"`

### 2. No Authentication Required (Test Only)
All 4 credential headers (`credentials`, `companyId`, `deviceId`, `userRole`) are empty in the test environment. **Production will require populated values.**

### 3. Transaction Status Values
| Status | Meaning |
|--------|---------|
| `Live` | Transaction committed to T24 immediately |
| `Unapproved` | Created, pending maker-checker approval |
| `Reversed` | Deleted/cancelled |
| `Error` | T24 validation failure (check `errors` array in response) |

### 4. Endpoint URL Pattern
```
http://88.99.26.15:9090/{container}/api/v1.0.0/{domain}/{path}
```
- Reference: `fdh-reference-container` / `reference/...`
- Order: `fdh-order-container` / `order/...`
- Holdings: `fdh-holdings-container` / `party/...` or `product/...`

### 5. Known Environment Data
| Resource | ID | Description |
|----------|----|-------------|
| Account | 10000448 | HAZEL SHUMBA — Current Account Individual, 3M+ MZN |
| Account | 10000459 | HAZEL SHUMBA — Credit account |
| Account | 10000521 | JOHN CORNER — Corporate account |
| Account | 10000629 | JOHN CORNER — Individual account |
| Account | 10000599 | SARAH CORNER |
| Customer | 310821 | HAZEL SHUMBA |
| Customer | 310832 | JOHN CORNER |
| Customer | 310833 | SARAH CORNER |
| Beneficiary | BEN2604000001 | Test Beneficiary (linked to 10000448) |
| Currency | MZN | Metical (Mozambique) |

---

## Action Items

| Priority | Item |
|----------|------|
| HIGH | Populate Holdings Postman templates with valid product codes (CA.INDIVIDUAL, PERSONAL.CONSUMER.LOAN, STAFF.CONSUMER, etc.) from test doc Section 6 |
| HIGH | Fix createBeneficiary to include `beneficiaryAccountId` before using for createPaymentOrder |
| MEDIUM | Investigate 5.2 getCustomerDetailsCus System Failure — may need T24 support |
| MEDIUM | Investigate 4.8 createBulkFundsTransfer empty response — check URL case sensitivity |
| MEDIUM | Obtain a valid active loan arrangement ID for 4.11 initiateRepayment test |
| LOW | Replace stale payment order ID in 5.3 test with a freshly created one |
| LOW | Document T24 business date freeze in integration runbook |
