// Turning a note into a page, cut into blocks that know where they came from in the text.

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const CALLOUTS = { tip: 'jade', hint: 'jade', success: 'jade', check: 'jade', done: 'jade', warning: 'amber', caution: 'amber', attention: 'amber', question: 'amber', help: 'amber', faq: 'amber', danger: 'coral', error: 'coral', bug: 'coral', failure: 'coral', fail: 'coral', missing: 'coral' };
const PICTURE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;

const md = new marked.Marked({ gfm: true, breaks: true });
md.use({
  extensions: [
    { name: 'wiki', level: 'inline', start: s => s.match(/!?\[\[/)?.index,
      tokenizer(s) { const m = /^(!?)\[\[([^\]|#\n]*)(#[^\]|\n]*)?(?:\|([^\]\n]*))?\]\]/.exec(s); if (m && (m[2] || m[3])) return { type: 'wiki', raw: m[0], embed: !!m[1], to: m[2].replace(/\\$/, '').trim(), at: (m[3] || '').slice(1), as: m[4] }; },
      renderer: t => t.embed && PICTURE.test(t.to) ? `<img data-picture="${esc(t.to)}" alt="${esc(t.to)}"${/^\d+$/.test(t.as || '') ? ` width="${t.as}"` : ''}>`
        : `<a class="wiki" href="#" data-to="${esc(t.to)}" data-at="${esc(t.at)}">${esc(t.as || (t.to && t.at ? `${t.to} > ${t.at}` : t.to || t.at))}</a>` },
    { name: 'tag', level: 'inline', start: s => { const m = /(^|\s)#[\p{L}\p{N}_/-]/u.exec(s); return m ? m.index + m[1].length : undefined; },
      tokenizer(s) { const m = /^#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/u.exec(s); if (m) return { type: 'tag', raw: m[0] }; },
      renderer: t => `<a class="tagword" href="#" data-tag="${esc(t.raw)}">${esc(t.raw)}</a>` },
    { name: 'lit', level: 'inline', start: s => s.indexOf('=='), tokenizer(s) { const m = /^==(?=\S)([^\n]*?\S)==/.exec(s); if (m) return { type: 'lit', raw: m[0], tokens: this.lexer.inlineTokens(m[1]) }; },
      renderer(t) { return `<mark>${this.parser.parseInline(t.tokens)}</mark>`; } },
    { name: 'aside', level: 'inline', start: s => s.indexOf('%%'), tokenizer(s) { const m = /^%%[^]*?%%/.exec(s); if (m) return { type: 'aside', raw: m[0] }; }, renderer: () => '' },
  ],
  renderer: {
    checkbox: ({ checked }) => `<input type="checkbox" class="task"${checked ? ' checked' : ''}> `,
    blockquote({ raw, tokens }) {
      const m = /^ {0,3}> ?\[!([\w-]+)\]([+-]?)[ \t]*(.*)/.exec(raw);
      if (!m) return `<blockquote>${this.parser.parse(tokens)}</blockquote>`;
      const kind = m[1].toLowerCase(), rest = raw.split('\n').slice(1).map(l => l.replace(/^ {0,3}> ?/, '')).join('\n');
      const title = m[3] ? md.parseInline(m[3]) : esc(kind[0].toUpperCase() + kind.slice(1)), body = rest.trim() ? `<div>${md.parse(rest)}</div>` : '';
      return m[2] ? `<details class="callout" data-tone="${CALLOUTS[kind] || 'plain'}"${m[2] === '+' ? ' open' : ''}><summary>${title}</summary>${body}</details>`
        : `<div class="callout" data-tone="${CALLOUTS[kind] || 'plain'}"><strong>${title}</strong>${body}</div>`;
    },
  },
});

const STYLES = new Set(['color', 'background', 'background-color', 'text-align', 'font-weight', 'font-style', 'text-decoration', 'width', 'height', 'max-width']);
DOMPurify.addHook('uponSanitizeAttribute', (node, data) => { // a note may colour its words, not cover the app
  if (data.attrName === 'style') data.attrValue = data.attrValue.split(';').filter(d => STYLES.has(d.split(':')[0].trim().toLowerCase()) && !/url|expression/i.test(d)).join(';');
  if (data.attrName === 'class' && !/^(wiki|tagword|task|callout|props|contains-task-list|language-\S+)$/.test(data.attrValue)) data.keepAttr = false;
});
DOMPurify.addHook('afterSanitizeAttributes', node => {
  if (node.tagName === 'A' && !node.dataset.to && !node.dataset.at && !node.dataset.tag) {
    if (/^(https?|mailto|obsidian):/i.test(node.getAttribute('href') || '')) { node.target = '_blank'; node.rel = 'noopener noreferrer'; }
    else { const h = node.getAttribute('href') || ''; if (/\.md(#|$)/i.test(h)) { let t = h; try { t = decodeURIComponent(h); } catch {} node.dataset.to = t.split('#')[0].replace(/^(\.\.?\/)+/, '').replace(/\.md$/i, ''); node.classList.add('wiki'); } node.setAttribute('href', '#'); }
  }
  if (node.tagName === 'IMG') {
    const src = node.getAttribute('src') || '';
    node.referrerPolicy = 'no-referrer'; node.loading = 'lazy';
    if (/^https?:/i.test(src)) { node.dataset.web = src; node.removeAttribute('src'); }
    else if (src && !/^data:image\//i.test(src)) { node.dataset.picture = src; node.removeAttribute('src'); }
  }
});
const cleanHtml = html => DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'iframe', 'video', 'audio', 'dialog'], FORBID_ATTR: ['id', 'name', 'srcset'] });

// Every block is cleaned. Together is much faster, but a block with its own HTML goes alone: it may leave a tag open.
function cleanBlocks(blocks, text) {
  const own = b => text.slice(b.start, b.end).includes('<'), many = blocks.filter(b => !own(b)), out = new Map();
  const box = document.createElement('template');
  box.innerHTML = cleanHtml(many.map(b => `<section>${b.html()}</section>`).join(''));
  const parts = [...box.content.children], fine = parts.length === many.length;
  if (fine) many.forEach((b, i) => out.set(b, [...parts[i].childNodes]));
  for (const b of fine ? blocks.filter(own) : blocks) { box.innerHTML = cleanHtml(b.html()); out.set(b, [...box.content.childNodes]); }
  return out;
}

// [{ start, end, kind, level, html }]. The text between two blocks is only empty lines.
function cut(text) {
  const out = [], add = (start, raw, kind, html, level) => {
    const lead = kind === 'props' ? 0 : raw.match(/^\n*/)[0].length, end = start + raw.replace(/\n+$/, '').length;
    if (end > start + lead) out.push({ start: start + lead, end, kind, level, html });
  };
  let at = 0;
  const front = /^---\n([^]*?\n)?---(?=\n|$)/.exec(text);
  if (front) {
    const rows = (front[1] || '').split('\n').filter(l => l.trim());
    add(0, front[0], 'props', () => `<dl class="props">${rows.map(l => { const m = /^([\w -]+):\s*(.*)$/.exec(l); return m ? `<dt>${esc(m[1])}</dt><dd>${esc(m[2])}</dd>` : `<dd>${esc(l.trim())}</dd>`; }).join('')}</dl>`);
    at = front[0].length;
  }
  const body = text.slice(at), tokens = md.lexer(body);
  if (tokens.map(t => t.raw).join('') !== body) { add(at, body, 'text', () => md.parse(body)); return out; } // never guess where a block begins
  for (const t of tokens) {
    if (t.type !== 'space') add(at, t.raw, t.type, () => { const one = [t]; one.links = tokens.links; return md.parser(one); }, t.depth);
    at += t.raw.length;
  }
  return out;
}

function tagsIn(text) {
  const tags = new Set();
  for (const m of text.replace(/```[^]*?```|`[^`\n]*`/g, '').matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu)) tags.add(m[1].toLowerCase());
  const front = /^---\n([^]*?)\n---/.exec(text)?.[1], line = front && /^tags:[ \t]*(.*(?:\n[ \t]*-.*)*)/m.exec(front)?.[1];
  if (line) for (const t of line.split(/[\s,[\]"']+/)) if (t.replace(/^[-#]+/, '')) tags.add(t.replace(/^[-#]+/, '').toLowerCase());
  return tags;
}

// Where in the source is the letter that was clicked? Walk both texts side by side.
function sourceSpot(raw, shown) {
  let at = 0, hit = 0;
  for (const c of shown) {
    if (/\s/.test(c)) continue;
    const next = raw.indexOf(c, at);
    if (next < 0) continue;
    if (next - at > 400) continue;
    at = hit = next + c.length;
  }
  return hit;
}
