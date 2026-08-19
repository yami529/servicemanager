// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

const requestedRegistrationFindUnique = vi.fn();
const requestedRegistrationUpdate = vi.fn().mockResolvedValue({});
const mobileUserFindFirst = vi.fn();
const mobileUserUpdate = vi.fn().mockResolvedValue({});
const mobileUserProfileUpdate = vi.fn().mockResolvedValue({});
const mobileUserProfileCreate = vi.fn().mockResolvedValue({});
const adminWebUserFindUnique = vi.fn();

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    requestedRegistration: {
      findUnique: (...args: any[]) => requestedRegistrationFindUnique(...args),
      update: (...args: any[]) => requestedRegistrationUpdate(...args),
    },
    mobileUser: {
      findFirst: (...args: any[]) => mobileUserFindFirst(...args),
      update: (...args: any[]) => mobileUserUpdate(...args),
    },
    mobileUserProfile: {
      update: (...args: any[]) => mobileUserProfileUpdate(...args),
      create: (...args: any[]) => mobileUserProfileCreate(...args),
    },
    adminWebUser: {
      findUnique: (...args: any[]) => adminWebUserFindUnique(...args),
    },
  },
}));

vi.mock("@/lib/redis/registration-pubsub", () => ({
  registrationPubSub: {
    publishFinalStatus: vi.fn().mockResolvedValue(undefined),
    publishStageUpdate: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/lib/utils/process-logger", () => ({
  ProcessLogger: class {
    log = vi.fn().mockResolvedValue(undefined);
    logStage = vi.fn().mockResolvedValue(undefined);
    getStages = vi.fn().mockReturnValue([]);
  },
}));

const getCustomerAccounts = vi.fn();
vi.mock("@/lib/services/core-banking", () => ({
  getActiveCoreService: vi.fn().mockResolvedValue({
    getCustomerAccounts: (...args: any[]) => getCustomerAccounts(...args),
  }),
}));

vi.mock("@/lib/audit", () => ({
  AuditStatus: { SUCCESS: "SUCCESS", FAILURE: "FAILURE" },
  AuditUserType: { ADMIN: "ADMIN" },
  AuditEventType: {
    ADMIN_REGISTRATION_APPROVED: "admin.registration_approved",
    ADMIN_REGISTRATION_REJECTED: "admin.registration_rejected",
  },
  auditLogger: {
    log: vi.fn(),
  },
}));

import { processRegistrationValidation } from "@/lib/services/registration-approval-service";

function baseRegistration(overrides: Record<string, any> = {}) {
  return {
    id: 1,
    status: "PENDING",
    customerNumber: "CUST-001",
    phoneNumber: "+265999000111",
    emailAddress: null,
    firstName: null,
    lastName: null,
    retryCount: 0,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  adminWebUserFindUnique.mockResolvedValue({ name: "Jane Admin", email: "jane@fdh.test" });
});

describe("processRegistrationValidation", () => {
  it("returns 404 when the registration does not exist", async () => {
    requestedRegistrationFindUnique.mockResolvedValue(null);

    const result = await processRegistrationValidation(1, 42);
    expect(result.httpStatus).toBe(404);
  });

  it("returns 400 when the registration is no longer PENDING", async () => {
    requestedRegistrationFindUnique.mockResolvedValue(baseRegistration({ status: "APPROVED" }));

    const result = await processRegistrationValidation(1, 42);
    expect(result.httpStatus).toBe(400);
    expect((result.body as any).error).toContain("already APPROVED");
  });

  it("marks DUPLICATE when an identical user already exists", async () => {
    requestedRegistrationFindUnique.mockResolvedValue(baseRegistration());
    mobileUserFindFirst.mockResolvedValue({
      id: 9,
      phoneNumber: "+265999000111",
      profile: { email: null, firstName: null, lastName: null },
    });

    const result = await processRegistrationValidation(1, 42);
    expect(result.httpStatus).toBe(409);
    expect((result.body as any).status).toBe("DUPLICATE");
    expect(requestedRegistrationUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "DUPLICATE", processedBy: 42 }),
      })
    );
  });

  it("updates the existing user and marks COMPLETED when info changed", async () => {
    requestedRegistrationFindUnique.mockResolvedValue(
      baseRegistration({ firstName: "Jane", emailAddress: "jane@new.test" })
    );
    mobileUserFindFirst.mockResolvedValue({
      id: 9,
      phoneNumber: "+265999000111",
      profile: { email: null, firstName: null, lastName: null },
    });

    const result = await processRegistrationValidation(1, 42);
    expect(result.httpStatus).toBe(200);
    expect((result.body as any).status).toBe("COMPLETED");
    expect(requestedRegistrationUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "COMPLETED", processedBy: 42 }),
      })
    );
  });

  it("returns 400 when the registration has no customerNumber", async () => {
    requestedRegistrationFindUnique.mockResolvedValue(baseRegistration({ customerNumber: null }));
    mobileUserFindFirst.mockResolvedValue(null);

    const result = await processRegistrationValidation(1, 42);
    expect(result.httpStatus).toBe(400);
    expect((result.body as any).error).toBe("Customer number is required");
  });

  it("marks FAILED when T24 finds no accounts for the customer", async () => {
    requestedRegistrationFindUnique.mockResolvedValue(baseRegistration());
    mobileUserFindFirst.mockResolvedValue(null);
    getCustomerAccounts.mockResolvedValue({ ok: false, error: "No accounts" });

    const result = await processRegistrationValidation(1, 42);
    expect(result.httpStatus).toBe(400);
    expect((result.body as any).status).toBe("FAILED");
    expect(requestedRegistrationUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "FAILED", processedBy: 42 }),
      })
    );
  });

  it("marks APPROVED and attributes processedBy to the given admin when T24 accounts are found", async () => {
    requestedRegistrationFindUnique.mockResolvedValue(baseRegistration());
    mobileUserFindFirst.mockResolvedValue(null);
    getCustomerAccounts.mockResolvedValue({
      ok: true,
      data: { accounts: [{ accountNumber: "1001" }] },
    });
    requestedRegistrationUpdate.mockResolvedValue({ id: 1, status: "APPROVED" });

    const result = await processRegistrationValidation(1, 42);
    expect(result.httpStatus).toBe(200);
    expect((result.body as any).status).toBe("APPROVED");
    expect((result.body as any).accountsFound).toBe(1);
    expect(requestedRegistrationUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "APPROVED", processedBy: 42 }),
      })
    );
  });
});
