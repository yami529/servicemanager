import { defaultFieldResolver, GraphQLObjectType, type GraphQLSchema } from "graphql";
import { mapSchema, getDirective, MapperKind } from "@graphql-tools/utils";
import { unauthorized, forbidden } from "@/lib/graphql/errors";
import { hasPermission } from "@/lib/auth/acl";
import type { GraphQLContext } from "@/lib/graphql/context";

type AuthType = "PUBLIC" | "MOBILE_USER" | "ADMIN" | "EITHER";

interface AuthDirectiveArgs {
  type: AuthType;
  resource?: string;
  action?: string;
}

function assertAuthenticatedMobile(context: GraphQLContext): void {
  if (!context.userId && !context.mobileUser) {
    unauthorized();
  }
}

function assertAuthenticatedAdmin(context: GraphQLContext): void {
  if (!context.adminUserId) {
    unauthorized();
  }
}

async function assertAdminPermission(
  context: GraphQLContext,
  resource: string,
  action: string
): Promise<void> {
  if (!context.adminUserId) {
    unauthorized();
  }

  // Only a genuine "not allowed" result becomes a 403 - any other failure
  // (e.g. a Redis/Prisma error inside the permission lookup) propagates as
  // an internal error instead of being masked as an authorization decision.
  const allowed = await hasPermission(context.adminUserId, resource, action);
  if (!allowed) {
    forbidden(`Permission denied: ${resource}:${action}`);
  }
}

function assertEither(context: GraphQLContext): void {
  if (!context.userId && !context.mobileUser && !context.adminUserId) {
    unauthorized();
  }
}

export function authDirectivePlugin(schema: GraphQLSchema): GraphQLSchema {
  return mapSchema(schema, {
    [MapperKind.OBJECT_FIELD]: (fieldConfig) => {
      const authDirectives = getDirective(schema, fieldConfig, "auth") as
        | AuthDirectiveArgs[]
        | undefined;

      // If no @auth directive is present, leave the field untouched. The
      // fail-closed schema validation step (applied after this plugin) will
      // reject schemas with unprotected fields.
      if (!authDirectives || authDirectives.length === 0) {
        return fieldConfig;
      }

      const args = authDirectives[0];

      async function enforce(context: GraphQLContext): Promise<void> {
        switch (args.type) {
          case "PUBLIC":
            break;
          case "MOBILE_USER":
            assertAuthenticatedMobile(context);
            break;
          case "ADMIN":
            assertAuthenticatedAdmin(context);
            if (args.resource && args.action) {
              await assertAdminPermission(context, args.resource, args.action);
            }
            break;
          case "EITHER":
            assertEither(context);
            break;
          default:
            // Exhaustiveness fallback; treat unknown types as requiring auth.
            unauthorized();
        }
      }

      const { resolve = defaultFieldResolver, subscribe } = fieldConfig;

      // Subscription fields establish the event stream via `subscribe`, not
      // `resolve` (which, if present, only formats each already-authorized
      // event). Enforcing only on `resolve` would let an unauthenticated
      // client open the subscription itself. Check once at subscribe-time
      // and skip re-checking in resolve to avoid a redundant check per event.
      if (subscribe) {
        fieldConfig.subscribe = async (
          source: unknown,
          fieldArgs: Record<string, unknown>,
          context: GraphQLContext,
          info
        ) => {
          await enforce(context);
          return subscribe(source, fieldArgs, context, info);
        };
        return fieldConfig;
      }

      fieldConfig.resolve = async (
        source: unknown,
        fieldArgs: Record<string, unknown>,
        context: GraphQLContext,
        info
      ) => {
        await enforce(context);
        return resolve(source, fieldArgs, context, info);
      };

      return fieldConfig;
    },
  });
}

/**
 * Fail-closed validation: every field on Query, Mutation and Subscription must
 * have an explicit @auth directive. Called after the directive transformer has
 * been applied so that schema construction crashes if a field is unprotected.
 */
export function validateAuthDirectives(schema: GraphQLSchema): void {
  const rootTypes = [
    schema.getQueryType(),
    schema.getMutationType(),
    schema.getSubscriptionType(),
  ].filter((t): t is GraphQLObjectType => t != null);

  const missing: string[] = [];

  for (const rootType of rootTypes) {
    const fields = rootType.getFields();
    for (const [fieldName, fieldConfig] of Object.entries(fields)) {
      const directives = getDirective(schema, fieldConfig, "auth");
      if (!directives || directives.length === 0) {
        missing.push(`${rootType.name}.${fieldName}`);
      }
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `Fail-closed auth validation failed: the following fields are missing @auth directives:\n${missing.join("\n")}`
    );
  }
}
