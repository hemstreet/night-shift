// Checkpoints by touch: every gesture at every size, Undo through all of them, two waits, and a plan saved by an older version.
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { arrivalAt, routeOf } from '../src/rules/plan.ts';
import { STARTS, distance, type Point } from '../src/rules/room.ts';
import { lengthOf, pointAlong } from '../src/rules/route.ts';
import { TICKS } from '../src/rules/shift.ts';
import type { PagePoint } from '../src/view/stage.ts';
import { dragThrough, onPage, tap, type Finger } from './finger.ts';
import { SIZES, goIsBack, inspect, mode, must, open, picture, sameAsRules } from './stagehand.ts';

const planOn = (page: Page) => page.evaluate(() => window.game.plan);
const stopsOf = async (page: Page, who: number) => (await planOn(page))[who].stops;

const isNear = (stop: Point | undefined, place: Point) => !!stop && distance(stop, place) < 0.35;

async function press(page: Page, name: string): Promise<void> {
  await page.locator(name).tap();
  await page.waitForTimeout(80);
}

/** Drags to an exact place on the page, without lifting the target above the finger first. */
async function dragTo(page: Page, finger: Finger, from: Point, to: Point, lift = true) {
  await dragThrough(page, finger, from, [to], { lift, near: { left: 0, top: 0 } });
  await page.waitForTimeout(60);
}

async function gestures(): Promise<void> {
  for (const [width, height] of SIZES) {
    const { page, finger } = await open(width, height);
    const size = `${width}x${height}`;
    const seen: string[] = [JSON.stringify(await planOn(page))];
    const note = async () => seen.push(JSON.stringify(await planOn(page)));

    await tap(finger, await onPage(page, { x: -2.5, d: 2 }));
    must((await stopsOf(page, 0)).length === 0, `a tap on the floor means nothing yet at ${size}`);

    const first = { x: -2.6, d: 6.4 };
    await dragThrough(page, finger, STARTS[0], [first]);
    await note();
    must(
      isNear((await stopsOf(page, 0))[0], first),
      `a drag from an elf sends it there at ${size}`,
    );

    const second = { x: 0.4, d: 11.4 };
    await tap(finger, await onPage(page, second));
    await note();
    must(isNear((await stopsOf(page, 0))[1], second), `a tap on the floor: next, at ${size}`);

    // The middle of the first leg.
    const route = routeOf((await planOn(page))[0], 0);
    const middle = pointAlong(route.points, route.at[0] / 2);
    const pulled = { x: -3.6, d: 3.2 };
    await dragTo(page, finger, middle, pulled, false);
    await picture(page, `extra-pulling-${width}`);
    await finger.up();
    await note();
    const three = await stopsOf(page, 0);
    const isBetween = three.length === 3 && isNear(three[0], pulled) && isNear(three[1], first);
    must(isBetween, `pulling a way makes a checkpoint in between at ${size}`);

    const before = await planOn(page);
    const goal = { x: 1.6, d: 8.4 };
    await dragTo(page, finger, three[1], goal, false);
    const draft = await page.evaluate(() => window.game.pencil.draft);
    const live = lengthOf(routeOf(draft!.order, 0).points);
    const old = lengthOf(routeOf(before[0], 0).points);
    must(Math.abs(live - old) > 0.3, `both ways follow while dragging at ${size}`);
    const shown = (await page.locator('.tag.walk:visible').allInnerTexts())[0];
    const promised = arrivalAt(draft!.order, 0, 1).seconds.toFixed(1);
    must(shown === `${promised} s`, `and the time is live: ${shown} at ${size}`);
    await picture(page, `extra-moving-${width}`);
    await finger.up();
    await note();
    must(isNear((await stopsOf(page, 0))[1], goal), `a dragged checkpoint stays there at ${size}`);

    for (const stop of [0, 1]) {
      await tap(finger, await onPage(page, (await stopsOf(page, 0))[stop]));
      await note();
    }
    const waits = (await stopsOf(page, 0)).map((stop) => stop.waits);
    must(waits.join() === 'true,true,false', `two taps, two waits at ${size} (${waits})`);
    await page.waitForTimeout(80);
    await picture(page, `extra-three-stops-${width}`);
    await inspect(page, `three checkpoints ${size}`);

    await tap(finger, await onPage(page, { x: 4.2, d: 7.6 }));
    await note();
    must((await stopsOf(page, 0)).length === 4, `a fourth checkpoint at ${size}`);
    await tap(finger, await onPage(page, { x: -4, d: 9.4 }));
    await page.waitForTimeout(80);
    must((await stopsOf(page, 0)).length === 4, `no fifth at ${size}`);
    must(/fifth/.test(await page.locator('#message').innerText()), 'and it says so');
    await inspect(page, `refusal ${size}`);

    // Onto its neighbour, and with a look back: over it and away again changes nothing.
    const four = await stopsOf(page, 0);
    await dragTo(page, finger, four[2], four[1], false);
    must(
      await page.getByText('Remove', { exact: true }).isVisible(),
      `it says what letting go does at ${size}`,
    );
    await picture(page, `extra-removing-${width}`);
    await finger.up();
    await note();
    const left = await stopsOf(page, 0);
    const isGone = left.length === 3 && distance(left[1], four[1]) < 0.01;
    must(isGone && isNear(left[2], four[3]), `dropped on its neighbour it is gone at ${size}`);

    await dragTo(page, finger, left[2], STARTS[0]);
    must((await stopsOf(page, 0)).length === 2, `a later one dropped on its elf too at ${size}`);
    await press(page, '#undo');
    await dragTo(page, finger, left[0], STARTS[0]);
    await note();
    const two = await stopsOf(page, 0);
    must(two.length === 2 && distance(two[0], left[1]) < 0.01, `and so on its elf at ${size}`);

    let steps = seen.length - 1;
    for (; steps > 0; steps--) {
      await press(page, '#undo');
      if (JSON.stringify(await planOn(page)) !== seen[steps - 1]) break;
    }
    must(steps === 0, `Undo steps back through all ${seen.length - 1} changes at ${size}`);
    must(await page.locator('#undo').isDisabled(), `and then rests at ${size}`);
    await page.context().close();
  }
}

/** Where people are clumsy: shaky taps, other elves close by, checkpoints on top of each other. */
async function clumsy(): Promise<void> {
  for (const [width, height] of SIZES) {
    const { page, finger } = await open(width, height);
    const size = `${width}x${height}`;
    const place = { x: -1.6, d: 6.6 };
    await dragThrough(page, finger, STARTS[0], [place]);
    await dragThrough(page, finger, STARTS[1], [{ x: place.x + 0.35, d: place.d }]);
    const shaky = async (spot: PagePoint) => {
      await finger.down(spot);
      for (const [left, top] of [
        [4, 2],
        [-3, 5],
        [2, -4],
      ]) {
        await finger.move({ left: spot.left + left, top: spot.top + top });
      }
      await finger.up();
    };
    const between = await onPage(page, { x: place.x + 0.17, d: place.d });
    const before = await planOn(page);
    await shaky(between);
    const after = await planOn(page);
    must(after[1].stops[0].waits && !after[0].stops[0].waits, `the last used elf wins at ${size}`);
    const isStill = [0, 1].every(
      (who) => distance(after[who].stops[0], before[who].stops[0]) === 0,
    );
    must(isStill, `a shaky tap moves nothing at ${size}`);

    // All around a checkpoint, 21 px from its middle: still that checkpoint.
    const alone = { x: 3.4, d: 8.6 };
    await dragThrough(page, finger, STARTS[2], [alone]);
    const at = await onPage(page, (await stopsOf(page, 2))[0]);
    let hits = 0;
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const was = (await stopsOf(page, 2))[0].waits;
      await tap(finger, {
        left: at.left + Math.cos(angle) * 21,
        top: at.top + Math.sin(angle) * 21,
      });
      const [stop, ...more] = await stopsOf(page, 2);
      if (stop.waits !== was && !more.length) hits++;
    }
    must(hits === 8, `a checkpoint is at least 42 px across at ${size}: ${hits} of 8`);

    // Tapping an elf reads its file, and the floor after that is for this elf.
    await tap(finger, await onPage(page, STARTS[1], 0.8));
    await page.waitForTimeout(60);
    must(/Keeps a list/.test(await page.locator('#message').innerText()), 'an elf has a file');
    // The middle of Dennis's way, but the floor is for Maureen.
    const his = routeOf((await planOn(page))[0], 0);
    const next = pointAlong(his.points, his.at[0] / 2);
    await tap(finger, await onPage(page, next));
    must(
      isNear((await stopsOf(page, 1))[1], next),
      `the floor is for the elf tapped last at ${size}`,
    );
    await tap(finger, await onPage(page, { x: 0, d: 17.5 }));
    await tap(finger, { left: 8, top: height * 0.45 });
    const others = [await stopsOf(page, 0), await stopsOf(page, 2)];
    must(
      others.every((stops) => stops.length === 1),
      `and nobody else got orders at ${size}`,
    );
    must((await stopsOf(page, 1)).length === 2, `taps beside the floor mean nothing at ${size}`);
    await page.context().close();
  }
}

/** Two waits need two presses, and every promised time comes true. */
async function twoWaits(): Promise<void> {
  const { page, finger } = await open(375, 553);
  await page.evaluate(() => window.game.startJob(1));
  const places = [
    { x: 0.6, d: 3.4 },
    { x: 3.7, d: 8 },
    { x: 0.6, d: 11.6 },
  ];
  await dragThrough(page, finger, STARTS[0], [places[0]]);
  await tap(finger, await onPage(page, (await stopsOf(page, 0))[0]));
  await tap(finger, await onPage(page, places[1]));
  await tap(finger, await onPage(page, (await stopsOf(page, 0))[1]));
  await tap(finger, await onPage(page, places[2]));
  await page.waitForTimeout(100);
  await inspect(page, 'two waits 375x553');
  await picture(page, 'extra-two-waits-375');
  const [order] = await planOn(page);
  await page.locator('#go').tap();
  const signal = page.locator('#signal');
  for (const stop of [0, 1]) {
    await page.waitForFunction(
      (index) => {
        const { doing, stop: at } = window.game.shift.workers[0];
        return doing === 'waiting' && at === index;
      },
      stop,
      { timeout: 15_000 },
    );
    await page.waitForTimeout(300);
    const box = (await signal.boundingBox())!;
    await tap(finger, { left: box.x + box.width / 2, top: box.y + box.height / 2 });
    await page.waitForTimeout(120);
    must(!(await signal.isVisible()), `press ${stop + 1} sends the elf on, and GO leaves`);
  }
  await page.waitForFunction(() => window.game.shift.workers[0].doing === 'holding');
  const { arrived, sentOn } = await page.evaluate(() => window.game.shift.facts);
  const off = order.stops.map((_, stop) => {
    const from = stop ? sentOn[0][stop - 1] : 0;
    return Math.abs((arrived[0][stop] - from) / TICKS - arrivalAt(order, 0, stop).seconds);
  });
  must(
    Math.max(...off) < 0.05,
    `three legs took as long as promised (off by ${off.map((one) => one.toFixed(3))})`,
  );
  await page.waitForFunction(() => window.game.mode !== 'watch', null, { timeout: 60_000 });
  await sameAsRules(page, 'a shift with two waits');
  await page.context().close();
}

/** Undo, Clear and Stop, also with one tap too many. */
async function tidying(): Promise<void> {
  for (const [width, height] of SIZES) {
    const { page, finger } = await open(width, height);
    const size = `${width}x${height}`;
    const lines = async () => (await planOn(page)).map(({ stops }) => stops.length).join('');
    const isShown = (name: string) => page.locator(name).isVisible();
    must(!(await isShown('#undo')) && !(await isShown('#clear')), `at first only GO at ${size}`);
    await dragThrough(page, finger, STARTS[0], [{ x: -1.8, d: 3 }]);
    await dragThrough(page, finger, STARTS[1], [{ x: 0, d: 5.4 }]);
    await dragThrough(page, finger, STARTS[2], [{ x: 0.6, d: 3 }]);
    await page.waitForTimeout(80);
    await inspect(page, `Undo and Clear ${size}`);
    await press(page, '#undo');
    must((await lines()) === '110', `Undo takes back the last one at ${size}`);
    await press(page, '#clear');
    must((await lines()) === '000', `Clear takes all at ${size}`);
    await press(page, '#undo');
    must((await lines()) === '110', `Undo brings a cleared plan back at ${size}`);
    await page.locator('#go').tap();
    await page.waitForTimeout(1200);
    await inspect(page, `watching ${size}`);
    must(await isShown('#stop'), `Stop shows while watching at ${size}`);
    await picture(page, `extra-stop-${width}`);
    const box = (await page.locator('#stop').boundingBox())!;
    const spot = { left: box.x + box.width / 2, top: box.y + box.height / 2 };
    await tap(finger, spot);
    await page.waitForTimeout(150);
    await tap(finger, spot);
    await page.waitForTimeout(100);
    const isBack = (await mode(page)) === 'plan' && (await lines()) === '110';
    must(isBack, `Stop goes back to the plan, and a double tap harms nothing at ${size}`);
    await goIsBack(page);
    await press(page, '#undo');
    await press(page, '#undo');
    must((await lines()) === '000', `Undo to the start at ${size}`);

    // One tap too many, always on the same spot of the glass.
    const middleOf = async (name: string) => {
      const place = (await page.locator(name).boundingBox())!;
      return { left: place.x + place.width / 2, top: place.y + place.height / 2 };
    };
    const undo = await middleOf('#undo');
    await tap(finger, undo);
    await page.waitForTimeout(80);
    must((await mode(page)) === 'plan', `one Undo too many starts nothing at ${size}`);
    await dragThrough(page, finger, STARTS[0], [{ x: -1.8, d: 3 }]);
    await page.waitForTimeout(80);
    const clear = await middleOf('#clear');
    await tap(finger, clear);
    await page.waitForTimeout(80);
    await tap(finger, clear);
    await page.waitForTimeout(80);
    const isEmpty = (await lines()) === '000' && (await mode(page)) === 'plan';
    must(isEmpty, `a double tap on Clear starts nothing at ${size}`);
    await tap(finger, undo);
    await page.waitForTimeout(80);
    await page.reload();
    await page.waitForFunction(() => !!window.game);
    await page.waitForTimeout(300);
    await tap(finger, undo);
    await page.waitForTimeout(80);
    must((await lines()) === '100', `Undo without a past does not hit Clear at ${size}`);
    await inspect(page, `nothing to undo ${size}`);
    await picture(page, `extra-nothing-to-undo-${width}`);
    await page.context().close();
  }
}

/** The mark after a loss sits on a checkpoint, and dragging that checkpoint takes the mark away. */
async function moveMe(): Promise<void> {
  for (const [width, height] of SIZES) {
    const { page, finger } = await open(width, height);
    const size = `${width}x${height}`;
    await page.evaluate(() => window.game.startJob(1));
    const places = [
      { x: 1, d: 3.4 },
      { x: 1.6, d: 4 },
      { x: 3.4, d: 5 },
    ];
    for (const [who, place] of places.entries()) {
      await dragThrough(page, finger, STARTS[who], [place]);
      await tap(finger, await onPage(page, { x: place.x - 3.2, d: place.d - 2.2 }));
    }
    await page.evaluate(() => {
      window.game.go();
      while (window.game.mode === 'watch') window.game.advance();
    });
    await goIsBack(page);
    await page.waitForTimeout(100);
    await inspect(page, `marked checkpoint ${size}`);
    await picture(page, `extra-move-me-${width}`);
    const { who, stop, sentence } = (await page.evaluate(() => window.game.verdict))!;
    const tag = page.locator('.tag:visible', { hasText: 'Move me' });
    must(
      (await tag.count()) === 1 && stop >= 0,
      `one checkpoint says "Move me" at ${size}: ${sentence}`,
    );
    const spot = await onPage(page, (await stopsOf(page, who))[stop]);
    const box = (await tag.boundingBox())!;
    const off = Math.abs(box.x + box.width / 2 - spot.left);
    must(off < 60 && box.y < spot.top && box.y > spot.top - 190, `right above it at ${size}`);
    await dragThrough(page, finger, (await stopsOf(page, who))[stop], [{ x: -1.5, d: 6.5 }]);
    await page.waitForTimeout(100);
    must((await tag.count()) === 0, `the mark goes once it is moved at ${size}`);
    await page.context().close();
  }
}

type OldPlan = {
  version: string;
  saved: { line: Point[]; waitAt: number | null }[];
  wanted: { end: Point; flag: Point | null; isUsed: boolean }[];
};

/** A browser that still holds a plan from each older version. */
async function oldSaves(): Promise<void> {
  const plans: OldPlan[] = JSON.parse(
    readFileSync(new URL('./old-plans.json', import.meta.url), 'utf8'),
  );
  const { page } = await open();
  for (const { version, saved, wanted } of plans) {
    const data = {
      version: 1,
      job: 1,
      results: [2, 1, 0],
      plans: [saved, saved, saved],
      tries: [1, 2, 3],
      volume: 0.5,
    };
    // Before the page starts, because it saves its own plan when it is left.
    const text = JSON.stringify(JSON.stringify({ at: 1, data }));
    await page.addInitScript(`localStorage.setItem('sth.squad.save', ${text})`);
    await page.reload();
    await page.waitForFunction(() => !!window.game);
    const plan = await planOn(page);
    const isKept = plan.every(({ stops }, who) => {
      const { end, flag, isUsed } = wanted[who];
      if (!isUsed) return !stops.length;
      const waiting = stops.find((stop) => stop.waits);
      return distance(stops.at(-1)!, end) < 0.05 && !!waiting === !!flag;
    });
    const results = await page.evaluate(() => window.game.kept.results.join());
    must(isKept && results === '2,1,0', `a save of the "${version}" version opens on the page`);
  }
  await page.context().close();
}

/** Three elves with four checkpoints each, all waiting: the fullest a plan can be. */
async function fullest(): Promise<void> {
  const spots = [
    [-3.4, 3, -1.8, 7, 0.6, 11, 3.6, 9.6],
    [0, 2, -4.4, 5, -3, 9, 1.4, 8],
    [3.6, 6, 1, 13, -0.2, 6.4, 1, 3.6],
  ];
  for (const [width, height] of SIZES) {
    const { page } = await open(width, height);
    await page.evaluate((all) => {
      const { game } = window;
      game.kept.plans[0] = all.map((list) => ({
        stops: [0, 2, 4, 6].map((i) => ({ x: list[i], d: list[i + 1], waits: i < 6 })),
      }));
      game.startJob(0);
    }, spots);
    await page.waitForTimeout(200);
    await inspect(page, `twelve checkpoints ${width}x${height}`);
    await picture(page, `extra-fullest-${width}`);
    await page.context().close();
  }
}

export const checkpointParts = { gestures, clumsy, twoWaits, tidying, moveMe, oldSaves, fullest };
