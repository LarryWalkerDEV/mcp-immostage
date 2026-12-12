import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../server.js';

const KEY = 'mcp_live_test';
type Call = { url: string; body: any };
let calls: Call[];
let routes: Record<string, { status?: number; body: unknown }>;

function mockFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: any) => {
      const path = new URL(url).pathname;
      calls.push({ url: path, body: JSON.parse(init.body) });
      const r = routes[path] ?? { body: {} };
      return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
    })
  );
}

async function client() {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(KEY).connect(b);
  const c = new Client({ name: 't', version: '1' });
  await c.connect(a);
  return c;
}
const call = async (name: string, args: Record<string, unknown>) => {
  const r: any = await (await client()).callTool({ name, arguments: args });
  return { text: r.content[0].text as string, isError: !!r.isError };
};

beforeEach(() => {
  calls = [];
  routes = { '/api/mcp/project': { body: { projectId: 'p1' } } };
  mockFetch();
});
afterEach(() => vi.unstubAllGlobals());

describe('server', () => {
  it('listTools: new tools + legacy ones (8 until generate_marketing is removed)', async () => {
    const { tools } = await (await client()).listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ['build', 'check_staging', 'generate_marketing', 'get_download_link', 'list_features', 'project_status', 'stage_room', 'start_project'].sort()
    );
  });
});

describe('start_project', () => {
  it('uses /project without portal_url and renders one curl line per file', async () => {
    routes['/api/mcp/upload-url'] = {
      body: {
        uploads: [
          { name: 'a.jpg', signedUrl: 'https://s/a' },
          { name: 'b.png', signedUrl: 'https://s/b' },
        ],
        uploadPageUrl: 'https://app/hochladen/tok',
      },
    };
    const r = await call('start_project', {
      property_name: 'Hubertstraße 10',
      files: [
        { name: 'a.jpg', content_type: 'image/jpeg', size_bytes: 10 },
        { name: 'b.png', content_type: 'image/png', size_bytes: 10 },
      ],
    });
    expect(calls.map((c) => c.url)).toEqual(['/api/mcp/project', '/api/mcp/upload-url']);
    expect(calls[1].body.files[0]).toEqual({ name: 'a.jpg', type: 'image/jpeg', size: 10 });
    expect(r.text.match(/^curl /gm)).toHaveLength(2);
    expect(r.text).toContain('https://app/hochladen/tok');
    expect(r.text).toContain('list_features');
  });

  it('uses /import with portal_url and returns the import title', async () => {
    routes['/api/mcp/import'] = { body: { projectId: 'p9', name: 'Schöne 3-Zimmer', roomCount: 4 } };
    const r = await call('start_project', { property_name: 'Test', portal_url: 'https://www.immobilienscout24.de/expose/1' });
    expect(calls.map((c) => c.url)).toEqual(['/api/mcp/import']);
    expect(r.text).toContain('property_name="Schöne 3-Zimmer"');
  });

  it('import 403 UPGRADE_REQUIRED renders checkout link without isError', async () => {
    routes['/api/mcp/import'] = { status: 403, body: { error: 'Limit erreicht', code: 'UPGRADE_REQUIRED', checkoutUrl: 'https://pay/x' } };
    const r = await call('start_project', { property_name: 'Test', portal_url: 'https://www.immobilienscout24.de/expose/1' });
    expect(r.isError).toBe(false);
    expect(r.text).toContain('https://pay/x');
  });
});

describe('list_features', () => {
  it('groups features with marks and rules', async () => {
    routes['/api/mcp/features'] = {
      body: {
        planType: 'trial',
        features: [
          { id: 'f-staging', key: 'staging', title: 'Virtuelles Home Staging', group: 'Bilder', availability: 'build', allowed: true },
          { id: 'f-video', key: 'video', title: 'Immobilien-Video Pro', group: 'Video', availability: 'build', allowed: false, upgradeUrl: 'https://up' },
        ],
        rules: ['video_xor_cinematic'],
        limits: { imagesPerInserat: 10, grundrissPerInserat: 1, videosPerInserat: 1 },
      },
    };
    const r = await call('list_features', {});
    expect(r.text).toContain('[✓] Virtuelles Home Staging');
    expect(r.text).toContain('[Upgrade] Immobilien-Video Pro');
    expect(r.text).toContain('schließen sich pro Inserat aus');
  });
});

describe('build', () => {
  it('expands expose_generator and sends mapped options', async () => {
    routes['/api/mcp/build'] = { status: 202, body: { accepted: ['staging'], skipped: [{ key: 'video', reason: 'Pro', upgradeUrl: 'https://up' }], missingFacts: ['Wohnfläche'], etaMinutes: 6 } };
    const r = await call('build', { property_name: 'X Y', features: ['expose_generator', 'staging', 'video'], furnished_mode: 'leeren', style: 'modern' });
    const body = calls[1].body;
    expect(body.features).toEqual(['staging', 'grundriss', 'objekttext', 'expose', 'video']);
    expect(body.options.furnishedMode).toBe('leeren');
    expect(body.projectId).toBe('p1');
    expect(r.text).toContain('https://up');
    expect(r.text).toContain('Wohnfläche');
    expect(r.text).toContain('In ca. 6 Min. project_status');
  });

  it('UPGRADE_REQUIRED renders the checkout link, no isError', async () => {
    routes['/api/mcp/build'] = { status: 403, body: { error: 'Upgrade nötig', code: 'UPGRADE_REQUIRED', checkoutUrl: 'https://pay/y' } };
    const r = await call('build', { property_name: 'X Y', features: ['staging'] });
    expect(r.isError).toBe(false);
    expect(r.text).toContain('https://pay/y');
  });

  it('plain app error -> isError', async () => {
    routes['/api/mcp/build'] = { status: 400, body: { error: 'Video oder Cinematic, nicht beides', code: 'VIDEO_EXCLUSIVE' } };
    const r = await call('build', { property_name: 'X Y', features: ['video', 'cinematic'] });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('nicht beides');
  });
});

describe('project_status', () => {
  it('one line per requested feature and hints get_download_link when done', async () => {
    routes['/api/mcp/project-status'] = {
      body: {
        done: true,
        features: {
          staging: { status: 'completed', progress: { completed: 2, total: 2 } },
          expose: { status: 'completed', url: 'https://pdf' },
          video: { status: 'not_requested' },
        },
      },
    };
    const r = await call('project_status', { property_name: 'X Y' });
    expect(r.text).toContain('- staging: fertig 2/2');
    expect(r.text).toContain('- expose: fertig – https://pdf');
    expect(r.text).not.toContain('video');
    expect(r.text).toContain('get_download_link');
  });
});

describe('stage_room', () => {
  it('passes mode through', async () => {
    routes['/api/mcp/stage'] = { body: { jobId: 'j1' } };
    await call('stage_room', { property_name: 'X Y', image_url: 'https://i/x.jpg', style: 'modern', room_type: 'kitchen', mode: 'renovieren' });
    expect(calls[1].body.mode).toBe('renovieren');
  });
});

describe('app-client timeout', () => {
  it('abort -> 504 German text', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }); }));
    const r = await call('list_features', {});
    expect(r.isError).toBe(true);
    expect(r.text).toContain('Zeitüberschreitung');
  });
});
