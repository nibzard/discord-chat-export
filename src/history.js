// Load rendered history without treating a slow response as the start of a chat.
const POLL_MS = 700;
const RETRY_MS = 5000;
const STALL_MS = 120000;

function findScroller(doc) {
  let el = doc.querySelector('ol[data-list-id="chat-messages"]');
  while (el) {
    // Short conversations may not overflow yet.
    if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    el = el.parentElement;
  }
  return null;
}

function reachedStart(doc) {
  const list = doc.querySelector('ol[data-list-id="chat-messages"]');
  if (!list) return false;
  // Only inspect introductory UI, never user-written messages or reply previews.
  return [...(list.parentElement ?? list).querySelectorAll('h1, h2, h3, p, div')].some((el) =>
    !el.closest('li[id^="chat-messages-"]') &&
    !el.querySelector('li[id^="chat-messages-"]') &&
    /^(?:This is the beginning of (?:your direct message history|the .+ channel)|Welcome to #)/i.test(el.textContent.trim())
  );
}

export async function loadFullHistory({ doc = document, collect, assertChannel, signal }) {
  const sleep = (ms) => new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
  });
  let lastProgress = Date.now();
  let oldestId = null;
  let previousScroller = null;
  let lowestTop = Infinity;
  let retries = 0;
  let nextRetry = Date.now() + RETRY_MS;
  let retryDelay = RETRY_MS;
  let recovery = null;
  let channelError;
  const capture = () => {
    assertChannel();
    collect();
  };
  // Capture newly rendered pages before virtualization removes them again.
  const observer = new MutationObserver(() => {
    try { capture(); } catch (err) { channelError = err; }
  });
  observer.observe(doc.body, { childList: true, subtree: true, characterData: true });
  try {
    while (true) {
      signal?.throwIfAborted();
      if (channelError) throw channelError;
      capture();
      if (reachedStart(doc)) return;
      const first = doc.querySelector('li[id^="chat-messages-"]')?.id;
      const id = first?.split('-').pop();
      // Discord can temporarily unmount the entire list during a history request.
      // Keep its scroll container as long as it is still attached to the document.
      const scroller = findScroller(doc) ??
        (previousScroller?.isConnected ? previousScroller : null);
      const older = id && /^\d+$/.test(id) &&
        (oldestId === null || BigInt(id) < BigInt(oldestId));
      // Track the furthest upward position for this oldest message, rather than
      // any upward movement. Retry/scroll-anchor oscillations are not progress.
      if (older) {
        oldestId = id;
        lowestTop = Infinity;
        retries = 0;
      }
      const movedUp = first && scroller && !recovery && scroller.scrollTop < lowestTop;
      if (movedUp) lowestTop = scroller.scrollTop;
      if (older || movedUp) {
        lastProgress = Date.now();
        retryDelay = RETRY_MS;
        nextRetry = Date.now() + retryDelay;
      }
      previousScroller = scroller;
      if (Date.now() - lastProgress >= STALL_MS) {
        throw new Error('History loading stalled for two minutes before the conversation start could be confirmed. Use Export loaded messages to save the partial history before refreshing Discord, then retry when messages are visible.');
      }
      if (recovery) {
        // Return to the same position, not the top: a blank list may occur midway
        // through a viewport traversal, and jumping to zero could skip messages.
        if (recovery.scroller.isConnected) recovery.scroller.scrollTop = recovery.top;
        recovery = null;
        nextRetry = Date.now() + retryDelay;
      } else if (scroller && retries < 3 && Date.now() >= nextRetry) {
        // A one-pixel nudge can stay inside Discord's load threshold. Backtrack a
        // viewport, allow a render, then re-enter the older-history boundary.
        retries += 1;
        recovery = { scroller, top: scroller.scrollTop };
        scroller.scrollTop += Math.max(200, scroller.clientHeight);
        retryDelay = Math.min(retryDelay * 2, 30000);
      } else if (scroller && first && scroller.scrollTop > 0) {
        // Pause upward traversal while the list is blank; give each overlapping
        // viewport time to render before collecting and moving on.
        scroller.scrollTop = Math.max(0, scroller.scrollTop - Math.max(1, scroller.clientHeight * 0.5));
      }
      await sleep(POLL_MS);
    }
  } finally {
    observer.disconnect();
  }
}
