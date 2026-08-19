import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ currency: string }> }
) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["forex:update"]);
  if (!auth.authorized) return auth.response!;
  const { currency } = await params;

  try {
    const body = await request.json();
    const currencyParam = currency.toUpperCase();

    const rate = await prisma.exchangeRate.findUnique({
      where: { currency: currencyParam },
    });

    if (!rate) {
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
          message: "Exchange rate not found",
        },
        { status: 404 }
      );
    }

    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_FOREX_UPDATE,
        body,
        String(auth.payload!.clientId),
        null,
        String(auth.payload!.clientId),
        "ExchangeRate",
        rate.id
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

    const updateData: Record<string, unknown> = {};
    if (body.buying !== undefined) updateData.buying = body.buying;
    if (body.selling !== undefined) updateData.selling = body.selling;
    if (body.smallNoteBuying !== undefined)
      updateData.smallNoteBuying = body.smallNoteBuying;
    if (body.smallNoteSelling !== undefined)
      updateData.smallNoteSelling = body.smallNoteSelling;
    if (body.effectiveDate !== undefined)
      updateData.effectiveDate = new Date(body.effectiveDate);
    if (body.isActive !== undefined) updateData.isActive = body.isActive;

    const updatedRate = await prisma.exchangeRate.update({
      where: { currency: currencyParam },
      data: updateData,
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
        data: updatedRate,
        message: "Exchange rate updated successfully",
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
        message: "Failed to update exchange rate",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ currency: string }> }
) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["forex:delete"]);
  if (!auth.authorized) return auth.response!;
  const { currency } = await params;

  try {
    const currencyParam = currency.toUpperCase();

    const rate = await prisma.exchangeRate.findUnique({
      where: { currency: currencyParam },
    });

    if (!rate) {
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
          message: "Exchange rate not found",
        },
        { status: 404 }
      );
    }

    if (auth.matchedPermission?.requiresApproval) {
      const approval = await checkApprovalRequired(
        ApprovalRequestType.THIRD_PARTY_FOREX_DELETE,
        { id: rate.id, currency: currencyParam },
        String(auth.payload!.clientId),
        null,
        String(auth.payload!.clientId),
        "ExchangeRate",
        rate.id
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

    await prisma.exchangeRate.update({
      where: { currency: currencyParam },
      data: { isActive: false },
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
        message: "Exchange rate deleted successfully",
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
        message: "Failed to delete exchange rate",
      },
      { status: 500 }
    );
  }
}
