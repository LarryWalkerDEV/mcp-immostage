import { callApp } from '../lib/app-client.js';

export const text = (t: string, isError = false) => ({
  content: [{ type: 'text' as const, text: t }],
  ...(isError ? { isError: true } : {}),
});

type AppRes = { ok: boolean; data: { error?: string; code?: string; checkoutUrl?: string } };

/** UPGRADE_REQUIRED -> Text mit Zahlungslink (kein Fehler); sonst App-Fehler als isError; ok -> null. */
export function failure(res: AppRes, fallback: string) {
  if (res.data.code === 'UPGRADE_REQUIRED') {
    return text(`${res.data.error}\n\nJetzt upgraden: ${res.data.checkoutUrl || 'https://immostage.ai/preise'}`);
  }
  return res.ok ? null : text(res.data.error || fallback, true);
}

/** Legt das Projekt für property_name an bzw. findet es wieder. */
export async function resolveProject(apiKey: string, name: string, create = true) {
  const proj = await callApp<{ projectId?: string; error?: string; code?: string }>('/api/mcp/project', apiKey, create ? { name } : { name, create: false });
  if (proj.ok && proj.data.projectId) return { projectId: proj.data.projectId };
  // Inserat cap (403 UPGRADE_REQUIRED): keep the checkout link instead of a bare error.
  if (proj.data.code === 'UPGRADE_REQUIRED') return { error: failure(proj, '')! };
  const notFound = proj.data.code === 'PROJECT_NOT_FOUND' ? 'Projekt nicht gefunden. Bitte zuerst start_project aufrufen.' : null;
  return { error: text(proj.data.error || notFound || 'Immobilie nicht gefunden.', true) };
}
