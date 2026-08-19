import { GraphQLError } from "graphql";

export function unauthorized(): never {
  throw new GraphQLError("Unauthorized", {
    extensions: { code: "UNAUTHENTICATED" },
  });
}

export function forbidden(message = "Forbidden"): never {
  throw new GraphQLError(message, {
    extensions: { code: "FORBIDDEN" },
  });
}

export function notFound(resource = "Resource"): never {
  throw new GraphQLError(`${resource} not found`, {
    extensions: { code: "NOT_FOUND" },
  });
}

export function badInput(message: string): never {
  throw new GraphQLError(message, {
    extensions: { code: "BAD_USER_INPUT" },
  });
}

export function badRequest(message: string): never {
  throw new GraphQLError(message, {
    extensions: { code: "BAD_REQUEST" },
  });
}

export function internal(message = "Internal server error"): never {
  throw new GraphQLError(message, {
    extensions: { code: "INTERNAL_SERVER_ERROR" },
  });
}

/**
 * @deprecated Use standalone imports ({@link unauthorized}, {@link notFound}, etc.)
 * instead. The object form does not trigger TypeScript control-flow narrowing.
 */
export const GQLError = {
  unauthorized,
  forbidden,
  notFound,
  badInput,
  badRequest,
  internal,
};
