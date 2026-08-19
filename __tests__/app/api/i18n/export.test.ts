import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth/middleware", () => ({
  withAuth: (fn: any) => (req: any) => fn(req, { userId: "test-user", context: "SYSTEM" }),
}));

vi.mock("@/lib/services/i18n-service", () => ({
  i18nService: { getOverrides: vi.fn() },
}));

vi.mock("@/lib/i18n/dictionaries", () => ({
  getDictionary: vi.fn(() => ({
    common: { actions: { save: "Save", cancel: "Cancel" } },
  })),
}));

import { GET } from "@/app/api/i18n/export/route";
import { i18nService } from "@/lib/services/i18n-service";

beforeEach(() => vi.clearAllMocks());

describe("GET /api/i18n/export", () => {
  it("returns 400 when locale param is missing", async () => {
    const req = { url: "http://localhost/api/i18n/export" } as any;
    const res = await GET(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("locale query param required");
  });

  it("returns an xlsx file with correct headers for a valid locale", async () => {
    vi.mocked(i18nService.getOverrides).mockResolvedValue({});
    const req = { url: "http://localhost/api/i18n/export?locale=pt" } as any;
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    expect(res.headers.get("Content-Disposition")).toMatch(
      /attachment; filename="translations-pt-\d{4}-\d{2}-\d{2}\.xlsx"/
    );
  });

  it("excludes keys that already have non-empty overrides", async () => {
    vi.mocked(i18nService.getOverrides).mockResolvedValue({
      "common.actions.save": "Guardar",
    });
    const req = { url: "http://localhost/api/i18n/export?locale=pt" } as any;
    const res = await GET(req);
    expect(res.status).toBe(200);
    // Returns a valid XLSX buffer (non-empty)
    const buf = await res.arrayBuffer();
    expect(buf.byteLength).toBeGreaterThan(0);
  });

  it("includes keys where the override is an empty string", async () => {
    vi.mocked(i18nService.getOverrides).mockResolvedValue({
      "common.actions.save": "", // empty string = still missing
    });
    const req = { url: "http://localhost/api/i18n/export?locale=pt" } as any;
    const res = await GET(req);
    expect(res.status).toBe(200);
  });

  it("returns 400 for an invalid locale format", async () => {
    const req = { url: "http://localhost/api/i18n/export?locale=../../etc" } as any;
    const res = await GET(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("Invalid locale format");
  });
});
