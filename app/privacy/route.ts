import { NextRequest, NextResponse } from "next/server";
import { BUCKETS, downloadFile } from "@/lib/storage/minio";
import { createPdfViewerResponse } from "@/lib/utils/pdf-viewer";

/**
 * Serves the Privacy Policy using the custom PDF viewer.
 */
export async function GET(request: NextRequest) {
    try {
        const manifestBuffer = await downloadFile(BUCKETS.PRIVACY_POLICY, "published-manifest.json");
        const manifest = JSON.parse(manifestBuffer.toString());
        const publishedId: string | null = manifest.publishedId ?? null;

        if (!publishedId) {
            return new NextResponse("Latest Privacy Policy not found", { status: 404 });
        }

        // The viewer will fetch the raw PDF from the dedicated latest API
        const rawUrl = "/api/privacy/latest";
        return createPdfViewerResponse(rawUrl, publishedId);
    } catch (error) {
        console.error("Error serving privacy policy viewer:", error);
        return new NextResponse("Privacy Policy not found", { status: 404 });
    }
}
