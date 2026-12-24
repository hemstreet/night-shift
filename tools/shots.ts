// npm run shots: plays the built page by touch, headless and silent, and checks what a player would meet.
//   node tools/shots.ts [part ...]   Pictures go to shots/. Exits with 1 if something is wrong.
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { STARTS, distance, type Point } from '../src/rules/room.ts';
import { settle } from '../src/rules/route.ts';
import { TICKS } from '../src/rules/shift.ts';
import { LIFT } from '../src/ui/pencil.ts';
import { SHOWN } from '../src/ui/hint.ts';
import { aimingParts } from './aiming-shots.ts';
import { checkpointParts } from './checkpoint-shots.ts';
import { packedParts } from './packed-shots.ts';
import { dragThrough, fingerOn, onPage, tap } from './finger.ts';
import {
  PORT,
  SIZES,
  browser,
  dragAll,
  goIsBack,
  inspect,
  listen,
  mode,
  must,
  open,
  picture,
  problems,
  resultIsStill,
  sameAsRules,
  server,
  waitForShooting,
} from './stagehand.ts';

const FRAME_PORT = PORT + 1;

/** Good plans, found by a search. Job 2: hold a first place, then a second one after GO. */
const SECOND: Point[][] = [
  [
    { x: 3.7, d: 9.4 },
    { x: -1.4, d: 7.3 },
  ],
  [
    { x: 1.7, d: 7.9 },
    { x: -4.6, d: 3.5 },
  ],
  [
    { x: 4.2, d: 6.2 },
    { x: -4.2, d: 5.5 },
  ],
];
/** Job 3: one in his face, one beside him, one behind him. */
const THIRD: Point[][] = [[{ x: -1.8, d: 7.5 }], [{ x: -3.3, d: 11.1 }], [{ x: -3.9, d: 5.5 }]];

const LONGEST = [
  "Door A's crowd beat Maureen and Dennis. Move Maureen.",
  "Maureen was alone against door A's crowd. Move Dennis.",
  "Maureen was still waiting when door A's crowd came.",
  "Maureen left while door A's crowd was still coming.",
  'Only Maureen hurt him. Get Maureen behind him.',
  'He saw every shot coming. Get Maureen behind him.',
];

const parts: Record<string, () => Promise<void>> = {
  ...checkpointParts,
  ...aimingParts,
  ...packedParts,

  /** First seconds, three drags, GO, a win, by touch alone, at every size. */
  async firstJob() {
    for (const [width, height] of SIZES) {
      const { page, finger } = await open(width, height);
      await page.waitForTimeout(900);
      const size = `${width}x${height}`;
      if (width === 390) await picture(page, '1-first-seconds');
      await inspect(page, `first seconds ${size}`);
      await dragThrough(page, finger, STARTS[0], [SHOWN[0]], { lift: false });
      await page.waitForTimeout(60);
      await picture(page, `2a-dragging-${width}`);
      await finger.up();
      await dragThrough(page, finger, STARTS[1], [SHOWN[1]]);
      await dragThrough(page, finger, STARTS[2], [SHOWN[2]]);
      await page.waitForTimeout(200);
      await picture(page, width === 390 ? '2-plan' : `2-plan-${width}`);
      await inspect(page, `plan ${size}`);
      await page.locator('#go').tap();
      must((await mode(page)) === 'watch', `GO starts the shift at ${size}`);
      await page.waitForTimeout(9000);
      await waitForShooting(page);
      await picture(page, width === 390 ? '3-mid-action' : `3-mid-action-${width}`);
      await inspect(page, `mid-action ${size}`);
      await page.locator('#fast').tap();
      await page.waitForFunction(
        () => !document.querySelector<HTMLElement>('#sheet')!.hidden,
        null,
        {
          timeout: 20_000,
        },
      );
      await page.waitForTimeout(500);
      const result = await page.evaluate(() => window.game.kept.results[0]);
      must(result === 2, `the plan the hint shows brings everybody home at ${size}`);
      await sameAsRules(page, `job 1 at ${size}`);
      await picture(page, width === 390 ? '8-win' : `8-win-${width}`);
      await inspect(page, `result ${size}`);
      await page.locator('#sheet .big').tap();
      await page.waitForTimeout(300);
      must((await page.evaluate(() => window.game.kept.job)) === 1, `next job opens at ${size}`);
      await page.context().close();
    }
  },

  /** The checkpoint above a moving finger: how late it is, how far it lies from the finger, and what a wild drag turns into. */
  async dragging() {
    for (const [width, height] of SIZES) {
      const { page, finger } = await open(width, height);
      const start = await onPage(page, STARTS[1]);
      // Watches every picture: the checkpoint must already be where the newest finger position puts it.
      await page.evaluate((lift) => {
        const game = window.game;
        const log: { gap: number; age: number }[] = [];
        let spot: { left: number; top: number } | null = null;
        let at = 0;
        const room = document.querySelector('#room')!;
        room.addEventListener('pointermove', (event) => {
          const finger = event as PointerEvent;
          spot = { left: finger.clientX, top: finger.clientY };
          at = performance.now();
        });
        const draw = game.world.draw.bind(game.world);
        game.world.draw = (scene) => {
          draw(scene);
          const { draft } = game.pencil;
          if (!draft || !spot || !at) return;
          const box = room.getBoundingClientRect();
          const tip = game.world.stage.toScreen(draft.spot);
          const gap = Math.hypot(tip.left + box.left - spot.left, tip.top + lift - spot.top);
          log.push({ gap, age: performance.now() - at });
          at = 0;
        };
        (window as unknown as { log: typeof log }).log = log;
      }, LIFT);
      let now = { left: start.left + 40, top: start.top + 22 };
      await finger.down(now);
      // Far enough for the whole lift, over open floor. Then the finger only trembles.
      const clear = await onPage(page, { x: -3.5, d: 7.5 });
      const goal = { left: clear.left, top: clear.top + LIFT };
      const begin = now;
      for (let i = 1; i <= 110; i++) {
        const share = Math.min(1, i / 60);
        const tremble = i > 60 ? Math.sin(i) * 2 : 0;
        now = {
          left: begin.left + (goal.left - begin.left) * share + tremble,
          top: begin.top + (goal.top - begin.top) * share - tremble,
        };
        await finger.move(now);
        await page.waitForTimeout(8);
      }
      const seen = await page.evaluate(
        () => (window as unknown as { log: { gap: number; age: number }[] }).log,
      );
      const settled = seen.slice(-15);
      const age = Math.max(...seen.map((one) => one.age));
      const gap = Math.max(...settled.map((one) => one.gap));
      const size = `${width}x${height}`;
      console.log(`       ${seen.length} pictures, at most ${age.toFixed(0)} ms after the finger`);
      must(
        seen.length > 20 && gap < 4,
        `the tip stays ${LIFT} px above the finger at ${size} (off by ${gap.toFixed(1)} px)`,
      );
      await finger.up();
      const drawn = await page.evaluate(() => window.game.plan[1].stops.length);
      must(drawn === 1, `starting 45 px beside an elf is enough at ${size}`);

      // The lowest and the highest places must be within reach.
      for (const place of [
        { x: -2.6, d: 0.3 },
        { x: 2.2, d: 14.6 },
      ]) {
        await dragThrough(page, finger, STARTS[0], [place]);
        const end = await page.evaluate(() => {
          return window.game.plan[0].stops[0];
        });
        const off = Math.hypot(end.x - place.x, end.d - place.d);
        must(
          off < 0.45,
          `an elf can be sent to ${place.x}, ${place.d} at ${size} (off by ${off.toFixed(2)} m)`,
        );
      }
      await page.context().close();
    }
    const { page, finger } = await open();
    const wild: Point[] = [
      { x: 2, d: 6 },
      { x: -5, d: 9 },
      { x: 6.5, d: 7 },
      { x: -1.5, d: 4 },
      { x: 5, d: 15 },
      { x: -0.7, d: 9.2 },
    ];
    await dragThrough(page, finger, STARTS[2], wild, { shake: 14, lift: false });
    await page.waitForTimeout(60);
    await picture(page, 'extra-wild-drag');
    await finger.up();
    await page.waitForTimeout(120);
    await picture(page, 'extra-wild-drag-let-go');
    const order = await page.evaluate(() => window.game.plan[2]);
    const isDirect =
      order.stops.length === 1 && distance(order.stops[0], settle(wild[wild.length - 1])) < 0.3;
    must(isDirect, 'a wild drag is one checkpoint where the finger ended');

    const before = await page.evaluate(() => JSON.stringify(window.game.plan));
    await dragThrough(page, finger, STARTS[2], [{ x: 0, d: 2 }], { lift: false });
    await finger.cancel();
    const after = await page.evaluate(() => JSON.stringify(window.game.plan));
    must(before === after, 'a cancelled touch leaves the old orders');
    // A palm or a second finger landing halfway means the first one was a mistake.
    await dragThrough(page, finger, STARTS[2], [{ x: 0, d: 2 }], { lift: false });
    await finger.both(await onPage(page, { x: 0, d: 2 }), { left: 60, top: 500 });
    await finger.up();
    const second = await page.evaluate(() => JSON.stringify(window.game.plan));
    must(before === second, 'a second finger leaves the old orders');
    await dragThrough(page, finger, STARTS[2], [{ x: 3, d: 4.2 }]);
    must(
      (await page.evaluate(() => JSON.stringify(window.game.plan))) !== before,
      'dragging the elf again starts that elf afresh',
    );
    await page.context().close();
  },

  /** A bad plan fails, the plan comes back in under two seconds with every order and the marks. */
  async failure() {
    for (const [width, height] of SIZES) {
      const { page, finger } = await open(width, height);
      const size = `${width}x${height}`;
      await dragAll(page, finger, [[{ x: 4.2, d: 8.3 }], [{ x: 4, d: 5 }], [{ x: 4.4, d: 4.4 }]]);
      const before = await page.evaluate(() => JSON.stringify(window.game.plan));
      await page.locator('#go').tap();
      await page.waitForFunction(() => window.game.mode === 'ending', null, { timeout: 40_000 });
      const from = Date.now();
      await page.waitForTimeout(350);
      await picture(page, width === 390 ? '4-failure' : `4-failure-${width}`);
      const lost = await page.evaluate(() => window.game.shift.outcome);
      must(lost === 'lost', `a bad plan loses at ${size}`);
      await page.waitForFunction(() => window.game.mode === 'plan');
      const took = Date.now() - from;
      must(took < 2000, `back at the plan after ${took} ms at ${size}`);
      const after = await page.evaluate(() => JSON.stringify(window.game.plan));
      must(before === after, `every order is still there at ${size}`);
      await page.waitForTimeout(150);
      await picture(page, width === 390 ? '5-plan-with-marks' : `5-plan-with-marks-${width}`);
      await inspect(page, `plan with marks ${size}`);
      const words = await page.locator('#message').innerText();
      console.log(`       it says: ${words}`);
      await page.context().close();
    }
  },

  /** The same plan at normal speed and with Faster on must end the same way at the same moment. */
  async faster() {
    const { page, finger } = await open();
    await dragAll(page, finger, [[{ x: 4.2, d: 8.3 }], [{ x: 4, d: 5 }], [{ x: 4.4, d: 4.4 }]]);
    const ends: string[] = [];
    for (const isFast of [false, true]) {
      const begun = Date.now();
      await page.locator('#go').tap();
      if (isFast) await page.locator('#fast').tap();
      await page.waitForFunction(() => window.game.mode === 'ending', null, { timeout: 60_000 });
      const end = await page.evaluate(() => {
        const { outcome, tick, gone, facts } = window.game.shift;
        return JSON.stringify({ outcome, tick, gone, falls: facts.falls });
      });
      ends.push(end);
      console.log(`       ${isFast ? 'faster' : 'normal'}: ${Date.now() - begun} ms, ${end}`);
      await goIsBack(page);
    }
    must(ends[0] === ends[1], 'Faster changes nothing but the speed');
    await page.context().close();
  },

  /** A touch on GO around a lost shift must never start the same plan again unseen. */
  async retry() {
    const { page, finger } = await open();
    const go = (await page.locator('#go').boundingBox())!;
    const spot = { left: go.x + 60, top: go.y + go.height / 2 };
    const tries = () => page.evaluate(() => window.game.kept.tries[0]);
    for (const { wait, hold } of [
      { wait: 20, hold: 40 },
      { wait: 300, hold: 1300 },
      { wait: 1150, hold: 200 },
      { wait: 1150, hold: 1200 },
      { wait: 1400, hold: 60 },
    ]) {
      await goIsBack(page);
      const before = await tries();
      await page.evaluate(() => {
        window.game.go();
        while (window.game.mode === 'watch') window.game.advance();
      });
      await page.waitForTimeout(wait);
      await finger.down(spot);
      await page.waitForTimeout(hold);
      await finger.up();
      await page.waitForTimeout(80);
      must(
        (await tries()) === before + 1,
        `GO touched ${wait} ms after a loss for ${hold} ms does nothing`,
      );
    }
    await page.evaluate(() => {
      window.game.go();
      while (window.game.mode === 'watch') window.game.advance();
    });
    const from = Date.now();
    await goIsBack(page);
    must(Date.now() - from < 2100, `GO answers again ${Date.now() - from} ms after a loss`);
    const before = await tries();
    await tap(finger, spot);
    await page.waitForTimeout(80);
    must((await tries()) === before + 1, 'and a fresh tap starts the shift');
    await page.context().close();

    // The words, the card and the hand must all mean the same elf.
    const second = await open();
    await second.page.locator('#go').tap();
    await second.page.evaluate(() => {
      while (window.game.mode === 'watch') window.game.advance();
    });
    await goIsBack(second.page);
    const words = await second.page.locator('#message').innerText();
    const card = await second.page.locator('.card.blamed b').innerText();
    must(words.replaceAll('\n', ' ').endsWith(`Move ${card}.`), `"${words}" marks ${card}`);
    await picture(second.page, 'extra-after-doing-nothing');
    await inspect(second.page, 'after doing nothing');
    await second.page.context().close();
  },

  /** The longest failure sentences must fit over the room, on the jobs that have them. */
  async longWords() {
    for (const [width, height] of SIZES) {
      const { page, finger } = await open(width, height);
      const size = `${width}x${height}`;
      for (const job of [1, 2]) {
        await page.evaluate((number) => window.game.startJob(number), job);
        await page.waitForTimeout(200);
        await picture(page, `extra-job${job + 1}-plan-${width}`);
        await dragThrough(page, finger, STARTS[0], [{ x: -2, d: 7.2 }]);
        await page.evaluate(() => {
          window.game.kept.tries[window.game.kept.job] = 11;
          window.game.go();
          while (window.game.mode === 'watch') window.game.advance();
        });
        await goIsBack(page);
        console.log(`       ${await page.locator('#message').innerText()}`);
        await inspect(page, `job ${job + 1} after a loss ${size}`);
        await picture(page, `extra-job${job + 1}-lost-${width}`);
        // The longest names in every kind of sentence.
        for (const [i, sentence] of LONGEST.entries()) {
          await page.evaluate((words) => {
            window.game.verdict = { ...window.game.verdict!, sentence: words };
          }, sentence);
          await page.waitForTimeout(80);
          await inspect(page, `job ${job + 1} ${size} "${sentence}"`);
          if (i === 0) await picture(page, `extra-job${job + 1}-longest-${width}`);
        }
      }
      await page.context().close();
    }
  },

  /** Job 2, won by touch the way the hint shows it: drag, tap to wait there, tap where to go next. */
  async signal() {
    for (const [width, height] of SIZES) {
      const { page, finger } = await open(width, height);
      const size = `${width}x${height}`;
      await page.evaluate(() => window.game.startJob(1));
      await page.waitForTimeout(200);
      const words = () => page.locator('#message').innerText();
      for (const [who, [first, second]] of SECOND.entries()) {
        await dragThrough(page, finger, STARTS[who], [first]);
        await page.waitForTimeout(250);
        if (who === 0) {
          must(/wait there/.test(await words()), `the hint says how to wait: ${await words()}`);
          await inspect(page, `first signal hint ${size}`);
          await picture(page, `extra-job2-hint-wait-${width}`);
        }
        await tap(finger, await onPage(page, first));
        await page.waitForTimeout(250);
        if (who === 0) {
          must(/Now tap/.test(await words()), `and then where to go: ${await words()}`);
          await inspect(page, `second signal hint ${size}`);
          await picture(page, `extra-job2-hint-next-${width}`);
        }
        await tap(finger, await onPage(page, second));
        await page.waitForTimeout(150);
        if (who === 0) await picture(page, `extra-job2-one-flag-${width}`);
      }
      const plan = await page.evaluate(() => window.game.plan);
      const isPlaced = plan.every(
        ({ stops }, who) =>
          stops.length === 2 &&
          stops[0].waits &&
          !stops[1].waits &&
          stops.every((stop, i) => distance(stop, SECOND[who][i]) < 0.35),
      );
      must(isPlaced, `one drag and two taps an elf make the plan at ${size}`);
      await page.waitForTimeout(150);
      await picture(page, `extra-job2-flags-${width}`);
      await inspect(page, `flags ${size}`);
      // The elf used last is named first.
      const shown = await page.locator('.tag.walk:visible').allInnerTexts();
      const order = [2, 0, 1];
      await tap(finger, await onPage(page, plan[1].stops[0]));
      must(
        !(await page.evaluate(() => window.game.plan[1].stops[0].waits)),
        `a second tap on a checkpoint: no waiting, at ${size}`,
      );
      await tap(finger, await onPage(page, plan[1].stops[0]));
      await page.locator('#go').tap();
      await page.waitForFunction(() => window.game.shift.tick > 30 * 9, null, { timeout: 20_000 });
      must(await page.locator('#signal').isVisible(), `GO shows while somebody waits at ${size}`);
      await picture(page, width === 390 ? '6-go-signal' : `6-go-signal-${width}`);
      await inspect(page, `waiting ${size}`);
      await page.waitForFunction(() => window.game.shift.tick > 30 * 14, null, {
        timeout: 20_000,
      });
      const where = (await page.locator('#signal').boundingBox())!;
      await tap(finger, { left: where.x + where.width / 2, top: where.y + where.height / 2 });
      const isGone = await page.evaluate(() =>
        window.game.shift.workers.every((worker) => worker.doing !== 'waiting'),
      );
      must(isGone, `the signal sends everybody on at ${size}`);
      await page.waitForTimeout(400);
      must(
        !(await page.locator('#signal').isVisible()),
        `the signal button leaves again at ${size}`,
      );
      await page.waitForFunction(() => window.game.mode !== 'watch', null, { timeout: 40_000 });
      const outcome = await page.evaluate(() => window.game.shift.outcome);
      must(outcome === 'covered', `job 2 is won by touch at ${size}`);
      const facts = await page.evaluate(() => window.game.shift.facts);
      const off = plan.flatMap((_, who) => {
        const [first, second] = facts.arrived[who];
        const promised = [shown[order.indexOf(who) * 2], shown[order.indexOf(who) * 2 + 1]].map(
          (text) => parseFloat(text.replace('GO +', '')),
        );
        const real = [first, second - facts.sentOn[who][0]].map((ticks) => ticks / TICKS);
        return real.map((seconds, i) => Math.abs(seconds - promised[i]));
      });
      const isTold =
        shown.length === 6 && shown.filter((text) => text.startsWith('GO +')).length === 3;
      must(
        isTold && (facts.falls.length > 0 || Math.max(...off) < 0.1),
        `every time on the plan came true at ${size}: ${shown.join(', ')} (off by ${off.map((one) => one.toFixed(2))})`,
      );
      await sameAsRules(page, `job 2 at ${size}`);
      await resultIsStill(page);
      await inspect(page, `job 2 result ${size}`);
      await page.context().close();
    }
  },

  /** Job 3, won by touch. */
  async manager() {
    for (const [width, height] of SIZES) {
      const { page, finger } = await open(width, height);
      await page.evaluate(() => window.game.startJob(2));
      await page.waitForTimeout(200);
      await inspect(page, `manager plan ${width}x${height}`);
      await dragAll(page, finger, THIRD);
      await page.locator('#go').tap();
      await page.waitForFunction(() => window.game.shift.tick > 30 * 8, null, {
        timeout: 20_000,
      });
      await picture(page, width === 390 ? '7-manager' : `7-manager-${width}`);
      await inspect(page, `manager ${width}x${height}`);
      await page.waitForFunction(() => window.game.mode !== 'watch', null, { timeout: 60_000 });
      const outcome = await page.evaluate(() => window.game.shift.outcome);
      must(outcome === 'covered', `job 3 is won by touch at ${width}x${height}`);
      await sameAsRules(page, `job 3 at ${width}x${height}`);
      await resultIsStill(page);
      await picture(page, `extra-last-win-${width}`);
      await inspect(page, `job 3 result ${width}x${height}`);
      await page.context().close();
    }
  },

  /** Pause, hiding the page, volume, reloading, damaged and forbidden storage. */
  async saving() {
    const { page, finger } = await open();
    await dragAll(
      page,
      finger,
      SHOWN.map((post) => [post]),
    );
    const plan = await page.evaluate(() => JSON.stringify(window.game.plan));
    await page.locator('#go').tap();
    await page.waitForTimeout(1500);
    await page.locator('#pause').tap();
    await page.waitForTimeout(150);
    const tick = await page.evaluate(() => window.game.shift.tick);
    await page.waitForTimeout(600);
    must((await page.evaluate(() => window.game.shift.tick)) === tick, 'a break stops the shift');
    await picture(page, 'extra-break');
    await inspect(page, 'break 390x844');
    await page.setViewportSize({ width: 375, height: 553 });
    await page.waitForTimeout(150);
    await inspect(page, 'break 375x553');
    await picture(page, 'extra-break-375');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.volume input').fill('3');
    must(
      (await page.evaluate(() => window.game.kept.volume)) === 0.3,
      'the slider sets the volume',
    );
    await page.getByRole('button', { name: 'Back to work' }).tap();
    await page.waitForTimeout(400);
    must(
      (await page.evaluate(() => window.game.shift.tick)) > tick,
      'the shift goes on after a break',
    );
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    must(await page.evaluate(() => window.game.isPaused), 'hiding the page pauses the shift');
    await page.reload();
    await page.waitForFunction(() => !!window.game);
    must(
      (await page.evaluate(() => JSON.stringify(window.game.plan))) === plan,
      'the plan is there after a reload',
    );
    must((await page.evaluate(() => window.game.kept.volume)) === 0.3, 'so is the volume');
    const keys = await page.evaluate(() => Object.keys(localStorage));
    must(keys.join() === 'sth.squad.save', `it saves under its own key only (${keys})`);
    for (const rubbish of ['{"at":1,"data":{"version":1,"plans":[7],"job":"x"}}', 'not json']) {
      await page.evaluate((text) => localStorage.setItem('sth.squad.save', text), rubbish);
      await page.reload();
      await page.waitForFunction(() => !!window.game);
      must((await mode(page)) === 'plan', `damaged save still opens: ${rubbish.slice(0, 20)}`);
    }
    await page.context().close();
  },

  /** Measures what goes to the loudspeaker. Chrome is muted after that point, so nobody hears it. */
  async sound() {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    const page = await context.newPage();
    listen(page);
    await page.addInitScript(() => {
      const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
      AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
        if (to instanceof AudioDestinationNode) {
          const meter = this.context.createAnalyser();
          meter.fftSize = 2048;
          connect.call(this, meter);
          Object.assign(window, { meter });
        }
        return connect.call(this, to);
      } as typeof AudioNode.prototype.connect;
    });
    await page.goto(`http://localhost:${PORT}/?debug=1`);
    await page.waitForFunction(() => !!window.game);
    const finger = await fingerOn(page);
    await dragAll(
      page,
      finger,
      SHOWN.map((post) => [post]),
    );
    await page.locator('#go').tap();
    await page.waitForFunction(() => window.game.shift.tick > 30 * 6, null, { timeout: 20_000 });
    const listenFor = (milliseconds: number) =>
      page.evaluate(async (length) => {
        const { meter } = window as unknown as { meter: AnalyserNode };
        const wave = new Float32Array(meter.fftSize);
        const end = performance.now() + length;
        let sum = 0;
        let count = 0;
        while (performance.now() < end) {
          meter.getFloatTimeDomainData(wave);
          for (const value of wave) sum += value * value;
          count += wave.length;
          await new Promise((done) => setTimeout(done, 40));
        }
        return { loud: Math.sqrt(sum / count), state: meter.context.state };
      }, milliseconds);
    const setTo = async (value: string) => {
      await page.locator('#pause').tap();
      await page.locator('.volume input').fill(value);
      await page.getByRole('button', { name: 'Back to work' }).tap();
      await page.waitForTimeout(400);
    };
    const normal = await listenFor(2500);
    await setTo('2');
    const quiet = await listenFor(2500);
    await setTo('0');
    const silent = await listenFor(1000);
    const levels = [normal, quiet, silent].map((one) => one.loud.toFixed(4)).join(', ');
    console.log(`       loudness at volume 0.8, 0.2 and 0: ${levels}`);
    must(normal.state === 'running' && normal.loud > 0.005, 'there is sound after GO');
    must(quiet.loud > 0 && quiet.loud < normal.loud * 0.6, 'a lower volume is quieter');
    must(silent.loud < 0.0005, 'volume 0 is silent');
    await context.close();
  },

  /**
   * The page inside a sandboxed frame, packed into one file, with storage blocked.
   * PACKED=<file.html> tries a file that was packed before instead of packing the build here.
   */
  async sandbox() {
    const files = readdirSync('dist/assets');
    const read = (end: string) =>
      readFileSync(`dist/assets/${files.find((file) => file.endsWith(end))}`, 'utf8');
    const { PACKED } = process.env;
    const packedHere = readFileSync('dist/index.html', 'utf8')
      .replace(/<script[^>]*><\/script>/g, '')
      .replace(/<link rel="stylesheet"[^>]*>/g, '')
      .replace('</head>', () => `<style>${read('.css')}</style></head>`)
      .replace(
        '</body>',
        () =>
          `<script type="module">${read('.js').replaceAll('</script', '<\\/script')}</script></body>`,
      );
    const body = PACKED ? readFileSync(PACKED, 'utf8') : packedHere;
    console.log(`       ${PACKED ?? 'packed here'}, ${Math.round(body.length / 1024)} KB`);
    const frame = createServer((request, response) => {
      response.setHeader('content-type', 'text/html');
      const isGame = request.url!.startsWith('/game');
      const holder = `<body style="margin:0"><iframe sandbox="allow-scripts" src="/game#debug" style="border:0;width:100vw;height:100vh"></iframe>`;
      response.end(isGame ? body : holder);
    }).listen(FRAME_PORT, 'localhost');
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    const page = await context.newPage();
    listen(page);
    await page.goto(`http://localhost:${FRAME_PORT}/`);
    await page.waitForTimeout(1500);
    const inside = page.frames()[1];
    must(await inside.evaluate(() => window.game.mode === 'plan'), 'it opens in a sandboxed frame');
    const blocked = await inside.evaluate(() => {
      try {
        localStorage.getItem('x');
        return false;
      } catch {
        return true;
      }
    });
    must(blocked, 'storage really is blocked there');
    await inside.locator('#go').tap();
    await page.waitForTimeout(1500);
    must(await inside.evaluate(() => window.game.shift.tick > 20), 'and plays there');
    await inside.locator('#pause').tap();
    must(
      await inside.getByText('This page cannot save').isVisible(),
      'and says that it cannot save',
    );
    await inside.getByRole('button', { name: 'Back to work' }).tap();
    await inside.waitForFunction(() => window.game.mode === 'plan', null, { timeout: 40_000 });
    await inside.waitForFunction(() => !document.querySelector('#go')!.matches('.resting'));
    const finger = await fingerOn(page);
    for (const [who, post] of SHOWN.entries()) {
      const spots = await inside.evaluate(
        (points) => points.map((point) => window.game.world.stage.toScreen(point)),
        [STARTS[who], post],
      );
      await finger.down({ left: spots[0].left, top: spots[0].top - 14 });
      for (let i = 1; i <= 20; i++) {
        const along = (from: number, to: number) => from + ((to - from) * i) / 20;
        await finger.move({
          left: along(spots[0].left, spots[1].left),
          top: along(spots[0].top - 14, spots[1].top + LIFT),
        });
        await page.waitForTimeout(12);
      }
      await finger.up();
    }
    await inside.locator('#go').tap();
    await inside.locator('#fast').tap();
    await inside.waitForFunction(() => window.game.mode === 'ending', null, { timeout: 40_000 });
    const outcome = await inside.evaluate(() => window.game.shift.outcome);
    must(outcome === 'covered', 'and job 1 can be lost and then won there by touch');
    await page.screenshot({ path: 'shots/extra-sandbox.png' });
    await context.close();
    frame.close();
  },
};

const wanted = process.argv.slice(2);
for (const part of wanted.length ? wanted : Object.keys(parts)) {
  console.log(`\n${part}`);
  await parts[part]();
}
await browser.close();
await server.close();
console.log(problems.length ? `\nPROBLEMS\n${problems.join('\n')}` : '\nNo problems');
process.exit(problems.length ? 1 : 0);
