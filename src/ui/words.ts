// Jokes and memos. Nothing here changes the rules.
import { STAFF } from '../rules/staff.ts';
import type { Crowd, Job } from '../rules/jobs.ts';
import type { Verdict } from '../rules/verdict.ts';

const MEMOS = [
  'has been marked absent. The hat will be reissued.',
  'was offered a voucher. It is for the canteen.',
  'may take the rest of the shift off, unpaid.',
  'is filed under "wear and tear".',
  'can expect an exit interview. Bring a pen.',
];

/** Everybody home. One for each job, in their order, and one that is only true if nobody was even touched. */
const HOME = [
  'All three may go home. The next shift starts in nine minutes.',
  'Nobody was hurt enough to get the afternoon off.',
  'The review is over. Everyone meets expectations, so nobody gets a raise.',
];
const SPOTLESS = 'Zero incidents. The poster will need a new number.';

export function memo(job: number, fallen: number[], isSpotless: boolean): string {
  if (isSpotless) return SPOTLESS;
  if (!fallen.length) return HOME[job];
  return fallen
    .map((who, i) => `${STAFF[who].name} ${MEMOS[(job * 2 + who + i) % MEMOS.length]}`)
    .join(' ');
}

export const LOST_SHOUTS = ['They got out', 'He walked out'];

export const clock = (seconds: number): string =>
  `0:${String(Math.max(0, Math.round(seconds))).padStart(2, '0')}`;

const NAMES = { gingerbread: 'gingerbread', soldier: 'toy soldiers', manager: 'The manager' };

/** What the plan says on each door. */
export function doorLabel(crowd: Crowd): string {
  const what = crowd.kind === 'manager' ? NAMES.manager : `${crowd.count} ${NAMES[crowd.kind]}`;
  return `${what}\nat ${clock(crowd.from)}`;
}

/** How many may get out before the shift is lost. The manager never may. */
export const mayLeave = (job: Job): string =>
  job.managerHealth
    ? `${job.mayLeave} may go, not him`
    : `${job.mayLeave === 1 ? 'Only' : 'Up to'} ${job.mayLeave} may leave`;

/** What the last failure points at: a checkpoint, or the elf itself (-1), and what to do about it. A card has less room. */
export type Mark = { who: number; stop: number; words: string; onCard: string };

export const MOVE_ME = 'Move me';

export function markOf({ who, stop, cause, waited }: Verdict): Mark {
  if (waited === undefined) return { who, stop, words: MOVE_ME, onCard: MOVE_ME };
  const isEarly = cause === 'left-early';
  return {
    who,
    stop: waited,
    words: isEarly ? 'Wait longer' : 'Leave sooner',
    onCard: isEarly ? 'Early' : 'Late',
  };
}

export const FULL = 'Four checkpoints each. A fifth needs a form.';

export const howToRemove = (name: string): string => `Drop it on ${name} to remove it.`;
