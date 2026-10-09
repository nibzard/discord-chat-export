// ABOUTME: End-to-end test — loads the built extension into real Chrome via Puppeteer,
// ABOUTME: runs the export on a served Discord-like page, and verifies the downloaded file.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer';

const root = new URL('../../', import.meta.url);
const extensionPath = new URL('extension/', root).pathname;
const fixtureHtml = readFileSync(new URL('tests/fixtures/discord-sample.html', root), 'utf8');

let browser;
let server;
let baseUrl;
let downloadDir;

beforeAll(async () => {
  downloadDir = mkdtempSync(join(tmpdir(), 'discord-export-e2e-'));
  server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fixtureHtml);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/`;
  browser = await puppeteer.launch({
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });
});

afterAll(async () => {
  // Some Chrome builds hang on shutdown even after all pages have closed.
  const shutdownTimer = setTimeout(() => browser?.process()?.kill('SIGKILL'), 10000);
  try {
    await browser?.close();
  } finally {
    clearTimeout(shutdownTimer);
  }
  server?.closeAllConnections();
  await new Promise((resolve) => server?.close(resolve));
  rmSync(downloadDir, { recursive: true, force: true });
});

describe('discord chat export in real Chrome', () => {
  it('exports the chat to a downloaded markdown file', async () => {
    const page = await browser.newPage();
    const session = await page.createCDPSession();
    await session.send('Browser.setDownloadBehavior', {
      behavior: 'allowAndName',
      downloadPath: downloadDir,
      eventsEnabled: true,
    });

    const downloadDone = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('download timed out')), 30000);
      session.on('Browser.downloadProgress', (e) => {
        if (e.state === 'completed') {
          clearTimeout(timer);
          resolve();
        } else if (e.state === 'canceled') {
          clearTimeout(timer);
          reject(new Error('download canceled'));
        }
      });
    });

    await page.goto(baseUrl);
    // The content script only auto-injects on discord.com; inject the same built
    // bundle here so the e2e run exercises the real artifact against a local page.
    await page.addScriptTag({ path: join(extensionPath, 'content.js') });

    const result = await page.evaluate(() => window.__discordChatExport.exportChat({ full: false }));
    expect(result.ok).toBe(true);
    expect(result.count).toBe(7);
    expect(result.filename).toMatch(/^discord-general-\d{8}-\d{4}\.md$/);

    await downloadDone;
    const files = readdirSync(downloadDir);
    expect(files).toHaveLength(1);
    const md = readFileSync(join(downloadDir, files[0]), 'utf8');

    expect(md).toContain('# general');
    expect(md).toContain('· 7 messages');
    expect(md).toContain('**Alice** — 2026-07-08 14:32\nHey **team**, check [this](https://example.com) out');
    expect(md).toContain('> ↩ **Alice**: Hey team, check this out');
    expect(md).toContain('```js\nconst x = 1;\nconsole.log(x);\n```');
    expect(md).toContain('![screenshot.png](https://cdn.discordapp.com/attachments/111/222/screenshot.png)');
    expect(md).toContain('*2026-07-08 14:40 — Dave joined the server.*');
    expect(md).toContain('@Bob nice 🔥 ||secret||');
    await page.close();
  });

  it('loads full history through a delayed older page in real Chrome', async () => {
    const page = await browser.newPage();
    const session = await page.createCDPSession();
    await session.send('Browser.setDownloadBehavior', { behavior: 'deny' });
    await page.goto(baseUrl);
    await page.evaluate(() => {
      const list = document.querySelector('ol[data-list-id="chat-messages"]');
      const scroller = document.createElement('div');
      scroller.style.cssText = 'height: 200px; overflow-y: auto';
      list.replaceWith(scroller);
      scroller.append(list);
      list.style.minHeight = '1500px';
      scroller.scrollTop = scroller.scrollHeight;
      let requested = false;
      scroller.addEventListener('scroll', () => {
        if (scroller.scrollTop > 0 || requested) return;
        requested = true;
        setTimeout(() => {
          list.insertAdjacentHTML('afterbegin', `<div>This is the beginning of your direct message history with Alice.</div>
            <li id="chat-messages-111-1"><span class="username">Alice</span>
            <time datetime="2026-01-01T00:00:00Z"></time><div id="message-content-1">First message</div></li>`);
        }, 3500);
      });
    });
    await page.addScriptTag({ path: join(extensionPath, 'content.js') });
    const result = await page.evaluate(() => window.__discordChatExport.exportChat({ full: true }));
    expect(result.ok).toBe(true);
    expect(result.count).toBe(8);
    await page.close();
  });

  it('recovers when Discord unmounts the list until a viewport retry', async () => {
    const page = await browser.newPage();
    const session = await page.createCDPSession();
    await session.send('Browser.setDownloadBehavior', { behavior: 'deny' });
    await page.goto(baseUrl);
    await page.evaluate(() => {
      document.body.innerHTML = `<div style="height:200px;overflow-y:auto"><ol data-list-id="chat-messages" style="min-height:1500px">
        <li id="chat-messages-1-2"><div id="message-content-2">Recent message</div></li></ol></div>`;
      const list = document.querySelector('ol');
      const scroller = list.parentElement;
      scroller.scrollTop = 300;
      let blank = false;
      scroller.addEventListener('scroll', () => {
        if (!blank && scroller.scrollTop === 0) {
          blank = true;
          list.remove();
          scroller.innerHTML = '<div style="height:1500px"></div>';
        } else if (blank && scroller.scrollTop >= 200) {
          scroller.replaceChildren(list);
          list.insertAdjacentHTML('afterbegin', `<div>This is the beginning of your direct message history with Alice.</div>
            <li id="chat-messages-1-1"><div id="message-content-1">First message</div></li>`);
          window.blankRecovered = true;
        }
      });
    });
    await page.addScriptTag({ path: join(extensionPath, 'content.js') });
    const result = await page.evaluate(() => window.__discordChatExport.exportChat({ full: true }));
    expect(result.ok).toBe(true);
    expect(result.count).toBe(2);
    expect(await page.evaluate(() => window.blankRecovered)).toBe(true);
    await page.close();
  });

  it('exposes the debug API and tolerates repeat exports without duplicating messages', async () => {
    const page = await browser.newPage();
    // This test only checks counts; deny its downloads so no undecided download
    // is left dangling to stall browser.close() in teardown.
    const session = await page.createCDPSession();
    await session.send('Browser.setDownloadBehavior', { behavior: 'deny' });
    await page.goto(baseUrl);
    await page.addScriptTag({ path: join(extensionPath, 'content.js') });
    const counts = await page.evaluate(async () => {
      const first = await window.__discordChatExport.exportChat({ full: false });
      const second = await window.__discordChatExport.exportChat({ full: false });
      return [first.count, second.count];
    });
    expect(counts).toEqual([7, 7]);
    await page.close();
  });
});
