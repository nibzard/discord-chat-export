// ABOUTME: Unit tests for the popup script — wiring buttons to tab messaging and
// ABOUTME: rendering status text, using an injected stand-in for the chrome API.
import { describe, it, expect, beforeEach } from 'vitest';
import { init } from '../../extension/popup.js';

function popupDom() {
  document.body.innerHTML = `
    <button id="export-loaded">Export loaded messages</button>
    <button id="export-full">Load full history &amp; export</button>
    <p id="status"></p>
  `;
  return document;
}

function stubChrome({ tab, response, error } = {}) {
  const calls = { sent: [] };
  const api = {
    tabs: {
      query: async () => (tab === undefined ? [] : [tab]),
      sendMessage: async (tabId, msg) => {
        calls.sent.push({ tabId, msg });
        if (error) throw error;
        return response;
      },
    },
  };
  return { api, calls };
}

const discordTab = { id: 7, url: 'https://discord.com/channels/111/222' };

async function settle() {
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
}

describe('popup init', () => {
  let doc;
  beforeEach(() => {
    doc = popupDom();
  });

  it('sends an export message for the active discord tab and shows the result', async () => {
    const { api, calls } = stubChrome({
      tab: discordTab,
      response: { ok: true, count: 42, filename: 'discord-general-20260708-1500.md' },
    });
    init({ chrome: api, doc });
    doc.getElementById('export-loaded').click();
    await settle();
    expect(calls.sent).toEqual([{ tabId: 7, msg: { type: 'discord-chat-export', full: false } }]);
    expect(doc.getElementById('status').textContent).toBe(
      'Saved 42 messages as discord-general-20260708-1500.md'
    );
  });

  it('sends full=true for the full-history button', async () => {
    const { api, calls } = stubChrome({ tab: discordTab, response: { ok: true, count: 1, filename: 'f.md' } });
    init({ chrome: api, doc });
    doc.getElementById('export-full').click();
    await settle();
    expect(calls.sent[0].msg).toEqual({ type: 'discord-chat-export', full: true });
  });

  it('does not let the cancelled load overwrite the newer save status', async () => {
    const pending = [];
    const api = { tabs: {
      query: async () => [discordTab],
      sendMessage: () => new Promise((resolve) => pending.push(resolve)),
    } };
    init({ chrome: api, doc });
    doc.getElementById('export-full').click();
    await settle();
    doc.getElementById('export-loaded').click();
    await settle();
    pending[1]({ ok: true, count: 2, filename: 'saved.md' });
    await settle();
    pending[0]({ ok: false, error: 'History loading stopped' });
    await settle();
    expect(doc.getElementById('status').textContent).toBe('Saved 2 messages as saved.md');
  });

  it('refuses to run on non-discord tabs', async () => {
    const { api, calls } = stubChrome({ tab: { id: 1, url: 'https://example.com/' } });
    init({ chrome: api, doc });
    doc.getElementById('export-loaded').click();
    await settle();
    expect(calls.sent).toEqual([]);
    expect(doc.getElementById('status').textContent).toBe('Open a Discord channel tab first.');
  });

  it('surfaces content-script errors', async () => {
    const { api } = stubChrome({ tab: discordTab, response: { ok: false, error: 'no messages found' } });
    init({ chrome: api, doc });
    doc.getElementById('export-loaded').click();
    await settle();
    expect(doc.getElementById('status').textContent).toBe('Export failed: no messages found');
  });

  it('surfaces messaging exceptions', async () => {
    const { api } = stubChrome({ tab: discordTab, error: new Error('Could not establish connection') });
    init({ chrome: api, doc });
    doc.getElementById('export-loaded').click();
    await settle();
    expect(doc.getElementById('status').textContent).toBe(
      'Export failed: Could not establish connection'
    );
  });
});
