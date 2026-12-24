# Sleigh the Horde: Night Shift

**[Play it now](https://hemstreet.github.io/night-shift/)** on a phone or computer. Nothing to install, no account, no ads.

![The title, a plan in which Dennis has two numbered checkpoints, and the shift that follows, with gingerbread coming through door A.](public/preview.jpg)

Three elves, one loading dock, and a horde of gingerbread that wants to leave. Give Dennis, Maureen and Colin their orders, press GO, and watch it work
or fall apart. Then fix one thing and try again.

## How to play
The arrows on the floor show where they are heading: from a door to a green EXIT. Stop them before they get there.

- **Drag an elf** to where it should stand. It takes the fastest way round the pallets, and shoots by itself.
- **Tap the floor** to send the same elf on to a next checkpoint, up to four.
- **Tap a checkpoint** and the elf waits there with a flag, until you press GO a second time.
- **Drag a checkpoint** to move it. Drop it on its elf to remove it. Undo takes anything back.
- **Press GO.** If too many reach an EXIT, you are back at your plan, with a mark on the checkpoint that is most worth moving.

There are three jobs: gingerbread, then toy soldiers, then the manager. He blocks whatever comes from where he looks, so get somebody
behind him. Losing costs nothing but a few seconds. Plans are saved in your browser.

It is an early version, so expect changes. Humour: dry, dark and about terrible employers.

## For developers
You need [Node.js](https://nodejs.org) 22.18 or newer (not 23.0 to 23.5).

```bash
npm install
npm run dev
```

| Command | Does |
|---|---|
| `npm run dev` | play it on this computer, at http://localhost:5192 |
| `npm run phone` | play it on a phone on the same Wi-Fi |
| `npm run build` | make the page, in `dist/` |
| `npm run check` | look for mistakes in the code: types and layout. It does not test the game |
| `npm run format` | tidy the code |
| `npm run bots` | bots play thousands of shifts to test the rules and the difficulty |
| `npm run shots` | play the real page by touch in a hidden Chrome, and take pictures |
| `npm run release` | put it on the public page |

**New here?** Read the [guide](.claude/skills/night-shift/SKILL.md): where things are, how they fit together, how to debug and what to check. In
[Claude Code](https://claude.com/claude-code), open this folder and type `/night-shift`. [NOTES.md](NOTES.md) has the full rules, the measurements and
the known weak spots.

Made with [three.js](https://threejs.org) ([MIT licence](public/licences.txt), published with the game). Every model, picture and sound in the game is made in code.

Its sister game: [Snowball of Doom](https://hemstreet.github.io/sleigh-the-horde/) ([code](https://github.com/hemstreet/sleigh-the-horde)).

## Licence
[MIT](LICENSE). Use it, change it, share it: just keep the copyright notice, so people know where it came from.
