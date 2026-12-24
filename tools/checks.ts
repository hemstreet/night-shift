// npm run bots: everything the rules promise, tested without a screen.
//   node tools/checks.ts [part ...]   Without a part, all of them run, two at a time. Exits with 1 if one fails.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { JOBS, wayOf } from '../src/rules/jobs.ts';
import { STARTS, isFree, type Point } from '../src/rules/room.ts';
import { ELF_RADIUS, lengthOf, pointAlong } from '../src/rules/route.ts';
import { emptyPlan, readPlan, type Plan } from '../src/rules/plan.ts';
import {
  everybodyHome,
  giveSignal,
  playThrough,
  startShift,
  step,
  TICKS,
  type Shift,
} from '../src/rules/shift.ts';
import { explain, type Cause } from '../src/rules/verdict.ts';
import { hitElf } from '../src/rules/crowd.ts';
import { STAFF } from '../src/rules/staff.ts';
import * as bots from './bots.ts';
import * as checkpoints from './checkpoint-checks.ts';
import { describe, planFrom, readyThumb, search } from './plans.ts';

const RUNS = Number(process.env.RUNS) || 600;
/** SEED=1000000 plays on seeds nobody has looked at. */
const FIRST_SEED = Number(process.env.SEED) || 20_000;
let failures = 0;

const shareOf = (count: number) => count / RUNS;
const percent = (share: number) => `${(share * 100).toFixed(1)}%`;

function expect(isTrue: boolean, what: string): void {
  if (!isTrue) failures++;
  console.log(`${isTrue ? 'ok    ' : 'FAILED'} ${what}`);
}

function doingNothing(): void {
  JOBS.forEach((job, number) => {
    const shift = bots.play(number, emptyPlan(), bots.asleep);
    expect(shift.outcome === 'lost', `${job.name}: doing nothing loses (${shift.outcome})`);
  });
}

function randomPlans(): void {
  JOBS.forEach((job, number) => {
    let wins = 0;
    for (let seed = 1; seed <= RUNS; seed++) {
      const next = bots.random(FIRST_SEED + 10_000 + seed);
      const shift = bots.play(number, bots.randomPlan(next), bots.randomThumb(next));
      if (shift.outcome === 'covered') wins++;
    }
    const share = wins / RUNS;
    const what = `${job.name}: random plans win ${percent(share)}`;
    if (number === 0) console.log(`       ${what} (no target on this job)`);
    else expect(share <= 0.25, `${what} (at most 25%)`);
  });
}

/** These seeds were looked at while the jobs were being tuned. NOTES.md has a run on fresh ones. */
function beginners(): void {
  // One for each job, in their order.
  const targets = [
    { tries: 2, share: 0.85 },
    { tries: 4, share: 0.6 },
    { tries: 5, share: 0.6 },
  ];
  const ways = [
    { does: 'starts the marked elf again', fix: bots.beginnerFix },
    { does: 'drags only the marked checkpoint', fix: bots.beginnerDrag },
  ];
  for (const { does, fix } of ways) {
    console.log(`       a beginner who ${does}:`);
    JOBS.forEach((job, number) => {
      const { tries, share } = targets[number];
      const wonOn = new Array(tries + 1).fill(0);
      for (let seed = 1; seed <= RUNS; seed++) {
        wonOn[bots.beginnerWins(FIRST_SEED + seed, number, tries, fix)]++;
      }
      const got = 1 - shareOf(wonOn[0]);
      const spread = wonOn.slice(1).map((count) => percent(shareOf(count)));
      expect(
        got >= share,
        `${job.name}: wins within ${tries} tries ${percent(got)} (at least ${percent(share)}; try by try ${spread.join(', ')})`,
      );
    });
  }
}

/** No single checkpoint may win every job: then there would be nothing left to plan. */
function oneElf(): void {
  STAFF.forEach((elf, who) => {
    const wins = JOBS.map(() => 0);
    let winsAll = 0;
    let places = 0;
    for (let d = 0; d <= 14; d += 0.5) {
      for (let x = -5; x <= 5; x += 0.5) {
        if (!isFree({ x, d }, ELF_RADIUS)) continue;
        places++;
        const plan = planFrom(STARTS.map((_, other) => (other === who ? [{ x, d }] : [])));
        const won = JOBS.map((_, job) => bots.play(job, plan, bots.asleep).outcome === 'covered');
        won.forEach((isWon, job) => isWon && wins[job]++);
        if (won.every(Boolean)) winsAll++;
      }
    }
    const words = wins.map((count, job) => `${count} win job ${job + 1}`).join(', ');
    expect(
      winsAll === 0,
      `${elf.name} alone with one checkpoint: of ${places} places ${words}, ${winsAll} win them all`,
    );
  });
}

function differentPlans(): void {
  JOBS.forEach((job, number) => {
    const { found } = search(number, 1500, 0.4, 77);
    expect(
      found.length >= 4,
      `${job.name}: ${found.length} clearly different plans that survive a nudge (at least 4, stops at 12)`,
    );
    for (const one of found.slice(0, 4)) console.log('        ', describe(one));
  });
}

/** Job 2 should ask for the GO signal, and job 3 for somebody behind the manager. */
function ideas(): void {
  const spotOn = (next: bots.Random, job: number, crowd: number): Point => {
    const way = wayOf(JOBS[job].crowds[crowd]);
    const spot = pointAlong(way, (0.25 + 0.55 * next()) * lengthOf(way));
    return { x: spot.x + next() * 2 - 1, d: spot.d + next() * 2 - 1 };
  };
  let staying = 0;
  let moving = 0;
  let together = 0;
  for (let seed = 1; seed <= RUNS; seed++) {
    const next = bots.random(40_000 + seed);
    const one = planFrom(STARTS.map(() => [spotOn(next, 1, next() < 0.5 ? 0 : 1)]));
    if (bots.play(1, one, bots.asleep).outcome === 'covered') staying++;
    const two = planFrom(STARTS.map(() => [spotOn(next, 1, 0), spotOn(next, 1, 1)]));
    if (bots.play(1, two, readyThumb(1)).outcome === 'covered') moving++;
    const spot = spotOn(next, 2, 0);
    const huddle = [[spot], [{ x: spot.x + 0.6, d: spot.d }], [{ x: spot.x, d: spot.d + 0.6 }]];
    if (bots.play(2, planFrom(huddle), bots.asleep).outcome === 'covered') together++;
  }
  const words = `${percent(staying / RUNS)} if nobody moves on, ${percent(moving / RUNS)} if everybody does on GO`;
  expect(moving > staying * 3, `Two deliveries: ordinary posts win ${words}`);
  expect(
    together / RUNS < 0.1,
    `Performance review: three elves in one spot win ${percent(together / RUNS)}`,
  );
}

/** Takes plans that bring everybody home, and drops one elf halfway through for no reason. */
function losses(): void {
  JOBS.forEach((job, number) => {
    let tried = 0;
    let won = 0;
    for (let seed = 1; seed <= RUNS; seed++) {
      const next = bots.random(50_000 + seed);
      const plan = bots.beginnerPlan(next, number);
      const good = bots.play(number, plan, bots.beginnerThumb(next, number));
      if (!everybodyHome(good)) continue;
      const who = seed % STARTS.length;
      const shift = startShift(number, plan);
      while (shift.outcome === 'working') {
        if (good.signals.includes(shift.tick)) giveSignal(shift);
        if (shift.tick === good.tick >> 1 && shift.enemies.length) {
          shift.workers[who].hats = 0;
          hitElf(shift, shift.workers[who], shift.enemies[0]);
        }
        shift.happenings.length = 0;
        step(shift);
      }
      tried++;
      if (shift.outcome === 'covered') won++;
    }
    const what = `${job.name}: a good plan still wins ${percent(won / tried)} of the time if one elf drops out halfway`;
    expect(won / tried >= 0.4, `${what} (${tried} plans, at least 40%)`);
  });
}

const fingerprint = (shift: Shift) =>
  JSON.stringify([shift.tick, shift.outcome, shift.gone, shift.facts, shift.workers]);

function sameAgain(): void {
  let same = 0;
  let saved = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const next = bots.random(60_000 + seed);
    const job = seed % JOBS.length;
    const plan = bots.randomPlan(next);
    const first = bots.play(job, plan, bots.randomThumb(next));
    if (fingerprint(playThrough(job, plan, first.signals)) === fingerprint(first)) same++;
    const reloaded = readPlan(JSON.parse(JSON.stringify(plan)));
    if (fingerprint(playThrough(job, reloaded, first.signals)) === fingerprint(first)) saved++;
  }
  expect(same === 150, `same plan and same GO, same shift: ${same} of 150`);
  expect(saved === 150, `a plan that was saved and read back plays the same: ${saved} of 150`);
  const here = { x: 0, d: 2, waits: false };
  const rubbish = [
    null,
    7,
    [],
    [{ line: 'x' }],
    [{ stops: 'x' }],
    [{ stops: [null] }],
    [{ stops: [{ x: 1e9, d: 0 }] }],
    [{ stops: [{ x: 'a', d: 2 }] }],
    [{ stops: [here, here, here, here, here] }],
    [{ line: [STARTS[0], { x: 1e9, d: 0 }] }],
    [{ line: [{ x: 1.1, d: 7 }, here] }],
  ];
  const safe = rubbish.every((raw) => readPlan(raw).every((order) => order.stops.length === 0));
  expect(safe, 'damaged plans are dropped, not played');
}

/** Plays a lost shift again with its own notebook, and checks that every part of the sentence is true. */
function isTrue(job: number, plan: Plan, lost: Shift): boolean {
  const { cause, who, stop, door, sentence } = explain(lost);
  const crowd = JOBS[job].crowds.findIndex((one) => one.door === door);
  const watchAgain = (spared: number | null) => {
    const shift = startShift(job, plan);
    const doing: string[] = [];
    const leftAt: number[] = [];
    while (shift.outcome === 'working') {
      const { doing: before } = shift.workers[who];
      if (lost.signals.includes(shift.tick)) giveSignal(shift);
      if (before === 'waiting' && shift.workers[who].doing === 'walking') leftAt.push(shift.tick);
      if (spared !== null) shift.workers[spared].safe = 2;
      shift.happenings.length = 0;
      step(shift);
      doing.push(shift.workers[who].doing);
    }
    return { shift, doing, leftAt };
  };
  const { shift, doing, leftAt } = watchAgain(null);
  const out = shift.facts.escapes.filter((one) => one.crowd === crowd).map((one) => one.tick);
  const opens = JOBS[job].crowds[crowd].from * TICKS;
  const [fact] = sentence.split(/ (?:Move|Get) /);
  const hitters = STAFF.filter((_, who) => shift.facts.damage[who][crowd] > 0);
  const isNamed = STAFF.every((one) => fact.includes(one.name) === hitters.includes(one));
  const hurt = shift.facts.managerHurt;
  const inRoom = doing.slice(opens, out[0]);
  const walked = inRoom.filter((one) => one === 'walking').length;
  const claims: Record<Cause, () => boolean> = {
    'still-waiting': () => doing[doing.length - 1] === 'waiting',
    'left-early': () =>
      leftAt.some(
        (tick) => tick <= out[out.length - 1] && sentence.includes('had opened') === tick < opens,
      ),
    'went-down': () =>
      shift.workers[who].doing === 'down' && watchAgain(who).shift.outcome === 'covered',
    'still-walking': () => walked * 2 >= inRoom.length - 2,
    untouched: () => hitters.length === 0 && out.length > 0,
    alone: () => hitters.length === 1 && isNamed,
    'too-many': () => (sentence.includes('all three') ? hitters.length === 3 : isNamed),
    'out-of-time': () => shift.gone === 0,
    'manager-untouched': () => hurt === 0 && shift.facts.managerBlocked === 0,
    'manager-saw-it-all': () => hurt === 0 && shift.facts.managerBlocked > 0,
    'manager-half-done': () => hurt > 0,
  };
  // The words and the marked card must mean the same elf.
  const isSameElf = cause === 'out-of-time' || sentence.includes(STAFF[who].name);
  const count = plan[who].stops.length;
  const isRealStop = count ? stop >= 0 && stop < count : stop === -1;
  return isSameElf && isRealStop && claims[cause]();
}

/** After a loss, changing the marked elf should help more often than changing another one, and so for checkpoints. */
function advice(): void {
  JOBS.forEach((job, number) => {
    let losses = 0;
    let marked = 0;
    let other = 0;
    let dragged = 0;
    let unmarked = 0;
    for (let seed = 1; losses < 150; seed++) {
      const next = bots.random(90_000 + seed);
      const plan = bots.beginnerPlan(next, number);
      const thumb = bots.beginnerThumb(next, number);
      const shift = bots.play(number, plan, thumb);
      if (shift.outcome !== 'lost') continue;
      losses++;
      const verdict = explain(shift);
      const another = { ...verdict, who: (verdict.who + 1 + (seed % 2)) % STARTS.length };
      const count = plan[another.who].stops.length;
      const otherStop = { ...another, stop: Math.floor(next() * count) };
      for (let i = 0; i < 6; i++) {
        const isWon = (what: typeof verdict) =>
          bots.play(number, bots.beginnerFix(next, number, plan, what), thumb).outcome ===
          'covered';
        if (isWon(verdict)) marked++;
        if (isWon(another)) other++;
        const isWonByDrag = (what: typeof verdict) =>
          bots.play(number, bots.beginnerDrag(next, number, plan, what), thumb).outcome ===
          'covered';
        if (isWonByDrag(verdict)) dragged++;
        if (isWonByDrag(otherStop)) unmarked++;
      }
    }
    const words = `${percent(marked / 900)} of new starts win, ${percent(other / 900)} for another elf`;
    expect(marked > other, `${job.name}: for the elf marked "Move me" ${words}`);
    const drags = `${percent(dragged / 900)} of drags win, ${percent(unmarked / 900)} for another elf's`;
    expect(dragged > unmarked, `${job.name}: for the checkpoint marked "Move me" ${drags}`);
  });
}

function sentences(): void {
  const seen: Partial<Record<Cause, { times: number; example: string }>> = {};
  let checked = 0;
  let truthful = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    const next = bots.random(80_000 + seed);
    const job = seed % JOBS.length;
    const plan = seed % 2 ? bots.randomPlan(next) : bots.beginnerPlan(next, job);
    const thumb = seed % 5 === 0 ? bots.asleep : bots.randomThumb(next);
    const shift = bots.play(job, plan, thumb);
    if (shift.outcome !== 'lost') continue;
    const { cause, sentence } = explain(shift);
    checked++;
    if (isTrue(job, plan, shift)) truthful++;
    else if (checked - truthful < 4)
      console.log(`       not true: ${cause}, "${sentence}" (seed ${seed})`);
    seen[cause] = { times: (seen[cause]?.times ?? 0) + 1, example: sentence };
  }
  expect(
    truthful === checked,
    `failure sentences that hold up in a second look: ${truthful} of ${checked}`,
  );
  for (const [cause, { times, example }] of Object.entries(seen)) {
    console.log(`       ${String(times).padStart(4)} ${cause}: ${example}`);
  }
}

const OLD_PLANS = process.env.OLD_PLANS ?? new URL('./old-plans.json', import.meta.url);

const PARTS: Record<string, () => void> = {
  doingNothing,
  randomPlans,
  beginners,
  oneElf,
  differentPlans,
  ideas,
  losses,
  sameAgain,
  routes: () => checkpoints.routes(expect),
  signals: () => checkpoints.signals(expect),
  reach: () => checkpoints.reach(expect),
  edits: () => checkpoints.edits(expect),
  oldPlans: () => checkpoints.oldPlans(expect, JSON.parse(readFileSync(OLD_PLANS, 'utf8'))),
  sentences,
  advice,
};

const wanted = process.argv.slice(2);
if (wanted.length) {
  const unknown = wanted.filter((part) => !PARTS[part]);
  if (unknown.length) {
    console.error(`No such part: ${unknown.join(' ')}. The parts: ${Object.keys(PARTS).join(' ')}`);
    process.exit(1);
  }
  for (const part of wanted) PARTS[part]();
} else {
  const waiting = Object.keys(PARTS);
  const count = waiting.length;
  const runOne = (part: string) =>
    new Promise<void>((done) => {
      const child = spawn(process.execPath, ['--no-warnings', process.argv[1], part]);
      let text = '';
      child.stdout.on('data', (data) => (text += data));
      child.stderr.on('data', (data) => (text += data));
      child.on('close', (code) => {
        if (code) failures++;
        console.log(`\n${part}\n${text.trimEnd()}`);
        done();
      });
    });
  const work = async () => {
    for (let part = waiting.shift(); part; part = waiting.shift()) await runOne(part);
  };
  await Promise.all([work(), work()]);
  console.log(failures ? `\n${failures} of ${count} parts failed` : '\nAll checks pass');
}
process.exitCode = failures ? 1 : 0;
