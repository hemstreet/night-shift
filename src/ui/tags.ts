// Small labels that sit on things in the room. Reuses its elements, so nothing is built while playing.
import type { PagePoint } from '../view/stage.ts';

const EDGE = 6;

type Box = { left: number; top: number; right: number; bottom: number };

export class Tags {
  private elements: HTMLElement[] = [];
  private used = 0;
  private box: HTMLElement;
  private taken: Box[] = [];
  /** Labels stay between the words at the top and the cards at the bottom. */
  private header = document.querySelector<HTMLElement>('header')!;
  private footer = document.querySelector<HTMLElement>('footer')!;
  private highest = 0;
  private lowest = 0;

  constructor(box: HTMLElement) {
    this.box = box;
  }

  begin(): void {
    this.used = 0;
    this.taken = [];
    this.highest = this.header.offsetTop + this.header.offsetHeight + 2;
    this.lowest = this.footer.offsetTop - 2;
  }

  /** Keeps labels off something else that is drawn around this spot. */
  avoid({ left, top }: PagePoint, size: number): void {
    const half = size / 2;
    this.taken.push({ left: left - half, top: top - half, right: left + half, bottom: top + half });
  }

  /**
   * Puts a label with its bottom middle at a spot on the page, and keeps it inside the page.
   * Without any room left it stays away: two labels on top of each other say nothing at all.
   */
  add(text: string, style: string, spot: PagePoint, color = ''): void {
    let element = this.elements[this.used];
    if (!element) {
      element = document.createElement('div');
      this.box.append(element);
      this.elements.push(element);
    }
    this.used++;
    if (element.textContent !== text) element.textContent = text;
    const name = `tag ${style}`;
    if (element.className !== name) element.className = name;
    element.style.setProperty('--elf', color);
    element.hidden = false;
    const half = element.offsetWidth / 2;
    const left = Math.max(EDGE + half, Math.min(this.box.clientWidth - EDGE - half, spot.left));
    const top = this.freeTop(
      left - half,
      half * 2,
      spot.top - element.offsetHeight,
      element.offsetHeight,
    );
    if (top === null) element.hidden = true;
    else element.style.transform = `translate(${left - half}px, ${top}px)`;
  }

  /** The nearest height at which a label covers no earlier one. Earlier labels matter more. */
  private freeTop(left: number, width: number, wanted: number, height: number): number | null {
    const right = left + width;
    const isFree = (top: number) =>
      top >= this.highest &&
      top + height <= this.lowest &&
      this.taken.every(
        (box) =>
          box.right <= left || box.left >= right || box.bottom <= top || box.top >= top + height,
      );
    const tries = [wanted, this.highest, this.lowest - height];
    for (const box of this.taken) tries.push(box.bottom + 2, box.top - height - 2);
    tries.sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
    const top = tries.find((one) => isFree(one));
    if (top === undefined) return null;
    this.taken.push({ left, top, right, bottom: top + height });
    return top;
  }

  end(): void {
    for (let i = this.used; i < this.elements.length; i++) this.elements[i].hidden = true;
  }
}
