import { describe, it, expect } from "vitest";
import {
  THIRD_PARTY_ENDPOINTS,
  getEndpointsForPermissions,
  generatePostmanCollection,
} from "@/lib/third-party/endpoints";

describe("THIRD_PARTY_ENDPOINTS", () => {
  it("contains all expected permissions", () => {
    const permissions = THIRD_PARTY_ENDPOINTS.map((e) => e.permission);
    expect(permissions).toContain("registrations:create");
    expect(permissions).toContain("registrations:read");
    expect(permissions).toContain("registrations:list");
    expect(permissions).toContain("users:create");
    expect(permissions).toContain("users:read");
    expect(permissions).toContain("users:update");
    expect(permissions).toContain("users:deactivate");
    expect(permissions).toContain("users:delete");
    expect(permissions).toContain("users:reactivate");
    expect(permissions).toContain("users:reset-password");
    expect(permissions).toContain("merchants:create");
    expect(permissions).toContain("merchants:read");
    expect(permissions).toContain("merchants:update");
    expect(permissions).toContain("merchants:delete");
    expect(permissions).toContain("merchant-users:assign");
    expect(permissions).toContain("merchant-users:remove");
    expect(permissions).toContain("forex:read");
    expect(permissions).toContain("forex:create");
    expect(permissions).toContain("forex:update");
    expect(permissions).toContain("forex:delete");
    expect(permissions).toContain("admin-users:create");
  });

  it("has 21 endpoints", () => {
    expect(THIRD_PARTY_ENDPOINTS).toHaveLength(21);
  });

  it("documents phone and secondaryPhone for users:create", () => {
    const endpoint = THIRD_PARTY_ENDPOINTS.find(
      (e) => e.permission === "users:create"
    );
    if (!endpoint) throw new Error("users:create endpoint not found");
    const bodyFields = endpoint.body!.map((b) => b.name);
    expect(bodyFields).toContain("phone");
    expect(bodyFields).toContain("secondaryPhone");
  });

  it("documents phone and secondaryPhone for users:update", () => {
    const endpoint = THIRD_PARTY_ENDPOINTS.find(
      (e) => e.permission === "users:update"
    );
    if (!endpoint) throw new Error("users:update endpoint not found");
    const bodyFields = endpoint.body!.map((b) => b.name);
    expect(bodyFields).toContain("phone");
    expect(bodyFields).toContain("secondaryPhone");
  });

  it("documents company as branch-code alias for users:create", () => {
    const endpoint = THIRD_PARTY_ENDPOINTS.find(
      (e) => e.permission === "users:create"
    );
    if (!endpoint) throw new Error("users:create endpoint not found");
    const company = endpoint.body!.find((b) => b.name === "company");
    expect(company?.description?.toLowerCase()).toContain("branch");
  });
});

describe("getEndpointsForPermissions", () => {
  it("returns all endpoints for wildcard *:*", () => {
    const result = getEndpointsForPermissions(["*:*"]);
    expect(result).toHaveLength(THIRD_PARTY_ENDPOINTS.length);
  });

  it("returns only matching endpoints for specific permissions", () => {
    const result = getEndpointsForPermissions(["users:create", "users:read"]);
    expect(result).toHaveLength(2);
    expect(result.map((e) => e.permission)).toEqual([
      "users:create",
      "users:read",
    ]);
  });

  it("returns empty array when no permissions match", () => {
    const result = getEndpointsForPermissions(["nonexistent:permission"]);
    expect(result).toHaveLength(0);
  });

  it("returns empty array for empty permissions", () => {
    const result = getEndpointsForPermissions([]);
    expect(result).toHaveLength(0);
  });

  it("handles mixed wildcard and specific permissions", () => {
    const result = getEndpointsForPermissions(["*:*", "users:create"]);
    expect(result).toHaveLength(THIRD_PARTY_ENDPOINTS.length);
  });
});

describe("generatePostmanCollection", () => {
  it("produces a valid Postman v2.1 collection structure", () => {
    const endpoints = getEndpointsForPermissions(["users:read"]);
    const collection = generatePostmanCollection("TestClient", endpoints);

    expect(collection).toHaveProperty("info");
    expect(collection).toHaveProperty("item");
    expect((collection as any).info.name).toBe("TestClient");
    expect((collection as any).info.schema).toBe(
      "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
    );
    expect((collection as any).item).toHaveLength(1);
  });

  it("includes request details for each endpoint", () => {
    const endpoints = getEndpointsForPermissions(["users:read"]);
    const collection = generatePostmanCollection("TestClient", endpoints);
    const item = (collection as any).item[0];

    expect(item.name).toBe("GET /api/users/{customerNumber}");
    expect(item.request.method).toBe("GET");
    expect(item.request.url.raw).toBe("{{baseUrl}}/api/users/{customerNumber}");
    expect(item.request.header).toBeInstanceOf(Array);
    expect(item.response).toBeInstanceOf(Array);
    expect(item.response.length).toBeGreaterThan(0);
  });

  it("includes body for POST endpoints", () => {
    const endpoints = getEndpointsForPermissions(["users:create"]);
    const collection = generatePostmanCollection("TestClient", endpoints);
    const item = (collection as any).item[0];

    expect(item.request.method).toBe("POST");
    expect(item.request.body).toBeDefined();
    expect(item.request.body.mode).toBe("raw");
    expect(item.request.body.options.raw.language).toBe("json");
  });

  it("does not include body for GET endpoints", () => {
    const endpoints = getEndpointsForPermissions(["forex:read"]);
    const collection = generatePostmanCollection("TestClient", endpoints);
    const item = (collection as any).item[0];

    expect(item.request.method).toBe("GET");
    expect(item.request.body).toBeUndefined();
  });

  it("includes query params for endpoints with non-path params", () => {
    const endpoints = getEndpointsForPermissions(["registrations:read"]);
    const collection = generatePostmanCollection("TestClient", endpoints);
    const item = (collection as any).item[0];

    expect(item.request.url.query).toBeDefined();
    expect(item.request.url.query).toBeInstanceOf(Array);
    expect(item.request.url.query.length).toBeGreaterThan(0);
  });

  it("includes response examples", () => {
    const endpoints = getEndpointsForPermissions(["users:read"]);
    const collection = generatePostmanCollection("TestClient", endpoints);
    const item = (collection as any).item[0];

    expect(item.response).toBeInstanceOf(Array);
    expect(item.response.length).toBeGreaterThan(0);
    expect(item.response[0]).toHaveProperty("name");
    expect(item.response[0]).toHaveProperty("code");
    expect(item.response[0]).toHaveProperty("body");
  });

  it("returns empty item array when no endpoints provided", () => {
    const collection = generatePostmanCollection("EmptyClient", []);
    expect((collection as any).item).toHaveLength(0);
  });
});
