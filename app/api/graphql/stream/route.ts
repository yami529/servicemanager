import { NextRequest } from "next/server";
import { createYoga } from "graphql-yoga";
import { schema } from "@/lib/graphql/schema";
import { createGraphQLContext } from "@/lib/graphql/context";
import { prisma } from "@/lib/db/prisma";
import { pendingDeviceSubscriptionPlugin } from "@/lib/graphql/plugins/pending-device-subscription-plugin";

// Force dynamic rendering and disable caching for streaming
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

// Create a separate Yoga instance for subscriptions with SSE enabled
const yoga = createYoga({
    schema,
    graphqlEndpoint: "/api/graphql/stream",
    context: async ({ request }) => {
        const baseContext = await createGraphQLContext({ req: request });

        // If we reached Yoga, validateStreamAuth already confirmed this is a
        // valid pending-device connection (X-Device-ID, no token).
        const authHeader = request.headers.get("authorization");
        const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
        const cookieHeader = request.headers.get("cookie");
        const adminToken = cookieHeader
            ?.split(";")
            .map((c: string) => c.trim())
            .find((c: string) => c.startsWith("admin_token="))
            ?.split("=")[1];
        const deviceId = request.headers.get("x-device-id");

        if (!adminToken && !bearerToken && deviceId) {
            return { ...baseContext, isPendingDeviceAuth: true };
        }
        return baseContext;
    },
    fetchAPI: {
        Request,
        Response,
        Headers,
    },
    plugins: [pendingDeviceSubscriptionPlugin],
    // Disable GraphiQL for this endpoint
    graphiql: false,
    // Important: Enable SSE for subscriptions
    multipart: true,
});

/**
 * Validates the request for the SSE stream endpoint.
 * Allows three authentication paths:
 * 1. Admin cookie (admin_token)
 * 2. Bearer token (mobile session)
 * 3. X-Device-ID header for pending (inactive) devices awaiting approval
 */
async function validateStreamAuth(request: NextRequest): Promise<{ ok: true; via: string } | { ok: false; response: Response }> {
    const adminToken = request.cookies.get("admin_token")?.value;
    const authHeader = request.headers.get("authorization");
    const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
    const deviceIdHeader = request.headers.get("x-device-id");

    const token = adminToken || bearerToken;

    if (token) {
        return { ok: true, via: adminToken ? "cookie" : "bearer token" };
    }

    // Allow unauthenticated streams for pending devices awaiting approval
    if (deviceIdHeader) {
        const pendingDevice = await prisma.mobileDevice.findFirst({
            where: { deviceId: deviceIdHeader, isActive: false, isDenied: false },
            select: { id: true },
        });

        if (pendingDevice) {
            console.log("[SSE-Stream] Authenticated via X-Device-ID for pending device", deviceIdHeader);
            return { ok: true, via: "x-device-id" };
        }

        console.warn("[SSE-Stream] X-Device-ID provided but no pending device found", deviceIdHeader);
    }

    console.warn("[SSE-Stream] No authentication token found");
    return {
        ok: false,
        response: new Response(
            JSON.stringify({ error: "Unauthorized" }),
            { status: 401, headers: { "Content-Type": "application/json" } }
        ),
    };
}

export async function GET(request: NextRequest) {
    console.log("[SSE-Stream] GET request received");

    const auth = await validateStreamAuth(request);
    if (!auth.ok) return auth.response;

    console.log("[SSE-Stream] Authenticated via", auth.via);
    // Return the yoga response directly for streaming
    const response = await yoga(request);
    console.log("[SSE-Stream] Response headers:", Object.fromEntries(response.headers.entries()));
    return response;
}

export async function POST(request: NextRequest) {
    console.log("[SSE-Stream] POST request received");

    const auth = await validateStreamAuth(request);
    if (!auth.ok) return auth.response;

    console.log("[SSE-Stream] Authenticated via", auth.via);
    // Return the yoga response directly for streaming
    const response = await yoga(request);
    console.log("[SSE-Stream] Response headers:", Object.fromEntries(response.headers.entries()));
    return response;
}

export async function PUT(request: NextRequest) {
    console.log("[SSE-Stream] PUT request received");

    const auth = await validateStreamAuth(request);
    if (!auth.ok) return auth.response;

    console.log("[SSE-Stream] Authenticated via", auth.via);
    // Return the yoga response directly for streaming
    const response = await yoga(request);
    console.log("[SSE-Stream] Response headers:", Object.fromEntries(response.headers.entries()));
    return response;
}
