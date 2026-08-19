import { NextRequest, NextResponse } from "next/server";
import { BUCKETS, downloadFile } from "@/lib/storage/minio";
import { createPdfViewerResponse } from "@/lib/utils/pdf-viewer";

/**
 * Serves the Terms & Conditions using the custom PDF viewer.
 */
export async function GET(request: NextRequest) {
    try {
        const manifestBuffer = await downloadFile(BUCKETS.TERMS_AND_CONDITIONS, "published-manifest.json");
        const manifest = JSON.parse(manifestBuffer.toString());
        const publishedId: string | null = manifest.publishedId ?? null;

        if (!publishedId) {
            return new NextResponse("Latest Terms & Conditions not found", { status: 404 });
        }

        // The viewer will fetch the raw PDF from the dedicated latest API
        const rawUrl = "/api/terms/latest";
        return createPdfViewerResponse(rawUrl, publishedId);
    } catch (error) {
        console.error("Error serving terms & conditions viewer:", error);
        return new NextResponse("Terms & Conditions not found", { status: 404 });
    }
}
