import { type NextRequest, NextResponse } from "next/server";
import { i18nService } from "@/lib/services/i18n-service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ locale: string }> }
) {
  try {
    const { locale } = await params;
    const overrides = await i18nService.getOverrides(locale);
    
    return NextResponse.json(overrides, {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    });
  } catch (error) {
    console.error("[API i18n] Hydration failed:", error);
    return NextResponse.json({}, { status: 500 });
  }
}
