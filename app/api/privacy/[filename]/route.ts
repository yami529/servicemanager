import { NextRequest, NextResponse } from "next/server";
import { BUCKETS, downloadFile } from "@/lib/storage/minio";

interface Props {
    params: Promise<{ filename: string }>;
}

export async function GET(
    request: NextRequest,
    { params }: Props
) {
    try {
        const { filename } = await params;

        if (!filename) {
            return new NextResponse("Filename is required", { status: 400 });
        }

        const fileBuffer = await downloadFile(BUCKETS.PRIVACY_POLICY, filename);

        return new NextResponse(new Uint8Array(fileBuffer), {
            headers: {
                "Content-Type": "application/pdf",
                "Content-Disposition": `inline; filename="${filename}"`,
                "Cache-Control": "public, max-age=3600",
            },
        });
    } catch (error) {
        console.error("Error serving privacy policy file:", error);
        return new NextResponse("File not found or error retrieving file", { status: 404 });
    }
}
