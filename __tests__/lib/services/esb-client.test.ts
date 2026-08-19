import { describe, it, expect, vi, beforeEach } from "vitest";
import { ESBClient } from "@/lib/services/shared/esb-client";
import { ESB_BASE_URL } from "@/lib/config/esb-config";

// Capture the URL the client actually requests, and return a minimal fake Response.
const fetchMock = vi.fn(async (_url: string, _opts: RequestInit) => ({
  ok: true,
  status: 200,
  statusText: "OK",
  text: async () => '{"header":{}}',
  json: async () => ({ header: {} }),
}));

vi.mock("@/lib/utils/fetch-ipv4", () => ({
  fetchIPv4: (url: string, opts: RequestInit) => fetchMock(url, opts),
}));

// ESBClient lazily `import()`s ConfigurationService inside resolveBaseUrl().
const getActiveCoreBankingBaseUrl = vi.fn();
vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getActiveCoreBankingBaseUrl: () => getActiveCoreBankingBaseUrl(),
  },
}));

function lastRequestedUrl(): string {
  return fetchMock.mock.calls[fetchMock.mock.calls.length - 1][0];
}

describe("ESBClient region-aware base URL", () => {
  beforeEach(() => {
    fetchMock.mockClear();
    getActiveCoreBankingBaseUrl.mockReset();
  });

  it("targets the active region's host when no explicit baseUrl is set", async () => {
    getActiveCoreBankingBaseUrl.mockResolvedValue("http://88.99.26.15:9090");
    const client = new ESBClient();

    await client.get("/fdh-reference-container/api/v1.0.0/reference/accounts/accountDetails/10000448");

    expect(getActiveCoreBankingBaseUrl).toHaveBeenCalledTimes(1);
    expect(lastRequestedUrl()).toBe(
      "http://88.99.26.15:9090/fdh-reference-container/api/v1.0.0/reference/accounts/accountDetails/10000448"
    );
  });

  it("lets an explicit baseUrl win and never consults the region", async () => {
    const client = new ESBClient({ baseUrl: "https://explicit.example.test/" });

    await client.get("/api/esb/accounts/1.0/account/123");

    expect(getActiveCoreBankingBaseUrl).not.toHaveBeenCalled();
    // trailing slash on baseUrl is stripped, single slash preserved before path
    expect(lastRequestedUrl()).toBe("https://explicit.example.test/api/esb/accounts/1.0/account/123");
  });

  it("resolves the host per request (region change is picked up without a new client)", async () => {
    const client = new ESBClient();

    getActiveCoreBankingBaseUrl.mockResolvedValueOnce("https://abakula.kamstar.tech");
    await client.get("/api/esb/accounts/1.0/account/1");
    expect(lastRequestedUrl()).toBe("https://abakula.kamstar.tech/api/esb/accounts/1.0/account/1");

    getActiveCoreBankingBaseUrl.mockResolvedValueOnce("http://88.99.26.15:9090");
    await client.get("/api/esb/accounts/1.0/account/1");
    expect(lastRequestedUrl()).toBe("http://88.99.26.15:9090/api/esb/accounts/1.0/account/1");
  });

  it("falls back to ESB_BASE_URL when the region lookup fails", async () => {
    getActiveCoreBankingBaseUrl.mockRejectedValue(new Error("db down"));
    const client = new ESBClient();

    await client.get("/api/esb/accounts/1.0/account/9");

    expect(lastRequestedUrl()).toBe(`${ESB_BASE_URL}/api/esb/accounts/1.0/account/9`);
  });
});
