import { NextRequest, NextResponse } from "next/server";
import { MobileUserContext } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";
import { normalizeBodyToCamelCase } from "@/lib/third-party/payload-normalizer";
import { normalizePhoneNumberAsync } from "@/lib/utils/phone";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ customerNumber: string }> }
) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["users:read"]);
  if (!auth.authorized) return auth.response!;
  const { customerNumber } = await params;

  try {
    const user = await prisma.mobileUser.findFirst({
      where: {
        customerNumber: customerNumber,
        context: { not: MobileUserContext.WALLET },
      },
      include: {
        profile: true,
        accounts: { where: { isActive: true } },
      },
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
        data: {
          id: user.id,
          customerNumber: user.customerNumber,
          username: user.username,
          phoneNumber: user.phoneNumber,
          context: user.context,
          isActive: user.isActive,
          isBlocked: user.isBlocked,
          blockReason: user.blockReason,
          isDeregistered: user.isDeregistered,
          deregisteredAt: user.deregisteredAt,
          profile: user.profile
            ? {
                firstName: user.profile.firstName,
                lastName: user.profile.lastName,
                email: user.profile.email,
                secondaryPhone: user.profile.secondaryPhone,
              }
            : null,
          accounts: user.accounts,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        },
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
        message: "Failed to retrieve user",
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
  const auth = await verifyThirdPartyRequest(request, ["users:update"]);
  if (!auth.authorized) return auth.response!;
  const { customerNumber } = await params;

  try {
    const rawBody = await request.json();
    const body = normalizeBodyToCamelCase(rawBody) as Record<string, any>;
    const {
      firstName,
      lastName,
      email,
      phone,
      phoneNumber,
      secondaryPhone,
    } = body;
    const rawPhone = phone ?? phoneNumber;
    const primaryPhone = rawPhone != null ? await normalizePhoneNumberAsync(rawPhone as string) : undefined;

    const user = await prisma.mobileUser.findFirst({
      where: {
        customerNumber: customerNumber,
        context: { not: MobileUserContext.WALLET },
      },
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

    // Maker/checker: if this permission requires approval, queue it
    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_USER_UPDATE,
        body,
        String(auth.payload!.clientId),
        null,
        String(auth.payload!.clientId),
        "MobileUser",
        String(user.id)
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

    // Update profile fields (upsert)
    const profileData: Record<string, string | null> = {};
    if (firstName !== undefined) profileData.firstName = firstName;
    if (lastName !== undefined) profileData.lastName = lastName;
    if (email !== undefined) profileData.email = email;
    if (secondaryPhone !== undefined)
      profileData.secondaryPhone = secondaryPhone;

    if (Object.keys(profileData).length > 0) {
      await prisma.mobileUserProfile.upsert({
        where: { mobileUserId: user.id },
        update: profileData,
        create: { mobileUserId: user.id, ...profileData },
      });
    }

    // Update mobileUser fields (primary phone)
    const userUpdateData: Record<string, string | null> = {};
    if (primaryPhone !== undefined) userUpdateData.phoneNumber = primaryPhone;

    let updatedUser = user;
    if (Object.keys(userUpdateData).length > 0) {
      updatedUser = await prisma.mobileUser.update({
        where: { id: user.id },
        data: userUpdateData,
      });
    }

    const updatedProfile = await prisma.mobileUserProfile.findUnique({
      where: { mobileUserId: user.id },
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
        data: {
          id: updatedUser.id,
          customerNumber: updatedUser.customerNumber,
          phone: updatedUser.phoneNumber,
          secondaryPhone: updatedProfile?.secondaryPhone ?? null,
        },
        message: "User updated successfully",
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
        message: "Failed to update user",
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
  const auth = await verifyThirdPartyRequest(request, ["users:delete"]);
  if (!auth.authorized) return auth.response!;
  const { customerNumber } = await params;

  try {
    const user = await prisma.mobileUser.findFirst({
      where: {
        customerNumber: customerNumber,
        context: { not: MobileUserContext.WALLET },
      },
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

    // Maker/checker: if this permission requires approval, queue it
    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_USER_DEREGISTER,
        { customerNumber: customerNumber },
        String(auth.payload!.clientId),
        null,
        String(auth.payload!.clientId),
        "MobileUser",
        String(user.id)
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

    await prisma.$transaction(async (tx) => {
      await tx.mobileDevice.deleteMany({ where: { mobileUserId: user.id } });
      await tx.mobileUser.update({
        where: { id: user.id },
        data: {
          isDeregistered: true,
          deregisteredAt: new Date(),
          deregisteredBy: String(auth.payload!.clientId),
          secretHash: null,
        },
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
        data: null,
        message: "User deregistered successfully",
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
        message: "Failed to deregister user",
      },
      { status: 500 }
    );
  }
}
