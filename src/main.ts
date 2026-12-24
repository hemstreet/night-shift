import { Game } from './game.ts';

const game = new Game();

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (!document.hidden) game.frame(now);
}
requestAnimationFrame(frame);

// ?debug=1 (or #debug inside a frame): everything is within reach of the console as window.game.
if (/debug/.test(location.search + location.hash)) {
  (window as unknown as { game: Game }).game = game;
}
