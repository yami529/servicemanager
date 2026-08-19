import { NextRequest, NextResponse } from "next/server";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import {
  getEndpointsForPermissions,
  generatePostmanCollection,
} from "@/lib/third-party/endpoints";
import { ThirdPartyPermission } from "@/lib/third-party/permissions";

/**
 * GET /api/third-party/reference/export
 * Exports a Postman v2.1 collection containing only the endpoints
 * the authenticated third-party client is permitted to call.
 */
export async function GET(request: NextRequest) {
  const auth = await verifyThirdPartyRequest(request);
  if (!auth.authorized) {
    return auth.response!;
  }

  const tokenPermissions: ThirdPartyPermission[] = auth.payload!.permissions ?? [];
  const permissionKeys = tokenPermissions.map((p) => p.key);

  const filteredEndpoints = getEndpointsForPermissions(permissionKeys);

  const collection = generatePostmanCollection(
    auth.payload!.clientName,
    filteredEndpoints
  );

  const filename = `${auth.payload!.clientName}-collection.postman_collection.json`;

  return NextResponse.json(collection, {
    headers: {
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
