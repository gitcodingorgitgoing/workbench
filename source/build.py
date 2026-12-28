"""Puts the workbench together as one file. Run: python build.py"""
import json, pathlib, re, urllib.parse
SRC = pathlib.Path(__file__).resolve().parent
read = lambda p: pathlib.Path(p).read_text(encoding='utf-8')
T = json.loads(read(SRC / 'themes.json'))
def symbol(name, new):
    s = re.sub(r'(id="|url\(#)', lambda m: m[0] + new + '-', read(SRC / f'icons/{name}.svg'))
    box = re.search(r'viewBox="([^"]+)"', s)[1]
    return f'<symbol id="i-{new}" viewBox="{box}">' + s[s.index('>') + 1:s.rindex('</svg>')] + '</symbol>'
G = 'stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" fill="none"'
def mark(name, path): return f'<symbol id="m-{name}" viewBox="0 0 24 24"><path d="{path}" stroke="var(--cut)" transform="translate(-.6 -.7)" {G}/><path d="{path}" stroke="currentColor" {G}/></symbol>'
marks = {n: re.search(r' d="([^"]+)"', read(SRC / f'icons/mark-{n}.svg'))[1] for n in ('folder', 'close', 'back', 'settings')}
marks['flake'] = 'M12.5 2.5L18 9L15.5 19L9 21.5L5.5 12Z M12.5 2.5L11 12.5L5.5 12 M11 12.5L15.5 19'
icons = ''.join(symbol(a, b) for a, b in [('viewer', 'glass'), ('tagpad', 'tag'), ('note-drop', 'arrow'), ('vault', 'vault'), ('dashboard', 'mascot')]) + ''.join(mark(*m) for m in marks.items())
extra = {'night': ('1f1b25', '0d0b10', 'b09a6d', '1a120a'), 'slate': ('1b232a', '10161b', '8b9daa', '0f151a'), 'cave': ('201b11', '14100a', 'aa9c73', '1a140a')}
themes = ''.join(f'[data-theme={t}]{{' + ''.join(f'--{k}:#{v};' for k, v in {**T[t], **dict(zip(('sheen', 'trough', 'tagface', 'tagink'), extra[t]))}.items()) + '}' for t in T)
practice = {'files': [], 'folders': ['Cooking', 'Garden', 'Health', 'Reading', 'Projects/Shelf', 'Projects/Trip']}
for part in re.split(r'^@@ ', read(SRC / 'practice.txt'), flags=re.M)[1:]:
    path, text = part.split('\n', 1); practice['files'].append([path.strip(), text.strip() + '\n'])
app = '\n'.join(read(SRC / f) for f in ('core.js', 'page.js', 'app.js'))
app = re.sub(r'/\*PRACTICE\*/.*?/\*END\*/', lambda _: json.dumps(practice, ensure_ascii=False).replace('</', '<\\/'), app)
html = read(SRC / 'index.html')
for key, value in {'<!--ICONS-->': icons, '/*STYLE*/': read(SRC / 'style.css').replace('/*THEMES*/', themes), '/*FAVICON*/': 'data:image/svg+xml,' + urllib.parse.quote(re.sub(r' (width|height|style|role|aria-label)="[^"]*"', '', read(SRC / 'icons/workbench-small.svg'), count=5)),
                   '/*MARKED*/': read(SRC / 'libraries/marked.js'), '/*PURIFY*/': read(SRC / 'libraries/dompurify.js'), '/*APP*/': app}.items():
    assert html.count(key) == 1, key
    html = html.replace(key, value)
(SRC.parent / 'Workbench.html').write_text(html, encoding='utf-8', newline='\n')
print('Workbench.html', round(len(html.encode()) / 1000), 'KB')
