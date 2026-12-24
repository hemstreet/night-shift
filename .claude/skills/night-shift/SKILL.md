---
name: night-shift
description: Get up to speed on Sleigh the Horde - Night Shift, the phone game in this repo about planning routes for three elves on a loading dock, then run, change, debug, test and release it. Use when starting work here, when asked how the game or its code works, or before changing its rules, jobs, elves, looks, sounds, words, saving or checks.
---

# Working on Night Shift

A phone game. You plan routes with checkpoints for three elves (Dennis, Maureen, Colin), press GO, and watch them defend a loading dock from gingerbread.
It goes wrong, you fix the plan, you try again. Three.js, TypeScript and Vite. No server, and no art or sound files: everything is made in code.

If you were asked to explain the project, read this page, then `src/rules/jobs.ts`, `src/rules/staff.ts` and "Rules" in `NOTES.md`, and answer in plain
words.

## Start
```bash
npm install
npm run dev        # play it on this computer: http://localhost:5192
npm run phone      # play it on a phone on the same Wi-Fi, port 5193 (Ctrl+C stops it)
```

## Where things are
| To change | Open |
|---|---|
| The three jobs: who comes, from which door, when, how many may leave | `src/rules/jobs.ts` |
| The elves: range, damage, walking speed, tools; hard hats (the same number for all three) | `src/rules/staff.ts` |
| The room: doors, exits, pallets, where the elves start | `src/rules/room.ts` |
| What happens in one tick of a shift | `src/rules/shift.ts` (start here), then `crowd.ts` (gingerbread, manager) and `shooting.ts` |
| What a plan is, and how long each walk takes | `src/rules/plan.ts`; every edit a finger can make: `src/rules/edit.ts` |
| The fastest way for an elf (exact); the way of a crowd (on a grid) | `src/rules/ways.ts`; `src/rules/paths.ts` |
| Measuring lines, and finding a place to stand; the coloured area an elf reaches | `src/rules/route.ts`; `src/rules/reach.ts` |
| Why a shift was lost; which checkpoint is marked | `src/rules/verdict.ts`; `src/rules/advice.ts` |
| The flow: plan, GO, watch, ending, pause | `src/game.ts`, started by `src/main.ts`; Undo: `src/history.ts` |
| What a finger means | `src/ui/grips.ts` (what is under it), `src/ui/pencil.ts` (what the drag or tap does) |
| Words over the room: times, marks, titles | `src/ui/read-outs.ts`, placed by `tags.ts` (labels) and `badges.ts` (numbers) in the same folder; jokes and fixed sentences: `src/ui/words.ts` |
| The buttons and staff cards; when buttons rest; the paper sheets; the hand that shows what to do | `src/ui/panel.ts`; `src/ui/plan-buttons.ts`; `src/ui/sheet.ts`; `src/ui/hint.ts` |
| Page layout and styling | `index.html`, `src/style.css` |
| Camera, lamps, from finger to floor and back | `src/view/stage.ts` |
| Putting one picture together | `src/view/world.ts`, then `crew.ts` (elves), `horde.ts`, `shots.ts`, `plan-lines.ts`, `effects.ts`, `doors.ts`, `dock.ts` in the same folder. `batch.ts` draws many copies of one shape |
| Shapes; what they are made of | `src/view/models.ts`; `src/view/materials.ts` |
| Sounds and music | `src/view/audio.ts` |
| Saving | `src/save.ts` (what), `src/store.ts` (where) |
| Bots and checks | `tools/` |

## How it fits together

### From finger to rules
1. A finger comes down. `Pencil` asks `gripAt()` what is under it: a checkpoint, an elf, a way, or only floor.
2. While it moves, `Pencil.draftFor()` makes a `draft`: the orders as they would be if you let go now. The plan stays as it was.
3. On every frame `Game.frame()` hands the draft to `World.draw()`. `World.drawPlan()` in `src/view/world.ts` takes it instead of that elf's saved order, asks
   `routeOf()` for the walk, and `PlanLines.drawLine()` in `src/view/plan-lines.ts` puts that on the floor.
4. Letting go calls `Game.give()`. It puts the new `Order` in the plan, remembers the old plan for Undo, and saves.

An `Order` is a list of checkpoints and is never changed in place: each edit makes a new one. `routeOf()` turns it into the walk, and works that out only
once for each order. The rules, the lines on the floor and the seconds in the labels all come from `routeOf()`, so what is promised is what happens.

### From rules to picture
1. GO calls `Game.go()`, which makes a `Shift`: all there is to know about the shift that is on.
2. `Game.frame()` runs on every screen refresh. It calls `step(shift)` for every 1/30 second that has gone by: doors, elves walk, crowd moves, elves shoot,
   bombs land, and then: lost, covered, or go on?
3. The rules write down what happened in `shift.happenings`. `World.show()` answers with particles and `Game.hear()` with sound.
4. `World.draw()` draws the shift, a little between the last two steps, so it looks smooth.
5. When it is over, `Game.finish()` shows the last picture. After a loss `explain()` finds the reason in `shift.facts`, and the plan comes back with marks.

**The rules never touch the screen.** `src/rules` has no Three.js, no page and no `Math.random`, so bots can play thousands of shifts without a browser, and
the same plan with GO at the same ticks always gives the same shift. Keep it like that.

### Reading the code
- In the room, `x` is to the right and `d` is the distance away from the camera, both in metres. In Three.js that is `x` and `z = -d`; `y` is up.
- `who` is an elf: 0 Dennis, 1 Maureen, 2 Colin. `stop` is a checkpoint of that elf, from 0; -1 means the elf itself. `job` counts from 0 too.
- `reading` is the elf whose file is open, `chosen` the elf used last. `busy` comes from both, or else from the last failure: it is the elf that a tap on
  the floor is for, and that stands out on the plan.
- A `Point` is a place on the floor, in metres. A `PagePoint` is a place on the page, in pixels.
- A "way" is a walk with corners. A "flag" is a checkpoint with `waits: true`. A "stand" is a checkpoint where the elf stands still.
- Times in the rules are ticks, 30 to a second, except where a comment says seconds.

## Debug
- Open the browser's developer tools. Breakpoints work on the real TypeScript, on the public page too. Good places: `step()` in `src/rules/shift.ts`,
  `gripAt()` in `src/ui/grips.ts` (a finger comes down), `Pencil.draftFor()` in `src/ui/pencil.ts` (every move of a drag), `Game.give()` in `src/game.ts`
  (new orders).
- With `?debug=1` in the address, `game` in the console is the running game: `game.plan`, `game.shift.enemies`, `game.shift.facts`, `game.verdict`,
  `game.startJob(2)`.
- **Tick by tick:** `game.isPaused = true` during a shift freezes it without the pause sheet. Then `game.advance()` plays 1/30 second each time.
- **Replay a plan.** A plan and the ticks at which GO was pressed are all it takes. After a loss use `game.lostShift`, after a win `game.shift`:
  ```js
  copy(JSON.stringify([game.kept.job, game.lostShift.plan, game.lostShift.signals]))
  ```
  Put that text in place of `REPLAY` (an example is filled in), on the page:
  ```js
  REPLAY = [0, [{ stops: [{ x: 4, d: 8.25, waits: true }] }, { stops: [] }, { stops: [] }], [300]];
  [job, plan, signals] = REPLAY;
  game.kept.plans[job] = plan;
  game.startJob(job);
  game.go();
  while (game.mode === 'watch') {
    if (signals.includes(game.shift.tick)) game.signal();
    game.advance();
  }
  ```
  or without a browser, in the project folder:
  ```bash
  node --no-warnings --input-type=module -e "
  import { playThrough } from './src/rules/shift.ts';
  import { explain } from './src/rules/verdict.ts';
  const REPLAY = [0, [{ stops: [{ x: 4, d: 8.25, waits: true }] }, { stops: [] }, { stops: [] }], [300]];
  const shift = playThrough(...REPLAY);
  console.log(shift.outcome, shift.tick, shift.facts, shift.outcome === 'lost' ? explain(shift).sentence : '');
  "
  ```

## Change it safely
1. `npm run format` tidies the code, `npm run check` finds type and layout mistakes, but does not test the game. One statement per line, whole words for names.
2. **Changed a rule or a number?** `npm run bots` (one to a few minutes). One part: `node --no-warnings tools/checks.ts beginners`. The parts:
   `doingNothing randomPlans beginners oneElf differentPlans ideas losses sameAgain routes signals reach edits oldPlans sentences advice`.
   `SEED=5000000 RUNS=1000` in front plays `randomPlans` and `beginners` on seeds nobody tuned the jobs on.
3. **Changed anything a player sees or touches?** `npm run shots` (about ten minutes) plays the built page with a finger at three phone sizes. Pictures land in
   `shots/`: look at them. One part, after `npm run build`: `node --no-warnings tools/shots.ts signal`. The parts are the names in `tools/shots.ts`,
   `tools/checkpoint-shots.ts`, `tools/aiming-shots.ts` and `tools/packed-shots.ts`. It needs Google Chrome, and stays silent and out of sight.
   `PORT=5400` in front lets a second one run beside it. Some parts measure time, so a very busy computer can make them fail: run that part again alone.
   `reopening` is skipped unless `PACKED=<file.html>` names the whole game packed into one HTML file.
4. Say what you checked and what you did not. Only a person with a phone can judge fun, feel and sound.

`tools/bots.ts` holds the pretend players. Do not change them to make a number pass. `node --no-warnings tools/plans.ts` prints good plans for each job.

### Common jobs
| To | Change | Then run |
|---|---|---|
| Make a job easier or harder | `JOBS` in `src/rules/jobs.ts`. Then bring the job table and the bot numbers in `NOTES.md` up to date | `npm run bots`, shots `firstJob signal manager` (they win with fixed plans) |
| Add a job | At the end of `JOBS`: saves hold one entry for each, in that order. Also a line in `HOME` in `src/ui/words.ts` and in `targets` in `beginners()` in `tools/checks.ts`, and the job table and bot numbers in `NOTES.md` | `npm run bots`, `npm run shots` |
| Change an elf or a tool | `src/rules/staff.ts`, and how it shoots in `src/rules/shooting.ts`. Then the bot numbers in `NOTES.md` | `npm run bots`, shots `firstJob signal manager` |
| Move a door, an exit or a pallet | `src/rules/room.ts`. Doors, exits and pallets are drawn from there. The walls and kerbs in `src/view/dock.ts` and the edge of the floor in `src/view/pictures.ts` are not | `npm run bots`, `npm run shots` |
| Change what a finger does | The distances at the top of `src/ui/grips.ts` and `src/ui/pencil.ts` | `npm run shots`; `tools/aiming-shots.ts` has the slips and near misses |
| Add something that happens | A line in `Happening` in `src/rules/shift.ts`, a `push` where it happens, then answers in `World.show()` and `Game.hear()` | `npm run bots` |
| Add a sound | `sounds` in `src/view/audio.ts`, then call it in `src/game.ts` | shots `sound` |
| Change a joke or a sentence | `src/ui/words.ts`, `src/rules/verdict.ts`, `file` in `src/rules/staff.ts`, `brief` in `src/rules/jobs.ts`. It must fit on two lines of a small phone | `sentences` in the checks, shots `longWords failure` |
| Change a shape | `src/view/models.ts`: parts with a colour, a place and a material, joined into one | shots `firstJob manager`, and look |
| Add a material | A number, a line in `SURFACES` and a painter at the end of each list in `src/view/materials.ts` | the same |
| Save a new field | `Kept`, `fresh()` and `read()` in `src/save.ts`. Old saves must still open | shots `saving oldSaves` |

### Saves
They live in the browser under `sth.squad.save`, an old working name. **Never change it**: everybody's plans are there, also those made when the game was at
an earlier address of the same site. A plan from before there were checkpoints is a drawn line; `src/rules/old-plans.ts` still reads those.

## Decisions already made
- **The whole room is always visible.** No zooming, no camera that moves. You plan with everything in sight.
- **The picture never shakes.** A hit is a ring, some crumbs and a sound.
- **Elves take the fastest way.** You place checkpoints, you do not draw squiggles. An early version had drawn lines.
- **Losing is cheap.** Back at the plan in under two seconds, nothing lost, with one true sentence about why and a mark on what to change.
- **Same plan, same shift.** No luck. When it goes differently, that is because the plan or GO was different.
- **Undo for everything.** A slip never costs a plan.
- **The jokes are about terrible employers**, dry and dark. Never about race, ethnicity, nationality, religion, gender, sexuality, disability, mental health
  or bodies, and no real people or brands.
- **No ads, no accounts, no tracking.**
- It must run on a phone, upright, with one thumb. Text of at least 14 px, buttons of at least 44 px.

## Release
`main` is the code; the branch `gh-pages` holds only the built page. Release only if you were asked to. Commit, push `main`, then `npm run release`: it refuses
work that is not committed or pushed, and a build with a path of your computer in it. The branch is public and so is the email address on its commits, so it
also refuses unless `git config user.email` is your noreply address from GitHub (Settings, Emails). After about a minute, open https://hemstreet.github.io/night-shift/
and play it.

The very first release makes the branch. After that, once: GitHub, Settings, Pages, deploy from the branch `gh-pages`, folder `/ (root)`.

`NOTES.md` has the full rules, the bot results and the known weak spots.
