import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { callApp } from '../lib/app-client.js';
import { text, failure, resolveProject } from './util.js';

/** start_project — legt die Immobilie an (oder importiert sie aus einem Portal) und liefert Upload-Wege für Fotos. */
export function registerStartProject(server: McpServer, apiKey: string) {
  server.tool(
    'start_project',
    'Startet eine Immobilie: legt das Projekt an (oder importiert ein Inserat per portal_url) und liefert Upload-Wege für Fotos und Grundrisse. Zuerst aufrufen; danach list_features und build.',
    {
      property_name: z.string().min(2).describe('Name/Adresse der Immobilie, z. B. "Hubertstraße 10, Berlin"'),
      portal_url: z.string().url().optional().describe('Link zu einem Inserat (ImmoScout24 o. ä.) zum Import'),
      files: z
        .array(
          z.object({
            name: z.string(),
            content_type: z.enum(['image/jpeg', 'image/png', 'image/webp']),
            size_bytes: z.number().int().positive().max(26214400),
          })
        )
        .max(40)
        .optional()
        .describe('Dateien, die hochgeladen werden sollen (nur Metadaten)'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async ({ property_name, portal_url, files }) => {
      let name = property_name;
      let projectId: string | undefined;
      let intro = '';
      if (portal_url) {
        const imp = await callApp<{ projectId?: string; name?: string; roomCount?: number; error?: string; code?: string; checkoutUrl?: string }>(
          '/api/mcp/import',
          apiKey,
          { url: portal_url }
        );
        const f = failure(imp, 'Inserat konnte nicht importiert werden.');
        if (f) return f;
        projectId = imp.data.projectId;
        name = imp.data.name || property_name;
        intro = `Inserat importiert (${imp.data.roomCount ?? 0} Räume).\n`;
      } else {
        const p = await resolveProject(apiKey, property_name);
        if (p.error) return p.error;
        projectId = p.projectId;
      }
      let out = `${intro}Verwenden Sie ab jetzt property_name="${name}".`;

      if (files?.length) {
        const up = await callApp<{
          uploads?: { name: string; signedUrl: string }[];
          uploadPageUrl?: string;
          error?: string;
        }>('/api/mcp/upload-url', apiKey, {
          projectId,
          files: files.map((f) => ({ name: f.name, type: f.content_type, size: f.size_bytes })),
        });
        if (!up.ok) return text(up.data.error || 'Upload-Links konnten nicht erstellt werden.', true);
        if (up.data.uploadPageUrl) {
          out += `\n\nClaude.ai: Geben Sie dem Nutzer diese Upload-Seite (24 Stunden gültig), er zieht die Fotos hinein: ${up.data.uploadPageUrl}`;
        }
        const types = new Map(files.map((f) => [f.name, f.content_type]));
        // Dateinamen kommen vom Nutzer: POSIX-sicher in einfache Anführungszeichen setzen.
        const sq = (s: string) => "'" + s.replace(/'/g, "'\\''") + "'";
        const lines = (up.data.uploads ?? []).map(
          (u) => `curl -sS -X PUT -H ${sq('Content-Type: ' + (types.get(u.name) ?? 'image/jpeg'))} --data-binary @${sq(u.name)} ${sq(u.signedUrl)}`
        );
        if (lines.length) out += `\n\nClaude Code: führen Sie pro Datei aus:\n${lines.join('\n')}`;
      }
      return text(out + '\n\nDanach list_features zeigen und build aufrufen.');
    }
  );
}
