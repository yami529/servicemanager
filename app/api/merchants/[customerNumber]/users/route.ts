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

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ customerNumber: string }> }
) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["merchant-users:assign"]);
  if (!auth.authorized) return auth.response!;

  try {
    const { customerNumber } = await params;
    const merchant = await prisma.merchant.findUnique({
      where: { customerNumber },
    });

    if (!merchant) {
      logThirdPartyAccess(
        auth.clientId!,
        null,
        request,
        404,
        Date.now() - startTime
      ).catch(console.error);
      return NextResponse.json(
        {
          success: false,
          error: "Not found",
          message: "Merchant not found",
        },
        { status: 404 }
      );
    }

    const rawBody = await request.json();
    const body = normalizeBodyToCamelCase(rawBody);
    const {
      phoneNumber,
      customerNumber: bodyCustomerNumber,
      emailAddress,
      firstName,
      lastName,
      profileType,
      company,
      branchCode,
      createdBy,
      authorisedBy,
    } = body;

    if (!phoneNumber || !bodyCustomerNumber) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          message: "phoneNumber and customerNumber are required",
        },
        { status: 400 }
      );
    }

    if (String(bodyCustomerNumber) !== merchant.customerNumber) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          message: `customerNumber must match the merchant's customerNumber (${merchant.customerNumber})`,
        },
        { status: 400 }
      );
    }

    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_MERCHANT_USER_ASSIGN,
        body,
        String(auth.payload!.clientId),
        null,
        String(auth.payload!.clientId),
        "Merchant",
        String(merchant.id)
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
          message: "A pending registration already exists for this customer",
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
        phoneNumber: await normalizePhoneNumberAsync(phoneNumber as string | null | undefined),
        customerNumber: String(bodyCustomerNumber),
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
        message: "Merchant user registration created and processing started",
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
        message: "Failed to create merchant user",
      },
      { status: 500 }
    );
  }
}
