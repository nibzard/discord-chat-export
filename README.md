# Discord Chat Export

Chrome extension (Manifest V3) that saves the currently open Discord channel or DM —
discord.com in the browser — as a Markdown file.

## What it exports

- Authors and timestamps (grouped messages inherit them, like Discord shows)
- Text formatting: bold, italics, underline, strikethrough, inline code, code blocks
  (with language), blockquotes, lists, headers, spoilers (`||…||`)
- Links, @mentions, emoji (as their alt text, e.g. 🔥 or `:custom:`)
- Reply context (`> ↩ **Author**: snippet`)
- Attachments as Markdown image/file links to the Discord CDN
- System messages ("X joined the server.") as italic lines

## Install

```sh
npm install
npm run build
```

Then in Chrome:

1. Open `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** and select the `extension/` folder

## Use

1. Open discord.com and navigate to the channel or DM you want
2. Click the extension icon
3. Pick one:
   - **Export loaded messages** — stops any active history load and saves all messages
     collected in this tab for the current conversation
   - **Load full history & export** — auto-scrolls to the top of the channel first,
     collecting messages as it goes (Discord unloads off-screen messages, so this can
     take a while on big channels; keep the tab focused and open)
4. A `discord-<channel>-<timestamp>.md` file lands in your Downloads

You can also drive it from DevTools on a Discord tab:
`window.__discordChatExport.exportChat({ full: true })`.

## Development

- `npm test` — unit + integration tests (vitest + jsdom)
- `npm run test:e2e` — builds, then exercises the real bundle in real Chrome via
  Puppeteer, including verifying the downloaded file's contents
- `npm run test:all` — everything

The parser targets Discord's stable DOM anchors (`chat-messages-*` /
`message-content-*` id prefixes, `time[datetime]`, CDN attachment URLs) rather than
its hashed CSS class names, so it should survive most Discord frontend deploys. If
Discord changes structure, fix `tests/fixtures/discord-sample.html` to match the new
DOM first, then adjust `src/parser.js` until tests pass.

## Limitations

- Exports what the client can see; attachment/CDN links may expire (Discord signs them)
- Embeds (link previews, bot embeds) are not yet rendered into the export
- Full-history loading has no fixed scroll limit. It retries slow pages for up to two minutes
  without progress, with at most three spaced viewport retries per older page.
  Retry scrolls do not reset the stall timeout. If the conversation start cannot be confirmed, it reports an error;
  retry to continue, or use **Export loaded messages** to save the accumulated partial history.
- Start detection currently recognizes Discord’s English channel/DM introduction text.
  Other languages or changed Discord markup may require a partial export.
