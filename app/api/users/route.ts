import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { RegistrationStatus } from "@prisma/client";
import { autoProcessRegistration } from "@/lib/services/registration-processor";
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";
import { normalizeBodyToCamelCase } from "@/lib/third-party/payload-normalizer";
import { normalizePhoneNumberAsync } from "@/lib/utils/phone";

export async function POST(request: NextRequest) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["users:create"]);
  if (!auth.authorized) return auth.response!;

  try {
    const rawBody = await request.json();
    const body = normalizeBodyToCamelCase(rawBody);
    const {
      phone,
      phoneNumber,
      customerNumber,
      emailAddress,
      firstName,
      lastName,
      secondaryPhone,
      profileType,
      company,
      branchCode,
      createdBy,
      authorisedBy,
    } = body;

    const primaryPhone = await normalizePhoneNumberAsync((phone ?? phoneNumber) as string | null | undefined);

    if (!primaryPhone || !customerNumber) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          message: "phone (or phoneNumber) and customerNumber are required",
        },
        { status: 400 }
      );
    }

    // Maker/checker: if this permission requires approval, queue it
    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_USER_CREATE,
        body,
        String(auth.payload!.clientId),
        null,
        String(auth.payload!.clientId)
      );
      logThirdPartyAccess(
        auth.clientId!,
        null,
        request,
        202,
        Date.now() - startTime
      ).catch(console.error);
      return NextResponse.json(
        {
          success: true,
          status: "pending_approval",
          approvalId: approval.approvalRequest?._id?.toString(),
          message: "Operation submitted for approval",
        },
        { status: 202 }
      );
    }

    // Check for duplicate pending registration
    const existing = await prisma.requestedRegistration.findFirst({
      where: {
        customerNumber: String(customerNumber),
        status: RegistrationStatus.PENDING,
      },
    });
    if (existing) {
      logThirdPartyAccess(
        auth.clientId!,
        null,
        request,
        409,
        Date.now() - startTime
      ).catch(console.error);
      return NextResponse.json(
        {
          success: false,
          error: "Duplicate registration",
          message:
            "A pending registration already exists for this customer",
        },
        { status: 409 }
      );
    }

    const sourceIp =
      request.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
      request.headers.get("x-real-ip") ??
      "unknown";

    const registration = await prisma.requestedRegistration.create({
      data: {
        sourceIp,
        requestBody: body as any,
        phoneNumber: String(primaryPhone),
        customerNumber: String(customerNumber),
        emailAddress: emailAddress ? String(emailAddress) : null,
        firstName: firstName ? String(firstName) : null,
        lastName: lastName ? String(lastName) : null,
        profileType: profileType ? String(profileType) : null,
        company: company ? String(company) : null,
        branchCode: branchCode ? String(branchCode) : null,
        createdBy: createdBy ? String(createdBy) : null,
        authorisedBy: authorisedBy ? String(authorisedBy) : null,
      },
    });

    // Fire-and-forget — do not await
    autoProcessRegistration(registration.id).catch(console.error);

    logThirdPartyAccess(
      auth.clientId!,
      null,
      request,
      201,
      Date.now() - startTime
    ).catch(console.error);
    return NextResponse.json(
      {
        success: true,
        data: registration,
        message: "Registration request created and processing started",
      },
      { status: 201 }
    );
  } catch (error) {
    logThirdPartyAccess(
      auth.clientId!,
      null,
      request,
      500,
      Date.now() - startTime,
      error instanceof Error ? error.message : "Unknown"
    ).catch(console.error);
    return NextResponse.json(
      {
        success: false,
        error: "Internal server error",
        message: "Failed to create registration",
      },
      { status: 500 }
    );
  }
}
