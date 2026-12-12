import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { callApp } from '../lib/app-client.js';
import { text, failure, resolveProject } from './util.js';

type Feat = { status: string; url?: string; urls?: string[]; progress?: { completed: number; total: number }; error?: string; reason?: string; items?: { name?: string; url?: string }[] };

const STATUS_DE: Record<string, string> = {
  not_requested: 'nicht angefordert',
  queued: 'in Warteschlange',
  processing: 'wird erstellt',
  completed: 'fertig',
  failed: 'fehlgeschlagen',
  skipped: 'übersprungen',
  action_required: 'Aktion nötig',
};

/** project_status — Stand aller gestarteten Funktionen einer Immobilie. */
export function registerProjectStatus(server: McpServer, apiKey: string) {
  server.tool(
    'project_status',
    'Zeigt den Fortschritt aller mit build gestarteten Funktionen einer Immobilie, mit Links zu fertigen Ergebnissen. Wiederholt aufrufen, bis alles fertig ist.',
    { property_name: z.string().describe('Name/Adresse der Immobilie, wie bei start_project') },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async ({ property_name }) => {
      const p = await resolveProject(apiKey, property_name, false);
      if (p.error) return p.error;
      const res = await callApp<{ done?: boolean; features?: Record<string, Feat>; build?: { notes?: string[] } | null; error?: string }>(
        '/api/mcp/project-status',
        apiKey,
        { projectId: p.projectId }
      );
      const f = failure(res, 'Status konnte nicht geladen werden.');
      if (f) return f;

      const lines = Object.entries(res.data.features ?? {})
        .filter(([, v]) => v.status !== 'not_requested')
        .map(([k, v]) => {
          const prog = v.progress ? ` ${v.progress.completed}/${v.progress.total}` : '';
          const link = v.url ?? v.urls?.join(', ');
          const why = v.error ?? (v.status === 'skipped' ? v.reason : undefined);
          const items = (v.items ?? []).filter((i) => i.url).map((i) => `\n  - ${i.name ?? 'Raum'}: ${i.url}`).join('');
          return `- ${k}: ${STATUS_DE[v.status] ?? v.status}${prog}${link ? ` – ${link}` : ''}${why ? ` (${why})` : ''}${items}`;
        });
      let out = lines.join('\n') || 'Noch nichts gestartet. Rufen Sie build auf.';
      const notes = res.data.build?.notes ?? [];
      if (notes.length) out += `\n\nHinweise:\n${notes.map((n) => '- ' + n).join('\n')}`;
      out += res.data.done ? '\n\nAlles fertig. Jetzt get_download_link aufrufen.' : '\n\nNoch in Arbeit – in einer Minute erneut project_status aufrufen.';
      return text(out);
    }
  );
}
