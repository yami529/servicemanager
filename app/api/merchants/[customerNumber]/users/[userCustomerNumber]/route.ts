import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ customerNumber: string; userCustomerNumber: string }> }
) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["merchant-users:remove"]);
  if (!auth.authorized) return auth.response!;

  try {
    const { customerNumber, userCustomerNumber } = await params;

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

    // userCustomerNumber must match the merchant's customerNumber —
    // that invariant is enforced on assign (POST route L69).
    if (userCustomerNumber !== merchant.customerNumber) {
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
          message: "User not found for this merchant",
        },
        { status: 404 }
      );
    }

    const user = await prisma.mobileUser.findFirst({
      where: { customerNumber: userCustomerNumber },
    });

    if (!user) {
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
          message: "User not found",
        },
        { status: 404 }
      );
    }

    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_MERCHANT_USER_REMOVE,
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

    await prisma.$transaction([
      prisma.mobileUser.update({
        where: { id: user.id },
        data: {
          isDeregistered: true,
          deregisteredAt: new Date(),
          deregisteredBy: auth.clientId ?? null,
          isActive: false,
          secretHash: null,
          passwordHash: null,
        },
      }),
      prisma.mobileDevice.deleteMany({
        where: { mobileUserId: user.id },
      }),
      prisma.deviceSession.updateMany({
        where: { mobileUserId: user.id, isActive: true },
        data: { isActive: false, revokedAt: new Date(), revokedReason: "Merchant user removed by third-party" },
      }),
    ]);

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
        message: "Merchant user deregistered successfully",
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
        message: "Failed to deregister merchant user",
      },
      { status: 500 }
    );
  }
}
