// The flow: plan, GO, watch, and either back to the plan with marks or on to the next job.
import { JOBS } from './rules/jobs.ts';
import { emptyPlan, type Order, type Plan } from './rules/plan.ts';
import {
  DT,
  everybodyHome,
  giveSignal,
  startShift,
  step,
  type Happening,
  type Shift,
} from './rules/shift.ts';
import { HATS } from './rules/staff.ts';
import { explain, type Verdict } from './rules/verdict.ts';
import { History } from './history.ts';
import { load, onNewer, save, whereSaved, type Result } from './save.ts';
import { Badges } from './ui/badges.ts';
import { Hint } from './ui/hint.ts';
import { Panel } from './ui/panel.ts';
import { PlanButtons } from './ui/plan-buttons.ts';
import { Pencil } from './ui/pencil.ts';
import { ReadOuts } from './ui/read-outs.ts';
import { Sheet } from './ui/sheet.ts';
import { Tags } from './ui/tags.ts';
import { LOST_SHOUTS, markOf, memo, type Mark } from './ui/words.ts';
import { music, setVolume, sounds, suspend, unlock } from './view/audio.ts';
import { World, type Marks } from './view/world.ts';

type Mode = 'plan' | 'watch' | 'ending';

/** Seconds the last picture stays before the plan comes back. The whole way back must take less than two. */
const LOST_PAUSE = 1.25;
/** After that the buttons rest a moment, so a press meant for the shift that just ended changes nothing. */
const BUTTONS_REST = 0.65;
/** The same after Stop: long enough for a double tap, because Undo appears where Stop was. */
const STOP_REST = 0.35;
const REFUSAL_SECONDS = 2.5;
const COVERED_PAUSE = 1;
const FAST = 3;
const MOST_STEPS = 12;

const find = (name: string) => document.querySelector<HTMLElement>(name)!;

const flagsOf = (order: Order) => order.stops.filter((stop) => stop.waits).length;

export class Game {
  readonly world: World;
  readonly pencil: Pencil;
  kept = load();
  mode: Mode = 'plan';
  shift: Shift;
  verdict: Verdict | null = null;
  isPaused = false;
  isFast = false;

  private panel: Panel;
  private sheet: Sheet;
  private hint = new Hint(find('#finger'));
  private readOuts: ReadOuts;
  private shout = find('#shout');
  private marks: Marks | null = null;
  private lostShift: Shift | null = null;
  /** The elf whose personnel file is open, and the elf that was used last. busy, below, is worked out from both. */
  private reading: number | null = null;
  private chosen: number | null = null;
  private buttons = new PlanButtons(() => this.mode === 'plan' && !this.isPaused);
  private history = new History();
  private refusalLeft = 0;
  private late = 0;
  private endingLeft = 0;
  private lastFrame = 0;
  private slowFrames = 0;

  constructor() {
    this.world = new World(find('#room') as HTMLCanvasElement);
    this.sheet = new Sheet(find('#sheet'), this.world.faces);
    this.panel = new Panel(this.world.faces, (who) => this.readFile(who));
    this.readOuts = new ReadOuts(
      this.panel,
      new Tags(find('#tags')),
      new Badges(find('#badges')),
      this.hint,
      this.world.stage,
    );
    this.shift = startShift(this.kept.job, this.plan);
    this.pencil = this.makePencil();
    setVolume(this.kept.volume);
    this.listen();
    this.resize();
    this.openPlan();
    onNewer((far) => {
      const isUntouched = this.plan.every((order) => !order.stops.length);
      this.kept.results = this.kept.results.map(
        (result, i) => Math.max(result, far.results[i]) as Result,
      );
      if (this.mode !== 'plan' || !isUntouched) return;
      this.kept = { ...far, results: this.kept.results };
      this.history.forget();
      setVolume(this.kept.volume);
      this.openPlan();
    });
  }

  get job() {
    return JOBS[this.kept.job];
  }

  get plan(): Plan {
    return this.kept.plans[this.kept.job];
  }

  private makePencil(): Pencil {
    return new Pencil(find('#room'), this.world.stage, {
      isAllowed: () => this.mode === 'plan' && !this.isPaused,
      plan: () => this.plan,
      busyWith: () => this.busy,
      touched: () => {
        unlock();
        this.refusalLeft = 0;
        this.hint.restart();
      },
      started: () => (this.reading = null),
      grew: (metres) => sounds.dragTick(metres),
      changed: (who, order) => this.give(who, order),
      refused: () => {
        this.refusalLeft = REFUSAL_SECONDS;
        sounds.orderGone();
      },
      tappedElf: (who) => this.readFile(who),
    });
  }

  /** New orders for one elf. Undo brings the old ones back. */
  private give(who: number, order: Order): void {
    this.chosen = who;
    this.reading = null;
    const old = this.plan[who];
    if (JSON.stringify(order) === JSON.stringify(old)) return;
    this.history.remember(this.plan);
    this.plan[who] = order;
    if (this.verdict?.who === who) this.blameNobody();
    const flags = flagsOf(order) - flagsOf(old);
    if (flags) sounds.flag(flags > 0);
    else if (order.stops.length) sounds.orderGiven();
    else sounds.orderGone();
    this.planChanged();
  }

  /** The words stay, but the mark goes: it would point at something that is no longer there. */
  private blameNobody(): void {
    if (this.verdict) this.verdict = { ...this.verdict, who: -1 };
  }

  private undo(): void {
    const before = this.history.takeBack();
    if (!before) return;
    this.pencil.cancel();
    this.reading = null;
    this.kept.plans[this.kept.job] = before;
    this.blameNobody();
    sounds.orderGone();
    this.planChanged();
  }

  /** A clean start for this job. Only Undo remembers. */
  private clearPlan(): void {
    this.pencil.cancel();
    if (this.plan.some((order) => order.stops.length)) this.history.remember(this.plan);
    this.kept.plans[this.kept.job] = emptyPlan();
    sounds.orderGone();
    this.startJob(this.kept.job);
  }

  /** Back to the plan before the shift is over, with every order still there. */
  private stop(): void {
    if (this.mode !== 'watch' || this.isPaused) return;
    sounds.press();
    this.buttons.rest(STOP_REST);
    this.openPlan();
  }

  private planChanged(): void {
    this.shift = startShift(this.kept.job, this.plan);
    save(this.kept);
  }

  private readFile(who: number): void {
    if (this.mode !== 'plan') return;
    sounds.press();
    this.reading = this.reading === who ? null : who;
    this.chosen = who;
  }

  private listen(): void {
    const { panel } = this;
    this.buttons.add(panel.go, () => this.go());
    this.buttons.add(panel.undo, () => this.undo());
    this.buttons.add(panel.clear, () => this.clearPlan());
    panel.stop.addEventListener('click', () => this.stop());
    // The signal is about timing, so it answers the touch, not the release.
    panel.signal.addEventListener('pointerdown', () => this.signal());
    panel.signal.addEventListener('keydown', (event) => event.key === 'Enter' && this.signal());
    panel.fast.addEventListener('click', () => {
      this.isFast = !this.isFast;
      panel.fast.classList.toggle('on', this.isFast);
      sounds.press();
    });
    panel.pause.addEventListener('click', () => this.pause());
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (this.isPaused) this.resume();
      else this.pause();
    });
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      save(this.kept);
      this.pencil.cancel();
      this.pause();
      suspend();
    });
  }

  private get margins() {
    const header = find('header').getBoundingClientRect();
    const footer = find('#cards').getBoundingClientRect();
    const box = find('#app').getBoundingClientRect();
    return { top: header.top - box.top + 62, bottom: box.bottom - footer.top + 8 };
  }

  resize(): void {
    this.world.stage.resize(this.margins);
  }

  // ---- planning ----

  private openPlan(): void {
    this.mode = 'plan';
    this.shift = startShift(this.kept.job, this.plan);
    this.world.reset(this.shift);
    this.shout.hidden = true;
    this.hint.restart();
  }

  startJob(job: number): void {
    if (job !== this.kept.job) this.history.forget();
    this.kept.job = job;
    this.verdict = null;
    this.marks = null;
    this.lostShift = null;
    this.isPaused = false;
    this.reading = null;
    this.chosen = null;
    this.buttons.rest(0);
    this.sheet.close();
    save(this.kept);
    this.openPlan();
  }

  go(): void {
    if (this.mode !== 'plan' || this.isPaused) return;
    unlock();
    this.pencil.cancel();
    this.kept.tries[this.kept.job]++;
    save(this.kept);
    this.shift = startShift(this.kept.job, this.plan);
    this.world.reset(this.shift);
    this.mode = 'watch';
    this.late = 0;
    this.verdict = null;
    this.marks = null;
    this.lostShift = null;
    this.reading = null;
    this.hint.hide();
    sounds.go();
  }

  // ---- watching ----

  signal(): void {
    if (this.mode !== 'watch' || this.isPaused || !giveSignal(this.shift)) return;
    unlock();
    sounds.go();
    for (const event of this.shift.happenings) this.world.show(event, this.shift);
    this.shift.happenings.length = 0;
  }

  /** One step of the rules, with its pictures and sounds. */
  advance(): void {
    this.shift.happenings.length = 0;
    step(this.shift);
    for (const event of this.shift.happenings) {
      this.world.show(event, this.shift);
      this.hear(event);
    }
    if (this.shift.outcome !== 'working') this.finish();
  }

  private hear(event: Happening): void {
    if (event.what === 'shot' || event.what === 'throw') sounds.shoot(event.who);
    else if (event.what === 'blast') sounds.blast();
    else if (event.what === 'blocked') sounds.blocked();
    else if (event.what === 'crumbled') sounds.crumble();
    else if (event.what === 'hat') sounds.hat();
    else if (event.what === 'fell') sounds.fell();
    else if (event.what === 'left') sounds.gotOut();
    else if (event.what === 'warning') sounds.rattle();
    else if (event.what === 'door') sounds.open();
    else if (event.what === 'stampAim') sounds.stampAim();
    else if (event.what === 'stamp') sounds.stamp();
  }

  private finish(): void {
    const { shift } = this;
    this.mode = 'ending';
    this.late = 0;
    this.shout.hidden = false;
    this.shout.classList.toggle('good', shift.outcome === 'covered');
    if (shift.outcome === 'covered') {
      this.endingLeft = COVERED_PAUSE;
      this.shout.textContent = 'Shift covered';
      this.marks = null;
      this.lostShift = null;
      const job = this.kept.job;
      const result: Result = everybodyHome(shift) ? 2 : 1;
      this.kept.results[job] = Math.max(this.kept.results[job], result) as Result;
      sounds.covered();
    } else {
      this.endingLeft = LOST_PAUSE;
      const isManager = shift.facts.escapes.some(
        ({ crowd }) => shift.job.crowds[crowd].kind === 'manager',
      );
      this.shout.textContent = LOST_SHOUTS[isManager ? 1 : 0];
      this.lostShift = shift;
      this.marks = {
        falls: shift.facts.falls.map(({ who, at }) => ({ who, at })),
        exits: [...new Set(shift.facts.escapes.map(({ crowd }) => shift.job.crowds[crowd].exit))],
      };
      sounds.lost();
    }
    save(this.kept);
  }

  private afterEnding(): void {
    if (this.shift.outcome === 'lost') {
      // Takes a moment to work out, so it happens now that nothing moves.
      this.verdict = explain(this.shift);
      this.chosen = null;
      this.buttons.rest(BUTTONS_REST);
      this.openPlan();
      return;
    }
    this.shout.hidden = true;
    const job = this.kept.job;
    const tries = this.kept.tries[job];
    const { facts, gone, workers } = this.shift;
    const fallen = facts.falls.map((fall) => fall.who);
    const isSpotless = gone === 0 && workers.every((worker) => worker.hats === HATS);
    this.isPaused = true;
    this.sheet.result(
      job,
      everybodyHome(this.shift) ? 2 : 1,
      { tries, gone, memo: memo(job, fallen, isSpotless) },
      {
        next: () => {
          sounds.press();
          this.startJob((job + 1) % JOBS.length);
        },
        again: () => {
          sounds.press();
          this.startJob(job);
        },
      },
    );
  }

  // ---- pause ----

  pause(): void {
    if (this.isPaused) return;
    this.isPaused = true;
    this.pencil.cancel();
    this.hint.hide();
    this.sheet.pause(this.kept, whereSaved(), {
      back: () => this.resume(),
      start: (job) => this.startJob(job),
      clear: () => this.clearPlan(),
      volume: (volume) => {
        this.kept.volume = volume;
        setVolume(volume);
        sounds.press();
        save(this.kept);
      },
    });
  }

  resume(): void {
    // The result sheet has its own buttons; Escape must not skip it.
    if (this.mode === 'ending' && this.shift.outcome === 'covered' && this.endingLeft <= 0) return;
    this.isPaused = false;
    this.sheet.close();
    unlock();
  }

  // ---- every frame ----

  frame(now: number): void {
    const real = Math.min(0.1, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.watchSpeed(real);
    if (!this.isPaused) this.buttons.pass(real);
    this.refusalLeft = Math.max(0, this.refusalLeft - real);
    const speed = this.isFast ? FAST : 1;
    let passed = 0;
    if (!this.isPaused) passed = this.move(real, speed);
    if (!this.isPaused) music(this.heat(), this.mode === 'plan');
    this.world.draw({
      shift: this.shift,
      plan: this.plan,
      share: this.mode === 'watch' ? this.late / DT : 1,
      passed,
      real: this.isPaused ? 0 : real,
      isPlanning: this.mode === 'plan',
      draft: this.pencil.draft,
      pulsing: this.mode === 'plan' ? this.pulsing : null,
      busy: this.busy,
      marks: this.mode === 'plan' ? this.marks : null,
    });
    this.write(real);
  }

  /** Moves the shift on and returns how much game time went by. */
  private move(real: number, speed: number): number {
    if (this.mode === 'watch') {
      this.late += real * speed;
      for (let i = 0; i < MOST_STEPS && this.late >= DT && this.mode === 'watch'; i++) {
        this.late -= DT;
        this.advance();
      }
      this.late = Math.min(this.late, DT);
      return real * speed;
    }
    if (this.mode === 'ending') {
      this.endingLeft -= real;
      if (this.endingLeft <= 0) this.afterEnding();
      // The last picture slows to a stop instead of freezing.
      return real * 0.35;
    }
    return 0;
  }

  private heat(): number {
    if (this.mode === 'plan') return 0.1;
    const { enemies, gone, job } = this.shift;
    return Math.min(1, enemies.length / 14 + (gone / job.mayLeave) * 0.4);
  }

  /** A phone that stays under 40 pictures a second gets a simpler picture. */
  private watchSpeed(real: number): void {
    this.slowFrames = real > 0.025 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2);
    if (this.slowFrames < 90) return;
    this.slowFrames = 0;
    this.world.softer(this.margins);
  }

  private get blamed(): Mark | null {
    const { verdict } = this;
    return verdict && verdict.who >= 0 ? markOf(verdict) : null;
  }

  /** The elf that stands out on the plan. A tap on the floor is for this one. */
  private get busy(): number | null {
    return this.reading ?? this.chosen ?? this.blamed?.who ?? null;
  }

  /** The elf whose ring beats. If a checkpoint is to blame, that one is marked instead. */
  private get pulsing(): number | null {
    if (this.reading !== null) return this.reading;
    return this.blamed?.stop === -1 ? this.blamed.who : null;
  }

  private write(real: number): void {
    const { job, tries } = this.kept;
    if (this.mode !== 'plan') {
      this.readOuts.watching(job, this.shift, this.mode === 'watch');
      return;
    }
    const lost = this.lostShift && this.marks && { shift: this.lostShift, marks: this.marks };
    this.readOuts.planning(
      {
        job,
        plan: this.plan,
        tries: tries[job],
        verdict: this.verdict,
        blamed: this.blamed,
        reading: this.reading,
        busy: this.busy,
        draft: this.pencil.draft,
        canUndo: !this.history.isEmpty,
        isRefused: this.refusalLeft > 0,
        lost,
        isPaused: this.isPaused,
        isResting: this.buttons.isResting,
      },
      real,
    );
  }
}
