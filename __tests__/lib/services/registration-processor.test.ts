import { describe, it, expect, vi, beforeEach } from "vitest";

const requestedRegistrationFindUnique = vi.fn();
const requestedRegistrationUpdate = vi.fn().mockResolvedValue({});
const mobileUserFindFirst = vi.fn();
const mobileUserCreate = vi.fn();
const mobileUserProfileUpsert = vi.fn().mockResolvedValue({});
const mobileUserProfileUpdate = vi.fn().mockResolvedValue({});
const transactionMock = vi.fn();

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    requestedRegistration: {
      findUnique: (...args: any[]) => requestedRegistrationFindUnique(...args),
      update: (...args: any[]) => requestedRegistrationUpdate(...args),
    },
    mobileUser: {
      findFirst: (...args: any[]) => mobileUserFindFirst(...args),
      create: (...args: any[]) => mobileUserCreate(...args),
    },
    mobileUserProfile: {
      upsert: (...args: any[]) => mobileUserProfileUpsert(...args),
      update: (...args: any[]) => mobileUserProfileUpdate(...args),
    },
    $transaction: (...args: any[]) => transactionMock(...args),
  },
}));

vi.mock("@/lib/db/redis", () => ({
  redis: { get: vi.fn(), set: vi.fn(), del: vi.fn() },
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

vi.mock("@/lib/services/core-banking", () => ({
  getActiveCoreService: vi.fn(),
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getRegion: vi.fn().mockResolvedValue("malawi"),
  },
}));

vi.mock("@/lib/config/region-config", () => ({
  getRegionCurrency: vi.fn().mockReturnValue("MWK"),
}));

vi.mock("@/lib/utils/username", () => ({
  generateUniqueUsername: vi.fn().mockResolvedValue("generated_user"),
}));

vi.mock("bcryptjs", () => ({
  default: { hash: vi.fn().mockResolvedValue("hashed") },
}));

vi.mock("@/lib/services/notifications", () => ({
  notificationService: { sendTempPassword: vi.fn() },
}));

vi.mock("@/lib/services/wallet-tiers", () => ({
  WalletTierService: { assignDefaultTier: vi.fn() },
}));

const { autoProcessRegistration } = await import("@/lib/services/registration-processor");

function baseRegistration(overrides: Record<string, any> = {}) {
  return {
    id: 1,
    status: "PENDING",
    context: "MOBILE_BANKING",
    customerNumber: "CUST-001",
    phoneNumber: "+265999000111",
    emailAddress: null,
    firstName: null,
    lastName: null,
    requestBody: {},
    retryCount: 0,
    branchCode: null,
    company: null,
    createdBy: null,
    authorisedBy: null,
    ...overrides,
  };
}

describe("autoProcessRegistration - customer number uniqueness rule", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects as DUPLICATE when the phone matches the existing primary number", async () => {
    requestedRegistrationFindUnique.mockResolvedValue(baseRegistration());
    mobileUserFindFirst.mockResolvedValue({
      id: 42,
      customerNumber: "CUST-001",
      phoneNumber: "+265999000111",
      isDeregistered: false,
      profile: { secondaryPhone: null },
    });

    const result = await autoProcessRegistration(1);

    expect(result.status).toBe("DUPLICATE");
    expect(mobileUserCreate).not.toHaveBeenCalled();
    expect(mobileUserProfileUpsert).not.toHaveBeenCalled();
    expect(requestedRegistrationUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "DUPLICATE", mobileUserId: 42 }),
      })
    );
  });

  it("rejects as DUPLICATE when the phone matches the existing secondary number", async () => {
    requestedRegistrationFindUnique.mockResolvedValue(
      baseRegistration({ phoneNumber: "+265888222333" })
    );
    mobileUserFindFirst.mockResolvedValue({
      id: 42,
      customerNumber: "CUST-001",
      phoneNumber: "+265999000111",
      isDeregistered: false,
      profile: { secondaryPhone: "+265888222333" },
    });

    const result = await autoProcessRegistration(1);

    expect(result.status).toBe("DUPLICATE");
    expect(mobileUserCreate).not.toHaveBeenCalled();
    expect(mobileUserProfileUpsert).not.toHaveBeenCalled();
  });

  it("attaches a genuinely new phone number as the secondary number without creating a new user", async () => {
    requestedRegistrationFindUnique.mockResolvedValue(
      baseRegistration({ phoneNumber: "+265777444555" })
    );
    mobileUserFindFirst.mockResolvedValue({
      id: 42,
      customerNumber: "CUST-001",
      phoneNumber: "+265999000111",
      isDeregistered: false,
      profile: { secondaryPhone: null },
    });

    const result = await autoProcessRegistration(1);

    expect(result.status).toBe("COMPLETED");
    expect(mobileUserCreate).not.toHaveBeenCalled();
    expect(mobileUserProfileUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { mobileUserId: 42 },
        update: { secondaryPhone: "+265777444555" },
        create: { mobileUserId: 42, secondaryPhone: "+265777444555" },
      })
    );
    expect(requestedRegistrationUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "COMPLETED", mobileUserId: 42 }),
      })
    );
  });

  it("treats a deregistered user as a re-registration candidate regardless of phone match", async () => {
    requestedRegistrationFindUnique.mockResolvedValue(
      baseRegistration({ phoneNumber: "+265777444555" })
    );
    mobileUserFindFirst.mockResolvedValue({
      id: 42,
      customerNumber: "CUST-001",
      phoneNumber: "+265999000111",
      isDeregistered: true,
      profile: { secondaryPhone: null },
    });

    // Reactivation continues past the duplicate-check stage into T24 lookup,
    // which we don't need to fully exercise here - just confirm it did NOT
    // take the duplicate-check early-return path.
    const { getActiveCoreService } = await import("@/lib/services/core-banking");
    (getActiveCoreService as any).mockResolvedValue({
      getCustomerAccounts: vi.fn().mockResolvedValue({ ok: false, error: "stop here" }),
    });

    const result = await autoProcessRegistration(1);

    expect(mobileUserProfileUpsert).not.toHaveBeenCalled();
    expect(result.status).toBe("FAILED");
    expect(requestedRegistrationUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "FAILED" }) })
    );
  });
});
