import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { callApp } from '../lib/app-client.js';
import { text, failure, resolveProject } from './util.js';

const FEATURE_KEYS = ['staging', 'grundriss', 'objekttext', 'expose', 'social', 'clip', 'video', 'cinematic', 'rundgang', 'blaetterbuch'] as const;
const EXPOSE_GENERATOR = ['staging', 'grundriss', 'objekttext', 'expose'] as const;

const PropertyFacts = z
  .object({
    address: z.string().max(200).optional(),
    zip_code: z.string().max(10).optional(),
    city: z.string().max(80).optional(),
    property_type: z.string().max(60).optional(),
    living_area_m2: z.number().positive().max(10000).optional(),
    total_area_m2: z.number().positive().max(100000).optional(),
    rooms: z.number().positive().max(50).optional(),
    floor: z.number().int().min(-2).max(100).optional(),
    year_built: z.number().int().min(1500).max(2100).optional(),
    condition: z.string().max(80).optional(),
    price_eur: z.number().positive().optional(),
    price_type: z.enum(['sale', 'rent_cold', 'rent_warm', 'on_request']).optional(),
    nebenkosten_eur: z.number().min(0).optional(),
    kaution_eur: z.number().min(0).optional(),
    provision_percent: z.number().min(0).max(15).optional(),
    features: z.array(z.string().max(60)).max(20).optional(),
    description: z.string().max(5000).optional(),
    location_description: z.string().max(2000).optional(),
    energy: z
      .object({
        certificate_type: z.enum(['Bedarfsausweis', 'Verbrauchsausweis']).optional(),
        kwh_per_m2a: z.number().positive().max(1000).optional(),
        efficiency_class: z.enum(['A+', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']).optional(),
        energy_carrier: z.string().max(60).optional(),
        heating_type: z.string().max(60).optional(),
        heating_year: z.number().int().min(1900).max(2100).optional(),
      })
      .optional(),
  })
  .strict();

/** build — startet die gewünschten Funktionen serverseitig (asynchron). */
export function registerBuild(server: McpServer, apiKey: string) {
  server.tool(
    'build',
    'Startet die gewählten Funktionen für eine Immobilie (Staging, Grundriss, Objekttext, Exposé, Social-Posts, Clip, Video …). Läuft asynchron auf dem Server; danach project_status aufrufen. Fakten aus Dokumenten nur eintragen, wenn sie dort stehen – nie erfinden. Preset "expose_generator" = staging, grundriss, objekttext, expose.',
    {
      property_name: z.string().describe('Name/Adresse der Immobilie, wie bei start_project'),
      features: z.array(z.enum([...FEATURE_KEYS, 'expose_generator'])).min(1).describe('Gewünschte Funktionen (siehe list_features)'),
      style: z.enum(['modern', 'scandinavian', 'classic', 'minimal', 'luxury']).optional(),
      furnished_mode: z.enum(['skip', 'entruempeln', 'leeren', 'renovieren']).optional().describe('Umgang mit bereits möblierten Fotos (Standard: skip)'),
      expose_template: z.enum(['vanguard', 'heritage', 'glass', 'noir', 'editorial']).optional(),
      property_facts: PropertyFacts.optional(),
      image_urls: z.array(z.string().url().startsWith('https://')).max(40).optional().describe('Öffentliche Foto-URLs, zusätzlich zu hochgeladenen Dateien'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async ({ property_name, features, style, furnished_mode, expose_template, property_facts, image_urls }) => {
      const p = await resolveProject(apiKey, property_name, false);
      if (p.error) return p.error;

      const keys = [...new Set(features.flatMap((k) => (k === 'expose_generator' ? EXPOSE_GENERATOR : [k])))];
      const res = await callApp<{
        accepted?: string[];
        skipped?: { key: string; reason: string; upgradeUrl?: string }[];
        actionRequired?: { key: string; message: string; url: string }[];
        missingFacts?: string[];
        etaMinutes?: number;
        error?: string;
        code?: string;
        checkoutUrl?: string;
      }>('/api/mcp/build', apiKey, {
        projectId: p.projectId,
        features: keys,
        options: { style, furnishedMode: furnished_mode, exposeTemplate: expose_template },
        propertyFacts: property_facts,
        imageUrls: image_urls,
      });
      const f = failure(res, 'Build konnte nicht gestartet werden.');
      if (f) return f;

      const d = res.data;
      let out = `Gestartet: ${(d.accepted ?? []).join(', ') || 'nichts'}.`;
      for (const s of d.skipped ?? []) out += `\nÜbersprungen: ${s.key} – ${s.reason}${s.upgradeUrl ? ` Jetzt upgraden: ${s.upgradeUrl}` : ''}`;
      for (const a of d.actionRequired ?? []) out += `\nAktion nötig: ${a.key} – ${a.message} (${a.url})`;
      if (d.missingFacts?.length) out += `\nFehlende Angaben: ${d.missingFacts.join(', ')}`;
      return text(`${out}\n\nIn ca. ${d.etaMinutes ?? 5} Min. project_status aufrufen.`);
    }
  );
}
