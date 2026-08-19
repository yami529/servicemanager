import { NextRequest, NextResponse } from "next/server";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import {
  getEndpointsForPermissions,
  EndpointDefinition,
} from "@/lib/third-party/endpoints";
import { ThirdPartyPermission } from "@/lib/third-party/permissions";

/**
 * GET /api/third-party/reference
 * Returns the API reference for the authenticated third-party client,
 * filtered by the permissions attached to their token.
 */
export async function GET(request: NextRequest) {
  const auth = await verifyThirdPartyRequest(request);
  if (!auth.authorized) {
    return auth.response!;
  }

  const tokenPermissions: ThirdPartyPermission[] = auth.payload!.permissions ?? [];
  const permissionKeys = tokenPermissions.map((p) => p.key);

  const filteredEndpoints: EndpointDefinition[] =
    getEndpointsForPermissions(permissionKeys);

  return NextResponse.json({
    success: true,
    data: {
      clientId: auth.clientId,
      clientName: auth.payload!.clientName,
      endpoints: filteredEndpoints,
    },
  });
}
