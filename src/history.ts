// Earlier versions of the plan, so Undo can bring them back. Not saved: it is for this visit and this job only.
import type { Plan } from './rules/plan.ts';

const MOST = 40;

export class History {
  private plans: Plan[] = [];

  get isEmpty(): boolean {
    return this.plans.length === 0;
  }

  /** Orders are never changed in place, so a copy of the list is enough. */
  remember(plan: Plan): void {
    this.plans.push(plan.slice());
    if (this.plans.length > MOST) this.plans.shift();
  }

  takeBack(): Plan | undefined {
    return this.plans.pop();
  }

  forget(): void {
    this.plans = [];
  }
}
