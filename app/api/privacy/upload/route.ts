import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { privacyService } from "@/lib/services/privacy";

export const POST = withAuth(async (request: NextRequest) => {
    try {
        const formData = await request.formData();
        const file = formData.get("file") as File | null;

        if (!file) {
            return NextResponse.json({ error: "No file provided" }, { status: 400 });
        }

        // Validate file type
        if (file.type !== "application/pdf") {
            return NextResponse.json({ error: "Only PDF files are allowed" }, { status: 400 });
        }

        // Convert file to buffer
        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        const userContext = { name: "Admin", email: "admin@fdh.co.mw" };

        const uploadResult = await privacyService.uploadPrivacy(buffer, file.name, userContext);

        return NextResponse.json(uploadResult);

    } catch (error: any) {
        console.error("Upload failed:", error);
        return NextResponse.json(
            { error: error.message || "Upload failed" },
            { status: 500 }
        );
    }
});
