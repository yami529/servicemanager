import { ExecutionContext } from '../types/handler-types';
import { getNestedValue, resolvePlaceholders } from '@/lib/utils/placeholder-template';

/**
 * Utility for resolving template variables in workflow configurations.
 *
 * This is a thin wrapper around the shared placeholder engine in
 * lib/utils/placeholder-template.ts so workflow variable resolution stays
 * consistent with the rest of the system. It adds workflow-specific prefix
 * lookups (input.* and context.*) on top of the default context.variables
 * lookup.
 */

/**
 * Set nested value in object using dot notation
 */
export function setNestedValue(obj: any, path: string, value: any): void {
  const keys = path.split('.');
  const lastKey = keys.pop()!;
  const target = keys.reduce((acc, key) => {
    if (!acc[key]) acc[key] = {};
    return acc[key];
  }, obj);
  target[lastKey] = value;
}

/**
 * Resolve variables in template string.
 * Supports {{key}}, {key}, and nested paths like {{form.amount}}.
 */
export function resolveVariables(
  template: string,
  context: ExecutionContext,
  input: any
): string {
  return resolvePlaceholders(template, (path) => {
    // Try to find in context.variables first
    const contextValue = getNestedValue(context.variables, path);
    if (contextValue != null) {
      return String(contextValue);
    }

    // Then try input if path starts with input.
    if (path.startsWith('input.') && input) {
      const inputPath = path.replace('input.', '');
      const inputValue = getNestedValue(input, inputPath);
      if (inputValue != null) {
        return String(inputValue);
      }
    }

    // Then try context. if path starts with context.
    if (path.startsWith('context.') && context.variables) {
      const contextPath = path.replace('context.', '');
      const contextValue = getNestedValue(context.variables, contextPath);
      if (contextValue != null) {
        return String(contextValue);
      }
    }

    return undefined;
  });
}

/**
 * Get step key for storing data in context
 */
export function getStepKey(step: { order: number; config: any }): string {
  const config = step.config as any;
  return config?.dataKey || `step_${step.order}`;
}
