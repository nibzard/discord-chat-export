// ABOUTME: Unit tests for markdown.js — Discord content DOM to Markdown conversion,
// ABOUTME: message block rendering, document assembly, timestamps, and filenames.
import { describe, it, expect } from 'vitest';
import {
  contentToMarkdown,
  renderMessage,
  buildDocument,
  formatTimestamp,
  makeFilename,
} from '../../src/markdown.js';

function content(html) {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div;
}

describe('contentToMarkdown', () => {
  it('passes plain text through', () => {
    expect(contentToMarkdown(content('hello world'))).toBe('hello world');
  });

  it('converts bold, italics, underline, strikethrough', () => {
    expect(contentToMarkdown(content('<strong>b</strong> <em>i</em> <u>u</u> <s>s</s>'))).toBe(
      '**b** *i* __u__ ~~s~~'
    );
  });

  it('converts inline code', () => {
    expect(contentToMarkdown(content('run <code>npm test</code> now'))).toBe('run `npm test` now');
  });

  it('converts code blocks with language', () => {
    const html = 'try:<pre><code class="hljs language-js">const x = 1;\nconsole.log(x);</code></pre>';
    expect(contentToMarkdown(content(html))).toBe(
      'try:\n```js\nconst x = 1;\nconsole.log(x);\n```'
    );
  });

  it('converts code blocks without language', () => {
    expect(contentToMarkdown(content('<pre><code>plain</code></pre>'))).toBe('```\nplain\n```');
  });

  it('converts links, collapsing bare URLs', () => {
    expect(contentToMarkdown(content('<a href="https://x.com">here</a>'))).toBe('[here](https://x.com)');
    expect(contentToMarkdown(content('<a href="https://x.com">https://x.com</a>'))).toBe('https://x.com');
  });

  it('converts <br> to newline', () => {
    expect(contentToMarkdown(content('one<br>two'))).toBe('one\ntwo');
  });

  it('converts blockquotes with per-line prefixes', () => {
    expect(contentToMarkdown(content('<blockquote>a<br>b</blockquote>after'))).toBe('> a\n> b\nafter');
  });

  it('uses emoji alt text', () => {
    expect(contentToMarkdown(content('hot <img class="emoji" alt="🔥" src="/fire.svg">'))).toBe('hot 🔥');
    expect(contentToMarkdown(content('<img class="emoji" alt=":custom:" src="/c.png">'))).toBe(':custom:');
  });

  it('keeps mention text', () => {
    expect(contentToMarkdown(content('<span class="mention interactive">@Bob</span> hi'))).toBe('@Bob hi');
  });

  it('wraps spoilers in ||', () => {
    expect(
      contentToMarkdown(content('<span class="spoilerText_abc"><span>secret</span></span>'))
    ).toBe('||secret||');
  });

  it('converts unordered and ordered lists', () => {
    expect(contentToMarkdown(content('<ul><li>a</li><li>b</li></ul>'))).toBe('- a\n- b');
    expect(contentToMarkdown(content('<ol><li>a</li><li>b</li></ol>'))).toBe('1. a\n2. b');
  });

  it('converts headers', () => {
    expect(contentToMarkdown(content('<h1>Big</h1>rest'))).toBe('# Big\nrest');
  });
});

describe('formatTimestamp', () => {
  it('formats ISO strings as local YYYY-MM-DD HH:MM (TZ pinned to UTC in tests)', () => {
    expect(formatTimestamp('2026-07-08T14:32:00.000Z')).toBe('2026-07-08 14:32');
  });

  it('accepts Date objects', () => {
    expect(formatTimestamp(new Date('2026-01-02T03:04:00Z'))).toBe('2026-01-02 03:04');
  });

  it('handles missing timestamps', () => {
    expect(formatTimestamp(null)).toBe('unknown time');
  });
});

describe('renderMessage', () => {
  const base = {
    id: '1',
    author: 'Alice',
    timestamp: '2026-07-08T14:32:00.000Z',
    contentEl: null,
    attachments: [],
    reply: null,
    system: null,
  };

  it('renders a simple message', () => {
    const msg = { ...base, contentEl: content('hello <strong>world</strong>') };
    expect(renderMessage(msg)).toBe('**Alice** — 2026-07-08 14:32\nhello **world**');
  });

  it('renders reply context before the body', () => {
    const msg = {
      ...base,
      contentEl: content('agreed'),
      reply: { author: 'Bob', snippet: 'original text' },
    };
    expect(renderMessage(msg)).toBe(
      '**Alice** — 2026-07-08 14:32\n> ↩ **Bob**: original text\nagreed'
    );
  });

  it('renders image attachments as images and files as links', () => {
    const msg = {
      ...base,
      contentEl: content('see'),
      attachments: [
        { url: 'https://cdn.discordapp.com/attachments/1/2/pic.png', name: 'pic.png', isImage: true },
        { url: 'https://cdn.discordapp.com/attachments/1/2/notes.pdf', name: 'notes.pdf', isImage: false },
      ],
    };
    expect(renderMessage(msg)).toBe(
      '**Alice** — 2026-07-08 14:32\nsee\n![pic.png](https://cdn.discordapp.com/attachments/1/2/pic.png)\n[notes.pdf](https://cdn.discordapp.com/attachments/1/2/notes.pdf)'
    );
  });

  it('renders attachment-only messages without an empty body line', () => {
    const msg = {
      ...base,
      attachments: [{ url: 'https://cdn.discordapp.com/attachments/1/2/pic.png', name: 'pic.png', isImage: true }],
    };
    expect(renderMessage(msg)).toBe(
      '**Alice** — 2026-07-08 14:32\n![pic.png](https://cdn.discordapp.com/attachments/1/2/pic.png)'
    );
  });

  it('renders system messages as a single italic line', () => {
    const msg = { ...base, author: null, system: 'Dave joined the server.' };
    expect(renderMessage(msg)).toBe('*2026-07-08 14:32 — Dave joined the server.*');
  });
});

describe('buildDocument', () => {
  it('assembles header, count, and blocks', () => {
    const doc = buildDocument({
      channel: 'general',
      exportedAt: new Date('2026-07-08T15:00:00Z'),
      blocks: ['**A** — t\none', '**B** — t\ntwo'],
    });
    expect(doc).toBe(
      '# general\n\nExported: 2026-07-08 15:00 · 2 messages\n\n---\n\n**A** — t\none\n\n**B** — t\ntwo\n'
    );
  });
});

describe('makeFilename', () => {
  it('builds a sanitized, timestamped filename', () => {
    expect(makeFilename('general', new Date('2026-07-08T15:00:00Z'))).toBe(
      'discord-general-20260708-1500.md'
    );
  });

  it('sanitizes weird channel names', () => {
    expect(makeFilename('kaos & mayhem!!', new Date('2026-07-08T15:00:00Z'))).toBe(
      'discord-kaos-mayhem-20260708-1500.md'
    );
  });
});
