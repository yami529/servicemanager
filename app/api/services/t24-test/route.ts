import { NextResponse } from "next/server";
import { getActiveCoreService } from "@/lib/services/core-banking";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const coreService = await getActiveCoreService();

    // Balance test (has accountNumber but not customerId)
    if (body.accountNumber && !body.customerId) {
      const { accountNumber } = body;
      const result = await coreService.getBalance(accountNumber);
      return NextResponse.json({
        success: result.ok,
        data: result.ok
          ? {
              workingBalance: result.data?.workingBalance,
              availableBalance: result.data?.availableBalance,
              clearedBalance: result.data?.clearedBalance,
              onlineActualBalance: result.data?.onlineActualBalance,
            }
          : null,
        message: result.ok
          ? `Balance fetched: ${result.data?.availableBalance}`
          : result.error,
        error: result.ok ? null : result.error,
      });
    }

    // Accounts test (has customerId)
    if (body.customerId) {
      const { customerId } = body;
      const result = await coreService.getCustomerAccounts(customerId);
      return NextResponse.json({
        success: result.ok,
        data: result.ok ? result.data?.accounts : null,
        count: result.ok ? result.data?.accounts?.length : 0,
        message: result.ok
          ? `Found ${result.data?.accounts?.length || 0} accounts`
          : result.error,
        error: result.ok ? null : result.error,
      });
    }

    // Legacy type parameter support
    const { type, accountNumber, customerId } = body;

    if (type === "balance") {
      if (!accountNumber) {
        return NextResponse.json(
          { success: false, error: "accountNumber is required for balance test" },
          { status: 400 }
        );
      }
      const result = await coreService.getBalance(accountNumber);
      return NextResponse.json({
        success: result.ok,
        data: result.ok
          ? {
              workingBalance: result.data?.workingBalance,
              availableBalance: result.data?.availableBalance,
              clearedBalance: result.data?.clearedBalance,
              onlineActualBalance: result.data?.onlineActualBalance,
            }
          : null,
        error: result.ok ? null : result.error,
      });
    }

    if (type === "accounts") {
      if (!customerId) {
        return NextResponse.json(
          { success: false, error: "customerId is required for accounts test" },
          { status: 400 }
        );
      }
      const result = await coreService.getCustomerAccounts(customerId);
      return NextResponse.json({
        success: result.ok,
        data: result.ok ? result.data?.accounts : null,
        count: result.ok ? result.data?.accounts?.length : 0,
        error: result.ok ? null : result.error,
      });
    }

    return NextResponse.json(
      { success: false, error: "Invalid request. Provide accountNumber or customerId" },
      { status: 400 }
    );
  } catch (error: any) {
    console.error("❌ Core banking test failed:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
