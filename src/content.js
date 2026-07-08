// ABOUTME: Content script for discord.com — accumulates messages from the virtualized
// ABOUTME: chat list (optionally auto-scrolling through history) and downloads Markdown.
import { parseMessages, getChannelName } from './parser.js';
import { renderMessage, buildDocument, makeFilename } from './markdown.js';

const MAX_SCROLL_ITERATIONS = 500;
const SCROLL_SETTLE_MS = 700;
const STABLE_ROUNDS_TO_STOP = 3;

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

function findScroller() {
  let el = document.querySelector('ol[data-list-id="chat-messages"]');
  while (el && !(el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY))) {
    el = el.parentElement;
  }
  return el;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function loadFullHistory() {
  const scroller = findScroller();
  if (!scroller) {
    collect();
    return;
  }
  let lastSize = -1;
  let stableRounds = 0;
  for (let i = 0; i < MAX_SCROLL_ITERATIONS && stableRounds < STABLE_ROUNDS_TO_STOP; i++) {
    collect();
    scroller.scrollTop = 0;
    await sleep(SCROLL_SETTLE_MS);
    const size = collect();
    if (size === lastSize) {
      stableRounds += 1;
    } else {
      stableRounds = 0;
      lastSize = size;
    }
  }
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

async function exportChat({ full = false } = {}) {
  if (full) {
    await loadFullHistory();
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

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== 'discord-chat-export') return undefined;
    exportChat(message).then(sendResponse, (err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  });
}

// Exposed for DevTools debugging and the e2e tests (see CLAUDE.md).
window.__discordChatExport = { exportChat, collect, store };
