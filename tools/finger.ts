// A real finger, as far as the browser can tell: touches sent through its own input queue.
import type { Page } from 'playwright-core';
import type { Point } from '../src/rules/room.ts';
import type { Game } from '../src/game.ts';
import { LIFT } from '../src/ui/pencil.ts';
import type { PagePoint } from '../src/view/stage.ts';

declare global {
  interface Window {
    game: Game;
  }
}

export async function fingerOn(page: Page) {
  const session = await page.context().newCDPSession(page);
  const send = (
    type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
    spots: PagePoint[],
  ) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: spots.map(({ left, top }, id) => ({ x: left, y: top, id })),
    });
  return {
    down: (spot: PagePoint) => send('touchStart', [spot]),
    move: (spot: PagePoint) => send('touchMove', [spot]),
    both: (one: PagePoint, two: PagePoint) => send('touchStart', [one, two]),
    up: () => send('touchEnd', []),
    cancel: () => send('touchCancel', []),
  };
}

export type Finger = Awaited<ReturnType<typeof fingerOn>>;

/** Where a spot in the room is on the page. */
export const onPage = (page: Page, point: Point, height = 0): Promise<PagePoint> =>
  page.evaluate(
    ([at, up]) => {
      const { left, top } = window.game.world.stage.toScreen(at, up);
      // On a short phone the room is narrower than the page.
      const box = document.querySelector('#room')!.getBoundingClientRect();
      return { left: left + box.left, top: top + box.top };
    },
    [point, height] as const,
  );

/** Drags through some places in the room, a few pixels at a time, with a slight shake. */
export async function dragThrough(
  page: Page,
  finger: Finger,
  from: Point,
  through: Point[],
  options: { lift?: boolean; shake?: number; near?: PagePoint } = {},
): Promise<void> {
  const { lift = true, shake = 3, near = { left: 0, top: -14 } } = options;
  const start = await onPage(page, from);
  let now = { left: start.left + near.left, top: start.top + near.top };
  await finger.down(now);
  for (const place of through) {
    const spot = await onPage(page, place);
    const goal = { left: spot.left, top: spot.top + LIFT };
    const steps = Math.max(4, Math.round(Math.hypot(goal.left - now.left, goal.top - now.top) / 9));
    const begin = now;
    for (let i = 1; i <= steps; i++) {
      const wobble = i === steps ? 0 : Math.sin(i * 1.9) * shake;
      now = {
        left: begin.left + ((goal.left - begin.left) * i) / steps + wobble,
        top: begin.top + ((goal.top - begin.top) * i) / steps + wobble,
      };
      await finger.move(now);
      await page.waitForTimeout(12);
    }
  }
  await steer(page, finger, now, through[through.length - 1]);
  if (lift) await finger.up();
}

/** The last bit goes by eye, as with a person: until the checkpoint is where it should be. */
async function steer(page: Page, finger: Finger, from: PagePoint, goal: Point): Promise<void> {
  let now = from;
  for (let i = 0; i < 12; i++) {
    const off = await page.evaluate((place) => {
      const { draft } = window.game.pencil;
      const { stage } = window.game.world;
      const wanted = stage.toScreen(place);
      // A finger that has hardly moved is not dragging yet. A person just goes on.
      if (!draft) return { left: 0, top: -9 };
      const seen = stage.toScreen(draft.spot);
      return { left: wanted.left - seen.left, top: wanted.top - seen.top };
    }, goal);
    if (Math.hypot(off.left, off.top) < 2) return;
    now = { left: now.left + off.left, top: now.top + off.top };
    await finger.move(now);
    // Long enough to see what the move did.
    await page.waitForTimeout(40);
  }
}

export async function tap(finger: Finger, spot: PagePoint): Promise<void> {
  await finger.down(spot);
  await finger.up();
}
