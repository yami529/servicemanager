import { describe, it, expect, vi, beforeEach } from "vitest";
import crypto from "crypto";

vi.mock("@/lib/approval/mongo-store", () => ({
  findApprovalRequestById: vi.fn(),
  castVote: vi.fn(),
  updateRequestStatus: vi.fn(),
  markRequestExecuted: vi.fn(),
  markRequestFailed: vi.fn(),
  findPendingRequestByEntity: vi.fn(),
}));
vi.mock("@/lib/approval/redis-lock", () => ({
  setEntityLock: vi.fn(),
  updateEntityLockLevel: vi.fn(),
  releaseEntityLock: vi.fn(),
  releaseAllLocksForRequest: vi.fn(),
  incrementPendingCount: vi.fn(),
  decrementPendingCount: vi.fn(),
  incrementAwaitingCount: vi.fn(),
  decrementAwaitingCount: vi.fn(),
}));
vi.mock("@/lib/approval/dispatcher", () => ({
  executeApprovalRequest: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/lib/approval/config", () => ({
  getApprovalConfig: vi.fn().mockResolvedValue({
    requiredLevels: 1,
    expiryHours: 24,
    isActive: true,
  }),
}));
vi.mock("@/lib/audit/audit-logger", () => ({
  auditLogger: { log: vi.fn() },
}));
vi.mock("@/lib/approval/validators", () => ({
  validateCanVote: vi.fn(),
  validateVoteLevel: vi.fn(),
  getNextLevel: vi.fn().mockReturnValue(1),
  isFullyApprovedAfterVote: vi.fn().mockReturnValue(true),
}));

import {
  castVote,
  markRequestExecuted,
  markRequestFailed,
  findApprovalRequestById,
} from "@/lib/approval/mongo-store";
import { executeApprovalRequest } from "@/lib/approval/dispatcher";
import { approveRequest } from "@/lib/approval/service";
import type { ApprovalRequest } from "@/lib/approval/types";

function hash(p: unknown) {
  return crypto.createHash("sha256").update(JSON.stringify(p)).digest("hex");
}

function fakeRequest(payload: unknown): ApprovalRequest {
  return {
    _id: { toString: () => "req1" } as any,
    type: "MOBILE_USER_BLOCK" as any,
    status: "PENDING" as any,
    targetEntityType: "MobileUser",
    targetEntityId: "42",
    payload,
    payloadHash: hash(payload),
    requestedById: "maker1",
    requestedBy: { name: "Maker", email: "maker@test.com" },
    requestedAt: new Date(),
    currentLevel: 0,
    requiredLevels: 1,
    expiresAt: new Date(Date.now() + 3600_000),
    votes: [],
    history: [],
    executedAt: null,
    executionResult: null,
    executionError: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe("approveRequest — payload hash gate", () => {
  beforeEach(() => vi.clearAllMocks());

  it("executes normally when payload hash matches", async () => {
    const payload = { userId: "42", reason: "test" };
    const req = fakeRequest(payload);
    vi.mocked(findApprovalRequestById).mockResolvedValue(req);
    vi.mocked(castVote).mockResolvedValue({ ...req, currentLevel: 1 });
    vi.mocked(markRequestExecuted).mockResolvedValue({ ...req, status: "FULLY_APPROVED" as any });

    await approveRequest({
      requestId: "req1",
      approverId: "approver1",
      approver: { name: "Approver", email: "approver@test.com" },
      approverHasPermission: true,
    });

    expect(executeApprovalRequest).toHaveBeenCalledOnce();
    expect(markRequestFailed).not.toHaveBeenCalled();
  });

  it("does not execute and marks FAILED when payload has been tampered", async () => {
    const payload = { userId: "42", reason: "original" };
    const req = fakeRequest(payload);
    // Simulate direct DB edit — payload changed but hash not updated
    (req as any).payload = { userId: "42", reason: "TAMPERED" };

    vi.mocked(findApprovalRequestById).mockResolvedValue(req);
    vi.mocked(castVote).mockResolvedValue({ ...req, currentLevel: 1 });
    vi.mocked(markRequestFailed).mockResolvedValue({ ...req, status: "FAILED" as any });

    await approveRequest({
      requestId: "req1",
      approverId: "approver1",
      approver: { name: "Approver", email: "approver@test.com" },
      approverHasPermission: true,
    });

    expect(executeApprovalRequest).not.toHaveBeenCalled();
    expect(markRequestFailed).toHaveBeenCalledOnce();
    const errorArg = vi.mocked(markRequestFailed).mock.calls[0][1];
    expect(errorArg).toContain("PAYLOAD_TAMPERED");
  });
});
