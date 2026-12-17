import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { callApp } from '../lib/app-client.js';
import { failure } from './util.js';

/**
 * stage_room — thin proxy to the ImmoStage app. All compute + billing happen
 * server-side; the tool returns a download URL. The validated Bearer key is
 * threaded in via createServer() (stateless per-request server).
 */
export function registerStageRoom(server: McpServer, apiKey: string) {
  server.tool(
    'stage_room',
    'Virtuelles Staging: verwandelt ein leeres Raumfoto in einen möblierten Raum. Benötigt den Namen der Immobilie (z. B. "Hubertstraße 10"), ein Bild (öffentliche URL oder Base64), Stil und Raumtyp. Gibt eine Download-URL zurück. Jedes Konto enthält 3 kostenlose Bilder.',
    {
      property_name: z.string().describe('Name/Adresse der Immobilie, z. B. "Hubertstraße 10, Berlin"'),
      image_url: z.string().url().optional().describe('Öffentliche URL des Raumfotos'),
      image_base64: z.string().optional().describe('Base64-Bilddaten, wenn der Nutzer ein Bild direkt einfügt'),
      style: z.enum(['modern', 'scandinavian', 'classic', 'minimal', 'luxury']).describe('Einrichtungsstil'),
      room_type: z
        .enum(['living_room', 'bedroom', 'kitchen', 'bathroom', 'office', 'other'])
        .describe('Raumtyp'),
      mode: z.enum(['einrichten', 'entruempeln', 'leeren', 'renovieren']).optional().describe('Standard: einrichten'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async ({ property_name, image_url, image_base64, style, room_type, mode }) => {
      // 1) ensure project (= property listing)
      const proj = await callApp<{ projectId?: string; error?: string; code?: string; checkoutUrl?: string }>(
        '/api/mcp/project',
        apiKey,
        { name: property_name }
      );
      if (!proj.ok || !proj.data.projectId) {
        // Inserat cap: keep the checkout link (failure() turns UPGRADE_REQUIRED into text + link).
        if (proj.data.code === 'UPGRADE_REQUIRED') return failure(proj, '')!;
        return {
          content: [{ type: 'text' as const, text: proj.data.error || 'Projekt konnte nicht angelegt werden.' }],
          isError: true,
        };
      }

      // 2) stage (async — returns a jobId; poll with check_staging)
      const stage = await callApp<{
        jobId?: string;
        status?: string;
        error?: string;
        code?: string;
        checkoutUrl?: string;
      }>('/api/mcp/stage', apiKey, {
        projectId: proj.data.projectId,
        imageUrl: image_url,
        imageBase64: image_base64,
        style,
        roomType: room_type,
        mode,
      });

      if (stage.data.code === 'UPGRADE_REQUIRED') {
        return {
          content: [
            {
              type: 'text' as const,
              text: `${stage.data.error}\n\nJetzt upgraden: ${stage.data.checkoutUrl || 'https://immostage.ai/preise'}`,
            },
          ],
        };
      }
      if (!stage.ok || !stage.data.jobId) {
        return {
          content: [{ type: 'text' as const, text: stage.data.error || 'Staging fehlgeschlagen.' }],
          isError: true,
        };
      }
      return {
        content: [
          {
            type: 'text' as const,
            text: `Staging gestartet (Auftrag ${stage.data.jobId}). Die Verarbeitung dauert i. d. R. 30–90 Sekunden. Rufe check_staging mit job_id="${stage.data.jobId}" auf, um die Download-URL zu erhalten.`,
          },
        ],
      };
    }
  );
}
