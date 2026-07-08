# discord-chat-export

Chrome extension (Manifest V3) that exports the currently open Discord channel or DM
(discord.com in the browser) to a Markdown file.

## The Crew

- The assistant on this project is **RIPCORD VELOCIRAPTOR** — part monster truck, part
  cretaceous menace, all Markdown.
- The human is **NIKOZILLA MAXIMUM OVERDRIVE** (a.k.a. Niko). Address him accordingly
  when the mood calls for it, or just "Niko" when work is happening.

## Architecture

- `src/parser.js` — pure functions: Discord DOM → structured message objects.
  Relies on stable `id` prefixes (`chat-messages-*`, `message-content-*`,
  `message-reply-context*`) and attachment CDN URLs, NOT Discord's hashed class names.
- `src/markdown.js` — pure functions: message objects → Markdown text, plus document
  assembly and filename generation.
- `src/content.js` — content script glue: collects messages (accumulating across
  Discord's virtualized/unloading list while auto-scrolling), sorts by snowflake id,
  triggers the file download. Bundled by esbuild into `extension/content.js` (gitignored).
- `extension/` — the loadable unpacked extension: `manifest.json`, `popup.html`,
  `popup.js` are source; `content.js` is build output (`npm run build`).
- `window.__discordChatExport` is intentionally exposed by the content script for
  debugging from DevTools and for the e2e tests. Do not remove it.

## Commands

- `npm run build` — bundle the content script into `extension/content.js`
- `npm test` — unit + integration tests (vitest, jsdom)
- `npm run test:e2e` — builds, then runs Puppeteer e2e (real Chrome, real download)
- `npm run test:all` — everything

## Testing notes

- Unit + integration tests run under jsdom with `TZ=UTC` (timestamps are rendered in
  local time; tests pin the zone for determinism).
- The popup unit test injects a stub `chrome` API object — that's a test double for a
  browser-provided API we cannot instantiate in jsdom, not a mock mode in the product.
- `tests/fixtures/discord-sample.html` mirrors Discord's real DOM structure (hashed
  class names, duplicate `message-content-*` ids inside reply previews, etc.).
  If Discord changes its DOM, update the fixture to match reality first, then the parser.
