import { type Plugin } from "graphql-yoga";
import { GraphQLError } from "graphql";
import { type GraphQLContext } from "@/lib/graphql/context";

/**
 * Operations a user with a temporary password is allowed to call.
 * Everything else is blocked until they change their password.
 */
const TEMPORAL_ALLOWED_OPERATIONS = new Set([
  "RequestOtp",
  "VerifyOtp",
  "ChangePassword",
]);

export const temporalPasswordPlugin: Plugin<GraphQLContext> = {
  onExecute({ args, setResultAndStopExecution }) {
    const context = args.contextValue as GraphQLContext;
    if (!context.auth?.temporal) return;

    const operationName = args.operationName ?? "";

    if (!TEMPORAL_ALLOWED_OPERATIONS.has(operationName)) {
      setResultAndStopExecution({
        errors: [
          new GraphQLError(
            "Password change required. Please change your temporary password before continuing.",
            { extensions: { code: "TEMPORAL_PASSWORD" } }
          ),
        ],
      });
    }
  },
};
