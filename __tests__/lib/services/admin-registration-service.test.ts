// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { RegistrationSource, RegistrationStatus } from "@prisma/client";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    requestedRegistration: {
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/services/registration-processor", () => ({
  autoProcessRegistration: vi.fn(),
}));

import { prisma } from "@/lib/db/prisma";
import { autoProcessRegistration } from "@/lib/services/registration-processor";
import { createAdminRegistrationRequest } from "@/lib/services/admin-registration-service";

const input = {
  sourceIp: "10.0.0.1",
  phoneNumber: "+265999000111",
  customerNumber: "C001",
  emailAddress: "jane@example.com",
  firstName: "Jane",
  lastName: "Doe",
  profileType: "INDIVIDUAL",
  company: null,
  requestBody: { service: "REGISTRATION" },
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("createAdminRegistrationRequest", () => {
  it("inserts a PENDING RequestedRegistration row sourced from ADMIN_PORTAL", async () => {
    vi.mocked(prisma.requestedRegistration.create as any).mockResolvedValue({
      id: 7,
      ...input,
    });
    vi.mocked(autoProcessRegistration).mockResolvedValue(undefined as any);

    const result = await createAdminRegistrationRequest(input);

    expect(prisma.requestedRegistration.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          source: RegistrationSource.ADMIN_PORTAL,
          status: RegistrationStatus.PENDING,
          phoneNumber: input.phoneNumber,
          customerNumber: input.customerNumber,
        }),
      })
    );
    expect(result.id).toBe(7);
  });

  it("kicks off auto-processing for the created registration without awaiting it", async () => {
    vi.mocked(prisma.requestedRegistration.create as any).mockResolvedValue({ id: 9 });
    let resolveAutoProcess: () => void = () => {};
    vi.mocked(autoProcessRegistration).mockReturnValue(
      new Promise((resolve) => {
        resolveAutoProcess = () => resolve(undefined as any);
      }) as any
    );

    const result = await createAdminRegistrationRequest(input);

    expect(result.id).toBe(9);
    expect(autoProcessRegistration).toHaveBeenCalledWith(9);
    resolveAutoProcess();
  });

  it("does not throw when auto-processing rejects", async () => {
    vi.mocked(prisma.requestedRegistration.create as any).mockResolvedValue({ id: 11 });
    vi.mocked(autoProcessRegistration).mockRejectedValue(new Error("boom"));

    await expect(createAdminRegistrationRequest(input)).resolves.toMatchObject({ id: 11 });
  });
});
