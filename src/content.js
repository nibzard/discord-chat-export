// ABOUTME: Content script for discord.com — accumulates messages from the virtualized
// ABOUTME: chat list (optionally auto-scrolling through history) and downloads Markdown.
import { parseMessages, getChannelName } from './parser.js';
import { renderMessage, buildDocument, makeFilename } from './markdown.js';
import { loadFullHistory } from './history.js';

let activeExport = null;

// Discord unloads off-screen messages from the DOM, so rendered blocks are
// accumulated here (keyed by message snowflake id) as they become visible.
const store = new Map();
let storeChannelKey = null;

function ensureStoreChannel() {
  const key = location.pathname;
  if (key !== storeChannelKey) {
    store.clear();
    storeChannelKey = key;
  }
}

function collect() {
  ensureStoreChannel();
  for (const msg of parseMessages(document)) {
    store.set(msg.id, renderMessage(msg));
  }
  return store.size;
}

function compareSnowflakes(a, b) {
  try {
    const ai = BigInt(a);
    const bi = BigInt(b);
    return ai < bi ? -1 : ai > bi ? 1 : 0;
  } catch {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}

function download(filename, text) {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function performExport({ full = false } = {}, signal) {
  const channelKey = location.pathname;
  const assertChannel = () => {
    if (location.pathname !== channelKey) {
      throw new Error('The channel changed while loading history. Open the original conversation and try again.');
    }
  };
  if (full) {
    await loadFullHistory({ collect, assertChannel, signal });
  } else {
    collect();
  }
  if (store.size === 0) {
    return { ok: false, error: 'No messages found — open a channel or DM with visible messages.' };
  }
  const blocks = [...store.entries()]
    .sort((a, b) => compareSnowflakes(a[0], b[0]))
    .map(([, block]) => block);
  const now = new Date();
  const channel = getChannelName(document);
  const filename = makeFilename(channel, now);
  const md = buildDocument({ channel, exportedAt: now, blocks });
  download(filename, md);
  return { ok: true, count: blocks.length, filename };
}

function exportChat(options = {}) {
  if (activeExport) {
    if (options.full || !activeExport.full) return activeExport.promise;
    // Save is also the escape hatch from a stalled full-history load. Wait for
    // its observer/scroll loop to stop before downloading, and coalesce clicks.
    const job = activeExport;
    if (!job.savePromise) {
      job.controller.abort(new Error('History loading stopped to export collected messages.'));
      job.savePromise = job.promise.then(() => exportChat(options));
    }
    return job.savePromise;
  }
  const job = { controller: new AbortController(), full: !!options.full };
  activeExport = job;
  job.promise = performExport(options, job.controller.signal)
    .catch((err) => ({ ok: false, error: err.message ?? String(err) }))
    .finally(() => { if (activeExport === job) activeExport = null; });
  return job.promise;
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== 'discord-chat-export') return undefined;
    exportChat(message).then(sendResponse, (err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  });
}

// Exposed for DevTools debugging and the e2e tests (see CLAUDE.md).
window.__discordChatExport = { exportChat, collect, store };
