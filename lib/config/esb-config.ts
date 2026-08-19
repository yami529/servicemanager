/**
 * Central ESB / T24 Configuration
 *
 * All ESB and T24 service URLs are defined here so they can be changed
 * in a single place. Environment variables always take precedence.
 */

/** Base URL for all ESB / T24 calls */
export const ESB_BASE_URL = (
  process.env.T24_ESB_URL ||
  process.env.T24_BASE_URL ||
  "https://abakula.kamstar.tech"
).replace(/\/$/, "");

/** SMS gateway endpoint */
export const ESB_SMS_URL =
  process.env.ESB_SMS_URL ||
  `${ESB_BASE_URL}/esb/sent-messages/v1/sent-messages`;

/** ESB authentication credentials */
export const ESB_USERNAME = process.env.ESB_USERNAME || "admin";
export const ESB_PASSWORD = process.env.ESB_PASSWORD || "admin";

/** ESB client ID used for SMS */
export const ESB_CLIENT_ID =
  process.env.ESB_CLIENT_ID || "d79b32b5-b9a8-41de-b215-b038a913f619";

