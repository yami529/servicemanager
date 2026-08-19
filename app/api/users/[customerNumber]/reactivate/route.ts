import { NextRequest, NextResponse } from "next/server";
import { MobileUserContext } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";
import { reactivateMobileUser } from "@/lib/services/user-reactivation";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ customerNumber: string }> }
) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["users:reactivate"]);
  if (!auth.authorized) return auth.response!;
  const { customerNumber } = await params;

  try {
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

    const blockedUsers = users.filter((u) => u.isBlocked);
    if (blockedUsers.length === 0) {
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
          message: "No blocked users found for this customer number",
        },
        { status: 409 }
      );
    }

    // Maker/checker: if this permission requires approval, queue it
    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_USER_REACTIVATE,
        { customerNumber: customerNumber, userIds: blockedUsers.map((u) => String(u.id)), performedBy: String(auth.payload!.clientId) },
        String(auth.payload!.clientId),
        null,
        String(auth.payload!.clientId),
        "MobileUser",
        String(blockedUsers[0].id)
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

    const results = [];
    for (const user of blockedUsers) {
      const result = await reactivateMobileUser(
        user.id,
        String(auth.payload!.clientId)
      );
      results.push(result);
    }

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
        data: { userIds: results.map((r) => r.userId) },
        message: `${results.length} user(s) reactivated successfully`,
        reactivatedCount: results.length,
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
        message: "Failed to reactivate user",
      },
      { status: 500 }
    );
  }
}
