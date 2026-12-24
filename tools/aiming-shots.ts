// Where a finger really lands: slips, near misses and second thoughts. Nothing here corrects itself by eye.
import type { Page } from 'playwright-core';
import { JOBS } from '../src/rules/jobs.ts';
import { routeOf, type Plan } from '../src/rules/plan.ts';
import { STARTS, distance, type Point } from '../src/rules/room.ts';
import { pointAlong, settle } from '../src/rules/route.ts';
import { explain, type Cause } from '../src/rules/verdict.ts';
import { TICKS } from '../src/rules/shift.ts';
import { CLOTH, FLAG_ASIDE, POLE } from '../src/view/plan-lines.ts';
import * as bots from './bots.ts';
import type { PagePoint } from '../src/view/stage.ts';
import { dragThrough, onPage, tap, type Finger } from './finger.ts';
import { SIZES, goIsBack, inspect, must, open, picture } from './stagehand.ts';

const FOUR: Point[] = [
  { x: -3.5, d: 7 },
  { x: -1, d: 9 },
  { x: 2, d: 10 },
  { x: 3.6, d: 7 },
];

const planOn = (page: Page): Promise<Plan> => page.evaluate(() => window.game.plan);
const textOf = async (page: Page) => JSON.stringify(await planOn(page));

/** Puts a plan on the page without a finger, with nothing to undo. */
async function lay(page: Page, job: number, plan: Plan): Promise<void> {
  await page.evaluate(
    ([number, orders, count]) => {
      const { game } = window;
      game.startJob((number + 1) % count);
      game.kept.plans[number] = orders;
      game.startJob(number);
    },
    [job, plan, JOBS.length] as const,
  );
  await page.waitForTimeout(60);
}

/** Dennis with four checkpoints. He waits at the first. */
const layFour = (page: Page) =>
  lay(page, 0, [
    { stops: FOUR.map((spot, i) => ({ ...spot, waits: i === 0 })) },
    { stops: [] },
    { stops: [] },
  ]);

/** A straight, steady pull over the glass. */
async function slide(finger: Finger, from: PagePoint, to: PagePoint): Promise<void> {
  const steps = Math.max(2, Math.ceil(Math.hypot(to.left - from.left, to.top - from.top) / 4));
  for (let i = 1; i <= steps; i++) {
    await finger.move({
      left: from.left + ((to.left - from.left) * i) / steps,
      top: from.top + ((to.top - from.top) * i) / steps,
    });
  }
}

async function pull(finger: Finger, from: PagePoint, ...to: PagePoint[]): Promise<void> {
  await finger.down(from);
  let now = from;
  for (const spot of to) {
    await slide(finger, now, spot);
    now = spot;
  }
  await finger.up();
}

const beside = ({ left, top }: PagePoint, right: number, down = 0): PagePoint => ({
  left: left + right,
  top: top + down,
});

/** An elf with orders does not lose them to a slip, and a finger that comes back changes nothing. */
async function slips(): Promise<void> {
  for (const [width, height] of SIZES) {
    const { page, finger } = await open(width, height);
    const size = `${width}x${height}`;
    await layFour(page);
    const before = await textOf(page);
    const body = await onPage(page, STARTS[0], 0.6);
    const kept: string[] = [];
    const isKept = async (what: string) => {
      const isSame = (await textOf(page)) === before;
      if (isSame && (await page.locator('#undo').isDisabled())) kept.push(what);
    };
    for (const slip of [11, 16, 24]) {
      await pull(finger, body, beside(body, -slip));
      await isKept(`${slip} px`);
    }
    await pull(finger, body, beside(body, -90, -60), body);
    await isKept('out and back');
    await pull(finger, beside(body, -58), beside(body, -58, -90));
    await isKept('beside the elf');
    must(kept.length === 5, `slips on an elf with orders change nothing at ${size}: ${kept}`);

    const first = await onPage(page, FOUR[0]);
    await pull(finger, first, beside(first, 70), first);
    must((await textOf(page)) === before, `a checkpoint taken back stays put at ${size}`);

    await pull(finger, body, beside(body, -60, -90));
    const [{ stops }] = await planOn(page);
    must(stops.length === 1, `a real pull from the elf starts it afresh at ${size}`);
    await page.locator('#undo').tap();
    must((await textOf(page)) === before, `and one Undo brings its orders back at ${size}`);

    // Close by, the finger ends near where it started, because the checkpoint floats above it.
    let short = 0;
    const near: Point[] = [
      { x: 1, d: 2.9 },
      { x: 0, d: 2.4 },
      { x: -0.6, d: 1.4 },
    ];
    for (const goal of near) {
      await dragThrough(page, finger, STARTS[0], [goal]);
      const [order] = await planOn(page);
      if (order.stops.length === 1 && distance(order.stops[0], goal) < 0.2) short++;
    }
    must(short === near.length, `short walks can be ordered too at ${size}: ${short} of 3`);
    await page.context().close();
  }
}

/** A checkpoint moves exactly as far as the finger, wherever it was touched. */
async function holding(): Promise<void> {
  for (const [width, height] of SIZES) {
    const { page, finger } = await open(width, height);
    const size = `${width}x${height}`;
    let worst = 0;
    for (const [right, down] of [
      [0, 0],
      [9, -16],
      [-12, 8],
    ]) {
      await layFour(page);
      const at = await onPage(page, FOUR[0]);
      const from = beside(at, right, down);
      await pull(finger, from, beside(from, 24, 46));
      const landed = await onPage(page, (await planOn(page))[0].stops[0]);
      const wanted = beside(at, 24, 46);
      worst = Math.max(worst, Math.hypot(landed.left - wanted.left, landed.top - wanted.top));
    }
    must(
      worst < 1,
      `a checkpoint stays with the finger at ${size} (off by ${worst.toFixed(2)} px)`,
    );
    await page.context().close();
  }
}

/** The finger on the neighbour, or on the elf, is enough to take a checkpoint away. */
async function dropping(): Promise<void> {
  for (const [width, height] of SIZES) {
    const { page, finger } = await open(width, height);
    const size = `${width}x${height}`;
    const targets: [string, number, Point, number][] = [
      ['the dot before it', 2, FOUR[1], 0],
      ['the dot after it', 1, FOUR[2], 0],
      ['the elf waiting before it', 1, FOUR[0], 0.8],
      ['its own elf', 2, STARTS[0], 0.9],
    ];
    for (const [what, stop, target, up] of targets) {
      await layFour(page);
      const from = await onPage(page, FOUR[stop]);
      const to = await onPage(page, target, up);
      let hits = 0;
      const near = [
        [0, 0],
        [-15, 0],
        [15, 0],
      ];
      for (const [right, down] of near) {
        await layFour(page);
        await finger.down(from);
        await slide(finger, from, beside(to, right, down));
        await page.waitForTimeout(50);
        const isTold = await page.getByText('Remove', { exact: true }).isVisible();
        if (what === 'its own elf' && !right) {
          await picture(page, `extra-drop-on-elf-${width}`);
          await inspect(page, `dropping on the elf ${size}`);
        }
        await finger.up();
        const [{ stops }] = await planOn(page);
        const isGone = stops.length === 3 && !stops.some((one) => distance(one, FOUR[stop]) < 0.1);
        if (isTold && isGone) hits++;
      }
      must(
        hits === near.length,
        `dropped with the finger on ${what}: gone, ${hits} of 3 at ${size}`,
      );
    }
    await layFour(page);
    const from = await onPage(page, FOUR[2]);
    await finger.down(from);
    await slide(finger, from, beside(from, -40, 30));
    await page.waitForTimeout(50);
    const words = await page.locator('#message').innerText();
    must(words === 'Drop it on Dennis to remove it.', `it says how while dragging at ${size}`);
    await finger.up();
    await page.context().close();
  }
}

/** All over the cloth and just beside it: always the flag's own checkpoint, never a new one. */
async function flags(): Promise<void> {
  for (const [width, height] of SIZES) {
    const { page, finger } = await open(width, height);
    const size = `${width}x${height}`;
    const plan: Plan = [{ stops: [{ x: -2.5, d: 5, waits: true }] }, { stops: [] }, { stops: [] }];
    let hits = 0;
    let count = 0;
    const { x, d } = plan[0].stops[0];
    for (const share of [0, 0.5, 1]) {
      for (const up of [CLOTH.middle, POLE, 0.7]) {
        for (const [right, down] of [
          [0, 0],
          [14, 0],
          [0, -14],
        ]) {
          // Low down there is only the pole.
          if (up < 1 && share) continue;
          await lay(page, 0, plan);
          // Dennis is the elf used last, so a miss would send him somewhere.
          await page.locator('.card').first().tap();
          const spot = await onPage(page, { x: x + FLAG_ASIDE + CLOTH.width * share, d }, up);
          await tap(finger, beside(spot, right, down));
          const [{ stops }] = await planOn(page);
          count++;
          if (stops.length === 1 && !stops[0].waits) hits++;
        }
      }
    }
    must(
      hits === count,
      `a tap on or just beside a flag means its elf at ${size}: ${hits} of ${count}`,
    );
    await page.context().close();
  }
}

/** A way can be pulled by the handle in its middle, and the ring shows where a new checkpoint lands. */
async function handles(): Promise<void> {
  for (const [width, height] of SIZES) {
    const { page, finger } = await open(width, height);
    const size = `${width}x${height}`;
    const goal = { x: -2, d: 6.7 };
    await dragThrough(page, finger, STARTS[0], [goal], { lift: false });
    await page.waitForTimeout(60);
    await picture(page, `extra-landing-${width}`);
    await finger.up();
    await page.waitForTimeout(100);
    await picture(page, `extra-handle-${width}`);
    const [{ stops }] = await planOn(page);
    const { points, at: ends } = routeOf({ stops }, 0);
    const middle = pointAlong(points, ends[0] / 2);
    const from = await onPage(page, middle);
    const to = beside(from, 40, -30);
    await pull(finger, from, to);
    const [{ stops: pulled }] = await planOn(page);
    const at = await onPage(page, pulled[0]);
    // A pallet pushes a checkpoint off itself, so ask the rules where this spot ends up.
    const floor = await page.evaluate(({ left, top }) => {
      const box = document.querySelector('#room')!.getBoundingClientRect();
      return window.game.world.stage.toFloor(left - box.left, top - box.top);
    }, to);
    const wanted = await onPage(page, settle(floor));
    const off = Math.hypot(at.left - wanted.left, at.top - wanted.top);
    console.log(`       pushed ${distance(floor, settle(floor)).toFixed(2)} m off a pallet`);
    must(
      pulled.length === 2 && off < 2 && distance(pulled[1], stops[0]) === 0,
      `a way pulled at its handle goes round by the finger at ${size} (off by ${off.toFixed(1)} px)`,
    );
    await page.context().close();
  }
}

/** Job 2 with two checkpoints and no flag yet: the hand must mean the first one. */
async function earlierStop(): Promise<void> {
  for (const [width, height] of SIZES) {
    const { page, finger } = await open(width, height);
    const size = `${width}x${height}`;
    await lay(page, 1, [{ stops: [] }, { stops: [] }, { stops: [] }]);
    await dragThrough(page, finger, STARTS[0], [{ x: 3.7, d: 9.4 }]);
    await tap(finger, await onPage(page, { x: -1.4, d: 7.3 }));
    await page.waitForTimeout(150);
    const [{ stops }] = await planOn(page);
    const words = await page.locator('#message').innerText();
    const hand = (await page.locator('#finger').boundingBox())!;
    const at = await onPage(page, stops[0]);
    const off = Math.hypot(hand.x - at.left, hand.y - at.top);
    must(
      stops.length === 2 && words === 'Tap 1: Dennis waits there for GO.' && off < 3,
      `the hand and the words mean checkpoint 1 at ${size}: ${words}`,
    );
    await inspect(page, `two checkpoints, no flag ${size}`);
    await picture(page, `extra-earlier-stop-${width}`);
    await page.context().close();
  }
}

/** A plan on job 2 that is lost for this reason when GO is pressed at this moment. */
function lostBy(cause: Cause, press: number): { plan: Plan; press: number } {
  for (let seed = 1; seed < 3000; seed++) {
    const plan = bots.beginnerPlan(bots.random(seed), 1);
    const shift = bots.play(1, plan, (now) => now.tick === press);
    if (shift.outcome === 'lost' && explain(shift).cause === cause) return { plan, press };
  }
  throw new Error(`no plan is lost by ${cause}`);
}

/** When only the moment of GO was wrong, the mark sits where the elf waited and says so. */
async function timing(): Promise<void> {
  const cases = [
    { ...lostBy('left-early', 5 * TICKS), words: 'Wait longer', onCard: 'Early' },
    { ...lostBy('still-waiting', -1), words: 'Leave sooner', onCard: 'Late' },
  ];
  for (const [width, height] of SIZES) {
    const { page } = await open(width, height);
    const size = `${width}x${height}`;
    for (const { plan, press, words, onCard } of cases) {
      await lay(page, 1, plan);
      await page.evaluate((tick) => {
        const { game } = window;
        game.go();
        while (game.mode === 'watch') {
          if (game.shift.tick === tick) game.signal();
          game.advance();
        }
      }, press);
      await goIsBack(page);
      await page.waitForTimeout(100);
      const { who, sentence } = (await page.evaluate(() => window.game.verdict))!;
      const tag = page.locator('.tag.mark:visible', { hasText: new RegExp(`^${words}$`) });
      const isSaid = (await tag.count()) === 1;
      const card = await page.locator('.card.blamed em').innerText();
      const waiting = plan[who].stops.find((stop) => stop.waits)!;
      const at = await onPage(page, waiting);
      const box = isSaid ? (await tag.boundingBox())! : { x: 0, y: 0, width: 0 };
      const isAbove = Math.abs(box.x + box.width / 2 - at.left) < 60 && box.y < at.top;
      must(
        isSaid && card === onCard && isAbove,
        `"${sentence}" marks where the elf waited: ${words}, at ${size}`,
      );
      await inspect(page, `${words} ${size}`);
      await picture(page, `extra-${words.toLowerCase().replace(' ', '-')}-${width}`);
    }
    await page.context().close();
  }
}

/** The hand rests on the elf the words name, and clearing an empty plan leaves nothing to undo. */
async function small(): Promise<void> {
  const { page, finger } = await open();
  await page.locator('#go').tap();
  await page.evaluate(() => {
    while (window.game.mode === 'watch') window.game.advance();
  });
  await goIsBack(page);
  const { who } = (await page.evaluate(() => window.game.verdict))!;
  const home = await onPage(page, STARTS[who]);
  let farthest = 0;
  let count = 0;
  for (let i = 0; i < 50; i++) {
    const hand = await page.evaluate(() => {
      const { left, top } = document.querySelector('#finger')!.getBoundingClientRect();
      return { left, top, isPressed: !!document.querySelector('#finger.pressed') };
    });
    if (!hand.isPressed) {
      count++;
      farthest = Math.max(farthest, Math.hypot(hand.left - home.left, hand.top - home.top));
    }
    await page.waitForTimeout(60);
  }
  must(count > 3 && farthest < 3, `the hand rests only on the marked elf (${count} looks)`);

  await dragThrough(page, finger, STARTS[0], [FOUR[0]]);
  const before = await textOf(page);
  await page.locator('#clear').tap();
  for (let i = 0; i < 2; i++) {
    await page.locator('#pause').tap();
    await page.getByRole('button', { name: 'Clear the plan' }).tap();
    await page.waitForTimeout(80);
  }
  await page.locator('#undo').tap();
  must((await textOf(page)) === before, 'clearing an empty plan adds nothing to undo');
  await page.context().close();
}

export const aimingParts = {
  slips,
  holding,
  dropping,
  flags,
  handles,
  earlierStop,
  timing,
  small,
};
