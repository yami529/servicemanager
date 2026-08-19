import { describe, it, expect } from "vitest";
import { validatePhoneAgainstPrefixes } from "@/lib/services/isp/provider-prefix-validation";

function makePrefix(overrides: any = {}) {
  return {
    id: "pp-1",
    providerId: "provider-1",
    prefix: "88",
    minLength: null,
    maxLength: null,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as any;
}

describe("validatePhoneAgainstPrefixes", () => {
  it("returns valid when no prefixes are configured", () => {
    const result = validatePhoneAgainstPrefixes("265888123456", []);
    expect(result.valid).toBe(true);
  });

  it("returns valid for a matching prefix", () => {
    const result = validatePhoneAgainstPrefixes("265888123456", [makePrefix()]);
    expect(result.valid).toBe(true);
  });

  it("strips leading + and validates", () => {
    const result = validatePhoneAgainstPrefixes("+265888123456", [makePrefix()]);
    expect(result.valid).toBe(true);
  });

  it("returns invalid for a non-matching prefix", () => {
    const result = validatePhoneAgainstPrefixes("265999123456", [makePrefix()]);
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/does not match allowed prefixes/);
  });

  it("respects minLength", () => {
    const result = validatePhoneAgainstPrefixes("26588812", [makePrefix({ minLength: 9 })]);
    expect(result.valid).toBe(false);
  });

  it("respects maxLength", () => {
    const result = validatePhoneAgainstPrefixes("888123456789", [makePrefix({ maxLength: 9 })]);
    expect(result.valid).toBe(false);
  });

  it("ignores inactive prefixes", () => {
    const result = validatePhoneAgainstPrefixes("265888123456", [makePrefix({ isActive: false })]);
    expect(result.valid).toBe(true);
  });

  it("returns invalid when msisdn is missing", () => {
    const result = validatePhoneAgainstPrefixes("", [makePrefix()]);
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/required/);
  });
});
