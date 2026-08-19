// ---------------------------------------------------------------------------
// Response parsing + mapping
//
// Shared, biller/workflow-agnostic normalization for raw HTTP/SOAP/XML
// responses coming back from external biller/provider endpoints. Used by
// BillerService and the ISP/Provider module alike.
// ---------------------------------------------------------------------------

import { getNestedValue } from "@/lib/utils/placeholder-template";

function tryParseXml(text: string): any | null {
    const trimmed = text?.trim();
    if (!trimmed || !trimmed.startsWith("<")) return null;
    try {
        // Lazy-require so the module is only loaded when needed (XML paths)
        const { XMLParser } = require("fast-xml-parser");
        const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true });
        return parser.parse(trimmed);
    } catch {
        return null;
    }
}

/**
 * Parse a raw ESB response into a traversable object according to the
 * endpoint's responseParserType.
 *
 * | parserType   | parsed shape (top-level keys)                                   |
 * |--------------|------------------------------------------------------------------|
 * | JSON         | already in `data`; raw is ignored                               |
 * | XML_GENERIC  | { response: { status, account: { number, name, balance, … } } } |
 * | XML_AIRTEL   | { COMMAND: { TXNSTATUS, MESSAGE, … } }                          |
 * | SOAP_TNM     | { Envelope: { Body: { rechargeResponse: { … } } } }             |
 *                  TNM also has a double-wrap: outer <string> containing inner SOAP
 *
 * Returns null if parsing fails.
 */
export function parseRawResponse(
    raw: string,
    data: any,
    parserType: string
): any {
    switch (parserType) {
        case "JSON":
            // ESBClient already JSON.parse()'d it into `data`
            return data ?? null;

        case "XML_GENERIC": {
            if (data != null) return data; // ESBClient parsed it (shouldn't happen for XML, but be safe)
            return tryParseXml(raw);
        }

        case "XML_AIRTEL": {
            if (data != null) return data;
            const parsed = tryParseXml(raw);
            if (!parsed) return null;
            // Airtel wraps response in <COMMAND>…</COMMAND> (all-caps)
            return parsed;
        }

        case "SOAP_TNM": {
            if (data != null) return data;
            let parsed = tryParseXml(raw);
            if (!parsed) return null;
            // TNM double-wrap: outer <string> tag contains the real SOAP XML as text
            if (parsed.string && typeof parsed.string === "string" && parsed.string.trim().startsWith("<")) {
                const inner = tryParseXml(parsed.string);
                if (inner) parsed = inner;
            }
            return parsed;
        }

        default:
            // Unknown parser — attempt JSON first, then XML
            return data ?? tryParseXml(raw) ?? null;
    }
}

/**
 * Resolve a dot-notation path against an object.
 * e.g. resolvePath({ COMMAND: { MESSAGE: "OK" } }, "COMMAND.MESSAGE") → "OK"
 */
function resolvePath(obj: any, path: string): any {
    return path.split(".").reduce((cur, key) => (cur != null ? cur[key] : undefined), obj);
}

// ---------------------------------------------------------------------------
// Business-level success/failure check, carried inside responseMapping under
// these reserved keys rather than dedicated columns, so wiring this check up
// for a new endpoint never requires a schema migration. Every biller endpoint
// we've inspected returns HTTP 200 even on a business failure, with the real
// pass/fail signal encoded in the body (e.g. {"response":{"status":"request
// failed","message":"..."}}). Reserved keys are stripped out of
// applyResponseMapping()'s output so they never leak into what a workflow
// step sees via step_N_result.* - only the "real" per-field mappings do.
// ---------------------------------------------------------------------------
export const SUCCESS_PATH_KEY = "__successPath";
export const SUCCESS_VALUES_KEY = "__successValues";
export const ERROR_MESSAGE_PATH_KEY = "__errorMessagePath";
const RESERVED_MAPPING_KEYS: ReadonlySet<string> = new Set([
    SUCCESS_PATH_KEY,
    SUCCESS_VALUES_KEY,
    ERROR_MESSAGE_PATH_KEY,
]);

export interface SuccessCheckConfig {
    successPath: string | null;
    successValues: string[];
    errorMessagePath: string | null;
}

/**
 * Extract the reserved success/failure check keys from a responseMapping
 * blob. Returns nulls/empty when unset - callers decide what "unset" means
 * (executeEndpoint() treats a missing successPath as a hard config error).
 */
export function getSuccessCheckConfig(
    mapping: Record<string, any> | null | undefined
): SuccessCheckConfig {
    if (!mapping) {
        return { successPath: null, successValues: [], errorMessagePath: null };
    }

    const successPath = typeof mapping[SUCCESS_PATH_KEY] === "string" ? mapping[SUCCESS_PATH_KEY] : null;
    const successValuesRaw = mapping[SUCCESS_VALUES_KEY];
    const successValues = Array.isArray(successValuesRaw) ? successValuesRaw.map((v) => String(v)) : [];
    const errorMessagePath = typeof mapping[ERROR_MESSAGE_PATH_KEY] === "string" ? mapping[ERROR_MESSAGE_PATH_KEY] : null;

    return { successPath, successValues, errorMessagePath };
}

/**
 * Evaluate a configured success/failure check against a parsed response.
 * This is the single source of truth used by both BillerService (production
 * transactions) and the endpoint tester, so the test verdict matches real
 * execution exactly.
 */
export function evaluateSuccessCheck(
    parsed: any,
    successPath: string | null,
    successValues: string[]
): { ok: boolean; statusValue: any } {
    if (!successPath) {
        return { ok: false, statusValue: undefined };
    }
    const statusValue = getNestedValue(parsed, successPath);
    const ok = statusValue !== undefined && successValues.includes(String(statusValue));
    return { ok, statusValue };
}

/**
 * Apply a responseMapping to a parsed response to produce normalized output.
 *
 * Backward compatibility contract:
 *   - mapping null/empty → return parsedData as-is (legacy behaviour, nothing breaks)
 *   - mapping provided   → extract only the declared fields using dot-paths;
 *                          paths that resolve to undefined are omitted
 *
 * Reserved success-check keys (__successPath, __successValues,
 * __errorMessagePath - see getSuccessCheckConfig) are always excluded from
 * the output, whether or not a real mapping is otherwise configured.
 *
 * Parser-type examples for responseMapping paths:
 *
 *   XML_GENERIC  → "response.account.name", "response.account.balance",
 *                  "response.account.attribute_3"
 *   XML_AIRTEL   → "COMMAND.TXNSTATUS", "COMMAND.MESSAGE"
 *   SOAP_TNM     → "Envelope.Body.rechargeResponse.RechargeResponse.ResponseMsg"
 *   JSON         → top-level or nested keys as returned by the API
 */
export function applyResponseMapping(
    parsedData: any,
    mapping: Record<string, any> | null | undefined
): any {
    const realEntries = mapping
        ? Object.entries(mapping).filter(([key]) => !RESERVED_MAPPING_KEYS.has(key))
        : [];

    if (realEntries.length === 0) {
        return parsedData;
    }

    const result: Record<string, any> = {};
    for (const [outputKey, sourcePath] of realEntries) {
        if (typeof sourcePath !== "string") continue;
        const value = resolvePath(parsedData, sourcePath);
        if (value !== undefined) {
            result[outputKey] = value;
        }
    }
    return result;
}

/**
 * Extract human-readable error message from a T24/biller response
 */
export function extractErrorMessage(result: { message?: any; error?: string }): string {
  let errorMessage = 'Transaction failed';

  if (typeof result.message === 'string') {
    errorMessage = result.message;
  } else if (result.message && typeof result.message === 'object') {
    // Handle T24 business error format: { type: 'BUSINESS', errorDetails: [...] }
    const errorDetails = (result.message as any).errorDetails;
    if (Array.isArray(errorDetails) && errorDetails.length > 0) {
      errorMessage = errorDetails[0].message || errorDetails[0].errorMessage || errorMessage;
    } else if ((result.message as any).message) {
      errorMessage = (result.message as any).message;
    }
  } else if (result.error) {
    errorMessage = result.error;
  }

  return errorMessage;
}

// ---------------------------------------------------------------------------
// Response-mapping auto-suggestion helpers
//
// These are used by the biller endpoint test dialog to propose corrected
// responseMapping paths and success/failure checks after a live response is
// received. They are pure functions: no DB or network access.
// ---------------------------------------------------------------------------

export type SuggestionConfidence =
  | "exact"
  | "case-insensitive"
  | "attribute"
  | "text-node"
  | "tree-search"
  | "discovered"
  | null;

export interface MappingSuggestion {
  key: string;
  oldPath: string;
  suggestedPath: string | null;
  resolved: boolean;
  currentValue: any;
  suggestedValue: any;
  confidence: SuggestionConfidence;
}

export interface SuccessCheckVerdict {
  isCorrect: boolean;
  configuredPath: string | null;
  configuredValues: string[];
  actualValue: any;
  reason: string;
  suggestion: {
    successPath: string | null;
    successValues: string[];
    errorMessagePath: string | null;
    confidence: "high" | "medium" | "low" | null;
  } | null;
}

/**
 * Resolve a path allowing case-insensitive key matches at each level.
 * Returns the actual path that resolved (with corrected casing) and the value.
 */
function resolvePathCaseInsensitive(
  obj: any,
  path: string
): { value: any; actualPath: string } | null {
  const parts = path.split(".");
  let current = obj;
  const actualParts: string[] = [];

  for (const part of parts) {
    if (current == null || typeof current !== "object") {
      return null;
    }
    if (Array.isArray(current)) {
      return null;
    }
    let key = part;
    if (!(key in current)) {
      const found = Object.keys(current).find(
        (k) => k.toLowerCase() === part.toLowerCase()
      );
      if (!found) return null;
      key = found;
    }
    actualParts.push(key);
    current = current[key];
  }

  return { value: current, actualPath: actualParts.join(".") };
}

/**
 * Try resolving the path as an XML attribute variant of the leaf key.
 * e.g. "customer.name" → "customer.@_name"
 */
function resolvePathAttributeVariant(
  obj: any,
  path: string
): { value: any; actualPath: string } | null {
  if (!path.includes(".")) return null;
  const parts = path.split(".");
  const leaf = parts[parts.length - 1];
  const parentPath = parts.slice(0, -1).join(".");
  const parent = resolvePath(obj, parentPath);
  if (parent && typeof parent === "object" && !Array.isArray(parent)) {
    const attrKey = `@_${leaf}`;
    if (attrKey in parent) {
      return { value: parent[attrKey], actualPath: `${parentPath}.${attrKey}` };
    }
  }
  return null;
}

/**
 * Try resolving the path with a text-node suffix.
 * e.g. "status" → "status.#text" when the element has attributes.
 */
function resolvePathTextNodeVariant(
  obj: any,
  path: string
): { value: any; actualPath: string } | null {
  const value = resolvePath(obj, path);
  if (value && typeof value === "object" && !Array.isArray(value) && "#text" in value) {
    return { value: value["#text"], actualPath: `${path}.#text` };
  }
  return null;
}

/**
 * Search the parsed object tree for a key that matches one of the target keys.
 * Returns the first (shortest-path) match.
 */
function searchTreeForKey(
  obj: any,
  targetKeys: string[],
  options: { caseInsensitive?: boolean } = {}
): { path: string; value: any; matchedKey: string } | null {
  const normalize = (k: string) => (options.caseInsensitive ? k.toLowerCase() : k);
  const normalizedTargets = targetKeys.map(normalize);

  const queue: Array<{ node: any; path: string; depth: number; seen: Set<object> }> = [
    { node: obj, path: "", depth: 0, seen: new Set() },
  ];

  while (queue.length > 0) {
    const { node, path, depth, seen } = queue.shift()!;
    if (node == null || typeof node !== "object") continue;
    if (seen.has(node)) continue;

    const newSeen = new Set(seen);
    newSeen.add(node);

    for (const [key, value] of Object.entries(node)) {
      const currentPath = path ? `${path}.${key}` : key;
      const normalizedKey = normalize(key);
      const idx = normalizedTargets.indexOf(normalizedKey);
      if (idx !== -1) {
        return { path: currentPath, value, matchedKey: targetKeys[idx] };
      }
      if (value && typeof value === "object" && !Array.isArray(value) && depth < 20) {
        queue.push({ node: value, path: currentPath, depth: depth + 1, seen: newSeen });
      }
    }
  }

  return null;
}

/**
 * Try to find an alternative path when the configured path does not resolve.
 * Strategies are tried in order of confidence.
 */
function findAlternativePath(
  parsed: any,
  configuredPath: string,
  outputKey: string
): { path: string; value: any; confidence: SuggestionConfidence } | null {
  // 1. Case-insensitive match on the configured path.
  const caseInsensitive = resolvePathCaseInsensitive(parsed, configuredPath);
  if (caseInsensitive) {
    return {
      path: caseInsensitive.actualPath,
      value: caseInsensitive.value,
      confidence: "case-insensitive",
    };
  }

  // 2. Attribute variant of the leaf key.
  const attribute = resolvePathAttributeVariant(parsed, configuredPath);
  if (attribute) {
    return { path: attribute.actualPath, value: attribute.value, confidence: "attribute" };
  }

  // 3. Text-node variant.
  const textNode = resolvePathTextNodeVariant(parsed, configuredPath);
  if (textNode) {
    return { path: textNode.actualPath, value: textNode.value, confidence: "text-node" };
  }

  // 4. Search the tree for the output key.
  const byOutputKey = searchTreeForKey(parsed, [outputKey]);
  if (byOutputKey) {
    return {
      path: byOutputKey.path,
      value: byOutputKey.value,
      confidence: "tree-search",
    };
  }

  // 5. Search the tree for the leaf segment of the configured path.
  const leafKey = configuredPath.split(".").pop();
  if (leafKey && leafKey !== outputKey) {
    const byLeaf = searchTreeForKey(parsed, [leafKey]);
    if (byLeaf) {
      return { path: byLeaf.path, value: byLeaf.value, confidence: "tree-search" };
    }
  }

  // 6. Case-insensitive tree search for the output key.
  const byOutputKeyCI = searchTreeForKey(parsed, [outputKey], { caseInsensitive: true });
  if (byOutputKeyCI) {
    return {
      path: byOutputKeyCI.path,
      value: byOutputKeyCI.value,
      confidence: "tree-search",
    };
  }

  return null;
}

/**
 * Convert a snake_case (or already-camelCase) path segment into camelCase,
 * e.g. "integration_id" -> "integrationId", "number" -> "number".
 */
function toCamelCase(segment: string): string {
  return segment.replace(/_([a-zA-Z0-9])/g, (_m, c: string) => c.toUpperCase());
}

/**
 * Recursively walk a parsed object and suggest a flattened field for every
 * leaf value not already covered by an existing mapping or excluded path
 * (e.g. the configured __successPath/__errorMessagePath, which are signal
 * fields, not display data). Used to bootstrap a brand-new responseMapping
 * from scratch when none/few real fields are configured yet, so the
 * Suggestions tab isn't empty just because there's nothing to "correct".
 */
function flattenToSuggestions(
  obj: any,
  pathPrefix: string,
  excludePaths: ReadonlySet<string>,
  out: MappingSuggestion[]
): void {
  if (obj == null || typeof obj !== "object" || Array.isArray(obj)) return;

  for (const [segment, value] of Object.entries(obj)) {
    const path = pathPrefix ? `${pathPrefix}.${segment}` : segment;
    if (excludePaths.has(path)) continue;

    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      flattenToSuggestions(value, path, excludePaths, out);
      continue;
    }

    out.push({
      key: toCamelCase(segment),
      oldPath: "",
      suggestedPath: path,
      resolved: true,
      currentValue: value,
      suggestedValue: value,
      confidence: "discovered",
    });
  }
}

/**
 * Analyse the current responseMapping against a parsed response and suggest
 * corrected paths for entries that do not resolve. When there are few or no
 * real (non-reserved) entries configured yet, also proposes a full flattened
 * mapping for every not-yet-mapped leaf field in the response, so testing a
 * brand-new endpoint yields a ready-to-apply starting mapping instead of an
 * empty Suggestions tab.
 */
export function suggestResponseMappingCorrections(
  parsed: any,
  currentMapping: Record<string, any> | null | undefined
): MappingSuggestion[] {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return [];
  }

  const realEntries = currentMapping
    ? Object.entries(currentMapping).filter(([key]) => !RESERVED_MAPPING_KEYS.has(key))
    : [];

  const suggestions: MappingSuggestion[] = [];

  for (const [key, path] of realEntries) {
    if (typeof path !== "string") continue;

    const currentValue = resolvePath(parsed, path);
    if (currentValue !== undefined) {
      // If the resolved value is an XML text-node wrapper, prefer the text value.
      const textNode = resolvePathTextNodeVariant(parsed, path);
      if (textNode) {
        suggestions.push({
          key,
          oldPath: path,
          suggestedPath: textNode.actualPath,
          resolved: true,
          currentValue,
          suggestedValue: textNode.value,
          confidence: "text-node",
        });
        continue;
      }

      suggestions.push({
        key,
        oldPath: path,
        suggestedPath: path,
        resolved: true,
        currentValue,
        suggestedValue: currentValue,
        confidence: "exact",
      });
      continue;
    }

    const alternative = findAlternativePath(parsed, path, key);
    suggestions.push({
      key,
      oldPath: path,
      suggestedPath: alternative?.path ?? null,
      resolved: false,
      currentValue: undefined,
      suggestedValue: alternative?.value,
      confidence: alternative?.confidence ?? null,
    });
  }

  // Bootstrap a full flattened mapping only when nothing real is configured
  // yet - once at least one real field exists, this function's job is to
  // correct/audit that specific set, not to keep proposing every other leaf
  // in the response on every test run.
  if (realEntries.length === 0) {
    const excludePaths = new Set<string>();
    const successPath = currentMapping?.[SUCCESS_PATH_KEY];
    const errorMessagePath = currentMapping?.[ERROR_MESSAGE_PATH_KEY];
    if (typeof successPath === "string") excludePaths.add(successPath);
    if (typeof errorMessagePath === "string") excludePaths.add(errorMessagePath);

    flattenToSuggestions(parsed, "", excludePaths, suggestions);
  }

  return suggestions;
}

const STATUS_KEY_CANDIDATES = [
  "status",
  "STATUS",
  "Status",
  "success",
  "SUCCESS",
  "Success",
  "code",
  "CODE",
  "Code",
  "responseCode",
  "result",
  "errorCode",
  "txnstatus",
  "TXNSTATUS",
  "TxnStatus",
  "ResponseMsg",
  "responseMsg",
  "ReturnCode",
  "returnCode",
];

const MESSAGE_KEY_CANDIDATES = [
  "message",
  "MESSAGE",
  "Message",
  "errorMessage",
  "error",
  "Error",
  "errorText",
  "msg",
  "description",
  "errorDescription",
  "ResponseDescription",
  "responseDescription",
];

const PARSER_PREFERRED_PATHS: Record<
  string,
  { success: string[]; error: string[] }
> = {
  XML_AIRTEL: {
    success: ["COMMAND.TXNSTATUS"],
    error: ["COMMAND.MESSAGE"],
  },
  SOAP_TNM: {
    success: [
      "Envelope.Body.rechargeResponse.RechargeResponse.ResponseMsg",
      "Envelope.Body.rechargeResponse.RechargeResponse.ReturnCode",
    ],
    error: [
      "Envelope.Body.rechargeResponse.RechargeResponse.ResponseDescription",
      "Envelope.Body.rechargeResponse.RechargeResponse.ResponseMsg",
    ],
  },
  XML_GENERIC: {
    success: ["response.status", "response.code", "response.result"],
    error: ["response.message", "response.error", "response.errorMessage"],
  },
  JSON: {
    success: ["status", "success", "code", "responseCode", "result"],
    error: ["message", "errorMessage", "error", "msg"],
  },
};

/**
 * Build a list of likely success values for a given observed value and parser.
 *
 * If we know the observed response was a business success, the observed value
 * is included. Otherwise we only suggest common success values, because
 * treating a failure code as a success value would silently accept failures.
 */
function inferSuccessValues(
  observedValue: any,
  parserType: string,
  isSuccessResponse: boolean
): string[] {
  const observed = String(observedValue);
  const values = new Set<string>();

  if (isSuccessResponse) {
    values.add(observed);
  }

  const common = ["SUCCESS", "OK", "200", "0", "true", "True"];
  common.forEach((v) => {
    if (v.toLowerCase() !== observed.toLowerCase()) {
      values.add(v);
    }
  });

  if (parserType === "XML_AIRTEL") {
    ["200", "0", "SUCCESS"].forEach((v) => values.add(v));
  }

  if (parserType === "SOAP_TNM") {
    ["SUCCESS", "OK"].forEach((v) => values.add(v));
  }

  return Array.from(values);
}

/**
 * Find a likely status path in a parsed response for fallback suggestions.
 */
function findSuggestedStatusPath(
  parsed: any,
  parserType: string
): { path: string; value: any; confidence: "high" | "medium" | null } | null {
  const candidates = PARSER_PREFERRED_PATHS[parserType] ?? PARSER_PREFERRED_PATHS["JSON"];

  for (const path of candidates.success) {
    const value = resolvePath(parsed, path);
    if (value !== undefined) {
      return { path, value, confidence: "high" };
    }
  }

  const found = searchTreeForKey(parsed, STATUS_KEY_CANDIDATES);
  if (found) {
    return { path: found.path, value: found.value, confidence: "medium" };
  }

  return null;
}

/**
 * Find a likely error-message path in a parsed response for fallback suggestions.
 */
function findSuggestedErrorMessagePath(
  parsed: any,
  parserType: string
): string | null {
  const candidates = PARSER_PREFERRED_PATHS[parserType] ?? PARSER_PREFERRED_PATHS["JSON"];

  for (const path of candidates.error) {
    const value = resolvePath(parsed, path);
    if (value !== undefined) {
      return path;
    }
  }

  const found = searchTreeForKey(parsed, MESSAGE_KEY_CANDIDATES);
  if (found) {
    return found.path;
  }

  return null;
}

/**
 * Evaluate the user's configured success/failure check against a parsed
 * response and return a verdict. If the check is wrong, include a concrete
 * suggestion for how to fix it.
 */
export function suggestSuccessCheckConfig(
  parsed: any,
  parserType: string,
  currentSuccessCheck?: SuccessCheckConfig | null | undefined,
  isSuccessResponse: boolean = true
): SuccessCheckVerdict {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      isCorrect: false,
      configuredPath: currentSuccessCheck?.successPath ?? null,
      configuredValues: currentSuccessCheck?.successValues ?? [],
      actualValue: undefined,
      reason: "Response could not be parsed.",
      suggestion: null,
    };
  }

  const configuredPath = currentSuccessCheck?.successPath ?? null;
  const configuredValues = currentSuccessCheck?.successValues ?? [];

  // No success check configured at all — fall back to heuristic suggestion.
  if (!configuredPath) {
    const status = findSuggestedStatusPath(parsed, parserType);
    if (!status) {
      return {
        isCorrect: false,
        configuredPath: null,
        configuredValues: [],
        actualValue: undefined,
        reason: "No success path is configured and none could be detected automatically.",
        suggestion: null,
      };
    }

    return {
      isCorrect: false,
      configuredPath: null,
      configuredValues: [],
      actualValue: status.value,
      reason: `No success path is configured. Detected "${status.path}" with value "${String(status.value)}".`,
      suggestion: {
        successPath: status.path,
        successValues: inferSuccessValues(status.value, parserType, isSuccessResponse),
        errorMessagePath: findSuggestedErrorMessagePath(parsed, parserType),
        confidence: status.confidence,
      },
    };
  }

  const { ok, statusValue } = evaluateSuccessCheck(parsed, configuredPath, configuredValues);

  if (ok) {
    return {
      isCorrect: true,
      configuredPath,
      configuredValues,
      actualValue: statusValue,
      reason: `Configured path "${configuredPath}" returned "${String(statusValue)}", which matches your success values [${configuredValues.join(", ")}].`,
      suggestion: null,
    };
  }

  // Path resolves but value is not in configured success values.
  if (statusValue !== undefined) {
    const suggestedValues = new Set(configuredValues);
    if (isSuccessResponse) {
      suggestedValues.add(String(statusValue));
    }
    // Always include common success values so the user has a sensible starting set.
    ["SUCCESS", "OK", "200", "0", "true"].forEach((v) => suggestedValues.add(v));

    return {
      isCorrect: false,
      configuredPath,
      configuredValues,
      actualValue: statusValue,
      reason: `Configured path "${configuredPath}" returned "${String(statusValue)}", but your success values are [${configuredValues.join(", ")}].`,
      suggestion: {
        successPath: configuredPath,
        successValues: Array.from(suggestedValues),
        errorMessagePath: currentSuccessCheck?.errorMessagePath ?? findSuggestedErrorMessagePath(parsed, parserType),
        confidence: "high",
      },
    };
  }

  // Configured path does not resolve — suggest an alternative.
  const status = findSuggestedStatusPath(parsed, parserType);
  if (!status) {
    return {
      isCorrect: false,
      configuredPath,
      configuredValues,
      actualValue: undefined,
      reason: `Configured path "${configuredPath}" was not found in the response and no alternative could be detected.`,
      suggestion: null,
    };
  }

  return {
    isCorrect: false,
    configuredPath,
    configuredValues,
    actualValue: status.value,
    reason: `Configured path "${configuredPath}" was not found in the response. Detected "${status.path}" with value "${String(status.value)}".`,
    suggestion: {
      successPath: status.path,
      successValues: inferSuccessValues(status.value, parserType, isSuccessResponse),
      errorMessagePath: currentSuccessCheck?.errorMessagePath ?? findSuggestedErrorMessagePath(parsed, parserType),
      confidence: status.confidence,
    },
  };
}
