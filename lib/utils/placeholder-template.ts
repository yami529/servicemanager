/**
 * Single, shared placeholder-substitution engine.
 *
 * Every caller in the system that fills a template string with runtime
 * values (biller endpoint paths/bodies, core-banking test requests,
 * workflow step configs) should use this instead of a bespoke regex, so
 * syntax and fallback behavior stay consistent everywhere.
 *
 * Accepts both `{key}` and `{{key}}` so existing admin-configured
 * templates (stored in the DB under either style) keep working unchanged.
 *
 * migration-executor.ts is the one deliberate exception - it extracts
 * `{{name}}` placeholder *names* to build a parameterized SQL insert, an
 * unrelated concern from string substitution.
 */

const PLACEHOLDER_PATTERN = /\{\{?([^{}]+)\}?\}/g;

/**
 * Extract every `{key}`/`{{key}}` placeholder name from a template string.
 * Returns unique names in the order they first appear. Non-string inputs or
 * templates without placeholders return an empty array.
 */
export function extractPlaceholders(template: unknown): string[] {
  if (typeof template !== "string" || !template) {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const match of template.matchAll(PLACEHOLDER_PATTERN)) {
    const key = String(match[1]).trim();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(key);
    }
  }

  return result;
}

/**
 * Recursively collect placeholder names from all string values in an object.
 */
export function extractPlaceholdersFromObject(obj: unknown): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  function visit(value: unknown): void {
    if (typeof value === "string") {
      for (const key of extractPlaceholders(value)) {
        if (!seen.has(key)) {
          seen.add(key);
          result.push(key);
        }
      }
    } else if (Array.isArray(value)) {
      for (const item of value) visit(item);
    } else if (value && typeof value === "object") {
      for (const v of Object.values(value)) visit(v);
    }
  }

  visit(obj);
  return result;
}

/**
 * Dotted-path lookup, e.g. getNestedValue({a: {b: 1}}, "a.b") === 1.
 */
export function getNestedValue(obj: unknown, path: string): unknown {
  return path.split(".").reduce((acc: any, part: string) => acc?.[part], obj);
}

/**
 * Replace every `{key}`/`{{key}}` placeholder in `template` with whatever
 * `resolve(key)` returns. If `resolve` returns `undefined`, the original
 * placeholder text is left untouched (rather than silently becoming an
 * empty string), so a misconfigured template stays visibly broken instead
 * of masking the mistake.
 */
export function resolvePlaceholders(
  template: string,
  resolve: (key: string) => string | undefined
): string {
  if (!template) return template;

  return template.replace(PLACEHOLDER_PATTERN, (match, rawKey) => {
    const key = String(rawKey).trim();
    const value = resolve(key);
    return value !== undefined ? value : match;
  });
}
