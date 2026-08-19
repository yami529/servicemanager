import { NextRequest, NextResponse } from "next/server";
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";
import { createAdminUserWithSetup } from "@/lib/services/admin-user-service";
import { normalizeBodyToCamelCase } from "@/lib/third-party/payload-normalizer";

export async function POST(request: NextRequest) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["admin-users:create"]);
  if (!auth.authorized) return auth.response!;

  try {
    const rawBody = await request.json();
    const body = normalizeBodyToCamelCase(rawBody);
    const { email, name, roleId } = body;

    if (!email || !name || !roleId) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          message: "email, name, and roleId are required",
        },
        { status: 400 }
      );
    }

    const input = { email: String(email), name: String(name), roleId: Number(roleId) };

    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_ADMIN_USER_CREATE,
        { input },
        String(auth.payload!.clientId),
        null,
        String(auth.payload!.clientId)
      );
      logThirdPartyAccess(auth.clientId!, null, request, 202, Date.now() - startTime).catch(console.error);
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

    const result = await createAdminUserWithSetup(input);

    if (!result.success || !result.user) {
      logThirdPartyAccess(auth.clientId!, null, request, 500, Date.now() - startTime).catch(console.error);
      return NextResponse.json(
        { success: false, error: "Creation failed", message: result.message },
        { status: 500 }
      );
    }

    logThirdPartyAccess(auth.clientId!, null, request, 201, Date.now() - startTime).catch(console.error);
    return NextResponse.json(
      { success: true, data: result.user, message: result.message },
      { status: 201 }
    );
  } catch (error) {
    const isConflict = error instanceof Error && error.message.includes("already exists");
    const status = isConflict ? 409 : 500;
    logThirdPartyAccess(
      auth.clientId!, null, request, status, Date.now() - startTime,
      error instanceof Error ? error.message : "Unknown"
    ).catch(console.error);
    return NextResponse.json(
      {
        success: false,
        error: isConflict ? "Duplicate user" : "Internal server error",
        message: error instanceof Error ? error.message : "Failed to create admin user",
      },
      { status }
    );
  }
}
