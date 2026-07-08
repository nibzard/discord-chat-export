// ABOUTME: Pure parsing functions that turn Discord's chat DOM into structured
// ABOUTME: message objects (author, timestamp, content element, reply, attachments).

const ATTACHMENT_URL_RE = /(?:cdn\.discordapp\.com|media\.discordapp\.net)\/attachments\//;
const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|avif|bmp)$/i;

function isAttachmentUrl(href) {
  return typeof href === 'string' && ATTACHMENT_URL_RE.test(href);
}

function attachmentName(href) {
  const path = href.split(/[?#]/)[0];
  return decodeURIComponent(path.split('/').pop() || 'attachment');
}

function outsideReply(replyEl) {
  return (el) => !replyEl || !replyEl.contains(el);
}

function parseMessage(li, prev) {
  const id = li.id.split('-').pop();
  const replyEl = li.querySelector('[id^="message-reply-context"]');
  const notInReply = outsideReply(replyEl);

  const contentEl =
    [...li.querySelectorAll('[id^="message-content-"]')].find(notInReply) ?? null;
  const timeEl = [...li.querySelectorAll('time[datetime]')].find(notInReply);
  const timestamp = timeEl?.getAttribute('datetime') ?? prev?.timestamp ?? null;

  if (!contentEl) {
    // No content div means a system message (joins, pins, boosts, calls).
    const clone = li.cloneNode(true);
    for (const t of clone.querySelectorAll('time')) t.remove();
    const text = clone.textContent.replace(/\s+/g, ' ').trim();
    if (!text) return null;
    return { id, author: null, timestamp, contentEl: null, attachments: [], reply: null, system: text };
  }

  const usernameEl = [...li.querySelectorAll('[class*="username"]')].find(notInReply);
  const author = usernameEl?.textContent.trim() || prev?.author || 'Unknown';

  let reply = null;
  if (replyEl) {
    const replyAuthor = replyEl.querySelector('[class*="username"]')?.textContent.trim() || 'Unknown';
    const replyContent = replyEl.querySelector('[id^="message-content-"]');
    const snippet = (replyContent?.textContent ?? '').replace(/\s+/g, ' ').trim();
    reply = { author: replyAuthor, snippet };
  }

  const attachments = [...li.querySelectorAll('a[href]')]
    .filter((a) => isAttachmentUrl(a.getAttribute('href')))
    .filter((a) => notInReply(a) && !contentEl.contains(a))
    .map((a) => {
      const href = a.getAttribute('href');
      return { url: href, name: attachmentName(href), isImage: IMAGE_EXT_RE.test(href.split(/[?#]/)[0]) };
    });

  return { id, author, timestamp, contentEl, attachments, reply, system: null };
}

export function parseMessages(root) {
  const items = [...root.querySelectorAll('li[id^="chat-messages-"]')];
  const messages = [];
  let prev = null;
  for (const li of items) {
    const msg = parseMessage(li, prev);
    if (!msg) continue;
    messages.push(msg);
    if (!msg.system) prev = msg;
  }
  return messages;
}

export function getChannelName(doc) {
  const h1 =
    doc.querySelector('section[aria-label="Channel header"] h1') ??
    doc.querySelector('h1[class*="title"]');
  const fromHeader = h1?.textContent.trim();
  if (fromHeader) return fromHeader;
  const fromTitle = (doc.title || '').split('|')[0].trim();
  return fromTitle || 'discord-chat';
}
