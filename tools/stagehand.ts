// What every check by touch needs: the built page, a silent browser, a look at the page, and the rules to compare with.
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { preview } from 'vite';
import type { Plan } from '../src/rules/plan.ts';
import { STARTS, type Point } from '../src/rules/room.ts';
import { playThrough } from '../src/rules/shift.ts';
import { dragThrough, fingerOn, type Finger } from './finger.ts';

export const PORT = Number(process.env.PORT) || 5312;
export const SIZES: [number, number][] = [
  [390, 844],
  [375, 553],
  [430, 932],
];
export const problems: string[] = [];
mkdirSync('shots', { recursive: true });

export const server = await preview({
  configLoader: 'native',
  preview: { port: PORT, strictPort: true },
});
export const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--mute-audio', '--use-angle=metal'],
});

export function must(isTrue: boolean, what: string): void {
  if (!isTrue) problems.push(what);
  console.log(`${isTrue ? 'ok    ' : 'FAILED'} ${what}`);
}

export function listen(page: Page): void {
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
}

export async function open(width = 390, height = 844): Promise<{ page: Page; finger: Finger }> {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    hasTouch: true,
  });
  const page = await context.newPage();
  listen(page);
  await page.goto(`http://localhost:${PORT}/?debug=1`);
  await page.waitForFunction(() => !!window.game);
  if (height > 800) {
    // Room for a notch and a home bar.
    await page.addStyleTag({ content: ':root{--safe-top:47px;--safe-bottom:30px}' });
    await page.evaluate(() => window.game.resize());
  }
  await page.waitForTimeout(300);
  return { page, finger: await fingerOn(page) };
}

/** A moment when at least two elves are shooting, so the picture shows who is shooting what. */
export async function waitForShooting(page: Page): Promise<void> {
  const check = () => {
    const { shots } = window.game.world as unknown as { shots: { streaks: { who: number }[] } };
    return new Set(shots.streaks.map((streak) => streak.who)).size > 1;
  };
  await page.waitForFunction(check, null, { timeout: 3000, polling: 'raf' }).catch(() => {});
}

export const picture = (page: Page, name: string) => page.screenshot({ path: `shots/${name}.png` });
export const mode = (page: Page) => page.evaluate(() => window.game.mode);

/** Text of 14 px or more, buttons of 44 px or more, nothing cut off and nothing on top of something else. */
export async function inspect(page: Page, what: string): Promise<void> {
  const found = await page.evaluate(() => {
    const wrong: string[] = [];
    const seen = [...document.querySelectorAll<HTMLElement>('#app *')].filter((element) =>
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    );
    const box = document.querySelector('#app')!.getBoundingClientRect();
    const name = (element: HTMLElement) =>
      `${element.id || element.className || element.tagName} "${(element.textContent ?? '').slice(0, 26)}"`;
    const isCovered = !document.querySelector<HTMLElement>('#sheet')!.hidden;
    for (const element of seen) {
      if (isCovered && !element.closest('#sheet')) continue;
      const place = element.getBoundingClientRect();
      const hasText = [...element.childNodes].some(
        (node) => node.nodeType === 3 && node.textContent!.trim(),
      );
      if (element.tagName === 'BUTTON' && (place.width < 44 || place.height < 44)) {
        wrong.push(`${name(element)} is a small button`);
      }
      if (!hasText) continue;
      if (parseFloat(getComputedStyle(element).fontSize) < 14)
        wrong.push(`${name(element)} is small`);
      const isOut =
        place.left < box.left - 1 ||
        place.right > box.right + 1 ||
        place.top < box.top - 1 ||
        place.bottom > box.bottom + 1;
      if (isOut) wrong.push(`${name(element)} leaves the page`);
      if (
        element.scrollWidth > element.clientWidth + 1 &&
        getComputedStyle(element).display !== 'inline'
      ) {
        wrong.push(`${name(element)} is cut off`);
      }
    }
    if (isCovered) return wrong;
    const solid = seen.filter((element) =>
      element.matches('.tag, #title, #message, #pause, .card, #go, #signal, #fast, .small-button'),
    );
    solid.forEach((one, i) => {
      for (const other of solid.slice(i + 1)) {
        const a = one.getBoundingClientRect();
        const b = other.getBoundingClientRect();
        // Text only fills part of its line, so measure the letters.
        const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (width > 3 && height > 3) wrong.push(`${name(one)} runs into ${name(other)}`);
      }
    });
    return wrong;
  });
  must(found.length === 0, `${what}: text, buttons and overlaps ${found.join('; ')}`);
}

export async function dragAll(page: Page, finger: Finger, posts: Point[][]): Promise<void> {
  for (let who = 0; who < posts.length; who++)
    await dragThrough(page, finger, STARTS[who], posts[who]);
}

/** Waits for the result sheet, and until its stamp has landed. */
export async function resultIsStill(page: Page): Promise<void> {
  await page.locator('#sheet .stamp').waitFor();
  await page.waitForTimeout(500);
}

/** Waits until GO answers again after a lost shift. */
export const goIsBack = (page: Page) =>
  page.waitForFunction(
    () => window.game.mode === 'plan' && !document.querySelector('#go')!.matches('.resting'),
  );

/** What happened on the page must be exactly what the rules make of the same plan and GO moments. */
export async function sameAsRules(page: Page, what: string): Promise<void> {
  const live = await page.evaluate(() => {
    const { tick, outcome, gone, facts, signals, plan } = window.game.shift;
    return { job: window.game.kept.job, signals, plan, end: { tick, outcome, gone, facts } };
  });
  const { tick, outcome, gone, facts } = playThrough(live.job, live.plan as Plan, live.signals);
  const isSame = JSON.stringify({ tick, outcome, gone, facts }) === JSON.stringify(live.end);
  must(isSame, `${what}: the rules replay it exactly, with ${live.signals.length} GO signals`);
}
