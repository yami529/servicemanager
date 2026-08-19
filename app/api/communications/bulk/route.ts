import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { ESBSMSService } from "@/lib/services/sms/sms-service";
import { emailService } from "@/lib/services/email";

type BulkChannel = "EMAIL" | "SMS" | "BOTH";

interface BulkRequest {
  channel: BulkChannel;
  filter?: {
    status?: "ACTIVE" | "INACTIVE" | "BLOCKED" | "DEREGISTERED";
  };
  userIds?: number[];
  subject?: string;
  body: string;
}

function buildStatusWhere(status?: string) {
  switch (status) {
    case "ACTIVE":
      return { isActive: true, isBlocked: false, isDeregistered: false };
    case "INACTIVE":
      return { isActive: false, isBlocked: false, isDeregistered: false };
    case "BLOCKED":
      return { isBlocked: true, isDeregistered: false };
    case "DEREGISTERED":
      return { isDeregistered: true };
    default:
      return {};
  }
}

export async function POST(request: Request) {
  try {
    const body: BulkRequest = await request.json();

    if (!body.channel || !body.body) {
      return NextResponse.json(
        { success: false, error: "channel and body are required" },
        { status: 400 }
      );
    }

    if (body.channel === "EMAIL" && !body.subject) {
      return NextResponse.json(
        { success: false, error: "subject is required for email" },
        { status: 400 }
      );
    }

    const hasFilter = body.filter && Object.keys(body.filter).length > 0;
    if (!hasFilter && !body.userIds?.length) {
      return NextResponse.json(
        { success: false, error: "Provide a filter or userIds" },
        { status: 400 }
      );
    }

    let users: { id: number; phoneNumber: string | null; profile: { email: string | null } | null }[];

    if (body.userIds?.length) {
      users = await prisma.mobileUser.findMany({
        where: { id: { in: body.userIds } },
        select: {
          id: true,
          phoneNumber: true,
          profile: { select: { email: true } },
        },
      });
    } else {
      const statusWhere = body.filter?.status
        ? buildStatusWhere(body.filter.status)
        : {};
      users = await prisma.mobileUser.findMany({
        where: { ...statusWhere, context: "MOBILE_BANKING" as any },
        select: {
          id: true,
          phoneNumber: true,
          profile: { select: { email: true } },
        },
      });
    }

    let smsSent = 0;
    let emailSent = 0;
    const errors: { userId: number; error: string }[] = [];

    for (const user of users) {
      try {
        if (body.channel === "SMS" || body.channel === "BOTH") {
          if (user.phoneNumber) {
            await ESBSMSService.sendSMS(user.phoneNumber, body.body, user.id, "bulk");
            smsSent++;
          }
        }

        if (body.channel === "EMAIL" || body.channel === "BOTH") {
          if (user.profile?.email) {
            await emailService.sendEmail({
              to: user.profile.email,
              subject: body.subject || "Notification",
              text: body.body,
              userId: user.id,
              type: "bulk",
            });
            emailSent++;
          }
        }
      } catch (err) {
        errors.push({ userId: user.id, error: String(err) });
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        totalUsers: users.length,
        smsSent,
        emailSent,
        errors: errors.length > 0 ? errors : undefined,
      },
    });
  } catch (error) {
    console.error("Bulk communication error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to send bulk communication" },
      { status: 500 }
    );
  }
}
