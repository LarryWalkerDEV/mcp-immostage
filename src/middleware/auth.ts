export interface AuthResult {
  valid: boolean;
  apiKey?: string;
  error?: string;
}

// Key formats issued by the app (src/lib/mcp/resolve-key.ts there).
const KEY_PREFIXES = ['mcp_live_', 'mcp_oauth_'];

/**
 * Shape check only. The real authority is the ImmoStage app:
 * /api/mcp/* resolves the key to a tenant and enforces billing. Here we just
 * require a Bearer token with a known prefix so junk calls fail fast,
 * before rate limiting.
 */
export function validateApiKey(authHeader: string | null | undefined): AuthResult {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { valid: false, error: 'Missing Authorization header. Use: Bearer YOUR_IMMOSTAGE_KEY' };
  }
  const key = authHeader.slice(7).trim();
  if (!key) {
    return { valid: false, error: 'Empty API key' };
  }
  if (!KEY_PREFIXES.some((p) => key.startsWith(p))) {
    return { valid: false, error: 'Invalid API key format' };
  }
  return { valid: true, apiKey: key };
}
