// The core: files, old versions, and what each tool is able to do. Nothing here draws anything.

const parts = p => p.split('/').filter(Boolean);
const dirOf = p => parts(p).slice(0, -1).join('/');
const fileOf = p => parts(p).pop() || '';
const nameOf = p => fileOf(p).replace(/\.md$/i, '');
const join = (...p) => p.filter(Boolean).join('/');
const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/* ---------- Two kinds of disk with the same abilities ---------- */

// Text that isn't valid UTF-8 can be read, but never saved over: that would damage it.
function decode(buffer) {
  try { return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer), odd: false }; }
  catch { return { text: new TextDecoder('windows-1252').decode(buffer), odd: true }; }
}

function folderDisk(root) { // a real folder on the computer
  const dir = async (path, create = false) => {
    let d = root;
    for (const n of parts(path)) d = await d.getDirectoryHandle(n, { create });
    return d;
  };
  const file = async (path, create = false) => (await dir(dirOf(path), create)).getFileHandle(fileOf(path), { create });
  const missing = e => e.name === 'NotFoundError' || e.name === 'TypeMismatchError';
  return {
    name: root.name, id: 'vault:' + root.name,
    async list(path) {
      const out = [];
      for await (const [name, h] of (await dir(path)).entries()) out.push({ name, dir: h.kind === 'directory' });
      return out;
    },
    async read(path) {
      const f = await (await file(path)).getFile();
      return { ...decode(await f.arrayBuffer()), time: f.lastModified };
    },
    async time(path) { return (await (await file(path)).getFile()).lastModified; },
    async blob(path) { return (await file(path)).getFile(); },
    async exists(path) {
      try { await file(path); return true; } catch (e) { if (missing(e)) return e.name === 'TypeMismatchError'; throw e; }
    },
    async write(path, text) {
      const w = await (await file(path, true)).createWritable();
      try { await w.write(text); await w.close(); } catch (e) { await w.abort().catch(() => {}); throw e; }
    },
    async makeFolder(path) { await dir(path, true); },
    async remove(path) { await (await dir(dirOf(path))).removeEntry(fileOf(path)); },
  };
}

function practiceDisk(files, folders, changed = () => {}) { // a made-up vault, kept in the browser
  const all = new Map(files), dirs = new Set(folders);
  const find = path => all.has(path) ? path : [...all.keys()].find(k => k.toLowerCase() === path.toLowerCase());
  const need = path => { const k = find(path); if (!k) throw Object.assign(new Error('not found'), { name: 'NotFoundError' }); return all.get(k); };
  const addDirs = path => { const p = parts(path); p.forEach((_, i) => dirs.add(p.slice(0, i + 1).join('/'))); };
  for (const k of all.keys()) addDirs(dirOf(k));
  const done = () => changed([...all], [...dirs]);
  return {
    name: 'Practice vault', id: 'practice', practice: true,
    async list(path) {
      const here = p => dirOf(p) === path;
      return [...[...dirs].filter(d => d && here(d)).map(d => ({ name: fileOf(d), dir: true })), ...[...all.keys()].filter(here).map(f => ({ name: fileOf(f), dir: false }))];
    },
    async read(path) { return { ...need(path), odd: false }; },
    async time(path) { return need(path).time; },
    async blob() { throw new Error('no pictures in the practice vault'); },
    async exists(path) { return !!find(path); },
    async write(path, text) { all.set(find(path) || path, { text, time: Date.now() }); addDirs(dirOf(path)); done(); },
    async makeFolder(path) { addDirs(path); done(); },
    async remove(path) { need(path); all.delete(find(path)); done(); },
  };
}

/* ---------- The bench's own keeping: loose notes, old versions, tools ---------- */

const LOOSE = '.workbench/loose', OLD = '.workbench/old';
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

function safeName(name) { // a name that Windows accepts and that Obsidian can link to
  let n = name.replace(/\.md$/i, '').replace(/[\\/:*?"<>|#^[\]\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '');
  if (n.length > 120) n = [...n].slice(0, 110).join('').trim();
  return !n ? 'New note' : RESERVED.test(n) ? n + ' note' : n;
}

function makeCore(disk) {
  let line = Promise.resolve(); // changes happen one after another, never at the same time
  const inTurn = job => { const r = line.then(job); line = r.catch(() => {}); return r; };
  const isLoose = path => path.startsWith(LOOSE + '/');

  async function writeAndCheck(path, text) {
    await disk.write(path, text);
    if ((await disk.read(path)).text !== text) throw new Error('the file on the disk is not what was written');
  }
  async function freePath(folder, name) {
    for (let i = 1; ; i++) {
      const p = join(folder, (i === 1 ? name : `${name} ${i}`) + '.md');
      if (!await disk.exists(p)) return p;
    }
  }

  // An old version is stored and read back before anything else happens. If this fails, the change doesn't happen.
  let count = 0;
  async function keep(kind, path, text, more = {}) {
    const time = Date.now(), id = `${new Date(time).toISOString().replace(/[:.]/g, '-')}-${String(count++ % 1000).padStart(3, '0')}${Math.random().toString(36).slice(2, 5)}`;
    try {
      await writeAndCheck(`${OLD}/${id}.md`, text);
      await writeAndCheck(`${OLD}/${id}.json`, JSON.stringify({ kind, path, time, size: text.length, ...more }));
    } catch (e) { throw new Error('The old version could not be kept, so nothing was changed. ' + e.message); }
    return id;
  }

  async function load(path) {
    const { text: raw, time, odd } = await disk.read(path);
    const crlf = (raw.match(/\r\n/g) || []).length, lf = (raw.match(/\n/g) || []).length;
    const bom = raw.startsWith('\ufeff') ? '\ufeff' : ''; // an invisible mark some editors put first
    return { path, raw, time, odd, bom, eol: crlf > lf / 2 ? '\r\n' : '\n', text: raw.slice(bom.length).replace(/\r\n/g, '\n'), keptAt: 0 };
  }

  // Change one note. Returns what else happened, if anything did.
  const change = (piece, text) => inTurn(async () => {
    if (text === piece.text) return '';
    if (piece.odd) throw new Error('This file uses an older kind of text, so saving could damage it. Nothing was changed.');
    const raw = piece.bom + (piece.eol === '\n' ? text : text.replace(/\n/g, piece.eol));
    let now = null, news = '';
    try { now = await disk.read(piece.path); } catch (e) { if (e.name !== 'NotFoundError') throw e; news = 'gone'; }
    if (now && now.text !== piece.raw) { await keep('outside', piece.path, now.text); news = 'outside'; piece.keptAt = Date.now(); }
    else if (now && now.text && Date.now() - piece.keptAt > 10 * 60e3) { await keep('changed', piece.path, now.text); piece.keptAt = Date.now(); }
    await writeAndCheck(piece.path, raw);
    Object.assign(piece, { raw, text, time: await disk.time(piece.path) });
    return news;
  });

  // Put a copy of the piece in one folder. It can't change a letter: it writes exactly what is on the disk.
  const place = (piece, folder, name, answer) => inTurn(async () => {
    let to = join(folder, safeName(name) + '.md');
    if (to.toLowerCase() === piece.path.toLowerCase()) return { same: true };
    const { text } = await disk.read(piece.path);
    if (await disk.exists(to)) {
      if (!answer) return { taken: to, theirs: (await disk.read(to)).text, yours: text };
      if (answer === 'both') to = await freePath(folder, safeName(name));
      else await keep('replaced', to, (await disk.read(to)).text);
    }
    await writeAndCheck(to, text);
    if (isLoose(piece.path)) {
      await keep('placed', to, text, { from: piece.path });
      await disk.remove(piece.path);
    }
    return { placed: to };
  });

  const rename = (piece, name) => inTurn(async () => { // loose notes only: a placed note may have links to it
    if (!isLoose(piece.path)) throw new Error('Only loose notes can be renamed here.');
    const wanted = safeName(name);
    if (wanted === nameOf(piece.path)) return piece.path;
    const { text } = await disk.read(piece.path);
    const to = await freePath(LOOSE, wanted);
    await writeAndCheck(to, text);
    await disk.remove(piece.path);
    return piece.path = to;
  });

  // A tool is a set of abilities. The glass has none, so there is nothing to call by accident.
  function pickUp(tool, piece) {
    let held = true;
    const only = job => (...a) => held ? job(...a) : Promise.reject(new Error('That tool was put down.'));
    const can = tool === 'tag' ? { change: only(text => change(piece, text)), rename: only(name => rename(piece, name)) }
      : tool === 'arrow' ? { place: only((folder, name, answer) => place(piece, folder, name, answer)), makeFolder: only(path => disk.makeFolder(path)) }
      : {};
    return Object.freeze({ tool, can: Object.freeze(can), putDown() { held = false; } });
  }

  async function names(folder, pattern) {
    try { return (await disk.list(folder)).filter(e => !e.dir && pattern.test(e.name)).map(e => e.name); }
    catch (e) { if (e.name === 'NotFoundError') return []; throw e; }
  }

  return {
    disk, load, pickUp, isLoose,
    async tray() { // newest first
      const all = await Promise.all((await names(LOOSE, /\.md$/i)).map(async n => ({ path: `${LOOSE}/${n}`, time: await disk.time(`${LOOSE}/${n}`).catch(() => 0) })));
      return all;
    },
    addLoose: (name, text = '') => inTurn(async () => {
      const path = await freePath(LOOSE, safeName(name));
      await writeAndCheck(path, text);
      return path;
    }),
    throwAway: path => inTurn(async () => {
      if (!isLoose(path)) throw new Error('Only loose notes can be thrown away here.');
      await keep('thrown', path, (await disk.read(path)).text);
      await disk.remove(path);
    }),
    async oldVersions() {
      const metas = await Promise.all((await names(OLD, /\.json$/)).map(async n => {
        try { return { id: n.slice(0, -5), ...JSON.parse((await disk.read(`${OLD}/${n}`)).text) }; } catch { return null; }
      }));
      return metas.filter(Boolean).sort((a, b) => b.time - a.time);
    },
    oldText: async id => (await disk.read(`${OLD}/${id}.md`)).text,
    putBack: old => inTurn(async () => {
      const { text } = await disk.read(`${OLD}/${old.id}.md`);
      if (old.kind === 'thrown') {
        const path = await freePath(LOOSE, nameOf(old.path));
        await writeAndCheck(path, text);
        return path;
      }
      if (old.kind === 'placed') { // back to the tray, as it is now
        const now = (await disk.read(old.path)).text, path = await freePath(LOOSE, nameOf(old.path));
        await writeAndCheck(path, now);
        await disk.remove(old.path);
        return path;
      }
      if (await disk.exists(old.path)) {
        const now = (await disk.read(old.path)).text;
        if (now !== text) await keep('changed', old.path, now);
      }
      await writeAndCheck(old.path, text);
      return old.path;
    }),
    // The wall. Only a memory of the vault: it can be thrown away and read again at any time.
    async readWall(step = () => {}) {
      const folders = [], notes = [], pictures = new Map();
      let row = [''];
      while (row.length) {
        const next = [];
        for (let i = 0; i < row.length; i += 12) {
          await Promise.all(row.slice(i, i + 12).map(async at => {
            let found; try { found = await disk.list(at); } catch { return; }
            for (const e of found) {
              if (e.name.startsWith('.') || e.name === 'node_modules') continue;
              const path = join(at, e.name);
              if (e.dir) { folders.push(path); next.push(path); }
              else if (/\.md$/i.test(e.name)) notes.push({ path, name: nameOf(path), low: nameOf(path).toLowerCase() });
              else if (/\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(e.name) && !pictures.has(e.name.toLowerCase())) pictures.set(e.name.toLowerCase(), path);
            }
          }));
          step(notes.length);
        }
        row = next;
      }
      folders.sort(byName); notes.sort((a, b) => byName(a.name, b.name));
      return { folders, notes, pictures };
    },
  };
}
