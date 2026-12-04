/**
 * Generates a unique prefixed identifier using Web Crypto UUIDs with a
 * timestamp/random fallback when `crypto.randomUUID` is unavailable.
 */
export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
