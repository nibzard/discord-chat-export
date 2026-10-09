// ABOUTME: Popup logic — asks the content script in the active Discord tab to run
// ABOUTME: an export and shows the outcome. init() takes injected deps for testing.
const DISCORD_URL_RE = /^https:\/\/([\w-]+\.)?discord\.com\//;

export function init({ chrome: chromeApi, doc }) {
  const status = doc.getElementById('status');
  const setStatus = (text) => {
    status.textContent = text;
  };

  let requestId = 0;
  async function run(full) {
    const currentRequest = ++requestId;
    setStatus(full ? 'Scrolling through history… keep the tab open.' : 'Exporting…');
    try {
      const [tab] = await chromeApi.tabs.query({ active: true, currentWindow: true });
      if (!tab?.url || !DISCORD_URL_RE.test(tab.url)) {
        setStatus('Open a Discord channel tab first.');
        return;
      }
      const res = await chromeApi.tabs.sendMessage(tab.id, { type: 'discord-chat-export', full });
      if (currentRequest !== requestId) return;
      if (res?.ok) {
        setStatus(`Saved ${res.count} messages as ${res.filename}`);
      } else {
        setStatus(`Export failed: ${res?.error ?? 'no response from the page'}`);
      }
    } catch (err) {
      if (currentRequest !== requestId) return;
      setStatus(`Export failed: ${err.message}`);
    }
  }

  doc.getElementById('export-loaded').addEventListener('click', () => run(false));
  doc.getElementById('export-full').addEventListener('click', () => run(true));
}

if (typeof chrome !== 'undefined' && chrome.tabs) {
  init({ chrome, doc: document });
}
