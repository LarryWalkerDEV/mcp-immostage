import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { callApp } from '../lib/app-client.js';
import { text, failure } from './util.js';

type Feature = {
  id: string;
  key: string | null;
  title: string;
  group: string;
  availability: 'build' | 'automatic' | 'action_required' | 'manual';
  allowed: boolean;
  reason?: string;
  upgradeUrl?: string;
  note?: string;
};

/** list_features — Menü der Funktionen, wie es der Tarif des Nutzers erlaubt. */
export function registerListFeatures(server: McpServer, apiKey: string) {
  server.tool(
    'list_features',
    'Zeigt alle Funktionen von ImmoStage, die für den Tarif des Nutzers verfügbar sind (Staging, Grundriss, Exposé, Video usw.) mit Hinweisen und Regeln. Vor build aufrufen und dem Nutzer die Auswahl zeigen.',
    {},
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async () => {
      const res = await callApp<{
        planType?: string;
        features?: Feature[];
        rules?: string[];
        limits?: { imagesPerInserat: number; grundrissPerInserat: number; videosPerInserat: number };
        error?: string;
      }>('/api/mcp/features', apiKey, {});
      const f = failure(res, 'Funktionen konnten nicht geladen werden.');
      if (f) return f;

      const groups = new Map<string, string[]>();
      for (const x of res.data.features ?? []) {
        const mark = x.availability === 'manual' || x.availability === 'action_required' ? 'Hinweis' : x.allowed ? '✓' : 'Upgrade';
        const extra = [x.key ? `key: ${x.key}` : null, x.note, !x.allowed ? x.reason : null, !x.allowed ? x.upgradeUrl : null]
          .filter(Boolean)
          .join(' – ');
        groups.set(x.group, [...(groups.get(x.group) ?? []), `[${mark}] ${x.title}${extra ? ` (${extra})` : ''}`]);
      }
      let out = `Tarif: ${res.data.planType ?? 'unbekannt'}`;
      for (const [g, lines] of groups) out += `\n\n${g}\n${lines.map((l) => '- ' + l).join('\n')}`;
      const rules: Record<string, string> = {
        video_xor_cinematic: 'Immobilien-Video und Cinematic-Video schließen sich pro Inserat aus.',
        clip_before_video: 'Der Vorher-Nachher-Clip wird vor dem Video erstellt.',
      };
      const r = (res.data.rules ?? []).map((k) => rules[k] ?? k);
      if (r.length) out += `\n\nRegeln:\n${r.map((x) => '- ' + x).join('\n')}`;
      const l = res.data.limits;
      if (l) out += `\n\nLimits pro Inserat: ${l.imagesPerInserat} Bilder, ${l.grundrissPerInserat} Grundriss, ${l.videosPerInserat} Video.`;
      return text(out);
    }
  );
}
