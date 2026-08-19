// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/services/admin-user-service", () => ({
  createAdminUserWithSetup: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    adminWebPasswordResetToken: {
      create: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
      updateMany: vi.fn(),
    },
    role: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    rolePermission: {
      deleteMany: vi.fn(),
    },
    exchangeRate: {
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    mobileUser: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
      count: vi.fn(),
    },
    mobileUserProfile: {
      findUnique: vi.fn(),
    },
    mobileUserAccount: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    mobileDevice: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    deviceSession: {
      updateMany: vi.fn(),
    },
    beneficiary: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    branchLocation: {
      update: vi.fn(),
    },
    checkbookRequest: {
      update: vi.fn(),
    },
    thirdPartyClient: {
      update: vi.fn(),
    },
    biller: {
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    accountCategory: {
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    merchant: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    merchantKYC: {
      create: vi.fn(),
    },
    merchantAccount: {
      findFirst: vi.fn(),
      upsert: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
    },
    backgroundJob: {
      create: vi.fn(),
      update: vi.fn(),
    },
    supportTicket: {
      update: vi.fn(),
    },
    $queryRaw: vi.fn(),
    $queryRawUnsafe: vi.fn(),
    $executeRaw: vi.fn(),
    $transaction: vi.fn((cb: any) => cb({})),
  },
}));

vi.mock("@/lib/db/redis", () => ({
  redis: {
    set: vi.fn().mockResolvedValue("OK"),
    get: vi.fn(),
  },
}));

vi.mock("@/lib/services/email", () => ({
  emailService: {
    sendEmail: vi.fn().mockResolvedValue(true),
    sendTemporaryPassword: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock("@/lib/services/sms", () => ({
  ESBSMSService: {
    sendSMS: vi.fn().mockResolvedValue({ success: true }),
  },
}));

vi.mock("@/lib/services/background/job-worker", () => ({
  jobWorker: {
    enqueue: vi.fn().mockResolvedValue("job-id"),
    start: vi.fn(),
    stop: vi.fn(),
  },
}));

vi.mock("@/lib/services/merchant-service", () => ({
  MerchantService: {
    createMerchant: vi.fn(),
    updateMerchant: vi.fn(),
  },
}));

vi.mock("@/lib/services/user-reactivation", () => ({
  reactivateMobileUser: vi.fn().mockResolvedValue({ success: true, userId: 1 }),
}));

vi.mock("bcryptjs", () => ({
  default: {
    hash: vi.fn().mockResolvedValue("hashed-password"),
    genSalt: vi.fn().mockResolvedValue("salt"),
    compare: vi.fn().mockResolvedValue(true),
  },
}));

import { executeApprovalRequest } from "@/lib/approval/dispatcher";
import { createAdminUserWithSetup } from "@/lib/services/admin-user-service";
import { ApprovalRequestType } from "@/lib/approval/types";

const input = {
  email: "dispatcher.admin@fdh.bank",
  name: "Dispatcher Admin",
  roleId: 3,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ADMIN_USER_CREATE dispatcher", () => {
  it("calls createAdminUserWithSetup with the payload input and returns its result", async () => {
    const expectedResult = {
      success: true,
      message: "Admin user created successfully. Setup link sent via email.",
      emailSent: true,
      user: { id: 1, email: input.email, name: input.name, isActive: false },
    };
    vi.mocked(createAdminUserWithSetup).mockResolvedValue(expectedResult as any);

    const request = {
      _id: "req-1" as any,
      type: ApprovalRequestType.ADMIN_USER_CREATE,
      payload: { input },
    };

    const result = await executeApprovalRequest(request as any);

    expect(createAdminUserWithSetup).toHaveBeenCalledExactlyOnceWith(input);
    expect(result).toEqual(expectedResult);
  });
});

describe("THIRD_PARTY_ADMIN_USER_CREATE dispatcher", () => {
  it("throws with the failure message when createAdminUserWithSetup does not succeed", async () => {
    const expectedResult = {
      success: false,
      message: "Failed to send setup email. Please try again.",
      emailSent: false,
      user: null,
    };
    vi.mocked(createAdminUserWithSetup).mockResolvedValue(expectedResult as any);

    const request = {
      _id: "req-2" as any,
      type: ApprovalRequestType.THIRD_PARTY_ADMIN_USER_CREATE,
      payload: { input },
    };

    await expect(executeApprovalRequest(request as any)).rejects.toThrow(
      expectedResult.message
    );

    expect(createAdminUserWithSetup).toHaveBeenCalledExactlyOnceWith(input);
  });
});
