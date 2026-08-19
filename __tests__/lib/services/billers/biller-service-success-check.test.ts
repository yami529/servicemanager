import { describe, it, expect, vi, beforeEach } from "vitest";
import { evaluateSuccessCheck, parseRawResponse } from "@/lib/services/response-normalization";

// Capture the URL/response the client actually gets, mirroring
// __tests__/lib/services/esb-client.test.ts's mocking pattern.
const fetchMock = vi.fn();

vi.mock("@/lib/utils/fetch-ipv4", () => ({
  fetchIPv4: (url: string, opts: RequestInit) => fetchMock(url, opts),
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getActiveCoreBankingBaseUrl: vi.fn().mockResolvedValue(null),
  },
}));

const findUniqueBillerEndpoint = vi.fn();
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    billerEndpoint: {
      findUnique: (...args: unknown[]) => findUniqueBillerEndpoint(...args),
    },
  },
}));

function fakeResponse(body: string, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    text: async () => body,
  };
}

function successCheck(successPath: string | null, successValues: string[], errorMessagePath: string | null) {
  return {
    __successPath: successPath,
    __successValues: successValues,
    __errorMessagePath: errorMessagePath,
  };
}

function baseEndpoint(overrides: Record<string, unknown>) {
  return {
    id: "ep1",
    billerId: "biller1",
    name: "Account Lookup",
    endpointType: "LOOKUP",
    method: "GET",
    path: "/accounts/{accountNumber}",
    contentType: null,
    bodyTemplate: null,
    queryParams: null,
    responseParserType: "XML_GENERIC",
    isActive: true,
    encodePath: false,
    responseMapping: successCheck("response.status", ["success"], "response.message"),
    biller: { id: "biller1", baseUrl: "https://esb.test", username: null, password: null },
    ...overrides,
  };
}

// Real captured response bodies (.information/FDH Integrations - Test.postman_collection.json)
const WATER_SUCCESS_XML = `<?xml version="1.0"?>
<response>
    <status>success</status>
    <account>
        <number>0012716</number>
        <name>LILONGWE WATER BOARD</name>
    </account>
</response>`;

const WATER_FAILURE_XML = `<?xml version="1.0"?>
<response>
    <status>request failed</status>
    <message>Error: [{"Code": 2, "Status": "Incorrect Bank Access Key"}]</message>
</response>`;

describe("BillerService.executeById — business-level success/failure check", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    findUniqueBillerEndpoint.mockReset();
  });

  it("reports ok:false for a business failure returned with HTTP 200 (the reported bug)", async () => {
    const { billerService } = await import("@/lib/services/billers/biller-service");
    findUniqueBillerEndpoint.mockResolvedValue(baseEndpoint({}));
    fetchMock.mockResolvedValue(fakeResponse(WATER_FAILURE_XML));

    const result = await billerService.executeById("ep1", { accountNumber: "123" });

    expect(result.ok).toBe(false);
    expect(result.error).toContain("Incorrect Bank Access Key");
  });

  it("reports ok:true for a genuine success", async () => {
    const { billerService } = await import("@/lib/services/billers/biller-service");
    findUniqueBillerEndpoint.mockResolvedValue(baseEndpoint({}));
    fetchMock.mockResolvedValue(fakeResponse(WATER_SUCCESS_XML));

    const result = await billerService.executeById("ep1", { accountNumber: "123" });

    expect(result.ok).toBe(true);
  });

  it("fails loudly (not silently ok:true) when __successPath is missing", async () => {
    const { billerService } = await import("@/lib/services/billers/biller-service");
    findUniqueBillerEndpoint.mockResolvedValue(baseEndpoint({ responseMapping: null }));
    fetchMock.mockResolvedValue(fakeResponse(WATER_SUCCESS_XML));

    const result = await billerService.executeById("ep1", { accountNumber: "123" });

    expect(result.ok).toBe(false);
    expect(result.error).toContain("__successPath");
  });

  it("still detects XML_AIRTEL COMMAND/TXNSTATUS failures (migrated from the old hardcoded check)", async () => {
    const { billerService } = await import("@/lib/services/billers/biller-service");
    findUniqueBillerEndpoint.mockResolvedValue(
      baseEndpoint({
        responseParserType: "XML_AIRTEL",
        responseMapping: successCheck("COMMAND.TXNSTATUS", ["200", "SUCCESS"], "COMMAND.MESSAGE"),
      })
    );
    fetchMock.mockResolvedValue(
      fakeResponse(`<COMMAND><TXNSTATUS>402</TXNSTATUS><MESSAGE>Insufficient balance</MESSAGE></COMMAND>`)
    );

    const result = await billerService.executeById("ep1", { msisdn: "999" });

    expect(result.ok).toBe(false);
    expect(result.error).toBe("Insufficient balance");
  });

  it("still reports success for XML_AIRTEL COMMAND/TXNSTATUS 200", async () => {
    const { billerService } = await import("@/lib/services/billers/biller-service");
    findUniqueBillerEndpoint.mockResolvedValue(
      baseEndpoint({
        responseParserType: "XML_AIRTEL",
        responseMapping: successCheck("COMMAND.TXNSTATUS", ["200", "SUCCESS"], "COMMAND.MESSAGE"),
      })
    );
    fetchMock.mockResolvedValue(
      fakeResponse(`<COMMAND><TXNSTATUS>200</TXNSTATUS><MESSAGE>OK</MESSAGE></COMMAND>`)
    );

    const result = await billerService.executeById("ep1", { msisdn: "999" });

    expect(result.ok).toBe(true);
  });

  it("produces the same success determination as evaluateSuccessCheck for the same parsed response", async () => {
    const { billerService } = await import("@/lib/services/billers/biller-service");
    const mapping = successCheck("response.status", ["success"], "response.message");
    findUniqueBillerEndpoint.mockResolvedValue(baseEndpoint({ responseMapping: mapping }));
    fetchMock.mockResolvedValue(fakeResponse(WATER_FAILURE_XML));

    const serviceResult = await billerService.executeById("ep1", { accountNumber: "123" });

    // Parse the same raw response the same way BillerService does.
    const parsed = parseRawResponse(WATER_FAILURE_XML, undefined, "XML_GENERIC");
    const evaluatorResult = evaluateSuccessCheck(parsed, "response.status", ["success"]);

    expect(serviceResult.ok).toBe(evaluatorResult.ok);
    expect(serviceResult.ok).toBe(false);
  });

  it("sends the resolved path as-is when encodePath is false", async () => {
    const { billerService } = await import("@/lib/services/billers/biller-service");
    findUniqueBillerEndpoint.mockResolvedValue(baseEndpoint({ encodePath: false }));
    fetchMock.mockResolvedValue(fakeResponse(WATER_SUCCESS_XML));

    await billerService.executeById("ep1", { accountNumber: "12 34" });

    const calledUrl = fetchMock.mock.calls[0][0];
    expect(calledUrl).toBe("https://esb.test/accounts/12 34");
  });

  it("URL-encodes the resolved path when encodePath is true", async () => {
    const { billerService } = await import("@/lib/services/billers/biller-service");
    findUniqueBillerEndpoint.mockResolvedValue(baseEndpoint({ encodePath: true }));
    fetchMock.mockResolvedValue(fakeResponse(WATER_SUCCESS_XML));

    await billerService.executeById("ep1", { accountNumber: "12 34" });

    const calledUrl = fetchMock.mock.calls[0][0];
    expect(calledUrl).toBe("https://esb.test/accounts/12%2034");
  });
});
