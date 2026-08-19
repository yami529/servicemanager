import { AuditUserType } from '@/types/enums';
import { NextRequest, NextResponse } from "next/server";
import { withContextAuth } from "@/lib/auth/middleware";
import { getActiveCoreService } from "@/lib/services/core-banking";

export const POST = withContextAuth([AuditUserType.ADMIN], async (request: NextRequest) => {
  try {
    const { accountNumber, dateFrom, dateTo } = await request.json();

    if (!accountNumber) {
      return NextResponse.json(
        { success: false, error: "accountNumber is required" },
        { status: 400 }
      );
    }

    if (!dateFrom || !dateTo) {
      return NextResponse.json(
        { success: false, error: "dateFrom and dateTo are required" },
        { status: 400 }
      );
    }

    if (typeof dateFrom !== "string" || typeof dateTo !== "string") {
      return NextResponse.json(
        { success: false, error: "dateFrom and dateTo must be strings" },
        { status: 400 }
      );
    }

    // Incoming format: "2025-01-01T00:00:00.000Z" — strip to "2025-01-01"
    const startDate = dateFrom.split("T")[0];
    const endDate = dateTo.split("T")[0];

    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    if (!datePattern.test(startDate) || !datePattern.test(endDate)) {
      return NextResponse.json(
        { success: false, error: "dateFrom and dateTo must be valid dates (YYYY-MM-DD or ISO 8601)" },
        { status: 400 }
      );
    }

    const result = await (await getActiveCoreService()).getStatement(
      accountNumber,
      startDate,
      endDate,
    );

    if (!result.ok || !result.data) {
      return NextResponse.json(
        {
          success: false,
          error: result.error || "Failed to fetch transactions",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      data: result.data.transactions,
      count: result.data.transactions.length,
      currency: result.data.currency,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("❌ T24 transactions fetch failed:", error);
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
});
