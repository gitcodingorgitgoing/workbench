// The bench: what you see, and what your hands do. It only touches files through the tool it is holding.

const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v);
  e.append(...kids.filter(k => k != null && k !== false));
  return e;
};
const art = id => { const t = document.createElement('template'); t.innerHTML = `<svg class="${id.startsWith('m-') ? 'mark' : 'art'}" aria-hidden="true"><use href="#${id}"/></svg>`; return t.content.firstChild; };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const pause = ms => new Promise(r => setTimeout(r, ms));

/* ---------- What the browser remembers: how the bench lies, never the notes themselves ---------- */

const memory = (() => {
  const inPage = new Map();
  const db = new Promise((ok, no) => { const r = indexedDB.open('workbench', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }).catch(() => null);
  const ask = async (mode, job) => { const d = await db; if (!d) return; return new Promise((ok, no) => { const r = job(d.transaction('kv', mode).objectStore('kv')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
  return {
    get: async k => { try { return (await ask('readonly', s => s.get(k))) ?? inPage.get(k); } catch { return inPage.get(k); } },
    set: async (k, v) => { inPage.set(k, v); try { await ask('readwrite', s => s.put(v, k)); } catch {} },
  };
})();
const benchId = new URLSearchParams(location.search).get('bench') || '1';
const others = 'BroadcastChannel' in self ? new BroadcastChannel('workbench') : null;

const settings = { theme: 'night', size: 17, web: true };
let core, piece = null, hand = null, tray = [], wall = null, words = new Map(), back = [], places = {};
let view = 'piece'; // piece, wall, taken or old
let wallAt = '', wallQuery = '', reading = null, lastWall = 0;

const tool = () => hand?.tool || 'glass';
function hold(next) { hand?.putDown(); hand = core.pickUp(next, piece); document.body.dataset.tool = next; }

/* ---------- One line of news, next to the note it is about ---------- */

let sayTimer;
function say(text, { action, run, tone = '', stay = false } = {}) {
  clearTimeout(sayTimer);
  $('#news').dataset.tone = tone;
  $('#news').replaceChildren(text, ...(action ? [el('button', { type: 'button', onclick: () => { hush(); run(); } }, action)] : []));
  if (!stay) sayTimer = setTimeout(hush, action ? 9000 : 4500);
}
const hush = () => { clearTimeout(sayTimer); $('#news').replaceChildren(); };
const trouble = e => { console.error(e); say(e.message || String(e), { tone: 'bad', stay: true }); };

/* ---------- The page: blocks, one of which can be open for writing ---------- */

const page = $('#page');
let blocks = [], open = null, whole = false, spot = null; // open: { start, end } in the text
let history = [], future = [], lastStep = 0;
let text = ''; // the note as you see it. piece.text is what is saved

const editor = el('textarea', { spellcheck: true, className: 'edit' }); editor.setAttribute('aria-label', 'Note text');

function draw() { // blocks that didn't change keep their element, so pictures and folds stay as they are
  const old = new Map();
  for (const n of page.querySelectorAll('.b')) if (n.source != null) (old.get(n.source) || old.set(n.source, []).get(n.source)).push(n);
  const nodes = [], fresh = [];
  let put = false;
  const putEditor = () => { put = true; nodes.push(editor); };
  if (open && whole) putEditor();
  else for (const b of blocks) {
    if (open && !put && open.start <= b.start) { putEditor(); if (open.end >= b.end && open.end > open.start) continue; }
    if (open && open.end > open.start && b.start >= open.start && b.end <= open.end) continue;
    const source = b.kind + text.slice(b.start, b.end);
    let n = old.get(source)?.shift();
    if (!n) { n = el('div', { className: 'b' }); n.source = source; n.dataset.kind = b.kind; fresh.push([n, b]); }
    n.block = b; nodes.push(n);
  }
  if (open && !put) putEditor();
  if (fresh.length) {
    const clean = cleanBlocks(fresh.map(f => f[1]), text);
    for (const [n, b] of fresh) {
      n.append(...clean.get(b));
      if (!n.textContent.trim() && !n.querySelector('img,hr,input')) n.append(el('span', { className: 'faint' }, text.slice(b.start, b.end).slice(0, 80)));
      if (n.querySelector('img')) pictures(n);
    }
  }
  if (open) { // typed blocks look like what they will become
    const b = whole ? null : blocks.find(b => b.start === open.start && b.end === open.end);
    editor.dataset.kind = whole ? 'whole' : b ? b.kind + (b.level || '') : '';
    editor.placeholder = text ? '' : 'Write here';
    const v = text.slice(open.start, open.end);
    if (editor.value !== v) editor.value = v;
  }
  const now = [...page.children];
  if (now.length !== nodes.length || now.some((n, i) => n !== nodes[i])) page.replaceChildren(...nodes);
  $('#bench').classList.toggle('bare', !piece);
}

function pictures(node) {
  for (const img of node.querySelectorAll('img[data-web]')) {
    if (settings.web) img.src = img.dataset.web;
    else img.replaceWith(el('a', { className: 'faint', href: img.dataset.web, target: '_blank', rel: 'noopener noreferrer' }, `Picture on the web: ${img.alt || img.dataset.web}`));
  }
  for (const img of node.querySelectorAll('img[data-picture]')) {
    let name = img.dataset.picture; try { name = decodeURIComponent(name); } catch {}
    const path = wall?.pictures.get(fileOf(name).toLowerCase());
    if (path) core.disk.blob(path).then(b => { img.src = URL.createObjectURL(b); img.onload = () => URL.revokeObjectURL(img.src); }).catch(() => {});
  }
}

const topOf = n => n.getBoundingClientRect().top;
function still(node, job) { // the line you look at stays at the same height, whatever changes around it
  const before = node && topOf(node), next = job() || node;
  if (before != null && next?.isConnected) page.scrollTop += topOf(next) - before;
}
function firstSeen() { const t = topOf(page); return [...page.children].find(n => n.getBoundingClientRect().bottom > t + 24); }

function regionAt(at) {
  const b = blocks.findLast(b => b.start <= at && at <= b.end);
  return b ? { start: b.start, end: b.end } : { start: at, end: at };
}
function openAt(from, to = from, anchor = null) {
  if (tool() !== 'tag') return;
  const inEditor = open && from >= open.start && to <= open.end && (whole || regionAt(from).start === open.start);
  if (!inEditor) { whole = false; open = regionAt(from); if (to > open.end) open.end = regionAt(to).end; }
  const go = () => { draw(); editor.focus({ preventScroll: true }); editor.setSelectionRange(from - open.start, to - open.start); return editor; };
  anchor ? still(anchor, go) : go();
  const box = editor.getBoundingClientRect(), p = page.getBoundingClientRect();
  if (box.bottom < p.top + 30 || box.top > p.bottom - 30) editor.scrollIntoView({ block: 'center' });
}
function close() { // shows the page as it will be read
  if (!open) return;
  const at = open.start;
  still(editor, () => { open = null; whole = false; draw(); return [...page.children].find(n => n.block && n.block.end >= at) || page.lastElementChild; });
}

function step(caret, force) { // for undo: one step per pause, not per letter
  const now = Date.now();
  if (force || now - lastStep > 700 || !history.length) { history.push({ text, caret }); if (history.length > 400) history.shift(); }
  lastStep = now; future = [];
}
function setText(next, from, to = from) { text = next; blocks = cut(text); saveSoon(); if (open && !whole) open = regionAt(from); else if (whole) open = { start: 0, end: text.length }; draw(); if (open) openAt(from, to); }
function undo(a, b) {
  if (!a.length) return;
  const was = a.pop(); b.push({ text, caret: open ? open.start + editor.selectionStart : 0 });
  text = was.text; blocks = cut(text); open = null; whole = false; saveSoon(); lastStep = 0; openAt(Math.min(was.caret, text.length));
}

let composing = false;
editor.addEventListener('compositionstart', () => composing = true);
editor.addEventListener('compositionend', () => { composing = false; typed(); });
editor.addEventListener('input', e => typed(e.inputType === 'insertText' || e.inputType === 'deleteContentBackward'));
let recutTimer;
function relink() { // the blocks around the open one moved along in the text
  const rest = blocks.filter(b => !(b.start >= open.start && b.end <= open.end)), nodes = [...page.children].filter(n => n !== editor);
  if (rest.length === nodes.length) nodes.forEach((n, i) => n.block = rest[i]); else draw();
}
function typed(letter) {
  if (!open || tool() !== 'tag') return;
  const caret = open.start + editor.selectionStart, was = open.end;
  const here = blocks.find(b => b.start === open.start && b.end === open.end), before = text.slice(open.start, open.end);
  text = text.slice(0, open.start) + editor.value + text.slice(open.end);
  open.end = open.start + editor.value.length;
  saveSoon();
  if (composing) return;
  if (whole) { blocks = cut(text); return; }
  clearTimeout(recutTimer);
  if (letter && here && text.length > 3e4 && editor.value.trim() && editor.value.split('\n').length === before.split('\n').length) { // long note: move the rest along now, cut it again when you pause
    const by = open.end - was;
    here.end += by; for (const b of blocks) if (b !== here && b.start >= was) { b.start += by; b.end += by; }
    recutTimer = setTimeout(() => { if (open && !whole && !composing) typed(); }, 350);
    return;
  }
  blocks = cut(text);
  const r = regionAt(caret);
  if (r.start === open.start && r.end === open.end) { const b = blocks.find(b => b.start === r.start); editor.dataset.kind = b ? b.kind + (b.level || '') : ''; relink(); return; }
  if (r.start === open.start && r.end < open.end && !editor.value.slice(r.end - r.start).trim() && !/\n/.test(editor.value.slice(r.end - r.start))) { relink(); return; } // only a space at the end so far
  open = r; draw(); editor.focus({ preventScroll: true }); editor.setSelectionRange(caret - r.start, caret - r.start);
}

function replaceInEditor(from, to, put, a, b = a) { step(open.start + editor.selectionStart, true); setText(text.slice(0, from) + put + text.slice(to), a, b); }
function wrap(mark) {
  const a = open.start + editor.selectionStart, b = open.start + editor.selectionEnd, n = mark.length, inside = text.slice(a, b);
  if (text.slice(a - n, a) === mark && text.slice(b, b + n) === mark) replaceInEditor(a - n, b + n, inside, a - n, b - n);
  else replaceInEditor(a, b, mark + inside + mark, a + n, b + n);
}

editor.addEventListener('beforeinput', () => { if (open) step(open.start + editor.selectionStart); });
editor.addEventListener('keydown', e => {
  if (!open || e.isComposing) return;
  const s = editor.selectionStart, end = editor.selectionEnd, v = editor.value, none = s === end, at = open.start + s, ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  const did = () => e.preventDefault();
  if (ctrl && !e.altKey) {
    if (k === 'z') { did(); return e.shiftKey ? undo(future, history) : undo(history, future); }
    if (k === 'y') { did(); return undo(future, history); }
    if (k === 'b') { did(); return wrap('**'); }
    if (k === 'i') { did(); return wrap('*'); }
    if (k === 'a' && s === 0 && end === v.length && !whole) { did(); whole = true; open = { start: 0, end: text.length }; draw(); editor.focus({ preventScroll: true }); return editor.select(); }
    return;
  }
  if (e.altKey) return;
  const lineStart = v.lastIndexOf('\n', s - 1) + 1, line = v.slice(lineStart, s);
  if (e.key === 'Enter' && !e.shiftKey && none) {
    const m = /^([ \t]*)([-*+] \[.\] |[-*+] |(\d+)([.)]) |> ?)(.*)$/.exec(line);
    if (m && !/^```/m.test(v.slice(0, s))) {
      did();
      if (!m[5].trim() && !v.slice(s).split('\n')[0].trim()) return replaceInEditor(open.start + lineStart, at, '\n', open.start + lineStart + 1); // an empty item ends the list
      const next = '\n' + m[1] + (m[3] ? +m[3] + 1 + m[4] + ' ' : m[2].replace(/\[.\]/, '[ ]'));
      return replaceInEditor(at, at, next, at + next.length);
    }
  }
  if (e.key === 'Tab' && /^[ \t]*([-*+]|\d+[.)]) /.test(v.slice(lineStart))) {
    did(); const a = open.start + lineStart;
    if (!e.shiftKey) return replaceInEditor(a, a, '\t', at + 1);
    const lead = /^(\t| {1,4})/.exec(v.slice(lineStart))?.[0].length || 0;
    return lead ? replaceInEditor(a, a + lead, '', Math.max(a, at - lead)) : undefined;
  }
  if (!none || whole || e.shiftKey) return;
  const before = open.start, after = open.end, rows = Math.round(editor.scrollHeight / parseFloat(getComputedStyle(editor).lineHeight));
  if (e.key === 'Backspace' && s === 0 && before > 0) { did(); return replaceInEditor(before - 1, before, '', before - 1); }
  if (e.key === 'Delete' && s === v.length && after < text.length) { did(); return replaceInEditor(after, after + 1, '', after); }
  const prev = blocks.findLast(b => b.end < before), next = blocks.find(b => b.start > after);
  if ((e.key === 'ArrowUp' && (s === 0 || (rows <= 1))) || (e.key === 'ArrowLeft' && s === 0)) { if (prev) { did(); openAt(prev.end); } }
  if ((e.key === 'ArrowDown' && (s === v.length || rows <= 1)) || (e.key === 'ArrowRight' && s === v.length)) { if (next) { did(); openAt(next.start); } }
});

function clickedSpot(e, node) { // the letter under the mouse, as a place in the text
  const b = node.block, r = document.caretPositionFromPoint?.(e.clientX, e.clientY) || document.caretRangeFromPoint?.(e.clientX, e.clientY);
  const at = r && (r.offsetNode || r.startContainer), off = r && (r.offset ?? r.startOffset);
  if (!at || !node.contains(at)) return b.end;
  const range = document.createRange(); range.setStart(node, 0); range.setEnd(at, off);
  const shown = range.toString();
  return shown.trim() ? b.start + sourceSpot(text.slice(b.start, b.end), shown) : b.start + (/^(#+ |> ?|[-*+] (\[.\] )?|\d+[.)] )/.exec(text.slice(b.start, b.end))?.[0].length || 0);
}

let press = null;
page.addEventListener('mousedown', e => { press = { x: e.clientX, y: e.clientY }; });
page.addEventListener('click', e => {
  if (!piece || e.target === editor) return;
  const node = e.target.closest('.b'), link = e.target.closest('a'), dragged = press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5;
  if (link && (tool() !== 'tag' || e.ctrlKey)) {
    if (link.dataset.tag) { e.preventDefault(); wallQuery = link.dataset.tag; return turnToWall(); }
    if ('to' in link.dataset || 'at' in link.dataset) { e.preventDefault(); return follow(link.dataset.to, link.dataset.at); }
    if (link.getAttribute('href') === '#') e.preventDefault();
    return;
  }
  if (e.target.matches('input.task')) {
    e.preventDefault();
    if (tool() !== 'tag') return offerTag('Pick up the tag to tick this?');
    const n = [...node.querySelectorAll('input.task')].indexOf(e.target), b = node.block;
    let i = -1; const raw = text.slice(b.start, b.end).replace(/^([ \t>]*(?:[-*+]|\d+[.)]) \[)(.)(?=\])/gm, (m, a, c) => ++i === n ? a + (c === ' ' ? 'x' : ' ') : m);
    step(b.start, true); const y = page.scrollTop; open = null; text = text.slice(0, b.start) + raw + text.slice(b.end); blocks = cut(text); saveSoon(); draw(); page.scrollTop = y; return;
  }
  if (dragged || !getSelection().isCollapsed) return;
  if (e.target.closest('summary')) return;
  spot = node ? clickedSpot(e, node) : text.length;
  if (tool() === 'tag') { if (link) e.preventDefault(); openAt(spot, spot, node); }
});

/* ---------- Saving: by itself, a moment after you stop ---------- */

let saveTimer, saving = Promise.resolve();
function saveSoon() { clearTimeout(saveTimer); $('#state').textContent = 'Saving'; saveTimer = setTimeout(() => save().catch(() => {}), 600); }
const unsaved = () => !!piece && text !== piece.text;
function save() {
  clearTimeout(saveTimer);
  return saving = saving.catch(() => {}).then(async () => {
    if (!unsaved()) { showState(); return; }
    if (!hand.can.change) throw new Error('There is no tag in your hand.');
    const mine = piece, words_ = text;
    try {
      const news = await hand.can.change(words_);
      if (news === 'outside') say('Something else changed this note too. Its version is in Old versions.', { action: 'Old versions', run: openOld, tone: 'warn' });
      if (news === 'gone') say('This note was gone from its folder, so it was written there again.', { tone: 'warn' });
      if (mine === piece) showState();
      words.set(mine.path, words_);
    } catch (e) { $('#state').textContent = 'Not saved'; trouble(e); throw e; }
  });
}
const showState = () => { $('#state').textContent = !piece ? '' : tool() === 'tag' ? unsaved() ? 'Saving' : 'Saved' : ''; };

async function look() { // other hands touch these files too
  if (!piece || document.hidden || saveTimer && unsaved()) return;
  const mine = piece;
  let time; try { time = await core.disk.time(piece.path); } catch { return; }
  if (mine !== piece || time === piece.time || unsaved()) return;
  const now = await core.load(piece.path);
  if (mine !== piece || unsaved()) return;
  if (now.raw === piece.raw) { piece.time = now.time; return; }
  say('This note was changed somewhere else.', { action: 'Show it', run: () => take(piece.path, { again: true }), tone: 'warn', stay: true });
}

/* ---------- The piece ---------- */

const where = path => core.isLoose(path) ? 'Loose' : dirOf(path) || core.disk.name;
function title() {
  const name = $('#name'), loose = piece && core.isLoose(piece.path);
  name.value = piece ? nameOf(piece.path) : ''; name.readOnly = !(loose && tool() === 'tag');
  name.title = loose && tool() !== 'tag' ? 'Pick up the tag to rename this note' : '';
  $('#where').textContent = piece ? where(piece.path) : ''; $('#where').dataset.loose = !!loose;
  $('#back').hidden = !back.length;
  document.title = piece ? `${nameOf(piece.path)} · Workbench` : 'Workbench';
  for (const b of document.querySelectorAll('.tool')) { const on = b.dataset.tool === tool(); b.setAttribute('aria-pressed', on); b.disabled = !piece && b.dataset.tool !== 'glass'; }
  showState();
}

function remember() { // the line you were on, not a number of pixels
  if (!piece || view !== 'piece') return;
  const n = firstSeen();
  places[piece.path] = { at: n?.block?.start ?? open?.start ?? 0, off: n ? topOf(n) - topOf(page) : 0 };
}
function returnTo(path) {
  const p = places[path]; if (!p) { page.scrollTop = 0; return; }
  const n = [...page.children].findLast(n => (n.block?.start ?? open?.start ?? 0) <= p.at) || page.firstElementChild;
  if (n) page.scrollTop += topOf(n) - topOf(page) - p.off;
}

async function putDown() { // whatever was in hand is saved first
  if (unsaved()) await save();
  const loose = piece && tool() === 'tag' && core.isLoose(piece.path);
  if (loose && /^New note( \d+)?$/.test(nameOf(piece.path))) { // a new note is named after its first line
    const first = text.replace(/^---\n[^]*?\n---\n?/, '').split('\n').map(l => l.replace(/^[#>\s*-]+/, '').replace(/[*_`=[\]]/g, '').trim()).find(l => l && !/^#\S/.test(l));
    if (first) await renameTo(first.slice(0, 60));
  }
}
async function renameTo(name) {
  const was = piece.path, now = await hand.can.rename(name);
  if (now === was) return;
  places[now] = places[was]; const t = tray.find(t => t.path === was); if (t) t.path = now;
  drawTray(); tell();
}

async function pick(next) {
  if (!piece && next !== 'glass') return;
  try {
    if (next === tool() && (view === 'piece' || (next === 'arrow' && view === 'wall'))) return;
    if (next === 'tag' && piece.odd) return say('This file uses an older kind of text, so it can only be read here.', { tone: 'warn' });
    if (view === 'piece') remember();
    await putDown();
    const from = tool();
    if (open) close();
    hold(next); history = []; future = []; hush();
    if (next === 'arrow') { wallAt = core.isLoose(piece.path) ? lastPlace : dirOf(piece.path); wallQuery = ''; await showWall(); }
    else {
      show('piece');
      if (from === 'arrow') returnTo(piece.path);
      if (next === 'tag') {
        const n = spot != null && [...page.children].find(n => n.block && n.block.start <= spot && spot <= n.block.end), p = page.getBoundingClientRect();
        const seen = n && n.getBoundingClientRect().bottom > p.top && n.getBoundingClientRect().top < p.bottom ? n : null;
        if (!text) openAt(0);
        else if (seen) openAt(spot, spot, seen);
      }
    }
    title(); keepBench();
  } catch (e) { trouble(e); }
}

async function take(path, { again = false, tag = false, step: isBack = false, at = '' } = {}) {
  try {
    if (piece && !again) { remember(); await putDown(); }
    const slow = setTimeout(() => say('Opening a large note', { stay: true }), 350);
    let next; try { next = await core.load(path); } catch (e) { if (e.name !== 'NotFoundError') throw e; await refreshTray(); return say(`"${nameOf(path)}" isn't there anymore.`, { tone: 'warn' }); } finally { clearTimeout(slow); }
    if (piece && !again && !isBack && piece.path !== path) { back.push(piece.path); if (back.length > 50) back.shift(); }
    hush(); piece = next; open = null; whole = false; spot = null; history = []; future = [];
    text = piece.text; blocks = cut(text); page.replaceChildren();
    hold(tag ? 'tag' : 'glass'); show('piece'); draw();
    if (tag) openAt(text.length); else returnTo(path);
    if (at) scrollToHeading(at);
    title(); drawTray(); keepBench();
  } catch (e) { trouble(e); }
}
function empty() { piece = null; text = ''; blocks = []; open = null; hold('glass'); page.replaceChildren(); show('piece'); draw(); title(); drawTray(); keepBench(); }

const flat = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function scrollToHeading(at) { const h = [...page.querySelectorAll('h1,h2,h3,h4,h5,h6')].find(h => flat(h.textContent) === flat(at.split('#').pop())); h?.scrollIntoView({ block: 'start' }); }
async function follow(to, at) {
  if (!to) return scrollToHeading(at);
  if (!wall) await readWall();
  const want = to.replace(/\.md$/i, '').toLowerCase(), last = want.split('/').pop();
  const found = wall.notes.filter(n => n.low === last && (n.path.slice(0, -3).toLowerCase() === want || n.path.slice(0, -3).toLowerCase().endsWith('/' + want) || !want.includes('/')));
  const loose = tray.find(t => nameOf(t.path).toLowerCase() === last);
  const path = found.sort((a, b) => a.path.length - b.path.length)[0]?.path || loose?.path;
  if (path) return path === piece.path ? scrollToHeading(at) : take(path, { at });
  say(`There is no note called "${to}" yet.`, { action: 'Start it', run: () => fresh(fileOf(to)) });
}
const goBack = async () => { while (back.length) { const p = back.pop(); if (await core.disk.exists(p)) return take(p, { step: true }); } title(); };
function offerTag(q) { say(q, { action: 'Pick it up (Enter)', run: () => pick('tag') }); offered = Date.now(); }
let offered = 0;

/* ---------- The tray ---------- */

let order = []; // the tray stays as you left it
async function refreshTray() {
  tray = await core.tray();
  const known = new Map(order.map((p, i) => [p, i]));
  tray.sort((a, b) => (known.has(a.path) ? 1 : 0) - (known.has(b.path) ? 1 : 0) || (known.has(a.path) ? known.get(a.path) - known.get(b.path) : b.time - a.time));
  drawTray();
}
function drawTray() {
  order = tray.map(t => t.path);
  $('#tags').replaceChildren(...tray.map(t => {
    const here = piece?.path === t.path;
    return el('li', { className: here ? 'inhand' : '' },
      el('button', { type: 'button', className: 'tag', title: here ? `${nameOf(t.path)}, on the bench now` : nameOf(t.path), onclick: () => here ? pick('glass') : take(t.path) }, el('span', {}, nameOf(t.path))),
      el('button', { type: 'button', className: 'toss', title: `Throw away ${nameOf(t.path)}`, onclick: () => toss(t.path) }, art('m-close')));
  }));
  $('#tray').classList.toggle('none', !tray.length);
}
const tell = () => { others?.postMessage({ disk: core.disk.id }); keepBench(); };
async function fresh(name = 'New note') {
  try {
    if (piece) await putDown();
    const path = await core.addLoose(name);
    tray.unshift({ path, time: Date.now() }); await take(path, { tag: true }); tell();
  } catch (e) { trouble(e); }
}
async function toss(path) {
  try {
    if (piece?.path === path) { await putDown(); path = piece.path; }
    await core.throwAway(path);
    tray = tray.filter(t => t.path !== path); back = back.filter(p => p !== path);
    if (piece?.path === path) empty(); else drawTray();
    tell();
    const old = (await core.oldVersions()).find(o => o.kind === 'thrown' && o.path === path);
    say(`"${nameOf(path)}" is off the bench.`, { action: 'Put back', run: () => putBack(old) });
  } catch (e) { trouble(e); }
}
async function dropped(files) {
  const good = [...files].filter(f => /\.(md|markdown|txt)$/i.test(f.name)), bad = files.length - good.length;
  try {
    for (const f of good) {
      const { text, odd } = decode(await f.arrayBuffer());
      const path = await core.addLoose(f.name.replace(/\.(md|markdown|txt)$/i, ''), text);
      tray.unshift({ path, time: Date.now() });
      if (odd) say(`"${f.name}" used an older kind of text. Check its accents.`, { tone: 'warn' });
    }
  } catch (e) { return trouble(e); }
  drawTray(); tell();
  if (good.length) say(good.length === 1 ? `"${nameOf(good[0].name)}" is in the tray.` : `${good.length} notes are in the tray.`);
  if (bad) say(`Only .md and .txt files can lie on the bench. ${bad} ${bad === 1 ? 'was' : 'were'} left out.`, { tone: 'warn' });
}

/* ---------- The wall ---------- */

let lastPlace = '';
function show(next) { view = next; document.body.dataset.view = next; for (const [id, v] of [['#page', 'piece'], ['#wall', 'wall'], ['#taken', 'taken'], ['#old', 'old']]) $(id).hidden = v !== next; $('#chest').setAttribute('aria-pressed', next === 'wall' && tool() !== 'arrow'); $('#flakes').setAttribute('aria-pressed', next === 'old'); requestAnimationFrame(chip); }

async function readWall() {
  if (reading) return reading;
  return reading = (async () => {
    try {
      wall = await core.readWall(n => { if (view === 'wall' && !wall) $('#wallnews').textContent = `Reading your vault: ${n} notes`; });
      lastWall = Date.now(); if (view === 'wall') drawWall();
      const wait = wall.notes.filter(n => !words.has(n.path));
      for (let i = 0; i < wait.length; i += 16) { // the words inside, so that typing can find them
        await Promise.all(wait.slice(i, i + 16).map(async n => { try { words.set(n.path, (await core.disk.read(n.path)).text.replace(/\r\n/g, '\n').slice(0, 1e6)); } catch {} }));
        if (view === 'wall' && wallQuery && i % 160 === 0) drawWall(true);
        if (i % 64 === 0) await pause(0);
      }
      if (view === 'wall') drawWall(true);
    } catch (e) { trouble(e); } finally { reading = null; }
  })();
}
async function turnToWall() {
  if (view === 'wall' && tool() !== 'arrow') return turnBack();
  if (piece) { if (view === 'piece') remember(); try { await putDown(); } catch { return; } if (open) close(); hold('glass'); wallAt = core.isLoose(piece.path) ? wallAt : dirOf(piece.path); title(); }
  await showWall();
}
async function showWall() {
  show('wall'); $('#seek').value = wallQuery; $('#seek').placeholder = tool() === 'arrow' ? 'Type to find a folder' : 'Type to find a folder, a note, a #tag or words'; $('#wall').classList.toggle('placing', tool() === 'arrow');
  if (tool() === 'arrow') { $('#mini').innerHTML = ''; $('#mini').append(...blocks.slice(0, 14).map(b => { const n = el('div', { className: 'b' }); n.innerHTML = cleanHtml(b.html()); n.dataset.kind = b.kind; pictures(n); n.querySelectorAll('a,input,summary').forEach(x => x.tabIndex = -1); return n; })); $('#newname').value = nameOf(piece.path); }
  if (wall && !wall.folders.includes(wallAt)) wallAt = '';
  drawWall(); $('#seek').focus();
  if (!wall || Date.now() - lastWall > 10e3) { readWall(); }
}
function turnBack() { wallQuery = ''; if (tool() === 'arrow') return pick('glass'); show('piece'); if (piece) returnTo(piece.path); title(); }

function find(q) {
  const tag = q.startsWith('#') ? q.slice(1).toLowerCase() : null, all = q.toLowerCase().split(/\s+/).filter(Boolean), hits = [];
  for (const n of wall.notes) {
    const body = words.get(n.path) || '';
    if (tag != null) { if (tag && body.toLowerCase().includes(tag)) for (const t of tagsIn(body)) if (t === tag || t.startsWith(tag)) { hits.push({ n, rank: t === tag ? 0 : 1 }); break; } continue; }
    const low = body.toLowerCase();
    if (all.every(w => n.low.includes(w))) hits.push({ n, rank: n.low.startsWith(all[0]) ? 0 : 1 });
    else if (all.every(w => n.low.includes(w) || low.includes(w))) { const i = Math.max(0, low.indexOf(all.find(w => low.includes(w)))); hits.push({ n, rank: 2, bit: body.slice(Math.max(0, i - 40), i + 90).replace(/\s+/g, ' ').trim() }); }
  }
  hits.sort((a, b) => a.rank - b.rank);
  return { hits, folders: tag != null ? [] : wall.folders.filter(f => all.every(w => fileOf(f).toLowerCase().includes(w))) };
}

function drawWall(keepPlace = false) {
  const placing = tool() === 'arrow', q = wallQuery.trim(), box = $('#hung'), y = box.scrollTop;
  const crumbs = [''], p = parts(wallAt); p.forEach((_, i) => crumbs.push(p.slice(0, i + 1).join('/')));
  $('#crumbs').replaceChildren(...crumbs.flatMap((c, i) => [i ? el('span', {}, '/') : null, el('button', { type: 'button', onclick: () => go(c), ...(i === crumbs.length - 1 && { ariaCurrent: 'true' }) }, c ? fileOf(c) : core.disk.name)].filter(Boolean)));
  $('#here').textContent = `Place in ${wallAt ? fileOf(wallAt) : core.disk.name}`;
  if (!wall) { box.replaceChildren(); return; }
  $('#wallnews').textContent = reading && q && words.size < wall.notes.length ? 'Still reading the words inside your notes' : '';
  const inside = path => wall.notes.filter(n => dirOf(n.path) === path);
  const folder = f => {
    const names = [...wall.folders.filter(x => dirOf(x) === f).map(fileOf), ...inside(f).slice(0, 3).map(n => n.name)].slice(0, 3), open = () => { wallQuery = ''; $('#seek').value = ''; go(f); };
    const n = el('div', { className: 'folder' }, el('button', { type: 'button', className: 'into', onclick: open }, art('m-folder'), el('strong', {}, fileOf(f)), el('small', {}, q ? dirOf(f) || core.disk.name : names.join(', '))), placing && el('button', { type: 'button', className: 'put', onclick: () => placeIn(f) }, 'Place here'));
    n.dataset.path = f;
    if (placing) { n.ondragover = e => { e.preventDefault(); n.classList.add('over'); }; n.ondragleave = () => n.classList.remove('over'); n.ondrop = e => { e.preventDefault(); e.stopPropagation(); n.classList.remove('over'); placeIn(f); }; }
    return n;
  };
  const note = (n, bit) => el('button', { type: 'button', className: 'hang' + (n.path === piece?.path ? ' now' : ''), disabled: placing, title: n.path, onclick: () => { wallQuery = ''; take(n.path); } }, el('strong', {}, n.name), q ? el('small', {}, dirOf(n.path) || core.disk.name) : null, bit ? el('small', { className: 'bit' }, bit) : null);
  let folders, notes, more = 0;
  if (q) { const r = find(q); folders = r.folders.slice(0, 24); more = Math.max(0, r.hits.length - 150); notes = placing ? [] : r.hits.slice(0, 150).map(h => note(h.n, h.bit)); }
  else { const all = inside(wallAt); folders = wall.folders.filter(f => dirOf(f) === wallAt && f !== ''); more = Math.max(0, all.length - 500); notes = all.slice(0, 500).map(n => note(n)); }
  box.replaceChildren(
    folders.length ? el('div', { className: 'folders' }, ...folders.map(folder)) : '',
    notes.length ? el('div', { className: 'notes' }, ...notes) : '',
    more ? el('p', { className: 'faint' }, `${more} more. Type to narrow it down.`) : '',
    !folders.length && !notes.length ? el('p', { className: 'faint' }, q ? placing ? 'No folder has that name.' : 'Nothing on the wall matches that.' : 'Nothing hangs here yet.') : '');
  box.scrollTop = keepPlace ? y : 0;
}
const go = path => { wallAt = path; drawWall(); };

async function placeIn(folder, answer) {
  try {
    const name = $('#newname').value.trim() || nameOf(piece.path), was = piece.path, loose = core.isLoose(was);
    const r = await hand.can.place(folder, name, answer);
    if (r.same) return say('It already hangs there.');
    if (r.taken) return showTaken(folder, r);
    await fly(folder);
    lastPlace = folder; back = back.filter(p => p !== was);
    if (loose) tray = tray.filter(t => t.path !== was);
    places[r.placed] = places[was];
    await readWallSoon(r.placed);
    const next = loose ? tray[0]?.path : r.placed; // the tray gives you the next one
    const news = () => say(`"${nameOf(r.placed)}" hangs in ${folder ? fileOf(folder) : core.disk.name}.`, { action: 'Read it', run: () => take(r.placed) });
    piece = null; text = ''; if (next) await take(next); else empty();
    tell(); news();
  } catch (e) { trouble(e); }
}
async function readWallSoon(path) { if (wall) { wall.notes = [...wall.notes.filter(n => n.path !== path), { path, name: nameOf(path), low: nameOf(path).toLowerCase() }].sort((a, b) => byName(a.name, b.name)); words.set(path, text); } lastWall = 0; }

async function fly(folder) { // the arrow finds its folder
  if (calm.matches) return;
  const from = $('.tool[data-tool=arrow] svg').getBoundingClientRect(), to = (document.querySelector(`.folder[data-path="${CSS.escape(folder)}"]`) || $('#here')).getBoundingClientRect();
  const a = art('i-arrow'); a.classList.add('flying'); document.body.append(a);
  const x = to.left + to.width / 2 - from.left - from.width / 2, y = to.top + to.height / 2 - from.top - from.height / 2, turn = Math.atan2(y, x) * 180 / Math.PI - 90;
  Object.assign(a.style, { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px' });
  await a.animate([{ transform: 'none' }, { transform: `translate(${-x * .04}px,${-y * .04}px) rotate(${turn}deg)`, offset: .3 }, { transform: `translate(${x}px,${y}px) rotate(${turn}deg) scale(.55)` }], { duration: 460, easing: 'cubic-bezier(.5,0,.2,1)' }).finished;
  a.remove();
}

function showTaken(folder, { theirs, yours, taken }) { // this is the moment you need your eyes, not your memory
  const lines = t => t.replace(/\r\n/g, '\n').split('\n'), a = lines(theirs), b = lines(yours), inA = new Set(a), inB = new Set(b);
  const side = (all, other) => all.map(l => el('div', { className: l.trim() && !other.has(l) ? 'only' : '' }, l || ' '));
  $('#takentitle').textContent = `${fileOf(folder) || core.disk.name} already has a note called "${nameOf(taken)}"`;
  $('#theirs').replaceChildren(...side(a, inB)); $('#yours').replaceChildren(...side(b, inA));
  $('#same').textContent = theirs === yours ? 'They are exactly the same.' : 'Lines that are only in one of them are marked.';
  $('#both').onclick = () => { show('wall'); placeIn(folder, 'both'); }; $('#swap').onclick = () => { show('wall'); placeIn(folder, 'replace'); }; $('#neither').onclick = () => { show('wall'); };
  show('taken'); $('#both').focus();
}

/* ---------- Old versions ---------- */

const KINDS = {
  changed: o => [`Changed "${nameOf(o.path)}"`, 'How it was before.'], outside: o => [`"${nameOf(o.path)}" was changed somewhere else too`, 'The version from outside.'],
  replaced: o => [`Replaced "${nameOf(o.path)}" in ${fileOf(dirOf(o.path)) || core.disk.name}`, 'The one that hung there before.'], thrown: o => [`Threw away "${nameOf(o.path)}"`, 'It goes back in the tray.'],
  placed: o => [`Placed "${nameOf(o.path)}" in ${fileOf(dirOf(o.path)) || core.disk.name}`, 'Takes it down and back to the tray.'],
};
const ago = t => { const d = new Date(t), now = new Date(), days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return (days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })) + ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
async function openOld() {
  if (view === 'old') return turnBack();
  try {
    if (piece) { if (view === 'piece') remember(); await putDown(); if (open) close(); hold('glass'); title(); }
    const all = await core.oldVersions(), size = all.reduce((n, o) => n + (o.size || 0), 0);
    $('#floor').replaceChildren(...all.slice(0, 300).map(o => {
      const [what, why] = (KINDS[o.kind] || KINDS.changed)(o), peek = el('details', {}, el('summary', {}, 'Look at it'));
      peek.ontoggle = async () => { if (peek.open && !peek.dataset.got) { peek.dataset.got = 1; peek.append(el('pre', {}, await core.oldText(o.id).catch(e => e.message))); } };
      return el('li', {}, art('m-flake'), el('div', {}, el('strong', {}, what), el('small', {}, `${ago(o.time)}. ${why}`), peek), el('button', { type: 'button', className: 'btn', onclick: () => putBack(o) }, o.kind === 'placed' ? 'Take down' : 'Put back'));
    }));
    $('#floornews').textContent = all.length ? `${all.length} kept, ${size < 1e6 ? Math.max(1, Math.round(size / 1000)) + ' KB' : (size / 1e6).toFixed(1) + ' MB'}. Nothing here is ever thrown out by itself.` : 'Nothing here yet. Whenever something is changed, replaced or thrown away, the old one is kept here first.';
    show('old');
  } catch (e) { trouble(e); }
}
async function putBack(old) {
  try { const path = await core.putBack(old); lastWall = 0; words.delete(path); await refreshTray(); await take(path, { again: piece?.path === path }); tell(); say(`"${nameOf(path)}" is back.`); } catch (e) { trouble(e); }
}

/* ---------- Stone: chipped edges and a rough bench, drawn to fit the window ---------- */

const rand = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const RAMP = { night: ['#4f3d28', '#6f593d', '#8b7450', '#b09a6d', '#c9b688', '#dbcba1', '#e9dcb9'], slate: ['#2b363f', '#43535f', '#596b78', '#697b89', '#8b9daa', '#a6b6c2', '#c3d0d9'] }; RAMP.cave = RAMP.night;
const tone = (ramp, l) => { const x = Math.max(0, Math.min(.999, l)) * (ramp.length - 1), i = x | 0, f = x - i, c = k => [1, 3, 5].map(n => parseInt(ramp[k].slice(n, n + 2), 16)); const a = c(i), b = c(i + 1); return '#' + a.map((v, n) => Math.round(v + (b[n] - v) * f).toString(16).padStart(2, '0')).join(''); };

function chippedEdge(svg, w, h) { // the same recipe as the icons: three faces to a chip, light from the top left
  const T = innerWidth < 760 ? 10 : 16, r = rand(7), ramp = RAMP[settings.theme], out = [], inn = [], c = T * 1.5, j = n => (r() - .5) * n;
  const side = (x0, y0, x1, y1, nx, ny) => { const len = Math.hypot(x1 - x0, y1 - y0), k = Math.max(2, Math.round(len / (T * 2.7))); for (let i = 0; i < k; i++) { const t = (i + (i ? j(.5) : 0)) / k, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; out.push([x + nx * j(5), y + ny * j(5)]); inn.push([x - nx * (T + j(6)), y - ny * (T + j(6))]); } };
  const m = 4, R = w - m, B = h - m;
  side(m + c, m, R - c, m, 0, -1); side(R - c, m, R, m + c, .7, -.7); side(R, m + c, R, B - c, 1, 0); side(R, B - c, R - c, B, .7, .7); side(R - c, B, m + c, B, 0, 1); side(m + c, B, m, B - c, -.7, .7); side(m, B - c, m, m + c, -1, 0); side(m, m + c, m + c, m, -.7, -.7);
  const d = p => 'M' + p.map(q => q.map(n => n.toFixed(1)).join(' ')).join('L') + 'Z', n = out.length; let s = `<path d="${d(out)}" fill="none" stroke="var(--dark)" stroke-width="7" stroke-linejoin="round"/>`;
  for (let i = 0; i < n; i++) {
    const a = out[i], b = out[(i + 1) % n], q = inn[(i + 1) % n], p = inn[i], t = .35 + r() * .3, u = .35 + r() * .25;
    const mid = [0, 1].map(k => (a[k] * (1 - t) + b[k] * t) * (1 - u) + (p[k] * (1 - t) + q[k] * t) * u), dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, lit = (-dy * .0 + (dy / len) * -.6 + (-dx / len) * -.8);
    const f = (pts, l) => { const col = tone(ramp, l + j(.12)); s += `<path d="${d(pts)}" fill="${col}" stroke="${col}" stroke-width=".8"/>`; };
    f([a, b, mid], .55 + lit * .38); f([b, q, mid], .5 + lit * .1); f([q, p, a, mid], .42 - lit * .22);
  }
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.innerHTML = s + `<path d="${d(inn)}" fill="none" stroke="var(--dark)" stroke-width="4" stroke-linejoin="round"/>`;
}
let chipped = '';
function chip() {
  const s = $('#slab'), w = s.clientWidth, h = s.clientHeight, key = [w, h, settings.theme].join();
  if (!w || key === chipped) return; chipped = key; chippedEdge($('#edge'), w, h);
}
function roughBench() { // large, quiet facets
  const w = innerWidth, h = innerHeight, step = 190, r = rand(21), css = getComputedStyle(document.body), base = css.getPropertyValue('--side').trim(), hi = css.getPropertyValue('--sel').trim();
  const pts = [], cols = Math.ceil(w / step) + 2, rows = Math.ceil(h / step) + 2;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) pts.push([(x - .5) * step + (r() - .5) * 120, (y - .5) * step + (r() - .5) * 120]);
  const hex = c => [1, 3, 5].map(n => parseInt(c.slice(n, n + 2), 16)), A = hex(base), Z = hex(hi); let s = '';
  for (let y = 0; y < rows - 1; y++) for (let x = 0; x < cols - 1; x++) for (const t of [[0, 1, cols], [1, cols + 1, cols]]) { const q = t.map(i => pts[y * cols + x + i]), lit = r() * .5 * (1 - (q[0][0] / w + q[0][1] / h) * .36), c = `rgb(${A.map((v, i) => Math.round(v + (Z[i] - v) * Math.max(0, lit))).join()})`; s += `<path d="M${q.map(p => p.map(Math.round).join(' ')).join('L')}Z" fill="${c}" stroke="${c}"/>`; }
  $('#stone').setAttribute('viewBox', `0 0 ${w} ${h}`); $('#stone').innerHTML = s;
}
function dress() { document.body.dataset.theme = settings.theme; document.body.style.setProperty('--size', settings.size + 'px'); for (const r of document.querySelectorAll('[name=theme]')) r.checked = r.value === settings.theme; $('#size').value = settings.size; $('#web').checked = settings.web; chipped = ''; chip(); roughBench(); }
const setSetting = (k, v) => { settings[k] = v; memory.set('settings', { ...settings }); dress(); };

/* ---------- Which vault lies behind the bench ---------- */

let benchTimer;
function keepBench() { clearTimeout(benchTimer); benchTimer = setTimeout(() => { if (view === 'piece') remember(); const few = Object.fromEntries(Object.entries(places).slice(-300)); memory.set(`bench:${core.disk.id}:${benchId}`, { path: piece?.path, back: back.slice(-20), places: few, order, lastPlace }); }, 250); }

async function sitDown(disk) {
  if (piece) { remember(); await putDown(); hand.putDown(); }
  piece = null; text = ''; blocks = []; open = null; wall = null; words = new Map(); back = []; places = {}; wallAt = ''; wallQuery = ''; reading = null; tray = [];
  core = makeCore(disk); hold('glass');
  const was = await memory.get(`bench:${disk.id}:${benchId}`) || {};
  places = was.places || {}; back = was.back || []; order = was.order || []; lastPlace = was.lastPlace || '';
  document.body.classList.toggle('practice', !!disk.practice); $('#vaultname').textContent = disk.name; $('#again').hidden = true;
  await refreshTray();
  const path = was.path && await disk.exists(was.path).catch(() => false) ? was.path : disk.practice && !was.path ? tray.at(-1)?.path : null;
  if (path) await take(path, { step: true }); else empty();
  readWall().then(() => { if (piece && view === 'piece') page.querySelectorAll('img[data-picture]:not([src])').forEach(i => pictures(i.closest('.b'))); });
}
const PRACTICE = /*PRACTICE*/{ files: [], folders: [] }/*END*/;
async function practice() {
  const kept = await memory.get('practice'), files = kept?.files || PRACTICE.files.map(([p, t], i) => [p, { text: t, time: Date.now() - (i + 1) * 6e4 }]);
  let t; await sitDown(practiceDisk(files, kept?.folders || PRACTICE.folders, (files, folders) => { clearTimeout(t); t = setTimeout(() => memory.set('practice', { files, folders }), 120); }));
}
async function openVault() {
  if (!self.showDirectoryPicker) return say('This browser can’t open folders. Use Chrome or Edge on a computer.', { tone: 'warn' });
  let root; try { root = await showDirectoryPicker({ id: 'workbench', mode: 'readwrite' }); }
  catch (e) { return e.name === 'AbortError' ? undefined : say(e.name === 'SecurityError' ? 'Folders can’t be opened from inside this page. Open the Workbench file on your computer instead.' : e.message, { tone: 'warn' }); }
  $('#menu').hidden = true;
  await memory.set('vault', root); await sitDown(folderDisk(root)).catch(trouble);
}
async function begin() {
  Object.assign(settings, await memory.get('settings')); if (!RAMP[settings.theme]) settings.theme = 'night'; dress();
  const root = await memory.get('vault').catch(() => null);
  if (!root?.queryPermission) return practice();
  const mode = { mode: 'readwrite' };
  if (await root.queryPermission(mode) === 'granted') return sitDown(folderDisk(root));
  document.body.classList.add('waiting'); $('#again').hidden = false; $('#againname').textContent = root.name;
  $('#againyes').onclick = async () => { if (await root.requestPermission(mode).catch(() => 'denied') === 'granted') { document.body.classList.remove('waiting'); await sitDown(folderDisk(root)).catch(trouble); } };
  $('#againno').onclick = () => { document.body.classList.remove('waiting'); practice(); };
  $('#againyes').focus();
}

/* ---------- Hands ---------- */

for (const b of document.querySelectorAll('.tool')) b.onclick = () => pick(b.dataset.tool);
$('#chest').onclick = turnToWall; $('#flakes').onclick = openOld; $('#back').onclick = goBack; $('#new').onclick = () => fresh();
$('#here').onclick = () => placeIn(wallAt); $('#wallback').onclick = turnBack; $('#oldback').onclick = turnBack;
for (const b of document.querySelectorAll('[data-open-vault]')) b.onclick = openVault;
for (const b of document.querySelectorAll('[data-new]')) b.onclick = () => fresh();
for (const b of document.querySelectorAll('[data-wall]')) b.onclick = turnToWall;
$('#practiceon').onclick = async () => { $('#menu').hidden = true; await practice(); };
$('#second').onclick = () => { const u = new URL(location.href); u.searchParams.set('bench', Date.now().toString(36)); window.open(u, '_blank'); };
$('#gear').onclick = () => { $('#menu').hidden = !$('#menu').hidden; if (!$('#menu').hidden) $('[name=theme]:checked')?.focus(); };
for (const r of document.querySelectorAll('[name=theme]')) r.onchange = () => setSetting('theme', r.value);
$('#size').oninput = e => setSetting('size', +e.target.value);
$('#web').onchange = e => { setSetting('web', e.target.checked); if (piece) { page.replaceChildren(); draw(); } };
let seekTimer; $('#seek').oninput = e => { wallQuery = e.target.value; clearTimeout(seekTimer); seekTimer = setTimeout(drawWall, 90); };
$('#seek').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(seekTimer); if (!wallQuery.trim()) return; drawWall(); $('#hung').querySelector(tool() === 'arrow' ? '.put' : '.hang,.into')?.click(); } if (e.key === 'ArrowDown') { e.preventDefault(); $('#hung').querySelector('button:not(:disabled)')?.focus(); } if (e.key === 'Backspace' && !e.target.value && wallAt) go(dirOf(wallAt)); };
$('#name').onchange = e => { if (hand.can.rename && e.target.value.trim()) renameTo(e.target.value).then(title).catch(trouble); else title(); };
$('#name').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); if (tool() === 'tag') openAt(0); } };
$('#makefolder').onclick = () => { const i = $('#foldername'); i.hidden = !i.hidden; if (!i.hidden) i.focus(); };
$('#foldername').onkeydown = async e => { if (e.key === 'Escape') { e.stopPropagation(); e.target.hidden = true; } if (e.key !== 'Enter' || !e.target.value.trim()) return; try { const f = join(wallAt, safeName(e.target.value)); await hand.can.makeFolder(f); if (!wall.folders.includes(f)) wall.folders = [...wall.folders, f].sort(byName); e.target.value = ''; e.target.hidden = true; go(f); } catch (x) { trouble(x); } };
$('#carry').ondragstart = e => { e.dataTransfer.setData('text/x-piece', '1'); e.dataTransfer.effectAllowed = 'copy'; };

addEventListener('keydown', e => {
  if (document.body.classList.contains('waiting')) return;
  const typing = e.target.matches?.('input:not([type=checkbox],[type=radio],[type=range]):not([readonly]),textarea'), k = e.key.toLowerCase(), alt = e.altKey && !e.ctrlKey && !e.metaKey, done = f => { e.preventDefault(); f(); };
  if (e.key === 'Escape') { if (!$('#menu').hidden) return done(() => { $('#menu').hidden = true; $('#gear').focus(); }); if (view === 'taken') return done(() => $('#neither').click()); if (view === 'wall' && wallQuery) return done(() => { wallQuery = ''; $('#seek').value = ''; drawWall(); }); if (view !== 'piece') return done(turnBack); if (tool() === 'tag') return done(() => pick('glass')); return hush(); }
  const nth = { 1: 'glass', 2: 'tag', 3: 'arrow' }[e.code.replace('Digit', '')];
  if (nth && (alt || (!typing && !e.ctrlKey && !e.metaKey && !e.shiftKey))) return done(() => pick(nth));
  if ((e.ctrlKey || e.metaKey) && k === 'k') return done(turnToWall);
  if ((e.ctrlKey || e.metaKey) && k === 's') return done(() => save().then(() => tool() === 'tag' && say('Saved. It also saves by itself.')).catch(() => {}));
  if (alt && k === 'n') return done(() => fresh());
  if (alt && k === 'o') return done(openOld);
  if (alt && e.key === 'ArrowLeft') return done(goBack);
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === '/') return done(turnToWall);
  if (view !== 'piece' || !piece || tool() !== 'glass') return;
  if (e.key === 'Enter' && Date.now() - offered < 9000 && !e.target.closest?.('button,a')) { offered = 0; return done(() => pick('tag')); }
  if (e.key.length === 1 && e.key !== ' ' && !e.repeat) offerTag('Pick up the tag to write?');
});
addEventListener('mousedown', e => { if (!$('#menu').hidden && !e.target.closest('#menu,#gear')) $('#menu').hidden = true; });
let over = 0; const isFiles = e => e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', e => { if (isFiles(e)) { e.preventDefault(); over++; document.body.classList.add('dropping'); } });
addEventListener('dragleave', e => { if (isFiles(e) && --over <= 0) { over = 0; document.body.classList.remove('dropping'); } });
addEventListener('dragover', e => { if (isFiles(e)) e.preventDefault(); });
addEventListener('drop', e => { if (!isFiles(e)) return; e.preventDefault(); over = 0; document.body.classList.remove('dropping'); if (!document.body.classList.contains('waiting')) dropped(e.dataTransfer.files); });
addEventListener('beforeunload', e => { if (unsaved()) { save().catch(() => {}); e.preventDefault(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (unsaved()) save().catch(() => {}); if (piece && view === 'piece') keepBench(); } else look().catch(() => {}); });
let resizeTimer; new ResizeObserver(() => { clearTimeout(resizeTimer); chip(); resizeTimer = setTimeout(roughBench, 160); }).observe($('#slab'));
page.addEventListener('scroll', () => keepBench(), { passive: true });
others?.addEventListener('message', e => { if (core && e.data.disk === core.disk.id && !core.disk.practice) { lastWall = 0; refreshTray().catch(() => {}); } });
setInterval(() => look().catch(() => {}), 2500);
begin().catch(trouble);
