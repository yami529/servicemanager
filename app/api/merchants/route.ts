import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";

export async function POST(request: NextRequest) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["merchants:create"]);
  if (!auth.authorized) return auth.response!;

  try {
    const body = await request.json();
    const { name, description, paymentAccountNumber, customerNumber, isActive } = body;

    if (!name) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          message: "name is required",
        },
        { status: 400 }
      );
    }

    if (!customerNumber) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          message: "customerNumber is required",
        },
        { status: 400 }
      );
    }

    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_MERCHANT_CREATE,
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

    const merchant = await prisma.merchant.create({
      data: {
        name,
        description: description ?? null,
        paymentAccountNumber: paymentAccountNumber ?? null,
        customerNumber,
        isActive: isActive ?? true,
      },
    });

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
        data: merchant,
        message: "Merchant created successfully",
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
        message: "Failed to create merchant",
      },
      { status: 500 }
    );
  }
}
