import { prisma } from "@/lib/db/prisma";
import { RegistrationStatus, RegistrationSource } from "@prisma/client";
import { autoProcessRegistration } from "@/lib/services/registration-processor";

export interface CreateAdminRegistrationInput {
  sourceIp: string;
  phoneNumber: string;
  customerNumber: string;
  emailAddress: string | null;
  firstName: string | null;
  lastName: string | null;
  profileType: string | null;
  company: string | null;
  requestBody: Record<string, unknown>;
}

/**
 * Inserts the RequestedRegistration row and kicks off auto-processing.
 * Shared by the direct (non-gated) execution path and the
 * ADMIN_REGISTRATION_CREATE approval dispatcher, so both routes stay in sync.
 */
export async function createAdminRegistrationRequest(input: CreateAdminRegistrationInput) {
  const registration = await prisma.requestedRegistration.create({
    data: {
      sourceIp: input.sourceIp,
      requestBody: input.requestBody as any,
      source: RegistrationSource.ADMIN_PORTAL,
      phoneNumber: input.phoneNumber,
      customerNumber: input.customerNumber,
      emailAddress: input.emailAddress,
      firstName: input.firstName,
      lastName: input.lastName,
      profileType: input.profileType,
      company: input.company,
      status: RegistrationStatus.PENDING,
    },
    include: {
      mobileUser: {
        select: {
          id: true,
          username: true,
          phoneNumber: true,
          customerNumber: true,
        },
      },
    },
  });

  // Fire-and-forget — do not await
  autoProcessRegistration(registration.id).catch((error) => {
    console.error(`Failed to auto-process registration ${registration.id}:`, error);
  });

  return registration;
}
