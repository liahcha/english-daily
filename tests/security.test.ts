import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');

describe('Security & Architecture Guardrails (QA-SEC-01, QA-SEC-02)', () => {
  it('enforces strict owner-only Firestore rules and read-only public contents (QA-SEC-01)', () => {
    const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf-8');
    expect(rules).toContain("rules_version = '2'");
    expect(rules).toContain('match /contents/{contentId}');
    expect(rules).toContain('allow read: if request.auth != null;');
    expect(rules).toContain('allow write: if false;');
    expect(rules).toContain('match /users/{uid}');
    expect(rules).toContain('allow read, write: if request.auth != null && request.auth.uid == uid;');
  });

  it('never references GEMINI_API_KEY or direct generativelanguage URL in client bundles (QA-SEC-02)', () => {
    const clientDirs = [path.join(ROOT, 'apps/web/src')];
    const files: string[] = [];

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) files.push(full);
      }
    };
    clientDirs.forEach(walk);

    for (const file of files) {
      const src = fs.readFileSync(file, 'utf-8');
      expect(src, `Found forbidden key reference in ${file}`).not.toContain('GEMINI_API_KEY');
      expect(src, `Found direct Gemini endpoint in ${file}`).not.toContain(
        'generativelanguage.googleapis.com',
      );
    }
  });
});
