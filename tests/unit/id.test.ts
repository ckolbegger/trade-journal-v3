import { describe, expect, it, vi } from 'vitest';
import { generateId } from '../../src/shared/id';

describe('generateId helper', () => {
  it('prefixes UUID-backed identifiers when crypto.randomUUID is available', () => {
    const uuidPattern = /^trd_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const a = generateId('trd');
    const b = generateId('trd');
    expect(a).toMatch(uuidPattern);
    expect(b).toMatch(uuidPattern);
    expect(a).not.toBe(b);
  });

  it.each([
    { label: 'crypto is undefined', stub: undefined },
    { label: 'crypto lacks randomUUID', stub: {} as Crypto },
  ])('falls back to timestamp+random format when $label', ({ stub }) => {
    vi.stubGlobal('crypto', stub);
    try {
      const id = generateId('mrk');
      expect(id).toMatch(/^mrk_\d+_[a-z0-9]+$/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
