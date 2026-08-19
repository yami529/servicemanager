import crypto from "crypto";
import { GraphQLError } from "graphql";
import { normalizePayload } from "./normalize-payload";
import type { ApprovalRequest } from "./types";

export function verifyPayloadHash(request: ApprovalRequest): void {
  const currentHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(normalizePayload(request.payload)))
    .digest("hex");

  if (currentHash !== request.payloadHash) {
    throw new GraphQLError(
      `PAYLOAD_TAMPERED: hash mismatch on request ${request._id}. ` +
        `stored=${request.payloadHash} current=${currentHash}`,
      { extensions: { code: "PAYLOAD_TAMPERED" } }
    );
  }
}
