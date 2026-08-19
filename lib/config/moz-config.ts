/**
 * FDH MOZ IRIS Configuration
 *
 * Three T24 containers on a single host:
 *   fdh-reference-container  — read-only account/customer data
 *   fdh-order-container      — payments, transfers, beneficiaries
 *   fdh-holdings-container   — account/loan/deposit creation
 *
 * Auth: custom headers (credentials/companyId/deviceId/userRole).
 * All empty in the test environment; populated in production.
 */

export const MOZ_IRIS_BASE_URL = (
  process.env.MOZ_IRIS_BASE_URL || "http://88.99.26.15:9090"
).replace(/\/$/, "");

export const MOZ_IRIS_CREDENTIALS = process.env.MOZ_IRIS_CREDENTIALS || "";
export const MOZ_IRIS_COMPANY_ID = process.env.MOZ_IRIS_COMPANY_ID || "";
export const MOZ_IRIS_DEVICE_ID = process.env.MOZ_IRIS_DEVICE_ID || "";
export const MOZ_IRIS_USER_ROLE = process.env.MOZ_IRIS_USER_ROLE || "";

export const MOZ_IRIS_CONTAINERS = {
  reference: "fdh-reference-container",
  order: "fdh-order-container",
  holdings: "fdh-holdings-container",
} as const;
