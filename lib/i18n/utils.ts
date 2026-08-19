/**
 * Recursively flattens a nested object into a flat map of dot-notated keys.
 * e.g. { common: { actions: { save: "Save" } } } -> { "common.actions.save": "Save" }
 */
export function flattenObject(obj: any, prefix = ""): Record<string, string> {
  const result: Record<string, string> = {};

  for (const key in obj) {
    const value = obj[key];
    const newKey = prefix ? `${prefix}.${key}` : key;

    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.assign(result, flattenObject(value, newKey));
    } else {
      result[newKey] = String(value);
    }
  }

  return result;
}
