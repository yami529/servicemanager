import { NextRequest, NextResponse } from "next/server";
import { BUCKETS, downloadFile, getFileMetadata } from "@/lib/storage/minio";
import { createPdfViewerResponse } from "@/lib/utils/pdf-viewer";
import { requireAuth } from "@/lib/auth/middleware";

interface Props {
    params: Promise<{ bucket: string; filename: string[] }>;
}

// Buckets that are intentionally public (no authentication required)
const PUBLIC_BUCKETS: ReadonlySet<string> = new Set([
  BUCKETS.BANNERS,
  BUCKETS.PROFILE_IMAGES,
  BUCKETS.TERMS_AND_CONDITIONS,
  BUCKETS.PRIVACY_POLICY,
]);

export async function GET(request: NextRequest, { params }: Props) {
    try {
        const { bucket, filename: filenameSegments } = await params;
        const filename = filenameSegments.join("/");

        const allowedBuckets = Object.values(BUCKETS) as string[];
        if (!allowedBuckets.includes(bucket)) {
            return new NextResponse("Invalid bucket", { status: 400 });
        }

        // Sensitive buckets require authentication (admin cookie or mobile bearer token)
        if (!PUBLIC_BUCKETS.has(bucket)) {
            const user = await requireAuth(request);
            if (!user) {
                return NextResponse.json(
                    { error: "Unauthorized", message: "Authentication required" },
                    { status: 401 }
                );
            }
        }

        try {
            const isPdf = filename.toLowerCase().endsWith(".pdf");
            const wantsRaw = request.nextUrl.searchParams.has("raw");

            if (isPdf && !wantsRaw) {
                const rawUrl = `${request.nextUrl.origin}/api/files/${bucket}/${encodeURIComponent(filename)}?raw=true`;
                return createPdfViewerResponse(rawUrl, filename);
            }

            const fileBuffer = await downloadFile(bucket, filename);
            const metadata = await getFileMetadata(bucket, filename);

            let contentType = "application/octet-stream";
            if (isPdf) contentType = "application/pdf";
            else if (filename.endsWith(".png")) contentType = "image/png";
            else if (filename.endsWith(".jpg") || filename.endsWith(".jpeg")) contentType = "image/jpeg";
            else if (filename.endsWith(".gif")) contentType = "image/gif";
            else if (filename.endsWith(".svg")) contentType = "image/svg+xml";
            else {
                const meta = metadata as any;
                if (meta.contentType) contentType = meta.contentType;
                else if (meta.metaData?.["content-type"]) contentType = meta.metaData["content-type"];
            }

            return new NextResponse(new Uint8Array(fileBuffer), {
                headers: {
                    "Content-Type": contentType,
                    "Cache-Control": "public, max-age=3600",
                    "Content-Length": fileBuffer.length.toString(),
                },
            });
        } catch (error) {
            console.error(`Error serving file from ${bucket}/${filename}:`, error);
            return new NextResponse("File not found", { status: 404 });
        }
    } catch (error) {
        console.error("General file proxy error:", error);
        return new NextResponse("Internal Server Error", { status: 500 });
    }
}
