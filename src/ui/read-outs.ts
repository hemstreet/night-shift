// Every word and label over the room, for the plan and for a running shift. It decides nothing.
import { JOBS } from '../rules/jobs.ts';
import { arrivalAt, standsOf, type Order, type Plan } from '../rules/plan.ts';
import { DOORS, EXITS, STARTS } from '../rules/room.ts';
import { TICKS, someoneWaits, type Shift } from '../rules/shift.ts';
import { STAFF } from '../rules/staff.ts';
import type { Verdict } from '../rules/verdict.ts';
import { ELF_COLORS } from '../view/models.ts';
import type { Stage } from '../view/stage.ts';
import type { Marks } from '../view/world.ts';
import { BADGE, type Badges } from './badges.ts';
import { Hint } from './hint.ts';
import type { Panel } from './panel.ts';
import type { Draft } from './pencil.ts';
import type { Tags } from './tags.ts';
import { FULL, MOVE_ME, clock, doorLabel, howToRemove, mayLeave, type Mark } from './words.ts';

export type Planning = {
  job: number;
  plan: Plan;
  tries: number;
  verdict: Verdict | null;
  /** The elf and the checkpoint the last failure points at, until that elf has new orders. -1: the elf itself. */
  blamed: Mark | null;
  /** The elf the player is busy with. */
  busy: number | null;
  /** The personnel file being read, if any. */
  reading: number | null;
  draft: Draft | null;
  canUndo: boolean;
  /** A fifth checkpoint was just asked for. */
  isRefused: boolean;
  lost: { shift: Shift; marks: Marks } | null;
  isPaused: boolean;
  /** The buttons do not answer yet: the last shift ended only a moment ago. */
  isResting: boolean;
};

/** How long the walk takes: from the start, or after the GO that sends the elf on. */
export function timeWords(order: Order, who: number, stop: number): string {
  const { seconds, isAfterGo } = arrivalAt(order, who, stop);
  return `${isAfterGo ? 'GO +' : ''}${seconds.toFixed(1)} s`;
}

export class ReadOuts {
  private panel: Panel;
  private tags: Tags;
  private badges: Badges;
  private hint: Hint;
  private stage: Stage;

  constructor(panel: Panel, tags: Tags, badges: Badges, hint: Hint, stage: Stage) {
    this.panel = panel;
    this.tags = tags;
    this.badges = badges;
    this.hint = hint;
    this.stage = stage;
  }

  // ---- the plan ----

  planning(now: Planning, passed: number): void {
    const { draft, plan, blamed, isResting } = now;
    this.tags.begin();
    this.badges.begin();
    this.sayPlanning(now);
    const hasOrders = plan.map((order) => order.stops.length > 0);
    this.panel.showPlanning(hasOrders, now.busy, blamed, isResting);
    this.panel.showTidying(now.job, now.canUndo, hasOrders.includes(true), isResting);
    plan.forEach((saved, who) => {
      const isMine = draft?.who === who;
      this.numberStops(isMine ? draft.order : saved, who, !!draft && !isMine);
    });
    this.nameDoors(now.job);
    if (blamed && !draft) this.markBlamed(plan, blamed);
    if (!draft) this.timePlan(now);
    if (draft) this.timeDraft(draft);
    if (now.lost && !draft) this.markLoss(now.lost.shift, now.lost.marks);
    this.tags.end();
    this.badges.end();
    if (draft || now.isPaused) this.hint.hide();
    else this.hint.update(now, this.stage, passed);
  }

  private sayPlanning(now: Planning): void {
    const { job, tries, verdict, reading, draft } = now;
    const { panel } = this;
    const count =
      tries && verdict ? `Job ${job + 1}, try ${tries + 1}` : `Job ${job + 1} of ${JOBS.length}`;
    const title = `${count}. ${mayLeave(JOBS[job])}`;
    const elf = STAFF[draft?.who ?? reading ?? 0];
    if (now.isRefused) panel.say(title, FULL);
    else if (draft?.isMoving) panel.say(`${elf.name}: ${elf.skill}`, howToRemove(elf.name));
    else if (draft) panel.say(`${elf.name}: ${elf.skill}`, verdict?.sentence ?? JOBS[job].brief);
    else if (reading !== null) panel.say(`${elf.name}: ${elf.skill}`, elf.file);
    else if (Hint.words(now)) panel.say(title, Hint.words(now));
    else if (verdict) panel.say(title, verdict.sentence, true);
    else panel.say(title, JOBS[job].brief);
  }

  /** One checkpoint needs no number. */
  private numberStops(order: Order, who: number, isDim: boolean): void {
    if (order.stops.length < 2) return;
    order.stops.forEach((stop, i) => {
      const spot = this.stage.toScreen(stop);
      const style = `${stop.waits ? 'waits' : ''}${isDim ? ' dim' : ''}`;
      this.badges.add(i + 1, style, spot, ELF_COLORS[who]);
      this.tags.avoid(spot, BADGE);
    });
  }

  private nameDoors(job: number): void {
    for (const crowd of JOBS[job].crowds) {
      const { x, d, facingX, facingD } = DOORS[crowd.door];
      const front = { x: x + facingX * 0.2, d: d + facingD * 0.2 };
      this.tags.add(doorLabel(crowd), 'door', this.stage.toScreen(front, 0.7));
    }
  }

  /** The elf the player is busy with comes first: if there is no room for every time, its own are there. */
  private timePlan({ plan, busy, blamed }: Planning): void {
    const others = plan.map((_, who) => who).filter((who) => who !== busy);
    for (const who of busy === null ? others : [busy, ...others]) {
      for (const stop of standsOf(plan[who])) {
        const isBlamed = blamed?.who === who && blamed.stop === stop;
        if (!isBlamed) this.timeStop(plan[who], who, stop, who === busy);
      }
    }
  }

  /** The flag is spelled out only for the elf in use: more words push the other times off their places. */
  private timeStop(order: Order, who: number, stop: number, isInUse: boolean): void {
    const at = order.stops[stop];
    const style = at.waits ? 'walk flagged' : 'walk';
    const spot = this.stage.toScreen(at, 3.2);
    const time = timeWords(order, who, stop);
    this.tags.add(at.waits && isInUse ? `${time}\nWaits` : time, style, spot, ELF_COLORS[who]);
  }

  /** The checkpoint under the finger comes first, then the other places where this elf will stand. */
  private timeDraft({ who, order, stop, spot }: Draft): void {
    if (stop < 0) this.tags.add('Remove', 'mark', this.stage.toScreen(spot, 3.2));
    else this.timeStop(order, who, stop, true);
    for (const other of standsOf(order)) {
      if (other !== stop) this.timeStop(order, who, other, true);
    }
  }

  private markBlamed(plan: Plan, { who, stop, words }: Mark): void {
    const order = plan[who];
    const at = order.stops[stop];
    // Next to "Wait longer" a time would look like how much longer.
    const isPlace = !!at && words === MOVE_ME;
    const text = isPlace ? `${words}\n${timeWords(order, who, stop)}` : words;
    this.tags.add(text, 'mark', this.stage.toScreen(at ?? STARTS[who], 3.2));
  }

  private markLoss({ facts, job }: Shift, marks: Marks): void {
    const { stage, tags } = this;
    for (const { who, at, tick } of facts.falls) {
      const text = `${STAFF[who].name} fell\n${clock(tick / TICKS)}`;
      tags.add(text, 'mark', stage.toScreen({ x: at.x, d: at.d - 0.9 }, 0));
    }
    for (const exit of marks.exits) {
      const count = facts.escapes.filter(({ crowd }) => job.crowds[crowd].exit === exit).length;
      const isManager = facts.escapes.some(({ crowd }) => job.crowds[crowd].kind === 'manager');
      const share = Math.max(1, Math.floor((1 - facts.managerHurt / job.managerHealth) * 100));
      const text = isManager ? `He got out\nat ${share}%` : `${count} got out`;
      tags.add(text, 'mark', stage.toScreen(EXITS[exit], isManager ? 0 : 1));
    }
  }

  // ---- a running shift ----

  watching(jobNumber: number, shift: Shift, isRunning: boolean): void {
    const { panel, tags, stage } = this;
    const { job, workers } = shift;
    tags.begin();
    this.badges.begin();
    this.badges.end();
    const left = shift.arrivals.length + shift.enemies.length;
    const title = `Job ${jobNumber + 1}. ${clock(shift.tick / TICKS)}. ${left} to go`;
    panel.say(title, `Got out: ${shift.gone}. Allowed: ${job.mayLeave}`, shift.gone > 0);
    panel.showWatching(shift, isRunning && someoneWaits(shift));
    for (const worker of workers) {
      const spot = stage.toScreen(worker.at, 3.3);
      if (worker.doing === 'down') tags.add('Down', 'trouble', stage.toScreen(worker.at, 1));
      else if (worker.safe > 0) tags.add('Hit!', 'trouble', spot);
      else if (worker.doing === 'waiting') tags.add('Waiting', 'wait', spot);
    }
    for (const enemy of shift.enemies) {
      if (enemy.kind !== 'manager') continue;
      const share = Math.ceil((enemy.health / job.managerHealth) * 100);
      const text = enemy.paperwork > 0 ? `Filling in a form\n${share}%` : `Manager ${share}%`;
      tags.add(text, 'door', stage.toScreen(enemy.at, 5));
    }
    tags.end();
  }
}
