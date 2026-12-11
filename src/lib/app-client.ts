export const APP_URL = process.env.APP_URL || 'https://app.immostage.ai';

/**
 * Server-to-server call into the ImmoStage app's /api/mcp/* endpoints,
 * forwarding the user's MCP key as a Bearer token. The app enforces billing.
 */
export async function callApp<T = any>(
  path: string,
  key: string,
  body: unknown
): Promise<{ ok: boolean; status: number; data: T }> {
  try {
    const res = await fetch(`${APP_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(55000),
    });
    const data = (await res.json().catch(() => ({}))) as T;
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      return { ok: false, status: 504, data: { error: 'Zeitüberschreitung – bitte erneut versuchen.' } as T };
    }
    throw e;
  }
}
