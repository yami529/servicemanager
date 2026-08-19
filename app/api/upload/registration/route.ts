import { NextRequest, NextResponse } from "next/server";
import { uploadFile, BUCKETS } from "@/lib/storage/minio";
import { checkRateLimit, getClientIdentifier } from "@/lib/utils/rate-limit";
import crypto from "crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Registration uploads are intentionally anonymous (the user does not yet have
// an account), so we lock them down to a single bucket/category and hard limits.
const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
];
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export async function POST(request: NextRequest) {
  try {
    // Rate-limit by client IP to reduce abuse of the anonymous upload path.
    const clientId = getClientIdentifier(request);
    const rateLimit = await checkRateLimit(clientId, {
      maxRequests: 10,
      windowMs: 60 * 1000,
      identifier: "registration-upload",
    });
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: "Rate limit exceeded", message: "Too many upload attempts" },
        { status: 429 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file") as File;
    const requestedBucket = (formData.get("bucket") as string) || BUCKETS.ATTACHMENTS;

    if (!file) {
      return NextResponse.json(
        { error: "No file provided" },
        { status: 400 }
      );
    }

    // Registration uploads are only allowed into the attachments bucket.
    if (requestedBucket !== BUCKETS.ATTACHMENTS) {
      return NextResponse.json(
        { error: `Invalid bucket for registration upload: ${requestedBucket}` },
        { status: 400 }
      );
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: `File type ${file.type} not allowed` },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: `File size exceeds maximum of 5MB` },
        { status: 400 }
      );
    }

    // Generate a unique filename under the registration prefix.
    const ext = file.name.split(".").pop();
    const timestamp = Date.now();
    const randomId = crypto.randomBytes(8).toString("hex");
    const fileName = `registration/${timestamp}-${randomId}.${ext}`;

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const result = await uploadFile(BUCKETS.ATTACHMENTS, fileName, buffer, {
      "Content-Type": file.type,
      "X-Upload-Category": "image",
      "X-Original-Filename": file.name,
    });

    return NextResponse.json({
      success: true,
      data: {
        url: result.url,
        fileName: fileName,
        originalName: file.name,
        size: file.size,
        type: file.type,
        bucket: BUCKETS.ATTACHMENTS,
        etag: result.etag,
      },
    });
  } catch (error) {
    console.error("Registration upload error:", error);
    return NextResponse.json(
      {
        error: "Failed to upload file",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
