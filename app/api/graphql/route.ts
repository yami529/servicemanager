import { NextRequest, NextResponse } from "next/server";
import { createYoga } from "graphql-yoga";
import { GraphQLError } from "graphql";
import { schema } from "@/lib/graphql/schema";
import { createGraphQLContext } from "@/lib/graphql/context";
import depthLimit from "graphql-depth-limit";
import { createComplexityLimitRule } from "graphql-validation-complexity";
import {
  checkRateLimit,
  getClientIdentifier,
} from "@/lib/utils/rate-limit";
import { graphqlLoggerPlugin } from "@/lib/logging/graphql-logger";
import { withRequestLogging } from "@/lib/logging/api-request-logger";

// Rate limit configuration
const RATE_LIMIT = {
  // Admin users: 1000 requests per 15 minutes
  admin: {
    maxRequests: 1000,
    windowMs: 15 * 60 * 1000,
    identifier: "graphql-admin",
  },
};

// Complexity rule: prevent expensive queries
const complexityRule = createComplexityLimitRule(5000, {
  scalarCost: 1,
  objectCost: 2,
  listFactor: 10,
  introspectionListFactor: 15,
});

const yoga = createYoga({
  schema,
  graphqlEndpoint: "/api/graphql",
  context: ({ request }) => createGraphQLContext({ req: request }),
  fetchAPI: {
    Request,
    Response,
    Headers,
  },

  // Security plugins
  plugins: [
    {
      onValidate: ({ addValidationRule }: any) => {
        // Limit query depth to 15 levels (increased for nested data)
        addValidationRule(depthLimit(15));

        // Limit query complexity
        addValidationRule(complexityRule as any);
      },
    },
    graphqlLoggerPlugin,
  ],

  // Disable introspection in production
  graphiql: process.env.NODE_ENV !== "production",

  // Performance: disable batching to prevent abuse
  batching: false,

  // Mask unexpected errors to prevent information leakage
  maskedErrors: {
    errorMessage: "Internal server error",
    maskError(error: unknown) {
      // If it's already a GraphQLError with a specific code, it's likely intentional
      if (
        error instanceof GraphQLError &&
        error.extensions?.code &&
        error.extensions.code !== "INTERNAL_SERVER_ERROR"
      ) {
        return error;
      }

      console.error("[GraphQL Error]", error);
      // In development, expose the actual error for debugging
      if (process.env.NODE_ENV !== "production") {
        return error as Error;
      }
      return new GraphQLError("Internal server error");
    },
  },
});

export const GET = withRequestLogging(async (request: NextRequest) => {
  return handleGraphQLRequest(request);
}, { service: 'graphql-admin' });

export const POST = withRequestLogging(async (request: NextRequest) => {
  return handleGraphQLRequest(request);
}, { service: 'graphql-admin' });

export const PUT = withRequestLogging(async (request: NextRequest) => {
  return handleGraphQLRequest(request);
}, { service: 'graphql-admin' });

async function handleGraphQLRequest(request: NextRequest) {
  // Enforce strict separation:
  // - /api/graphql is admin-only (cookie based)
  // - mobile JWT clients must use /api/mobile/graphql
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    return NextResponse.json(
      {
        errors: [
          {
            message: "Mobile JWT is not allowed on /api/graphql. Use /api/mobile/graphql instead.",
            extensions: {
              code: "FORBIDDEN",
            },
          },
        ],
      },
      { status: 403 }
    );
  }

  const adminToken = request.cookies.get("admin_token")?.value;
  if (!adminToken) {
    return NextResponse.json(
      {
        errors: [
          {
            message: "Admin authentication required",
            extensions: {
              code: "UNAUTHENTICATED",
            },
          },
        ],
      },
      { status: 401 }
    );
  }

  // Get client identifier
  const clientId = getClientIdentifier(request);

  const rateLimitConfig = RATE_LIMIT.admin;
  const rateLimitKey = `admin:${clientId}`;

  // Check rate limit
  const rateLimitResult = await checkRateLimit(rateLimitKey, rateLimitConfig);

  if (!rateLimitResult.success) {
    return NextResponse.json(
      {
        errors: [
          {
            message: "Rate limit exceeded. Please try again later.",
            extensions: {
              code: "RATE_LIMIT_EXCEEDED",
              limit: rateLimitResult.limit,
              remaining: rateLimitResult.remaining,
              resetAt: new Date(rateLimitResult.resetAt).toISOString(),
            },
          },
        ],
      },
      {
        status: 429,
        headers: {
          "X-RateLimit-Limit": String(rateLimitResult.limit),
          "X-RateLimit-Remaining": String(rateLimitResult.remaining),
          "X-RateLimit-Reset": String(rateLimitResult.resetAt),
          "Retry-After": String(
            Math.ceil((rateLimitResult.resetAt - Date.now()) / 1000)
          ),
        },
      }
    );
  }

  // Process GraphQL request
  const response = await yoga(request);

  // Return directly to preserve streaming body for SSE
  return response;

  /*
  // Add rate limit headers to response
  const headers = new Headers(response.headers);
  headers.set("X-RateLimit-Limit", String(rateLimitResult.limit));
  headers.set("X-RateLimit-Remaining", String(rateLimitResult.remaining));
  headers.set("X-RateLimit-Reset", String(rateLimitResult.resetAt));

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
  */
}
