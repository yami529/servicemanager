import type { ApolloError } from "@apollo/client";

export interface HandleApprovalErrorOptions {
  /** Called when the error is an APPROVAL_REQUIRED error. Receives the error message. */
  onApprovalRequired?: (message: string) => void;
  /** Called when the error is an ENTITY_LOCKED error. Receives the error message. */
  onEntityLocked?: (message: string) => void;
  /** Called for any other error. Receives the error message. */
  onError?: (message: string) => void;
  /** If true, returns a boolean instead of calling callbacks. Defaults to false. */
  silent?: boolean;
}

export interface HandleApprovalErrorResult {
  /** True if the error was an approval-required error */
  isApprovalRequired: boolean;
  /** True if the error was an entity-locked error */
  isEntityLocked: boolean;
  /** The GraphQL error code, if any */
  code: string | undefined;
  /** The error message */
  message: string;
}

/**
 * Handles Apollo errors that may contain structured approval extension codes.
 *
 * Recognized codes:
 *   - APPROVAL_REQUIRED  → info toast (action submitted for review)
 *   - ENTITY_LOCKED      → warning toast (entity has pending approval)
 *   - NOT_FOUND          → error toast (resource not found)
 *   - BAD_USER_INPUT     → error toast (validation error)
 *   - SERVICE_UNAVAILABLE → error toast (temporary backend issue)
 *   - everything else    → error toast (generic failure)
 *
 * Usage with callbacks:
 *   handleApprovalError(error, {
 *     onApprovalRequired: (msg) => toast.info(msg),
 *     onEntityLocked: (msg) => toast.warning(msg),
 *     onError: (msg) => toast.error(`Error: ${msg}`),
 *   });
 *
 * Usage silent (returns result):
 *   const { isApprovalRequired, isEntityLocked, code, message } = handleApprovalError(error, { silent: true });
 */
export function handleApprovalError(
  error: ApolloError,
  options: HandleApprovalErrorOptions = {}
): HandleApprovalErrorResult {
  const graphQLError = error.graphQLErrors?.[0];
  const code = graphQLError?.extensions?.code as string | undefined;
  const message = error.message;

  const isApprovalRequired = code === "APPROVAL_REQUIRED";
  const isEntityLocked = code === "ENTITY_LOCKED";

  if (!options.silent) {
    if (isApprovalRequired) {
      options.onApprovalRequired?.(message);
    } else if (isEntityLocked) {
      options.onEntityLocked?.(message);
    } else {
      options.onError?.(message);
    }
  }

  return { isApprovalRequired, isEntityLocked, code, message };
}
