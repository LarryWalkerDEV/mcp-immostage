import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import mcpHandler from './mcp.js';
import { anonId, uaFamily, clientName, clientIp, rpcMethods } from '../src/lib/funnel.js';

// ponytail: same handler-level stubs as oauth-discovery.test.ts
function mockRes() {
  const res = {
    statusCode: 0,
    setHeader: () => res,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json: () => res,
    end: () => res,
    headersSent: false,
  };
  return res;
}

const init = { jsonrpc: '2.0', method: 'initialize', id: 1, params: { clientInfo: { name: 'claude-ai', version: '1' } } };
const unauthReq = (headers: Record<string, string> = {}) =>
  ({
    method: 'POST',
    headers: { host: 'mcp.immostage.ai', 'user-agent': 'Claude-User/1.0', 'x-real-ip': '203.0.113.7', ...headers },
    body: init,
  }) as unknown as VercelRequest;

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetchMock);
  process.env.MCP_EVENT_SECRET = 'test-secret';
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.MCP_EVENT_SECRET;
});

describe('funnel: connect attempt on 401', () => {
  it('reports mcp.connect_attempt with client, UA family and a hashed id — no IP, no token', async () => {
    const res = mockRes();
    await mcpHandler(unauthReq({ authorization: 'Bearer junk-token' }), res as unknown as VercelResponse);

    expect(res.statusCode).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/mcp\/event$/);
    expect((init.headers as Record<string, string>)['x-mcp-event-secret']).toBe('test-secret');
    const body = JSON.parse(String(init.body));
    expect(body).toEqual({
      type: 'mcp.connect_attempt',
      client: 'claude-ai',
      ua: 'claude-user',
      hasBearer: true,
      anonId: anonId('203.0.113.7', 'Claude-User/1.0', 'test-secret'),
    });
    expect(String(init.body)).not.toContain('203.0.113.7');
    expect(String(init.body)).not.toContain('junk-token');
  });

  it('still answers 401 when the telemetry call throws', async () => {
    fetchMock.mockRejectedValue(new Error('app down'));
    const res = mockRes();
    await mcpHandler(unauthReq(), res as unknown as VercelResponse);
    expect(res.statusCode).toBe(401);
  });

  it('only the initialize handshake counts: other unauthenticated calls send nothing', async () => {
    const res = mockRes();
    const req = { ...unauthReq(), body: { jsonrpc: '2.0', method: 'tools/list', id: 2 } } as unknown as VercelRequest;
    await mcpHandler(req, res as unknown as VercelResponse);
    expect(res.statusCode).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends nothing without MCP_EVENT_SECRET', async () => {
    delete process.env.MCP_EVENT_SECRET;
    const res = mockRes();
    await mcpHandler(unauthReq(), res as unknown as VercelResponse);
    expect(res.statusCode).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('funnel helpers', () => {
  it('anonId is stable within a day, differs across days and secrets', () => {
    const a = anonId('1.2.3.4', 'ua', 's', '2026-12-17');
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(anonId('1.2.3.4', 'ua', 's', '2026-12-17')).toBe(a);
    expect(anonId('1.2.3.4', 'ua', 's', '2026-12-18')).not.toBe(a);
    expect(anonId('1.2.3.4', 'ua', 'other', '2026-12-17')).not.toBe(a);
  });

  it('parses batches, client names, UA families and the trusted IP', () => {
    expect(rpcMethods([{ method: 'initialize' }, { method: 'tools/list' }])).toEqual(['initialize', 'tools/list']);
    expect(clientName([{ method: 'tools/list' }, init])).toBe('claude-ai');
    expect(clientName({ method: 'tools/list' })).toBeNull();
    expect(uaFamily('Mozilla/5.0 (Windows)')).toBe('mozilla');
    expect(uaFamily(undefined)).toBe('none');
    expect(clientIp({ 'x-forwarded-for': 'spoofed, 10.0.0.1' })).toBe('10.0.0.1');
  });
});
