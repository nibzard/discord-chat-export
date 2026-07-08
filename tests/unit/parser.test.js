// ABOUTME: Unit tests for parser.js — extracting structured messages from Discord's
// ABOUTME: chat DOM: authors, timestamps, grouping, replies, attachments, system messages.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseMessages, getChannelName } from '../../src/parser.js';

const fixtureHtml = readFileSync(join(process.cwd(), 'tests/fixtures/discord-sample.html'), 'utf8');

function fixtureDoc() {
  return new DOMParser().parseFromString(fixtureHtml, 'text/html');
}

describe('parseMessages', () => {
  it('finds all messages in order', () => {
    const msgs = parseMessages(fixtureDoc());
    expect(msgs.map((m) => m.id)).toEqual(['1001', '1002', '1003', '1004', '1005', '1006', '1007']);
  });

  it('extracts author and timestamp from a full message header', () => {
    const [first] = parseMessages(fixtureDoc());
    expect(first.author).toBe('Alice');
    expect(first.timestamp).toBe('2026-07-08T14:32:00.000Z');
    expect(first.system).toBeNull();
    expect(first.contentEl).not.toBeNull();
  });

  it('inherits author and timestamp for grouped messages without a header', () => {
    const msgs = parseMessages(fixtureDoc());
    const grouped = msgs[1];
    expect(grouped.author).toBe('Alice');
    expect(grouped.timestamp).toBe('2026-07-08T14:32:00.000Z');
  });

  it('uses the hover timestamp on grouped messages when present', () => {
    const msgs = parseMessages(fixtureDoc());
    const grouped = msgs.find((m) => m.id === '1007');
    expect(grouped.author).toBe('Alice');
    expect(grouped.timestamp).toBe('2026-07-08T14:42:00.000Z');
  });

  it('extracts reply context without confusing it with the message content', () => {
    const msgs = parseMessages(fixtureDoc());
    const bob = msgs.find((m) => m.id === '1003');
    expect(bob.author).toBe('Bob');
    expect(bob.reply).toEqual({ author: 'Alice', snippet: 'Hey team, check this out' });
    expect(bob.contentEl.id).toBe('message-content-1003');
    expect(bob.timestamp).toBe('2026-07-08T14:35:00.000Z');
  });

  it('extracts attachments from CDN links outside the content', () => {
    const msgs = parseMessages(fixtureDoc());
    const carol = msgs.find((m) => m.id === '1004');
    expect(carol.attachments).toEqual([
      {
        url: 'https://cdn.discordapp.com/attachments/111/222/screenshot.png',
        name: 'screenshot.png',
        isImage: true,
      },
    ]);
  });

  it('does not treat regular links in the content as attachments', () => {
    const [first] = parseMessages(fixtureDoc());
    expect(first.attachments).toEqual([]);
  });

  it('parses system messages as text with their own timestamp', () => {
    const msgs = parseMessages(fixtureDoc());
    const sys = msgs.find((m) => m.id === '1005');
    expect(sys.system).toBe('Dave joined the server.');
    expect(sys.timestamp).toBe('2026-07-08T14:40:00.000Z');
  });

  it('does not let system messages break author grouping', () => {
    const msgs = parseMessages(fixtureDoc());
    const after = msgs.find((m) => m.id === '1006');
    expect(after.author).toBe('Alice');
  });
});

describe('getChannelName', () => {
  it('reads the channel header h1', () => {
    expect(getChannelName(fixtureDoc())).toBe('general');
  });

  it('falls back to the document title', () => {
    const doc = new DOMParser().parseFromString(
      '<html><head><title>@alice | Discord</title></head><body></body></html>',
      'text/html'
    );
    expect(getChannelName(doc)).toBe('@alice');
  });

  it('falls back to a default when nothing is available', () => {
    const doc = new DOMParser().parseFromString('<html><body></body></html>', 'text/html');
    expect(getChannelName(doc)).toBe('discord-chat');
  });
});
