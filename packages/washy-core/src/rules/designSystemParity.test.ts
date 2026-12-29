import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../..');
const designMdPath = path.join(repoRoot, 'DESIGN.md');
const tokensPath = path.join(repoRoot, 'packages/washy-ui/src/shared/theme/tokens.ts');
const uiRoot = path.join(repoRoot, 'packages/washy-ui/src/components/ui');

function collectTsxFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectTsxFiles(full, acc);
    else if (entry.isFile() && entry.name.endsWith('.tsx')) acc.push(full);
  }
  return acc;
}

describe('Design System Parity Guard (DESIGN.md v1.1.0 ↔ tokens.ts ↔ Atomic UI)', () => {
  it('mantiene paridad 100% de colores hex entre DESIGN.md y tokens.ts', () => {
    const designMd = fs.readFileSync(designMdPath, 'utf8');
    const tokensSrc = fs.readFileSync(tokensPath, 'utf8').toUpperCase();

    const frontmatterMatch = designMd.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const frontmatter = frontmatterMatch?.[1] ?? '';
    expect(frontmatter.length).toBeGreaterThan(0);
    const hexes = [
      ...new Set((frontmatter.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((h) => h.toUpperCase())),
    ];

    expect(hexes.length).toBeGreaterThanOrEqual(20);
    const missing = hexes.filter((hex) => !tokensSrc.includes(hex));
    expect(missing).toEqual([]);
  });

  it('garantiza @layer, @status y cero hex raw en src/components/ui/', () => {
    const files = collectTsxFiles(uiRoot);
    expect(files.length).toBeGreaterThanOrEqual(10);

    const missingTags: string[] = [];
    const rawHexLeaks: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(uiRoot, file).replace(/\\/g, '/');

      const hasLayer = /@layer\s+(Atom|Molecule|Organism|Template)/.test(content);
      const hasStatus = /@status\s+(stable|experimental|deprecated)/.test(content);
      if (!hasLayer || !hasStatus) missingTags.push(rel);

      const hexHits = content.match(/#[0-9A-Fa-f]{6}\b/g) ?? [];
      if (hexHits.length > 0) rawHexLeaks.push(`${rel}: ${hexHits.join(', ')}`);
    }

    expect(missingTags).toEqual([]);
    expect(rawHexLeaks).toEqual([]);
  });

  it('garantiza cero hex raw, cero alert() y cero jerga ISO 24495-1 en app/ y src/features/', () => {
    const appFiles = [
      ...collectTsxFiles(path.join(repoRoot, 'packages/washy-ui/app')),
      ...collectTsxFiles(path.join(repoRoot, 'packages/washy-ui/src/features')),
    ];
    expect(appFiles.length).toBeGreaterThanOrEqual(6);

    const forbiddenPhrases = [
      'TANDA #',
      'Definición de Hecho (DoD)',
      'Default Seguro',
      'Nagging',
      'SOFT (',
      'MEDIUM (',
      'HARD (',
    ];

    const hexLeaks: string[] = [];
    const alertLeaks: string[] = [];
    const jargonLeaks: string[] = [];

    for (const file of appFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(repoRoot, file).replace(/\\/g, '/');

      const hexHits = content.match(/#[0-9A-Fa-f]{6}\b/g) ?? [];
      if (hexHits.length > 0) hexLeaks.push(`${rel}: ${hexHits.join(', ')}`);

      if (/\balert\s*\(/.test(content)) alertLeaks.push(rel);

      for (const phrase of forbiddenPhrases) {
        const pattern =
          phrase === 'Nagging' ? /\bNagging\b/ : new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        if (pattern.test(content)) jargonLeaks.push(`${rel}: "${phrase}"`);
      }
    }

    expect(hexLeaks).toEqual([]);
    expect(alertLeaks).toEqual([]);
    expect(jargonLeaks).toEqual([]);
  });
});
