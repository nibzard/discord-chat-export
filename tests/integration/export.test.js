// ABOUTME: Integration tests — the realistic Discord DOM fixture flows through
// ABOUTME: parser + markdown into one exact expected document; manifest is validated.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseMessages, getChannelName } from '../../src/parser.js';
import { renderMessage, buildDocument } from '../../src/markdown.js';

const root = process.cwd();
const fixtureHtml = readFileSync(join(root, 'tests/fixtures/discord-sample.html'), 'utf8');

const EXPECTED = `# general

Exported: 2026-07-08 15:00 · 7 messages

---

**Alice** — 2026-07-08 14:32
Hey **team**, check [this](https://example.com) out

**Alice** — 2026-07-08 14:32
second line same author with *italics* and \`inline code\`

**Bob** — 2026-07-08 14:35
> ↩ **Alice**: Hey team, check this out
try this:
\`\`\`js
const x = 1;
console.log(x);
\`\`\`

**Carol** — 2026-07-08 14:37
look at this
![screenshot.png](https://cdn.discordapp.com/attachments/111/222/screenshot.png)

*2026-07-08 14:40 — Dave joined the server.*

**Alice** — 2026-07-08 14:41
@Bob nice 🔥 ||secret||

**Alice** — 2026-07-08 14:42
> quoted wisdom
> line two
after quote
`;

describe('full export pipeline', () => {
  it('converts the fixture channel into the exact expected Markdown document', () => {
    const doc = new DOMParser().parseFromString(fixtureHtml, 'text/html');
    const messages = parseMessages(doc);
    const blocks = messages.map((m) => renderMessage(m));
    const md = buildDocument({
      channel: getChannelName(doc),
      exportedAt: new Date('2026-07-08T15:00:00Z'),
      blocks,
    });
    expect(md).toBe(EXPECTED);
  });
});

describe('extension manifest', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'extension/manifest.json'), 'utf8'));

  it('is manifest v3 with a discord-only content script', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.content_scripts).toHaveLength(1);
    const cs = manifest.content_scripts[0];
    expect(cs.matches).toEqual(['https://discord.com/*', 'https://*.discord.com/*']);
    expect(cs.js).toEqual(['content.js']);
  });

  it('declares a popup that exists on disk', () => {
    expect(manifest.action.default_popup).toBe('popup.html');
    expect(existsSync(join(root, 'extension/popup.html'))).toBe(true);
    expect(existsSync(join(root, 'extension/popup.js'))).toBe(true);
  });

  it('requests no host permissions beyond the content script matches', () => {
    expect(manifest.host_permissions ?? []).toEqual([]);
    expect(manifest.permissions ?? []).toEqual(['activeTab']);
  });
});
