# Notes

How the game works in detail, how it is measured, and what is known to be weak. For finding your way in the code, start with the
[guide](.claude/skills/night-shift/SKILL.md).

One question is behind it: is "give each elf its orders, press GO, watch it work or fall apart, fix one thing, press GO again" fun for a minute at a time?
One room, three elves, three jobs. Everything measured below comes from bots and from a scripted finger. That says whether the game is fair and works as
described, not whether it is fun.

## Rules

### Planning
- Time stands still while you plan. An order is a list of at most four checkpoints. Between them an elf always takes the shortest walk there is
  (`src/rules/ways.ts`, exact, round the corners of the pallets).
- **Drag from an elf:** it goes there. That starts the elf afresh, also if it had checkpoints; Undo brings them back. With orders to lose it takes a pull of
  28 px, on the elf itself. Without, 10 px is enough, and starting up to 72 px beside it.
- **Drag a checkpoint:** it moves. **Drag a way:** a new checkpoint in between. A dot in the middle of the ways of the elf used last shows where to pull. Drop
  a checkpoint on its neighbour or on its own elf, with the finger or with the checkpoint, and it is gone.
- **Tap a checkpoint:** wait there for GO, or not. **Tap the floor:** next checkpoint for the elf used last (its card has an outline). **Tap an elf:** its
  file, and it is now the elf used last. **Tap right on that elf's way:** a new checkpoint that waits there. Other elves' ways are only floor to a tap. A
  tap on or up to 22 px beside a flag is a tap on its checkpoint.
- What is already on the plan stays exactly as far from the finger as when it was touched. Only a new checkpoint from an elf floats above the finger: evenly
  more, up to 58 px at 160 px from the start. It depends on where the finger is, not on how it got there, so a finger that comes back takes any drag back. The
  ring on the floor is where the elf will stand.
- The filled area is what the elf reaches from its first post, a dashed edge what it reaches from later ones.
- Times count from the start, or as `GO +2.0 s` from the press that sends the elf on. Being hit holds an elf up; no time on the plan includes that.
- Undo goes back through every change of this job's plan (40 steps, not saved). Clear can be undone too. Both keep their places once shown, dimmed when
  useless: otherwise GO would slide under a finger that taps once too often.

### The shift
- After GO the only controls are the GO signal, which shows only while somebody waits, Stop, Faster (3x, same result) and Pause.
- One press of the signal sends on everybody who is waiting at that moment. The next flag needs another press.
- Elves shoot by themselves, at a quarter of the rate while walking. Pallets stop walking and shots, but not bombs.
- Each elf wears two hard hats. Two hits cost the hats, the third puts the elf down.
- The manager blocks whatever comes from where he looks. When an elf goes down he stops for five seconds to fill in a form, and blocks nothing. That way, losing
  one elf does not doom the job.
- Same plan and same GO moments give the same shift, always.

| Job                  | Who comes                                                  | Lost when                |
| -------------------- | ---------------------------------------------------------- | ------------------------ |
| 1 Hold the exit      | 18 gingerbread from A at 0:03, 18 from B at 0:06, one exit | 7 get out                |
| 2 Two deliveries     | 5 toy soldiers from B at 0:03, 5 from A at 0:15, two exits | 2 get out                |
| 3 Performance review | the manager from A at 0:02, 10 gingerbread from B at 0:08  | he gets out, or 4 others |

### After a loss
- The plan is back after 1.25 s, with every order, the marks, and one sentence taken from what happened. GO answers 0.65 s after that, so a press meant for the
  lost shift does not start the same plan again and hide the reason.
- The checkpoint marked "Move me" is found by trying three other places for each one the elves had set out for (`src/rules/advice.ts`).
- If one elf's own orders explain the loss, that comes first. An elf that left too early or waited too long is marked where it waited: "Wait longer" or
  "Leave sooner" (on the card "Early" or "Late"). Another place may be needed as well.
- The words, the card and the mark always mean the same elf.

### Saves
Finished jobs, plans, tries and the volume are saved in the browser under `sth.squad.save`. The name is an old working name and stays, so nobody loses a plan. If
the page runs inside a Claude artifact, the save also goes to the player's storage there. Plans from before there were checkpoints were drawn lines. They
become checkpoints when they are read: the place of the flag, and the end of the line. The way in between is now the shortest one, so an old winning plan can end
differently.

## Bot numbers

`npm run bots` prints all of these. A **beginner** (`tools/bots.ts`) aims at the arrows on the floor, up to 1.3 m off, presses GO a little late, and
after a loss does what the sentence says. 600 beginners for each job.

|                                                              | Job 1 | Job 2 | Job 3 |
| ------------------------------------------------------------ | ----- | ----- | ----- |
| Doing nothing                                                | loses | loses | loses |
| Random checkpoints win (at most 25% on jobs 2 and 3)         | 37.2% | 6.5%  | 13.3% |
| Beginner wins (at least 85% in 2 tries, 60% in 4, 60% in 5)  | 99.2% | 92.5% | 94.0% |
| The same, but only drags the marked checkpoint               | 99.2% | 91.7% | 94.0% |
| Beginner wins on the first try                               | 93.5% | 56.8% | 33.0% |
| Clearly different plans (at least 4; the search stops at 12) | 12    | 12    | 12    |
| A good plan still wins if one elf drops out halfway          | 69%   | 81%   | 89%   |
| After a loss, dragging the marked checkpoint wins            | 90%   | 48%   | 55%   |
| After a loss, dragging one of another elf wins               | 60%   | 27%   | 34%   |

- The jobs were tuned while looking at these seeds. 1,000 seeds nobody had looked at (`SEED=5000000 RUNS=1000` in front) gave: beginner
  99.7%, 93.0%, 94.8%; dragging only 99.7%, 92.1%, 94.8%; random 39.8%, 8.1%, 15.2%.
- The row about an elf dropping out rests on only 45 plans for job 3.
- Job 2 and GO: ordinary posts win 14% if nobody moves on, and 84% if everybody does on GO.
- Failure sentences checked against a second look at the shift: 931 of 931 true.
- Ways: 3,000 of 3,000 touch nothing and reach both ends, and no shorter one was found (a search on a grid was allowed 3 cm, because it is rougher).
- Promised times: 2,900 of 2,900 arrivals within a thirtieth of a second, with random flags and presses and nobody being hit.
- Reach: 68,267 of 68,285 random spots are coloured exactly if the elf can hit them from there; 3,587 more lay too close to the edge to tell.
- Old plans: twelve from three older versions (`tools/old-plans.json`) open with every elf at most 1 cm away and every flag kept.

## Known weak spots

The percentages in this part were measured once, with a script that is not kept here.

**The jobs**
- **Waiting and extra checkpoints are never really needed, not even on job 2.** Completely random plans, 2,000 of each kind, tried once, win about as often with one
  checkpoint for each elf (56 / 10 / 20% on jobs 1 / 2 / 3) as with two (49 / 10 / 17%) or with a wait and GO in between (39 / 12 / 15%).
- **One plan wins all three jobs:** Dennis at (3.2, 12.6), Maureen at (-4.6, 6.9), Colin at (-0.4, 10.9), without a flag. It still does in 84% of cases when
  every elf stands up to half a metre off in each direction. Of random plans with one checkpoint each, about 2 in 100 win all three.
- Job 1 is easy on purpose, but a third of random plans win it, and so does one good place for Dennis alone.
- A hopeless job 3 can run on for a while; Faster and Stop shorten it.

**The plan**
- The dot of a checkpoint may be hidden by the thumb that drags it. The ring, the elf and the time stick out. A new checkpoint rises only slowly, so on a short
  walk the thumb may cover it.
- Twelve checkpoints at once take patience to read, and some times stay away for lack of room. With several close together, only the colour says which belongs to whom.
- Two checkpoints of one elf on the same spot hide each other. With checkpoints of two elves on one spot, a mark there does not show whose it is; the
  sentence and the card do.
- A checkpoint cannot be put right behind its neighbour or its elf: there it counts as dropped on it. "Remove" shows before the finger lets go.
- A flag on an elf's last checkpoint does nothing useful: GO shows for it, and pressing it moves nobody.
- The coloured reach misses narrow gaps between pallets.

**The words**
- "Clear" does not say that it means all three elves.
- Nothing shows where the manager was looking when he blocked, and his field of view is a dim red patch that is easy to miss.
- Nothing explains the gold stamp on the result sheet. The end note can use one joke twice.

**Not checked by anybody**
- A real thumb, Safari, frame rate on a slow phone, how it sounds (only that there is sound and that the slider changes it), and whether the jokes land.
- After a loss the search for the marked checkpoint holds the picture still for a moment. How long that is on a slow phone is not known.
