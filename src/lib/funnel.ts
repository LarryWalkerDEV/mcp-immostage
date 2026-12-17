import { createHash } from 'node:crypto';
import { APP_URL } from './app-client.js';
import { checkRateLimit } from './rate-limit.js';

/**
 * Funnel events for the steps before the first tool call (connector added in Claude, tool list
 * loaded). This server has no database, so it reports to the app's /api/mcp/event, which writes
 * user_events. Privacy: the raw IP never leaves this process (only a daily-salted hash), no token
 * or key is ever put in a body. Never throws: a telemetry failure must not fail an MCP request.
 */

type Rpc = { method?: unknown; params?: { clientInfo?: { name?: unknown } } };
const asList = (body: unknown): Rpc[] => (Array.isArray(body) ? body : body && typeof body === 'object' ? [body as Rpc] : []);

/** JSON-RPC methods in a (possibly batched) request body. */
export function rpcMethods(body: unknown): string[] {
  return asList(body).map((m) => m.method).filter((m): m is string => typeof m === 'string');
}

/** clientInfo.name from an initialize request ("claude-ai", "Claude Desktop", ...). */
export function clientName(body: unknown): string | null {
  const n = asList(body).find((m) => m.method === 'initialize')?.params?.clientInfo?.name;
  return typeof n === 'string' && n ? n.slice(0, 60) : null;
}

/** "Claude-User/1.0 (...)" -> "claude-user"; a browser UA -> "mozilla". Family only, never the full string. */
export function uaFamily(ua: string | undefined): string {
  return (ua ?? '').split(/[\/\s]/)[0].toLowerCase().slice(0, 40) || 'none';
}

/** Stable per client per day, not reversible without the secret; rotates daily by design. */
export function anonId(ip: string, ua: string, secret: string, day = new Date().toISOString().slice(0, 10)): string {
  return createHash('sha256').update(`${ip}|${ua}|${day}|${secret}`).digest('hex').slice(0, 32);
}

/** x-real-ip is set by Vercel; x-forwarded-for: only the rightmost entry is trustworthy. */
export function clientIp(headers: Record<string, string | string[] | undefined>): string {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const real = one(headers['x-real-ip'])?.trim();
  if (real) return real;
  const fwd = one(headers['x-forwarded-for'])?.split(',').map((s) => s.trim()).filter(Boolean);
  return fwd?.length ? fwd[fwd.length - 1] : 'unknown';
}

async function post(body: Record<string, unknown>, headers: Record<string, string>): Promise<void> {
  try {
    // Awaited by the caller with a short timeout: Vercel may freeze an un-awaited fetch once the response is sent.
    await fetch(`${APP_URL}/api/mcp/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(1000),
    });
  } catch {
    /* telemetry must never break a request */
  }
}

/** A request without a valid key: the client is trying to connect (before or without OAuth). */
export async function reportConnectAttempt(req: { headers: Record<string, string | string[] | undefined>; body?: unknown }): Promise<void> {
  const secret = process.env.MCP_EVENT_SECRET;
  if (!secret) return; // ponytail: no shared secret configured -> no anonymous events (the app would refuse them anyway)
  // Only the handshake counts as an attempt: any other unauthenticated POST must not become a DB row.
  if (!rpcMethods(req.body).includes('initialize')) return;
  const ua = String(req.headers['user-agent'] ?? '');
  const id = anonId(clientIp(req.headers), ua, secret);
  // Same limiter as keyed calls (fails open without Redis): a 401 flood must not flood user_events.
  // Keyed on the IP alone: a changing User-Agent must not buy a fresh budget.
  const ipKey = createHash('sha256').update(`${secret}:${clientIp(req.headers)}`).digest('hex').slice(0, 16);
  if (!(await checkRateLimit(`anon:${ipKey}`)).allowed) return;
  await post(
    {
      type: 'mcp.connect_attempt',
      client: clientName(req.body),
      ua: uaFamily(ua),
      hasBearer: String(req.headers.authorization ?? '').startsWith('Bearer '),
      anonId: id,
    },
    { 'x-mcp-event-secret': secret }
  );
}

/** Authenticated tools/list: the connector works for this tenant. The app resolves the key itself. */
export async function reportToolsListed(apiKey: string, body: unknown): Promise<void> {
  await post({ type: 'mcp.tools_listed', client: clientName(body) }, { Authorization: `Bearer ${apiKey}` });
}
