import { NextRequest, NextResponse } from "next/server";
import { BUCKETS, downloadFile } from "@/lib/storage/minio";

export async function GET(request: NextRequest) {
    try {
        const manifestBuffer = await downloadFile(BUCKETS.TERMS_AND_CONDITIONS, "published-manifest.json");
        const manifest = JSON.parse(manifestBuffer.toString());
        const publishedId: string | null = manifest.publishedId ?? null;

        if (!publishedId) {
            return new NextResponse("Latest Terms & Conditions not found", { status: 404 });
        }

        const fileBuffer = await downloadFile(BUCKETS.TERMS_AND_CONDITIONS, publishedId);

        return new NextResponse(new Uint8Array(fileBuffer), {
            headers: {
                "Content-Type": "application/pdf",
                "Content-Disposition": `inline; filename="${publishedId}"`,
                "Cache-Control": "public, max-age=3600",
            },
        });
    } catch (error) {
        console.error("Error resolving latest terms:", error);
        return new NextResponse("Latest Terms & Conditions not found", { status: 404 });
    }
}
