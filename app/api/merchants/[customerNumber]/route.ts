import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ customerNumber: string }> }
) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["merchants:read"]);
  if (!auth.authorized) return auth.response!;

  try {
    const { customerNumber } = await params;
    const merchant = await prisma.merchant.findUnique({
      where: { customerNumber },
      include: {
        accounts: { where: { isActive: true } },
      },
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

    const users = merchant.customerNumber
      ? await prisma.mobileUser.findMany({
          where: { customerNumber: merchant.customerNumber },
          select: { customerNumber: true, username: true },
        })
      : [];

    logThirdPartyAccess(
      auth.clientId!,
      null,
      request,
      200,
      Date.now() - startTime
    ).catch(console.error);

    return NextResponse.json(
      {
        success: true,
        data: { ...merchant, users },
      },
      { status: 200 }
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
        message: "Failed to retrieve merchant",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ customerNumber: string }> }
) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["merchants:update"]);
  if (!auth.authorized) return auth.response!;

  try {
    const { customerNumber } = await params;
    const body = await request.json();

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

    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_MERCHANT_UPDATE,
        body,
        String(auth.payload!.clientId),
        null,
        String(auth.payload!.clientId),
        "Merchant",
        merchant.id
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

    const updateData: Record<string, unknown> = {};
    if (body.name !== undefined) updateData.name = body.name;
    if (body.description !== undefined) updateData.description = body.description;
    if (body.paymentAccountNumber !== undefined) updateData.paymentAccountNumber = body.paymentAccountNumber;
    if (body.isActive !== undefined) updateData.isActive = body.isActive;

    const updatedMerchant = await prisma.merchant.update({
      where: { customerNumber },
      data: updateData,
    });

    logThirdPartyAccess(
      auth.clientId!,
      null,
      request,
      200,
      Date.now() - startTime
    ).catch(console.error);

    return NextResponse.json(
      {
        success: true,
        data: updatedMerchant,
        message: "Merchant updated successfully",
      },
      { status: 200 }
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
        message: "Failed to update merchant",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ customerNumber: string }> }
) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["merchants:delete"]);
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

    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_MERCHANT_DELETE,
        { customerNumber },
        String(auth.payload!.clientId),
        null,
        String(auth.payload!.clientId),
        "Merchant",
        merchant.id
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

    await prisma.merchant.update({
      where: { customerNumber },
      data: { isActive: false },
    });

    logThirdPartyAccess(
      auth.clientId!,
      null,
      request,
      200,
      Date.now() - startTime
    ).catch(console.error);

    return NextResponse.json(
      {
        success: true,
        message: "Merchant deactivated successfully",
      },
      { status: 200 }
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
        message: "Failed to delete merchant",
      },
      { status: 500 }
    );
  }
}
