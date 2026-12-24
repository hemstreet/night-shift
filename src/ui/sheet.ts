// The paper that covers the room: the break sheet and the result.
import { JOBS } from '../rules/jobs.ts';
import { STAFF } from '../rules/staff.ts';
import type { Kept, Result } from '../save.ts';

const STAMPS = ['To do', 'Covered', 'Everybody home'];

function make(tag: string, className: string, text = ''): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

export function button(text: string, className: string, press: () => void): HTMLButtonElement {
  const element = make('button', className, text) as HTMLButtonElement;
  element.type = 'button';
  element.addEventListener('click', press);
  return element;
}

export class Sheet {
  private box: HTMLElement;
  private faces: string[];

  constructor(box: HTMLElement, faces: string[]) {
    this.box = box;
    this.faces = faces;
  }

  get isOpen(): boolean {
    return !this.box.hidden;
  }

  close(): void {
    this.box.hidden = true;
  }

  private open(...parts: HTMLElement[]): void {
    this.box.replaceChildren(...parts);
    this.box.hidden = false;
  }

  /** What each file says about each elf. */
  private files(): HTMLElement {
    const list = make('div', 'files');
    STAFF.forEach((elf, who) => {
      const row = make('div', 'file');
      const face = make('img', 'face') as HTMLImageElement;
      face.src = this.faces[who];
      face.alt = '';
      const words = make('div', '');
      words.append(
        make('b', '', `${elf.name}: ${elf.skill}`),
        make('span', '', `${elf.tool}. ${elf.file}`),
      );
      row.append(face, words);
      list.append(row);
    });
    return list;
  }

  private loudness(kept: Kept, change: (volume: number) => void): HTMLElement {
    const label = make('label', 'volume', 'Volume');
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '10';
    slider.value = String(Math.round(kept.volume * 10));
    slider.addEventListener('input', () => change(Number(slider.value) / 10));
    label.append(slider);
    return label;
  }

  pause(
    kept: Kept,
    where: string,
    actions: {
      back(): void;
      start(job: number): void;
      clear(): void;
      volume(volume: number): void;
    },
  ): void {
    const jobs = make('div', 'jobs');
    JOBS.forEach((job, i) => {
      const row = button('', `job${i === kept.job ? ' now' : ''}`, () => actions.start(i));
      row.append(make('b', '', `${i + 1}. ${job.name}`), make('span', '', STAMPS[kept.results[i]]));
      jobs.append(row);
    });
    this.open(
      make('h1', '', 'Unpaid break'),
      this.files(),
      this.loudness(kept, actions.volume),
      jobs,
      button('Back to work', 'big', actions.back),
      button('Clear the plan', 'plain', actions.clear),
      make('p', 'small', where),
    );
  }

  result(
    job: number,
    result: Result,
    lines: { tries: number; gone: number; memo: string },
    actions: { next(): void; again(): void },
  ): void {
    const isLast = job === JOBS.length - 1;
    const title = isLast ? 'That was the last job' : `Job ${job + 1} covered`;
    const stamp = make('div', `stamp${result === 2 ? ' best' : ''}`, STAMPS[result]);
    const tries = lines.tries === 1 ? 'First try.' : `Try ${lines.tries}.`;
    const gone = lines.gone ? `${lines.gone} got out.` : 'Nothing got out.';
    this.open(
      make('h1', '', title),
      stamp,
      make('p', '', `${tries} ${gone}`),
      make('p', 'memo', lines.memo),
      button(
        isLast ? 'Back to job 1' : `Job ${job + 2}: ${JOBS[job + 1].name}`,
        'big',
        actions.next,
      ),
      button(
        result === 2 ? 'Try another plan' : 'Again, with everybody home',
        'plain',
        actions.again,
      ),
    );
  }
}
