import { NextRequest, NextResponse } from "next/server";
import { MobileUserContext } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ customerNumber: string }> }
) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["users:deactivate"]);
  if (!auth.authorized) return auth.response!;
  const { customerNumber } = await params;

  try {
    const body = await request.json().catch(() => ({})) as {
      blockReason?: string;
    };

    const users = await prisma.mobileUser.findMany({
      where: {
        customerNumber: customerNumber,
        context: { not: MobileUserContext.WALLET },
      },
    });

    if (users.length === 0) {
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
          message: "No users found for this customer number",
        },
        { status: 404 }
      );
    }

    const alreadyBlocked = users.filter((u) => u.isBlocked);
    if (alreadyBlocked.length === users.length) {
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
          error: "Conflict",
          message: "All users are already blocked",
        },
        { status: 409 }
      );
    }

    const targetUsers = users.filter((u) => !u.isBlocked);
    const userIds = targetUsers.map((u) => u.id);

    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_USER_BLOCK,
        {
          customerNumber: customerNumber,
          userIds: userIds.map(String),
          blockReason: body.blockReason,
          performedBy: String(auth.payload!.clientId),
        },
        String(auth.payload!.clientId),
        null,
        String(auth.payload!.clientId),
        "MobileUser",
        String(targetUsers[0].id)
      );
      if (approval.approvalRequired) {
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
    }

    // Block all target users atomically (same behaviour as the admin portal block action)
    await prisma.$transaction(async (tx) => {
      await tx.mobileUser.updateMany({
        where: { id: { in: userIds } },
        data: {
          isActive: false,
          isBlocked: true,
          blockedAt: new Date(),
          blockedBy: null,
          blockReason: body.blockReason || null,
        },
      });
      await tx.deviceSession.updateMany({
        where: { mobileUserId: { in: userIds }, isActive: true },
        data: { isActive: false, revokedAt: new Date(), revokedReason: "User deactivated by third-party" },
      });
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
        message: `${targetUsers.length} user(s) blocked successfully`,
        blockedCount: targetUsers.length,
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
        message: "Failed to block users",
      },
      { status: 500 }
    );
  }
}
