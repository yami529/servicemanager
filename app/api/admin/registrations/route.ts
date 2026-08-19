import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { RegistrationStatus } from "@prisma/client";
import { withAuth } from "@/lib/auth/middleware";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { hasPermission } from "@/lib/auth/acl";
import { normalizePhoneNumberAsync } from "@/lib/utils/phone";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";
import { createAdminRegistrationRequest } from "@/lib/services/admin-registration-service";

/**
 * POST /api/admin/registrations
 * Create a new registration request directly from the admin portal.
 * Requires admin authentication. Source is always set to ADMIN_PORTAL.
 */
export const POST = withAuth(async (request: NextRequest, user) => {
  try {
    const canCreate = await hasPermission(user.userId, "registration_requests", "create");
    if (!canCreate) {
      return NextResponse.json(
        { error: "Permission denied: registration_requests:create" },
        { status: 403 }
      );
    }

    const enabled = await ConfigurationService.getRegistrationRequestsEnabled();
    if (!enabled) {
      return NextResponse.json(
        { error: "Admin registration requests are currently disabled" },
        { status: 403 }
      );
    }

    const body = await request.json();

    // Validate required fields
    if (!body.phoneNumber || typeof body.phoneNumber !== "string" || body.phoneNumber.trim() === "") {
      return NextResponse.json(
        { error: "Phone number is required" },
        { status: 400 }
      );
    }

    if (!body.customerNumber || typeof body.customerNumber !== "string" || body.customerNumber.trim() === "") {
      return NextResponse.json(
        { error: "Customer number is required" },
        { status: 400 }
      );
    }

    const phoneNumber = await normalizePhoneNumberAsync(body.phoneNumber.trim());
    const customerNumber = body.customerNumber.trim();

    // Extract source IP from request headers
    const sourceIp =
      request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";

    // Check for duplicate pending registration
    const existingPending = await prisma.requestedRegistration.findFirst({
      where: {
        customerNumber,
        status: RegistrationStatus.PENDING,
      },
    });

    if (existingPending) {
      return NextResponse.json(
        {
          error: "Duplicate registration request",
          existingRequest: {
            id: existingPending.id,
            createdAt: existingPending.createdAt,
            status: existingPending.status,
          },
        },
        { status: 409 }
      );
    }

    // Build the request payload for audit trail
    const requestBody = {
      service: "REGISTRATION",
      service_action: "MOBILE_BANKING_REGISTRATION",
      phone_number: phoneNumber,
      customer_number: customerNumber,
      email_address: body.emailAddress?.trim() || undefined,
      first_name: body.firstName?.trim() || undefined,
      last_name: body.lastName?.trim() || undefined,
      profile_name: body.profileName?.trim() || undefined,
      profile_type: body.profileType?.trim() || undefined,
      company: body.company?.trim() || undefined,
    };

    const input = {
      sourceIp,
      phoneNumber,
      customerNumber,
      emailAddress: body.emailAddress?.trim() || null,
      firstName: body.firstName?.trim() || null,
      lastName: body.lastName?.trim() || null,
      profileType: body.profileType?.trim() || null,
      company: body.company?.trim() || null,
      requestBody,
    };

    // Maker/checker: creating a registration request inserts a row that
    // auto-processing can turn into a live mobile user, so it always goes
    // through the approval gate rather than executing immediately.
    const adminUser = await prisma.adminWebUser.findUnique({
      where: { id: user.userId },
      select: { name: true, email: true },
    });

    const approvalCheck = await checkApprovalRequired(
      ApprovalRequestType.ADMIN_REGISTRATION_CREATE,
      input,
      String(user.userId),
      adminUser?.name ?? null,
      adminUser?.email ?? "",
      "RequestedRegistration"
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

    const registration = await createAdminRegistrationRequest(input);

    return NextResponse.json(
      {
        success: true,
        data: registration,
        message: "Registration request created and processing started",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating admin registration request:", error);
    return NextResponse.json(
      { error: "Failed to create registration request" },
      { status: 500 }
    );
  }
});
