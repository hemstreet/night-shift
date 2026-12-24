// The read-outs above and below the room, and the buttons.
import type { Shift, Worker } from '../rules/shift.ts';
import { STAFF } from '../rules/staff.ts';
import { ELF_COLORS } from '../view/models.ts';
import type { Mark } from './words.ts';

const find = (name: string) => document.querySelector<HTMLElement>(name)!;

const DOING = { walking: 'Walking', waiting: 'Waiting', holding: 'Working', down: 'Down' };

type Card = { root: HTMLElement; hats: HTMLElement; doing: HTMLElement };

export class Panel {
  readonly go = find('#go') as HTMLButtonElement;
  readonly signal = find('#signal') as HTMLButtonElement;
  readonly fast = find('#fast') as HTMLButtonElement;
  readonly undo = find('#undo') as HTMLButtonElement;
  readonly clear = find('#clear') as HTMLButtonElement;
  readonly stop = find('#stop') as HTMLButtonElement;
  readonly pause = find('#pause') as HTMLButtonElement;
  private title = find('#title');
  private message = find('#message');
  private cards: Card[] = [];
  /** The job for which Undo and Clear have been shown. */
  private tidiedJob = -1;

  constructor(faces: string[], pressed: (who: number) => void) {
    STAFF.forEach((elf, who) => {
      const root = document.createElement('button');
      root.type = 'button';
      root.className = 'card';
      root.style.setProperty('--elf', ELF_COLORS[who]);
      root.innerHTML = `<img alt="" src="${faces[who]}"><i></i><span><b>${elf.name}</b><em></em></span>`;
      root.addEventListener('click', () => pressed(who));
      find('#cards').append(root);
      this.cards.push({ root, hats: root.querySelector('i')!, doing: root.querySelector('em')! });
    });
  }

  private set(element: HTMLElement, text: string): void {
    if (element.textContent !== text) element.textContent = text;
  }

  say(title: string, message: string, isBad = false): void {
    this.set(this.title, title);
    this.set(this.message, message);
    this.message.classList.toggle('bad', isBad);
  }

  /**
   * Undo and Clear come with the first order of a job and then keep their places, dimmed when there is nothing to do.
   * If they left, GO or Clear would slide under a finger that taps once too often.
   */
  showTidying(job: number, canUndo: boolean, canClear: boolean, isResting: boolean): void {
    if (canUndo || canClear) this.tidiedJob = job;
    for (const [button, isUseful] of [
      [this.undo, canUndo],
      [this.clear, canClear],
    ] as const) {
      button.hidden = this.tidiedJob !== job;
      button.disabled = !isUseful;
      button.classList.toggle('resting', isResting || !isUseful);
    }
    this.stop.hidden = true;
  }

  /** Before GO: which elf has orders, whom the player is busy with, and whose orders to look at. */
  showPlanning(
    hasOrders: boolean[],
    busy: number | null,
    blamed: Mark | null,
    isResting: boolean,
  ): void {
    this.go.hidden = false;
    this.signal.hidden = true;
    this.fast.hidden = true;
    this.go.classList.toggle('ready', hasOrders.includes(true));
    this.go.classList.toggle('resting', isResting);
    this.cards.forEach(({ root, hats, doing }, who) => {
      const isBlamed = blamed?.who === who;
      const state = isBlamed ? ' blamed' : busy === who ? ' busy' : '';
      root.className = `card${state}`;
      this.set(hats, '');
      this.set(doing, isBlamed ? blamed.onCard : hasOrders[who] ? 'Ready' : 'Stays');
    });
  }

  showWatching(shift: Shift, isWaiting: boolean): void {
    this.go.hidden = true;
    this.undo.hidden = true;
    this.clear.hidden = true;
    this.stop.hidden = shift.outcome !== 'working';
    this.signal.hidden = !isWaiting;
    this.fast.hidden = false;
    this.cards.forEach((card, who) => this.showWorker(card, shift.workers[who]));
  }

  private showWorker({ root, hats, doing }: Card, worker: Worker): void {
    const isHurt = worker.safe > 0 && worker.doing !== 'down';
    const state =
      worker.doing === 'down'
        ? ' down'
        : isHurt
          ? ' hurt'
          : worker.doing === 'waiting'
            ? ' waiting'
            : '';
    const name = `card${state}`;
    if (root.className !== name) root.className = name;
    this.set(hats, worker.doing === 'down' ? '' : '\u25CF'.repeat(worker.hats));
    this.set(doing, isHurt ? 'Hit' : DOING[worker.doing]);
  }
}
