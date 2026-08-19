import { NextResponse } from "next/server";
import { balanceSyncService } from "@/lib/services/background/balance-sync";

export async function POST(request: Request) {
  try {
    const { userId } = await request.json();

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "userId is required" },
        { status: 400 }
      );
    }

    console.log(`🔄 Manual balance sync triggered for user ${userId}`);

    const result = await balanceSyncService.syncAllUserBalances(userId);

    return NextResponse.json({
      success: result.synced > 0,
      message: `Synced ${result.synced} account(s)${result.errors > 0 ? `, ${result.errors} error(s)` : ""}`,
    });
  } catch (error: any) {
    console.error("❌ Manual balance sync failed:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
