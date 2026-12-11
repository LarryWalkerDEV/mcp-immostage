import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { validateApiKey } from './auth.js';

describe('validateApiKey', () => {
  it('rejects junk tokens', () => {
    expect(validateApiKey('Bearer junk').valid).toBe(false);
    expect(validateApiKey('Bearer sk-abc123').valid).toBe(false);
  });

  it('passes tokens with a known prefix', () => {
    expect(validateApiKey('Bearer mcp_live_0123abcd')).toEqual({ valid: true, apiKey: 'mcp_live_0123abcd' });
    expect(validateApiKey('Bearer mcp_oauth_0123abcd')).toEqual({ valid: true, apiKey: 'mcp_oauth_0123abcd' });
  });
});

describe('public upload route', () => {
  it('is gone', () => {
    expect(existsSync(new URL('../../api/upload.ts', import.meta.url))).toBe(false);
  });
});
