import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/middleware";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

/**
 * GET /api/admin/third-party/clients/[id]
 * Get client details
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireAuth(request);
  if (!session) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;

    const client = await prisma.thirdPartyClient.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            apiKeys: true,
            accessLogs: true,
          },
        },
      },
    });

    if (!client) {
      return NextResponse.json(
        { error: "Client not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: client,
    });
  } catch (error) {
    console.error("Error fetching client:", error);
    return NextResponse.json(
      { error: "Failed to fetch client" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/third-party/clients/[id]
 * Update client details
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const user = await requireAuth(request);
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_UPDATE,
        { id, input: body },
        String(user.userId),
        (user as any).name || null,
        (user as any).email || user.username || "",
        "ThirdPartyClient",
        id
    );

    if (approvalCheck.approvalRequired) {
        return NextResponse.json({
            success: false,
            approvalRequired: true,
            message: approvalCheck.message,
        });
    }

    // Get old client for audit
    const oldClient = await prisma.thirdPartyClient.findUnique({
      where: { id }
    });

    const client = await prisma.thirdPartyClient.update({
      where: { id },
      data: {
        name: body.name,
        description: body.description,
        contactName: body.contactName,
        contactEmail: body.contactEmail,
        contactPhone: body.contactPhone,
        allowedIps: body.allowedIps,
        rateLimitPerMinute: body.rateLimitPerMinute,
        rateLimitPerHour: body.rateLimitPerHour,
        isActive: body.isActive,
      },
    });

    // Audit the change
    auditLogger.log({
        eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
        userId: user?.userId,
        username: user?.username,
        userType: user ? (user.context as any) : AuditUserType.SYSTEM,
        action: `Updated third-party client: ${client.name}`,
        entityType: 'ThirdPartyClient',
        entityId: id,
        entityName: client.name,
        status: AuditStatus.SUCCESS,
        details: {
            oldValues: oldClient,
            newValues: {
                name: body.name,
                isActive: body.isActive,
                allowedIps: body.allowedIps
            }
        }
    });

    return NextResponse.json({
      success: true,
      data: client,
      message: "Client updated successfully",
    });
  } catch (error) {
    console.error("Error updating client:", error);
    return NextResponse.json(
      { error: "Failed to update client" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/admin/third-party/clients/[id]
 * Delete client (soft delete - set inactive)
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await requireAuth(request);
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_UPDATE,
        { id, input: { isActive: false } },
        String(user.userId),
        (user as any).name || null,
        (user as any).email || user.username || "",
        "ThirdPartyClient",
        id
    );

    if (approvalCheck.approvalRequired) {
        return NextResponse.json({
            success: false,
            approvalRequired: true,
            message: approvalCheck.message,
        });
    }

    const client = await prisma.thirdPartyClient.findUnique({
      where: { id }
    });

    await prisma.thirdPartyClient.update({
      where: { id },
      data: { isActive: false },
    });

    if (client) {
        // Audit the deactivation
        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: user?.userId,
            username: user?.username,
            userType: user ? (user.context as any) : AuditUserType.SYSTEM,
            action: `Deactivated third-party client: ${client.name}`,
            entityType: 'ThirdPartyClient',
            entityId: id,
            entityName: client.name,
            status: AuditStatus.SUCCESS
        });
    }

    return NextResponse.json({
      success: true,
      message: "Client deactivated successfully",
    });
  } catch (error) {
    console.error("Error deleting client:", error);
    return NextResponse.json(
      { error: "Failed to delete client" },
      { status: 500 }
    );
  }
}
