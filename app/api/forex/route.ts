import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";

export async function GET(request: NextRequest) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["forex:read"]);
  if (!auth.authorized) return auth.response!;

  try {
    const rates = await prisma.exchangeRate.findMany({
      where: { isActive: true },
      orderBy: { currency: "asc" },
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
        data: rates,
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
        message: "Failed to retrieve exchange rates",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["forex:create"]);
  if (!auth.authorized) return auth.response!;

  try {
    const body = await request.json();
    const requiredFields = [
      "currency",
      "name",
      "buying",
      "selling",
      "smallNoteBuying",
      "smallNoteSelling",
    ];
    const missing = requiredFields.filter((field) => body[field] === undefined);

    if (missing.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          message: `Missing required fields: ${missing.join(", ")}`,
        },
        { status: 400 }
      );
    }

    const {
      currency,
      name,
      buying,
      selling,
      smallNoteBuying,
      smallNoteSelling,
      effectiveDate,
    } = body;

    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_FOREX_CREATE,
        body,
        String(auth.payload!.clientId),
        null,
        String(auth.payload!.clientId)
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

    const rate = await prisma.exchangeRate.create({
      data: {
        currency: String(currency).toUpperCase(),
        name,
        buying,
        selling,
        smallNoteBuying,
        smallNoteSelling,
        effectiveDate: effectiveDate ? new Date(effectiveDate) : new Date(),
      },
    });

    logThirdPartyAccess(
      auth.clientId!,
      null,
      request,
      201,
      Date.now() - startTime
    ).catch(console.error);

    return NextResponse.json(
      {
        success: true,
        data: rate,
        message: "Exchange rate created successfully",
      },
      { status: 201 }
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
        message: "Failed to create exchange rate",
      },
      { status: 500 }
    );
  }
}
