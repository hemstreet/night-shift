// Numbers on the checkpoints of an elf that has more than one. They sit exactly on the spot, so they are also the handle.
import type { PagePoint } from '../view/stage.ts';

export const BADGE = 24;

export class Badges {
  private elements: HTMLElement[] = [];
  private used = 0;
  private box: HTMLElement;

  constructor(box: HTMLElement) {
    this.box = box;
  }

  begin(): void {
    this.used = 0;
  }

  add(number: number, style: string, spot: PagePoint, color: string): void {
    let element = this.elements[this.used];
    if (!element) {
      element = document.createElement('div');
      this.box.append(element);
      this.elements.push(element);
    }
    this.used++;
    const text = String(number);
    if (element.textContent !== text) element.textContent = text;
    const name = `badge ${style}`;
    if (element.className !== name) element.className = name;
    element.style.setProperty('--elf', color);
    element.hidden = false;
    const { left, top } = spot;
    element.style.transform = `translate(${left - BADGE / 2}px, ${top - BADGE / 2}px)`;
  }

  end(): void {
    for (let i = this.used; i < this.elements.length; i++) this.elements[i].hidden = true;
  }
}
