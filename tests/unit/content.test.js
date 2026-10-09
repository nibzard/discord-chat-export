import { afterEach, beforeEach, expect, it, vi } from 'vitest';

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  document.body.innerHTML = `<div style="overflow-y:auto"><ol data-list-id="chat-messages">
    <li id="chat-messages-1-2"><div id="message-content-2">Collected message</div></li>
  </ol></div>`;
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  await import('../../src/content.js');
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('stops active full loading and exports accumulated history exactly once', async () => {
  const api = window.__discordChatExport;
  const full = api.exportChat({ full: true });
  expect(api.exportChat({ full: true })).toBe(full);
  // Virtualization has removed the already collected message.
  document.querySelector('ol').innerHTML = '';
  const save = api.exportChat({ full: false });
  expect(api.exportChat({ full: false })).toBe(save);
  expect(await full).toMatchObject({ ok: false });
  expect(await save).toMatchObject({ ok: true, count: 1 });
  expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1);
  // The previous job must release its lock.
  expect(await api.exportChat({ full: false })).toMatchObject({ ok: true, count: 1 });
});
