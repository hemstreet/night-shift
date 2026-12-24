// GO, Undo and Clear. They rest for a moment after a shift ends, so a press meant for the shift changes nothing in the plan.
export class PlanButtons {
  private restLeft = 0;
  /** The button on which a finger came down while it could answer. */
  private pressed: HTMLElement | null = null;
  private isPlanOpen: () => boolean;

  constructor(isPlanOpen: () => boolean) {
    this.isPlanOpen = isPlanOpen;
  }

  get isResting(): boolean {
    return this.restLeft > 0;
  }

  rest(seconds: number): void {
    this.restLeft = seconds;
  }

  pass(seconds: number): void {
    this.restLeft = Math.max(0, this.restLeft - seconds);
  }

  private get canPress(): boolean {
    return this.isPlanOpen() && !this.isResting;
  }

  /** The button answers only if the finger also came down while the plan was open and rested. */
  add(button: HTMLElement, press: () => void): void {
    button.addEventListener('pointerdown', () => (this.pressed = this.canPress ? button : null));
    button.addEventListener('click', (event) => {
      // A click without a finger or mouse comes from the keyboard.
      const isMeant = event.detail === 0 || this.pressed === button;
      this.pressed = null;
      if (isMeant && this.canPress) press();
    });
  }
}
