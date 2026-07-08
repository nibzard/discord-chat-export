// ABOUTME: Pure rendering functions that turn parsed Discord messages into Markdown:
// ABOUTME: content DOM conversion, message blocks, document assembly, filenames.

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

function walk(node) {
  let out = '';
  for (const child of node.childNodes) out += convertNode(child);
  return out;
}

function convertNode(node) {
  if (node.nodeType === TEXT_NODE) return node.nodeValue;
  if (node.nodeType !== ELEMENT_NODE) return '';
  const tag = node.tagName.toLowerCase();
  const cls = node.getAttribute('class') ?? '';

  if (tag === 'br') return '\n';
  if (tag === 'strong' || tag === 'b') return `**${walk(node)}**`;
  if (tag === 'em' || tag === 'i') return `*${walk(node)}*`;
  if (tag === 'u') return `__${walk(node)}__`;
  if (tag === 's' || tag === 'del' || tag === 'strike') return `~~${walk(node)}~~`;
  if (tag === 'pre') {
    const code = node.querySelector('code');
    const lang = (code?.getAttribute('class') ?? '').match(/language-([\w+#-]+)/)?.[1] ?? '';
    const text = (code ?? node).textContent.replace(/\n$/, '');
    return `\n\`\`\`${lang}\n${text}\n\`\`\`\n`;
  }
  if (tag === 'code') return `\`${node.textContent}\``;
  if (tag === 'blockquote') {
    const quoted = walk(node).trim().split('\n').map((line) => `> ${line}`).join('\n');
    return `${quoted}\n`;
  }
  if (tag === 'a') {
    const href = node.getAttribute('href') ?? '';
    const text = node.textContent.trim();
    if (!text || text === href) return href;
    return `[${text}](${href})`;
  }
  if (tag === 'img') return node.getAttribute('alt') ?? '';
  if (cls.includes('spoiler')) return `||${node.textContent}||`;
  if (tag === 'ul') {
    return '\n' + [...node.children].map((li) => `- ${walk(li).trim()}`).join('\n') + '\n';
  }
  if (tag === 'ol') {
    return '\n' + [...node.children].map((li, i) => `${i + 1}. ${walk(li).trim()}`).join('\n') + '\n';
  }
  const heading = /^h([1-6])$/.exec(tag);
  if (heading) return `\n${'#'.repeat(Number(heading[1]))} ${walk(node).trim()}\n`;
  return walk(node);
}

export function contentToMarkdown(root) {
  return walk(root).replace(/\n{3,}/g, '\n\n').trim();
}

export function formatTimestamp(value) {
  if (!value) return 'unknown time';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return 'unknown time';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function renderMessage(msg) {
  const ts = formatTimestamp(msg.timestamp);
  if (msg.system) return `*${ts} — ${msg.system}*`;

  const lines = [`**${msg.author}** — ${ts}`];
  if (msg.reply) lines.push(`> ↩ **${msg.reply.author}**: ${msg.reply.snippet}`);
  const body = msg.contentEl ? contentToMarkdown(msg.contentEl) : '';
  if (body) lines.push(body);
  for (const att of msg.attachments ?? []) {
    lines.push(att.isImage ? `![${att.name}](${att.url})` : `[${att.name}](${att.url})`);
  }
  return lines.join('\n');
}

export function buildDocument({ channel, exportedAt, blocks }) {
  const header = `# ${channel}\n\nExported: ${formatTimestamp(exportedAt)} · ${blocks.length} messages\n\n---\n\n`;
  return header + blocks.join('\n\n') + '\n';
}

export function makeFilename(channel, date) {
  const slug =
    channel.replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '') || 'chat';
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  return `discord-${slug}-${stamp}.md`;
}
