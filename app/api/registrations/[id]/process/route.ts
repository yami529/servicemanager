import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { RegistrationStatus } from '@prisma/client';
import { requireAuth } from "@/lib/auth/middleware";
import { hasPermission } from "@/lib/auth/acl";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";
import { processRegistrationValidation } from "@/lib/services/registration-approval-service";

/**
 * POST /api/registrations/[id]/process
 * Validate a registration by checking customer accounts in T24 and, if found,
 * mark it APPROVED — a background cron then converts it into a live MobileUser.
 * Gated behind the REGISTRATION_APPROVE maker/checker flow, since this can
 * result in a real banking account being created unattended.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const registrationId = parseInt(id);

  if (isNaN(registrationId)) {
    return NextResponse.json(
      { error: 'Invalid registration ID' },
      { status: 400 }
    );
  }

  const user = await requireAuth(request);
  if (!user) {
    return NextResponse.json(
      { error: "Unauthorized", message: "Valid JWT token required" },
      { status: 401 }
    );
  }

  const canApprove = await hasPermission(user.userId, "registration_requests", "approve");
  if (!canApprove) {
    return NextResponse.json(
      { error: "Permission denied: registration_requests:approve" },
      { status: 403 }
    );
  }

  try {
    const registration = await prisma.requestedRegistration.findUnique({
      where: { id: registrationId },
    });

    if (!registration) {
      return NextResponse.json(
        { error: 'Registration not found' },
        { status: 404 }
      );
    }

    if (registration.status !== RegistrationStatus.PENDING) {
      return NextResponse.json(
        { error: `Registration is already ${registration.status}` },
        { status: 400 }
      );
    }

    const adminUser = await prisma.adminWebUser.findUnique({
      where: { id: user.userId },
      select: { name: true, email: true },
    });

    const approvalCheck = await checkApprovalRequired(
      ApprovalRequestType.REGISTRATION_APPROVE,
      { registrationId, processedBy: user.userId },
      String(user.userId),
      adminUser?.name ?? null,
      adminUser?.email ?? "",
      "RequestedRegistration",
      String(registrationId)
    );

    if (approvalCheck.approvalRequired) {
      return NextResponse.json(
        {
          success: true,
          status: "pending_approval",
          approvalId: approvalCheck.approvalRequest?._id?.toString(),
          message: approvalCheck.message,
        },
        { status: 202 }
      );
    }

    const result = await processRegistrationValidation(registrationId, user.userId);
    return NextResponse.json(result.body, { status: result.httpStatus });
  } catch (error) {
    console.error('❌ Validation error:', error);

    try {
      await prisma.requestedRegistration.update({
        where: { id: registrationId },
        data: {
          retryCount: { increment: 1 },
          lastRetryAt: new Date(),
          errorMessage: error instanceof Error ? error.message : 'Unknown validation error',
        },
      });
    } catch (updateError) {
      console.error('Failed to update retry count:', updateError);
    }

    return NextResponse.json(
      {
        error: 'Validation failed',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
