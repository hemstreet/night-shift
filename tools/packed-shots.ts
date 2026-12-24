// The whole game packed into one HTML file, opened, planned in, and opened again. Skipped without PACKED=<file.html>.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { STARTS } from '../src/rules/room.ts';
import { dragThrough, fingerOn, onPage, tap } from './finger.ts';
import { PORT, browser, inspect, listen, must, picture } from './stagehand.ts';

const FILE_PORT = PORT + 1;

async function reopening(): Promise<void> {
  const { PACKED } = process.env;
  if (!PACKED) {
    console.log('       skipped: no PACKED file given');
    return;
  }
  const body = readFileSync(PACKED, 'utf8');
  const server = createServer((_, response) => {
    response.setHeader('content-type', 'text/html');
    response.end(body);
  }).listen(FILE_PORT, 'localhost');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const page = await context.newPage();
  listen(page);
  await page.goto(`http://localhost:${FILE_PORT}/?debug=1`);
  await page.waitForFunction(() => !!window.game);
  const finger = await fingerOn(page);
  await page.waitForTimeout(300);
  const plan = () => page.evaluate(() => JSON.stringify(window.game.plan));
  await dragThrough(page, finger, STARTS[0], [{ x: -2, d: 6.7 }]);
  const [{ stops }] = await page.evaluate(() => window.game.plan);
  await tap(finger, await onPage(page, stops[0]));
  await tap(finger, await onPage(page, { x: 1, d: 12 }));
  const before = await plan();
  must(
    before.includes('true') && before.split('"x"').length === 3,
    'two checkpoints and a flag in the packed page',
  );
  await page.reload();
  await page.waitForFunction(() => !!window.game);
  await page.waitForTimeout(400);
  must((await plan()) === before, 'opened again, the packed page still has the plan');
  await inspect(page, 'packed page opened again');
  await picture(page, 'extra-packed-again');
  await context.close();

  // In a sandboxed frame nothing can be saved, but opening it again must still work.
  const second = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const holder = await second.newPage();
  listen(holder);
  const frame = `<iframe sandbox="allow-scripts" src="http://localhost:${FILE_PORT}/#debug" style="border:0;width:100vw;height:100vh"></iframe>`;
  for (const time of ['first', 'second']) {
    await holder.setContent(`<body style="margin:0">${frame}`);
    await holder.waitForTimeout(1200);
    const isOpen = await holder.frames()[1].evaluate(() => window.game.mode === 'plan');
    must(isOpen, `the sandboxed frame opens the ${time} time`);
  }
  await second.close();
  server.close();
}

export const packedParts = { reopening };
