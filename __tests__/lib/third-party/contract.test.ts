import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import {
  THIRD_PARTY_ENDPOINTS,
  getEndpointsForPermissions,
} from "@/lib/third-party/endpoints";
import { PERMISSION_TO_APPROVAL_TYPE } from "@/lib/third-party/permissions";

/**
 * Map an endpoint catalog path (e.g. /api/users/{customerNumber})
 * to the corresponding Next.js App Router file path.
 */
function endpointPathToRouteFile(endpointPath: string): string {
  const relative = endpointPath
    .replace(/^\//, "app/")
    .replace(/\{([^}]+)\}/g, "[$1]");
  return resolve(process.cwd(), relative, "route.ts");
}

/**
 * Extract HTTP method handlers exported from a route file.
 */
function extractExportedMethods(content: string): string[] {
  const methods: string[] = [];
  if (/export async function GET\b/.test(content)) methods.push("GET");
  if (/export async function POST\b/.test(content)) methods.push("POST");
  if (/export async function PATCH\b/.test(content)) methods.push("PATCH");
  if (/export async function DELETE\b/.test(content)) methods.push("DELETE");
  if (/export async function PUT\b/.test(content)) methods.push("PUT");
  return methods;
}

/**
 * Extract permission strings passed to verifyThirdPartyRequest(request, [...])
 * from a route file.
 */
function extractPermissions(content: string): string[] {
  const regex = /verifyThirdPartyRequest\s*\(\s*request\s*,\s*\[([^\]]*)\]\s*\)/g;
  const perms: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    const inner = match[1];
    const items = inner
      .split(",")
      .map((s) => s.trim().replace(/["']/g, ""))
      .filter(Boolean);
    perms.push(...items);
  }
  return [...new Set(perms)];
}

/**
 * Check whether a route file contains deprecation headers.
 */
function hasDeprecationHeaders(content: string): boolean {
  return (
    content.includes('"Deprecation"') &&
    content.includes('"Sunset"') &&
    content.includes('"Link"')
  );
}

/**
 * Whether a permission is a write operation (POST, PATCH, DELETE).
 */
function isWriteMethod(method: string): boolean {
  return ["POST", "PATCH", "DELETE", "PUT"].includes(method);
}

describe("THIRD_PARTY_ENDPOINTS ↔ Route File Contract", () => {
  describe("Catalog → Implementation", () => {
    it.each(THIRD_PARTY_ENDPOINTS.map((e) => [e.permission, e.method, e.path] as const))(
      "%s (%s %s) has a corresponding route file",
      (permission, method, path) => {
        const filePath = endpointPathToRouteFile(path);
        expect(existsSync(filePath)).toBe(true);
      }
    );

    it.each(THIRD_PARTY_ENDPOINTS.map((e) => [e.permission, e.method, e.path] as const))(
      "%s (%s %s) route exports the declared HTTP method",
      (permission, method, path) => {
        const filePath = endpointPathToRouteFile(path);
        const content = readFileSync(filePath, "utf-8");
        const methods = extractExportedMethods(content);
        expect(methods).toContain(method);
      }
    );

    it.each(THIRD_PARTY_ENDPOINTS.map((e) => [e.permission, e.method, e.path] as const))(
      "%s (%s %s) route calls verifyThirdPartyRequest with the declared permission",
      (permission, method, path) => {
        const filePath = endpointPathToRouteFile(path);
        const content = readFileSync(filePath, "utf-8");
        const perms = extractPermissions(content);
        expect(perms).toContain(permission);
      }
    );

    it("deprecated endpoints include Deprecation/Sunset/Link headers", () => {
      const deprecatedPaths = ["/api/registrations", "/api/registrations/status"];
      for (const path of deprecatedPaths) {
        const filePath = endpointPathToRouteFile(path);
        const content = readFileSync(filePath, "utf-8");
        expect(hasDeprecationHeaders(content)).toBe(true);
      }
    });

    it("every non-deprecated write endpoint has an ApprovalRequestType mapping", () => {
      // Deprecated registration endpoints predate the approval system
      const excludedPermissions = new Set(["registrations:create"]);
      const writeEndpoints = THIRD_PARTY_ENDPOINTS.filter(
        (e) => isWriteMethod(e.method) && !excludedPermissions.has(e.permission)
      );
      for (const endpoint of writeEndpoints) {
        expect(PERMISSION_TO_APPROVAL_TYPE).toHaveProperty(endpoint.permission);
      }
    });

    it("read endpoints do NOT have ApprovalRequestType mappings", () => {
      const readEndpoints = THIRD_PARTY_ENDPOINTS.filter(
        (e) => e.method === "GET"
      );
      for (const endpoint of readEndpoints) {
        expect(PERMISSION_TO_APPROVAL_TYPE).not.toHaveProperty(endpoint.permission);
      }
    });
  });

  describe("Implementation → Catalog", () => {
    it("every permission used in third-party routes is catalogued", () => {
      const routeFiles = [
        "app/api/users/route.ts",
        "app/api/users/[customerNumber]/route.ts",
        "app/api/users/[customerNumber]/deactivate/route.ts",
        "app/api/users/[customerNumber]/reset-password/route.ts",
        "app/api/merchants/route.ts",
        "app/api/merchants/[customerNumber]/route.ts",
        "app/api/merchants/[customerNumber]/users/route.ts",
        "app/api/merchants/[customerNumber]/users/[userCustomerNumber]/route.ts",
        "app/api/forex/route.ts",
        "app/api/forex/[currency]/route.ts",
        "app/api/admin-users/route.ts",
        "app/api/registrations/route.ts",
        "app/api/registrations/status/route.ts",
      ];

      const catalogPermissions = new Set(
        THIRD_PARTY_ENDPOINTS.map((e) => e.permission)
      );

      for (const relPath of routeFiles) {
        const filePath = resolve(process.cwd(), relPath);
        const content = readFileSync(filePath, "utf-8");
        const perms = extractPermissions(content);
        for (const perm of perms) {
          expect(
            catalogPermissions.has(perm),
            `Permission "${perm}" in ${relPath} is not in THIRD_PARTY_ENDPOINTS`
          ).toBe(true);
        }
      }
    });
  });
});

describe("Permission Enforcement via getEndpointsForPermissions", () => {
  it("wildcard *:* grants access to all 19 endpoints", () => {
    const result = getEndpointsForPermissions(["*:*"]);
    expect(result).toHaveLength(THIRD_PARTY_ENDPOINTS.length);
    expect(result.map((e) => e.permission)).toEqual(
      THIRD_PARTY_ENDPOINTS.map((e) => e.permission)
    );
  });

  it("single specific permission returns only matching endpoint(s)", () => {
    const result = getEndpointsForPermissions(["users:read"]);
    expect(result).toHaveLength(1);
    expect(result[0].permission).toBe("users:read");
    expect(result[0].method).toBe("GET");
    expect(result[0].path).toBe("/api/users/{customerNumber}");
  });

  it("multiple specific permissions return matching endpoints only", () => {
    const result = getEndpointsForPermissions(["forex:read", "forex:create"]);
    expect(result).toHaveLength(2);
    expect(result.map((e) => e.permission)).toContain("forex:read");
    expect(result.map((e) => e.permission)).toContain("forex:create");
  });

  it("unrecognized permissions return empty array (token is restricted)", () => {
    const result = getEndpointsForPermissions(["some:unknown"]);
    expect(result).toHaveLength(0);
  });

  it("empty permissions return empty array (no access)", () => {
    expect(getEndpointsForPermissions([])).toHaveLength(0);
  });

  it("a token with only 'users:create' cannot access forex endpoints", () => {
    const allowed = getEndpointsForPermissions(["users:create"]);
    const forexEndpoints = allowed.filter((e) =>
      e.permission.startsWith("forex:")
    );
    expect(forexEndpoints).toHaveLength(0);
  });

  it("a token with only read permissions cannot access write endpoints", () => {
    const allowed = getEndpointsForPermissions([
      "users:read",
      "merchants:read",
      "forex:read",
    ]);
    const writeEndpoints = allowed.filter((e) => isWriteMethod(e.method));
    expect(writeEndpoints).toHaveLength(0);
  });

  it("wildcard mixed with specific still grants all", () => {
    const result = getEndpointsForPermissions(["users:read", "*:*"]);
    expect(result).toHaveLength(THIRD_PARTY_ENDPOINTS.length);
  });
});

describe("Permission String Consistency", () => {
  it("all catalog permissions follow the 'resource:action' convention", () => {
    for (const endpoint of THIRD_PARTY_ENDPOINTS) {
      expect(endpoint.permission).toMatch(/^[a-z-]+:[a-z-]+$/);
    }
  });

  it("no duplicate permissions exist in the catalog", () => {
    const permissions = THIRD_PARTY_ENDPOINTS.map((e) => e.permission);
    const unique = new Set(permissions);
    expect(unique.size).toBe(permissions.length);
  });

  it("no duplicate (method, path) pairs exist in the catalog", () => {
    const pairs = THIRD_PARTY_ENDPOINTS.map((e) => `${e.method} ${e.path}`);
    const unique = new Set(pairs);
    expect(unique.size).toBe(pairs.length);
  });
});
