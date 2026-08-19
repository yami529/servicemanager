import { type Plugin } from "graphql-yoga";
import { GraphQLError, getOperationAST, type DocumentNode, type FieldNode } from "graphql";
import { type GraphQLContext } from "@/lib/graphql/context";

/**
 * Extracts the root field name from a subscription operation document.
 * Returns null if the document is not a subscription or has no field selections.
 */
function getSubscriptionFieldName(
  document: DocumentNode,
  operationName?: string | null
): string | null {
  const operation = getOperationAST(document, operationName ?? undefined);
  if (!operation || operation.operation !== "subscription") return null;

  const field = operation.selectionSet.selections.find(
    (s): s is FieldNode => s.kind === "Field"
  );
  return field?.name?.value ?? null;
}

/**
 * Restricts pending-device connections (authenticated via X-Device-ID with
 * no Bearer token) to subscribing *only* to `deviceApprovalStatus`.
 *
 * This plugin is intended for the SSE stream endpoints only.
 */
export const pendingDeviceSubscriptionPlugin: Plugin<GraphQLContext> = {
  onSubscribe({ args, setResultAndStopExecution }) {
    const context = args.contextValue as GraphQLContext;

    // Only restrict genuinely unauthenticated pending-device connections.
    // If the user is authenticated via any other means, skip.
    if (!context.isPendingDeviceAuth) return;
    if (context.mobileUser || context.adminUser || context.auth) return;

    const fieldName = getSubscriptionFieldName(
      args.document,
      args.operationName ?? undefined
    );

    if (fieldName !== "deviceApprovalStatus") {
      setResultAndStopExecution({
        errors: [
          new GraphQLError(
            "Unauthorized subscription. Pending devices may only subscribe to deviceApprovalStatus.",
            { extensions: { code: "UNAUTHORIZED_SUBSCRIPTION" } }
          ),
        ],
      });
    }
  },
};
