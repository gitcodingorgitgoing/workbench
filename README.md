<p align="center"><img src="icon.png" width="140" alt="Workbench icon: a purple note on a chipped stone bench"></p>

# Workbench

[![Buy Me A Coffee](https://img.shields.io/badge/Buy_Me_A_Coffee-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/spiderdum9d) [![Sponsor](https://img.shields.io/badge/Sponsor-EA4AAA?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/gitcodingorgitgoing)

**One note on the bench. Three tools beside it.**

Workbench is a single HTML file for reading, writing and filing the Markdown notes in your Obsidian vault, or in any other folder. No install and no account.

You don't switch between apps or windows. The note stays where it is, and you change the tool in your hand.

![Workbench with a note on the bench, the three tools on the left, the wall on the right and loose notes in the tray below](images/read.png)

## The three tools

| Tool | Key | What it does |
| --- | --- | --- |
| **Read** | `1` | Shows the finished page. This tool has no way to change your note. |
| **Write** | `2` | Click any line and type. It saves by itself. |
| **Place** | `3` | Puts the note in a folder of your vault. |

While you are typing, use `Alt+1`, `Alt+2` and `Alt+3`.

## Around the bench

- **The tray** holds loose notes, the ones without a home yet. Drop `.md` or `.txt` files anywhere to add them.
- **The wall** is your vault. Type to search by name, `#tag` or the words inside your notes.
- **Old versions** keeps a copy before anything is changed, replaced or thrown away. **Put back** returns it.
- **Links** like `[[this one]]` open the note they point to, and one step takes you back.
- **Themes:** Night, Slate and Cave.

If a folder already has a note with the same name, you see both side by side before you decide.

![The Place tool, with the folders of the vault around the note](images/place.png)

## Quick start

1. Download `Workbench.html`: click the file above, then the **Download raw file** button.
2. Open it in **Chrome or Edge** on a computer. It starts with made-up notes to practice on.
3. To use your own notes, open **Settings**, click **Open a vault**, pick your folder, and allow the browser to save there.

## Good to know

- **This is the first version.** It has been tested on practice notes. Keep a backup of your vault, as you would with any new tool.
- **Browsers:** Firefox and Safari can't open folders this way. The practice notes may still work there.
- **Hidden folder:** Workbench makes a `.workbench` folder in your vault for loose notes and old versions. Old versions are never deleted by themselves.
- **Emoji folders:** Chrome hides folders with joined emoji in their names, such as 👨‍🍳, so they don't show on the wall.
- **Very long notes:** a note of about 200 KB can take 2 seconds to open.
- **Not in it yet:** math and code colors.
- **Privacy:** your notes stay on your computer. If a note shows a picture from the web, your browser loads it from there. You can turn that off in **Settings**.

## Shortcuts

| Keys | What they do |
| --- | --- |
| `/` or `Ctrl+K` | Open the wall |
| `Alt+N` | New note |
| `Alt+O` | Old versions |
| `Alt+Left` | Back to the last note |
| `Esc` | Put the tool down and read |

## Windows shortcut with the Workbench icon (optional)

Windows shows every `.html` file with your browser's icon. To get the Workbench icon:

1. Put `Workbench.html`, `workbench.ico` and `Make Workbench shortcut.cmd` in the same folder.
2. Double-click the `.cmd` file. It creates a **Workbench** shortcut, which you can move to your desktop.

Nothing is installed. Windows may warn you about a downloaded `.cmd` file. You can open it in Notepad first to see what it does. If you move the folder, run it again.

## Changing the code

You only need the `source` folder if you want to change the app. Run `python source/build.py` to put `Workbench.html` together again. The tests need Node 22 and Chrome on Windows: `node source/tests/run.js`.

Built with [marked](https://github.com/markedjs/marked) and [DOMPurify](https://github.com/cure53/DOMPurify).

This project is not affiliated with Obsidian.

## License

[MIT](LICENSE) for this project's own code. The two libraries keep [their own licenses](source/libraries/LICENSES.txt).
