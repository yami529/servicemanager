import { NextRequest, NextResponse } from "next/server";
import { createYoga } from "graphql-yoga";
import { mobileSchema } from "@/lib/graphql/schema/mobile";
import { createGraphQLContext } from "@/lib/graphql/context";
import { prisma } from "@/lib/db/prisma";
import { temporalPasswordPlugin } from "@/lib/graphql/plugins/temporal-password-plugin";
import { pendingDeviceSubscriptionPlugin } from "@/lib/graphql/plugins/pending-device-subscription-plugin";

// Force dynamic rendering and disable caching for streaming
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

// Separate Yoga instance for mobile SSE subscriptions using the
// filtered mobile schema (same access rules as /api/mobile/graphql).
const yoga = createYoga({
    schema: mobileSchema,
    graphqlEndpoint: "/api/mobile/graphql/stream",
    context: async ({ request }) => {
        const baseContext = await createGraphQLContext({ req: request });

        // Mark pending-device connections so the subscription plugin can restrict
        // them to deviceApprovalStatus only.
        const authHeader = request.headers.get("authorization");
        const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
        const deviceId = request.headers.get("x-device-id");

        if (!bearerToken && deviceId) {
            return { ...baseContext, isPendingDeviceAuth: true };
        }
        return baseContext;
    },
    fetchAPI: {
        Request,
        Response,
        Headers,
    },
    plugins: [temporalPasswordPlugin, pendingDeviceSubscriptionPlugin],
    graphiql: false,
    multipart: true,
});

async function handle(request: NextRequest) {
    // Reject admin cookies — this endpoint is mobile-only
    if (request.cookies.get("admin_token")?.value) {
        return NextResponse.json(
            { errors: [{ message: "Admin cookie is not allowed on the mobile stream endpoint", extensions: { code: "FORBIDDEN" } }] },
            { status: 403 }
        );
    }

    const authHeader = request.headers.get("authorization");
    const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
    const deviceId = request.headers.get("x-device-id");

    if (bearerToken) {
        return yoga(request);
    }

    // Allow unauthenticated streams for pending devices awaiting approval
    if (deviceId) {
        const pendingDevice = await prisma.mobileDevice.findFirst({
            where: { deviceId, isActive: false, isDenied: false },
            select: { id: true },
        });

        if (pendingDevice) {
            console.log("[Mobile-SSE-Stream] Authenticated via X-Device-ID for pending device", deviceId);
            return yoga(request);
        }

        console.warn("[Mobile-SSE-Stream] X-Device-ID provided but no pending device found", deviceId);
    }

    return NextResponse.json(
        { errors: [{ message: "Unauthorized", extensions: { code: "UNAUTHORIZED" } }] },
        { status: 401 }
    );
}

export async function GET(request: NextRequest) {
    return handle(request);
}

export async function POST(request: NextRequest) {
    return handle(request);
}
