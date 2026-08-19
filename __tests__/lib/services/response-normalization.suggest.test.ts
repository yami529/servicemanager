import { describe, it, expect } from "vitest";
import {
  evaluateSuccessCheck,
  suggestResponseMappingCorrections,
  suggestSuccessCheckConfig,
} from "@/lib/services/response-normalization";

describe("evaluateSuccessCheck", () => {
  it("returns ok:true when the configured path value is in successValues", () => {
    const parsed = { response: { status: "SUCCESS" } };
    const result = evaluateSuccessCheck(parsed, "response.status", ["SUCCESS", "OK"]);
    expect(result.ok).toBe(true);
    expect(result.statusValue).toBe("SUCCESS");
  });

  it("returns ok:false when the configured path value is not in successValues", () => {
    const parsed = { response: { status: "FAILED" } };
    const result = evaluateSuccessCheck(parsed, "response.status", ["SUCCESS"]);
    expect(result.ok).toBe(false);
    expect(result.statusValue).toBe("FAILED");
  });

  it("returns ok:false when the configured path does not resolve", () => {
    const parsed = { response: { status: "SUCCESS" } };
    const result = evaluateSuccessCheck(parsed, "response.missing", ["SUCCESS"]);
    expect(result.ok).toBe(false);
    expect(result.statusValue).toBeUndefined();
  });

  it("returns ok:false when successPath is null", () => {
    const result = evaluateSuccessCheck({ status: "SUCCESS" }, null, ["SUCCESS"]);
    expect(result.ok).toBe(false);
    expect(result.statusValue).toBeUndefined();
  });

  it("coerces the resolved value to string before comparing", () => {
    const parsed = { status: 200 };
    const result = evaluateSuccessCheck(parsed, "status", ["200"]);
    expect(result.ok).toBe(true);
  });
});

describe("suggestResponseMappingCorrections", () => {
  it("marks exact paths as resolved", () => {
    const parsed = { status: "SUCCESS", message: "Paid" };
    const mapping = { status: "status", message: "message" };
    const suggestions = suggestResponseMappingCorrections(parsed, mapping);

    expect(suggestions).toHaveLength(2);
    expect(suggestions.every((s) => s.resolved)).toBe(true);
    expect(suggestions[0].confidence).toBe("exact");
  });

  it("suggests a case-insensitive path correction", () => {
    const parsed = { COMMAND: { TXNSTATUS: "200", MESSAGE: "OK" } };
    const mapping = { status: "command.txnstatus" };
    const suggestions = suggestResponseMappingCorrections(parsed, mapping);

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].resolved).toBe(false);
    expect(suggestions[0].suggestedPath).toBe("COMMAND.TXNSTATUS");
    expect(suggestions[0].suggestedValue).toBe("200");
    expect(suggestions[0].confidence).toBe("case-insensitive");
  });

  it("suggests an XML attribute path correction", () => {
    const parsed = { customer: { "@_name": "John", age: 30 } };
    const mapping = { customerName: "customer.name" };
    const suggestions = suggestResponseMappingCorrections(parsed, mapping);

    expect(suggestions[0].suggestedPath).toBe("customer.@_name");
    expect(suggestions[0].suggestedValue).toBe("John");
    expect(suggestions[0].confidence).toBe("attribute");
  });

  it("suggests a text-node path correction", () => {
    const parsed = { status: { "@_code": "200", "#text": "SUCCESS" } };
    const mapping = { statusText: "status" };
    const suggestions = suggestResponseMappingCorrections(parsed, mapping);

    expect(suggestions[0].suggestedPath).toBe("status.#text");
    expect(suggestions[0].suggestedValue).toBe("SUCCESS");
    expect(suggestions[0].confidence).toBe("text-node");
  });

  it("falls back to a tree search for the output key", () => {
    const parsed = { response: { account: { txnId: "abc-123" } } };
    const mapping = { txnId: "txnref" };
    const suggestions = suggestResponseMappingCorrections(parsed, mapping);

    expect(suggestions[0].suggestedPath).toBe("response.account.txnId");
    expect(suggestions[0].suggestedValue).toBe("abc-123");
    expect(suggestions[0].confidence).toBe("tree-search");
  });

  it("returns null suggestions when nothing can be found", () => {
    const parsed = { status: "SUCCESS" };
    const mapping = { missing: "does.not.exist" };
    const suggestions = suggestResponseMappingCorrections(parsed, mapping);

    expect(suggestions[0].resolved).toBe(false);
    expect(suggestions[0].suggestedPath).toBeNull();
    expect(suggestions[0].confidence).toBeNull();
  });

  it("ignores reserved __success* keys", () => {
    const parsed = { status: "SUCCESS" };
    const mapping = { __successPath: "status", __successValues: ["SUCCESS"], result: "status" };
    const suggestions = suggestResponseMappingCorrections(parsed, mapping);

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].key).toBe("result");
  });

  it("bootstraps a full flattened mapping when no real fields are configured yet", () => {
    const parsed = {
      response: {
        status: "success",
        account: { id: 23, number: "0012716", name: "LILONGWE WATER BOARD" },
      },
    };
    const mapping = { __successPath: "response.status", __successValues: ["success"] };
    const suggestions = suggestResponseMappingCorrections(parsed, mapping);

    expect(suggestions).toHaveLength(3);
    expect(suggestions.every((s) => s.confidence === "discovered")).toBe(true);
    expect(suggestions.every((s) => s.resolved)).toBe(true);

    const byKey = Object.fromEntries(suggestions.map((s) => [s.key, s]));
    expect(byKey.id.suggestedPath).toBe("response.account.id");
    expect(byKey.id.suggestedValue).toBe(23);
    expect(byKey.number.suggestedPath).toBe("response.account.number");
    expect(byKey.name.suggestedPath).toBe("response.account.name");
  });

  it("camelCases snake_case segments when bootstrapping a flattened mapping", () => {
    const parsed = { response: { account: { integration_id: 1, created_at: "2023-07-05" } } };
    const suggestions = suggestResponseMappingCorrections(parsed, {});

    const byKey = Object.fromEntries(suggestions.map((s) => [s.key, s]));
    expect(byKey.integrationId.suggestedPath).toBe("response.account.integration_id");
    expect(byKey.createdAt.suggestedPath).toBe("response.account.created_at");
  });

  it("does not bootstrap a flattened mapping once at least one real field is already configured", () => {
    const parsed = { response: { status: "success", account: { id: 23, number: "0012716" } } };
    const mapping = { __successPath: "response.status", accountId: "response.account.id" };
    const suggestions = suggestResponseMappingCorrections(parsed, mapping);

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].key).toBe("accountId");
  });
});

describe("suggestSuccessCheckConfig", () => {
  it("returns isCorrect:true when the configured check matches the response", () => {
    const parsed = { response: { status: "SUCCESS", message: "Paid" } };
    const current = { successPath: "response.status", successValues: ["SUCCESS"], errorMessagePath: "response.message" };
    const verdict = suggestSuccessCheckConfig(parsed, "JSON", current);

    expect(verdict.isCorrect).toBe(true);
    expect(verdict.configuredPath).toBe("response.status");
    expect(verdict.configuredValues).toEqual(["SUCCESS"]);
    expect(verdict.actualValue).toBe("SUCCESS");
    expect(verdict.suggestion).toBeNull();
    expect(verdict.reason).toContain("matches your success values");
  });

  it("returns isCorrect:false when the configured value is not in successValues", () => {
    const parsed = { response: { status: "PENDING", message: "In progress" } };
    const current = { successPath: "response.status", successValues: ["SUCCESS"], errorMessagePath: "response.message" };
    const verdict = suggestSuccessCheckConfig(parsed, "JSON", current, true);

    expect(verdict.isCorrect).toBe(false);
    expect(verdict.actualValue).toBe("PENDING");
    expect(verdict.suggestion).not.toBeNull();
    expect(verdict.suggestion?.successPath).toBe("response.status");
    expect(verdict.suggestion?.successValues).toContain("PENDING");
    expect(verdict.reason).toContain("PENDING");
  });

  it("does not add a failure value to successValues when the response is not a success", () => {
    const parsed = { response: { status: "FAILED", message: "Nope" } };
    const current = { successPath: "response.status", successValues: ["SUCCESS"], errorMessagePath: "response.message" };
    const verdict = suggestSuccessCheckConfig(parsed, "JSON", current, false);

    expect(verdict.isCorrect).toBe(false);
    expect(verdict.suggestion?.successValues).not.toContain("FAILED");
    expect(verdict.suggestion?.successValues).toContain("SUCCESS");
  });

  it("returns isCorrect:false with an alternative path when the configured path does not resolve", () => {
    const parsed = { response: { status: "SUCCESS", message: "Paid" } };
    const current = { successPath: "response.missing", successValues: ["SUCCESS"], errorMessagePath: null };
    const verdict = suggestSuccessCheckConfig(parsed, "JSON", current);

    expect(verdict.isCorrect).toBe(false);
    expect(verdict.actualValue).toBe("SUCCESS");
    expect(verdict.suggestion?.successPath).toBe("response.status");
    expect(verdict.suggestion?.successValues).toContain("SUCCESS");
    expect(verdict.reason).toContain("was not found");
  });

  it("falls back to heuristic suggestion when no success check is configured", () => {
    const parsed = { response: { status: "SUCCESS", message: "Paid" } };
    const verdict = suggestSuccessCheckConfig(parsed, "JSON", null);

    expect(verdict.isCorrect).toBe(false);
    expect(verdict.configuredPath).toBeNull();
    expect(verdict.suggestion?.successPath).toBe("response.status");
    expect(verdict.suggestion?.successValues).toContain("SUCCESS");
  });

  it("suggests Airtel-style success check when unconfigured", () => {
    const parsed = { COMMAND: { TXNSTATUS: "200", MESSAGE: "OK" } };
    const verdict = suggestSuccessCheckConfig(parsed, "XML_AIRTEL");

    expect(verdict.suggestion?.successPath).toBe("COMMAND.TXNSTATUS");
    expect(verdict.suggestion?.successValues).toContain("200");
    expect(verdict.suggestion?.errorMessagePath).toBe("COMMAND.MESSAGE");
    expect(verdict.suggestion?.confidence).toBe("high");
  });

  it("suggests TNM SOAP-style success check when unconfigured", () => {
    const parsed = {
      Envelope: {
        Body: {
          rechargeResponse: {
            RechargeResponse: {
              ResponseMsg: "SUCCESS",
              ResponseDescription: "Recharge successful",
            },
          },
        },
      },
    };
    const verdict = suggestSuccessCheckConfig(parsed, "SOAP_TNM");

    expect(verdict.suggestion?.successPath).toBe(
      "Envelope.Body.rechargeResponse.RechargeResponse.ResponseMsg"
    );
    expect(verdict.suggestion?.successValues).toContain("SUCCESS");
    expect(verdict.suggestion?.errorMessagePath).toBe(
      "Envelope.Body.rechargeResponse.RechargeResponse.ResponseDescription"
    );
    expect(verdict.suggestion?.confidence).toBe("high");
  });

  it("returns null suggestion for unrecognised responses", () => {
    const parsed = { foo: "bar" };
    const verdict = suggestSuccessCheckConfig(parsed, "JSON");

    expect(verdict.suggestion).toBeNull();
    expect(verdict.suggestion?.confidence).toBeUndefined();
  });
});
