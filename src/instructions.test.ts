import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { INSTRUCTIONS } from './instructions.js';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

describe('INSTRUCTIONS als einzige Quelle', () => {
  it('steht wörtlich in SKILL.md und index.html', () => {
    expect(read('../public/SKILL.md')).toContain(INSTRUCTIONS);
    expect(read('../public/index.html')).toContain(INSTRUCTIONS);
  });

  it('nennt keine Zulieferer und keine Preise', () => {
    expect(INSTRUCTIONS).not.toMatch(/\b(kie|fal|openrouter|atlas)\b/i);
    expect(INSTRUCTIONS).not.toMatch(/[€$]/);
  });

  it('nennt nur Werkzeuge, die registriert sind', () => {
    const tools = read('./server.ts') + read('./tools/index.ts');
    for (const name of ['start_project', 'list_features', 'build', 'project_status', 'get_download_link', 'stage_room', 'check_staging']) {
      expect(INSTRUCTIONS).toContain(name);
    }
    expect(tools).toContain('registerStartProject');
  });
});
