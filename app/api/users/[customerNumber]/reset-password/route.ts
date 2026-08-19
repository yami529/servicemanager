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
  const auth = await verifyThirdPartyRequest(request, ["users:reset-password"]);
  if (!auth.authorized) return auth.response!;
  const { customerNumber } = await params;

  let body: { resetMemorableWord?: boolean } = {};
  try {
    body = await request.json();
  } catch {
    // Body is optional; default to empty
  }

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

    const targetUsers = users.filter((u) => !u.isDeregistered);
    if (targetUsers.length === 0) {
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
          message: "All users are deregistered",
        },
        { status: 409 }
      );
    }

    const userIds = targetUsers.map((u) => u.id);

    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_USER_PASSWORD_RESET,
        {
          customerNumber: customerNumber,
          userIds: userIds.map(String),
          resetMemorableWord: body.resetMemorableWord ?? false,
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

    // Execute password reset immediately
    const { executeApprovalRequest } = await import("@/lib/approval/dispatcher");
    const result = await executeApprovalRequest({
      type: ApprovalRequestType.THIRD_PARTY_USER_PASSWORD_RESET,
      payload: {
        customerNumber,
        resetMemorableWord: body.resetMemorableWord ?? false,
        performedBy: String(auth.payload!.clientId),
      },
    } as any);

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
        message: `${targetUsers.length} user(s) password reset successfully`,
        resetCount: targetUsers.length,
        resetMemorableWord: body.resetMemorableWord ?? false,
        result,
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
        message: "Failed to reset user passwords",
      },
      { status: 500 }
    );
  }
}
