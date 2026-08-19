import { GraphQLError } from "graphql";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { auditLogger, AuditStatus, AuditUserType, AuditEventType } from "@/lib/audit";
import type { ApprovalRequestType } from "@/lib/approval/types";

export interface AdminMutationOptions<T> {
  approvalType: ApprovalRequestType;
  args: any;
  context: any;
  targetEntityType: string;
  targetEntityId?: string | ((result: T) => string | undefined);
  actionDescription: string | ((result: T) => string);
  entityName?: string | ((result: T) => string | undefined);
  details?: Record<string, any> | ((result: T) => Record<string, any> | undefined);
  execute: () => Promise<T>;
}

/**
 * Wrapper for admin mutations that require approval checks and audit logging.
 * DRYs up the repeated checkApprovalRequired + auditLogger.log pattern.
 */
export async function runAdminMutation<T>({
  approvalType,
  args,
  context,
  targetEntityType,
  targetEntityId,
  actionDescription,
  entityName,
  details,
  execute,
}: AdminMutationOptions<T>): Promise<T> {
  const approvalTargetId =
    typeof targetEntityId === "function" ? undefined : targetEntityId;

  const approvalCheck = await checkApprovalRequired(
    approvalType,
    args,
    context.adminUserId?.toString() ?? "",
    context.adminUser?.name ?? null,
    context.adminUser?.email ?? "",
    targetEntityType,
    approvalTargetId
  );

  if (approvalCheck.approvalRequired) {
    throw new GraphQLError(approvalCheck.message!, {
      extensions: {
        code: "APPROVAL_REQUIRED",
        requestId: approvalCheck.approvalRequest._id.toString(),
      },
    });
  }

  const result = await execute();

  auditLogger.log({
    eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
    userId: context.adminUserId,
    username: context.adminUser?.email,
    userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
    action: typeof actionDescription === "function" ? actionDescription(result) : actionDescription,
    entityType: targetEntityType,
    entityId: typeof targetEntityId === "function" ? targetEntityId(result) : targetEntityId,
    entityName: typeof entityName === "function" ? entityName(result) : entityName,
    status: AuditStatus.SUCCESS,
    details: typeof details === "function" ? details(result) : details,
  });

  return result;
}
