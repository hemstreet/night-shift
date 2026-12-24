// What is worth keeping between visits: finished jobs, the plan for each job, and the volume.
import { openStore } from './store.ts';
import { JOBS } from './rules/jobs.ts';
import { emptyPlan, readPlan, type Plan } from './rules/plan.ts';

/** 0 not done, 1 covered, 2 covered with everybody home. */
export type Result = 0 | 1 | 2;

export type Kept = {
  version: 1;
  job: number;
  results: Result[];
  plans: Plan[];
  tries: number[];
  volume: number;
};

/** Never change this name: the plans of everybody who has played are stored under it. */
const store = openStore<Kept>('sth.squad');

export const fresh = (): Kept => ({
  version: 1,
  job: 0,
  results: JOBS.map(() => 0),
  plans: JOBS.map(emptyPlan),
  tries: JOBS.map(() => 0),
  volume: 0.8,
});

const isBetween = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' && value >= low && value <= high;

/** Whatever was stored, made safe. */
export function read(raw: unknown): Kept {
  const kept = fresh();
  const old = raw as Partial<Kept> | null;
  if (!old || typeof old !== 'object' || old.version !== 1) return kept;
  if (isBetween(old.job, 0, JOBS.length - 1)) kept.job = Math.floor(old.job);
  if (isBetween(old.volume, 0, 1)) kept.volume = old.volume;
  JOBS.forEach((_, i) => {
    const result = old.results?.[i];
    if (result === 1 || result === 2) kept.results[i] = result;
    const tries = old.tries?.[i];
    if (isBetween(tries, 0, 1e6)) kept.tries[i] = Math.floor(tries);
    kept.plans[i] = readPlan(old.plans?.[i]);
  });
  return kept;
}

export const load = (): Kept => read(store.get());

/**
 * Inside an artifact the account's copy takes a moment to arrive. Saving before that would put this
 * device's empty record on top of it, so wait up to ten seconds.
 */
const opened = performance.now();
let retry = 0;

export function save(kept: Kept): void {
  const isInArtifact = 'claude' in globalThis && store.where() !== 'account';
  if (isInArtifact && performance.now() - opened < 10_000) {
    clearTimeout(retry);
    retry = window.setTimeout(() => save(kept), 500);
    return;
  }
  store.set(kept);
  store.flush();
}

export const onNewer = (use: (kept: Kept) => void): void => {
  store.onNewer = (raw) => use(read(raw));
};

export const whereSaved = (): string =>
  ({
    account: 'Saved to your account.',
    browser: 'Saved in this browser.',
    nowhere: 'This page cannot save. Keep it open.',
  })[store.where()];
