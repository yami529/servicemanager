import { GraphQLError } from "graphql";
import { GraphQLContext } from "./context";
import { hasPermission, requirePermission } from "@/lib/auth/acl";

/**
 * Auth guard for GraphQL resolvers
 * Throws error if user is not authenticated
 */
export function requireAuth(context: GraphQLContext): asserts context is Required<GraphQLContext> {
  if (!context.userId || !context.sessionId) {
    const message = context.revokedReason || "Authentication required";
    throw new GraphQLError(message, {
      extensions: {
        code: "UNAUTHENTICATED",
        revokedReason: context.revokedReason || null,
      },
    });
  }
}

/**
 * Admin auth guard for GraphQL resolvers
 * Note: For admin panel, we use a different auth system (admin_token cookie)
 * This is checked by the middleware, so if request reaches GraphQL, it's already authenticated
 */
export function requireAdminAuth(context: any): void {
  // Admin authentication is handled by middleware
  // If request reaches here, user is authenticated as admin
  // This is just a placeholder for consistency
}

/**
 * Optional auth - returns userId if authenticated, undefined otherwise
 */
export function getAuthUserId(context: GraphQLContext): number | undefined {
  return context.userId;
}

/**
 * Check if user is authenticated without throwing
 */
export function isAuthenticated(context: GraphQLContext): boolean {
  return !!context.userId && !!context.sessionId;
}

/**
 * Require specific permission for admin users
 * Throws GraphQL error if user doesn't have permission
 */
export async function requireAdminPermission(
  context: any,
  resource: string,
  action: string
): Promise<void> {
  if (!context.adminUserId) {
    throw new GraphQLError("Admin authentication required", {
      extensions: {
        code: "UNAUTHENTICATED",
      },
    });
  }

  try {
    await requirePermission(context.adminUserId, resource, action);
  } catch (error) {
    throw new GraphQLError(`Permission denied: ${resource}:${action}`, {
      extensions: {
        code: "FORBIDDEN",
        http: { status: 403 },
      },
    });
  }
}

/**
 * Check if admin user has permission (non-throwing)
 */
export async function hasAdminPermission(
  context: any,
  resource: string,
  action: string
): Promise<boolean> {
  if (!context.adminUserId) {
    return false;
  }

  return hasPermission(context.adminUserId, resource, action);
}
