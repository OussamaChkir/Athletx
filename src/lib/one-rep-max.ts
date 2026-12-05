/**
 * One-rep max (1RM) maths and load suggestions. Pure functions, all weights in kilograms unless stated.
 */

/** Rep-max estimates get unreliable on long sets, so only sets this short feed a load suggestion. */
export const MAX_REPS_FOR_ESTIMATE = 12;
/** Working sets stop this many reps before failure. */
export const REPS_IN_RESERVE = 2;
/** How many recent workouts of an exercise the current 1RM is read from. */
const RECENT_SESSIONS = 3;

type LoggedSet = { reps: number; weight?: number };
type Session = { exercises?: { exerciseId: string; sets: LoggedSet[] }[] };

/** Epley estimate of a one-rep max. A single is its own max. */
export const estimateOneRepMax = (weight: number, reps: number) => (reps <= 1 ? weight : weight * (1 + reps / 30));

/** Inverse of Epley: the load that is a `reps`-rep max for this 1RM. */
export const weightForReps = (oneRepMax: number, reps: number) => (reps <= 1 ? oneRepMax : oneRepMax / (1 + reps / 30));

/** Sets of this exercise from the latest workouts, newest first (`history` is newest first). */
function recentSets(history: Session[], exerciseId: string): LoggedSet[][] {
  const sessions: LoggedSet[][] = [];
  for (const entry of history) {
    const sets = entry.exercises?.find((e) => e.exerciseId === exerciseId)?.sets.filter((s) => s.weight && s.weight > 0 && s.reps > 0);
    if (sets?.length) sessions.push(sets);
    if (sessions.length === RECENT_SESSIONS) break;
  }
  return sessions;
}

/** Current estimated 1RM, or null when there is no usable set yet. */
export function recentOneRepMax(history: Session[], exerciseId: string): number | null {
  let best = 0;
  for (const sets of recentSets(history, exerciseId)) {
    for (const set of sets) {
      if (set.reps <= MAX_REPS_FOR_ESTIMATE) best = Math.max(best, estimateOneRepMax(set.weight!, set.reps));
    }
  }
  return best > 0 ? best : null;
}

/** Bands, bodyweight and assisted machines have no meaningful "weight on the bar". */
export function isLoadable(exercise: { title: string; equipment: string[] }): boolean {
  if (/assisted|inverted row|glute ham raise/i.test(exercise.title)) return false;
  return !exercise.equipment.some((e) => /bodyweight|band|medicine ball|pull-up bar|dip bar|ab wheel|sliding|plyo/i.test(e));
}

/** Round down to what can actually be loaded: finer steps for light weights. */
export function roundToPlates(value: number, unit: "kg" | "lb"): number {
  const step = unit === "kg" ? (value < 10 ? 1 : 2.5) : value < 20 ? 2.5 : 5;
  return Math.max(step, Math.floor(value / step + 1e-6) * step);
}

export type LoadSuggestion = {
  /** Suggested working weight, in the user's unit. */
  weight: number;
  /** "increase": earned more weight. "repeat": stay. "estimate": derived from the 1RM. */
  reason: "increase" | "repeat" | "estimate";
};

/**
 * What to lift today.
 *  - Trained at this rep target last time: repeat that weight, and add one step after the "2-for-2"
 *    rule is met (2+ extra reps on the last set, two workouts in a row at that weight).
 *  - Otherwise: translate the estimated 1RM to the target reps, keeping reps in reserve.
 */
export function suggestLoad(
  history: Session[],
  exerciseId: string,
  targetReps: number,
  unit: "kg" | "lb",
): LoadSuggestion | null {
  const sessions = recentSets(history, exerciseId);
  if (!sessions.length) return null;
  const inUnit = (kg: number) => (unit === "kg" ? kg : kg * 2.2046226218);
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const top = (sets: LoggedSet[]) => Math.max(...sets.map((s) => s.weight!));
  const lastSetAtTop = (sets: LoggedSet[]) => [...sets].reverse().find((s) => s.weight === top(sets))!;

  const [last, previous] = sessions;
  const lastTop = top(last);
  const lastReps = lastSetAtTop(last).reps;
  if (Math.abs(lastReps - targetReps) <= 2) {
    const earned =
      !!previous &&
      Math.abs(top(previous) - lastTop) < 0.01 &&
      lastReps >= targetReps + 2 &&
      lastSetAtTop(previous).reps >= targetReps + 2;
    const current = round1(inUnit(lastTop));
    if (!earned) return { weight: current, reason: "repeat" };
    const step = unit === "kg" ? (current < 10 ? 1 : 2.5) : current < 20 ? 2.5 : 5;
    return { weight: round1(current + step), reason: "increase" };
  }

  const oneRepMax = recentOneRepMax(history, exerciseId);
  if (oneRepMax == null) return null;
  return { weight: roundToPlates(inUnit(weightForReps(oneRepMax, targetReps + REPS_IN_RESERVE)), unit), reason: "estimate" };
}

/** Ramp-up sets before the first heavy lift. */
export function warmupSets(workingWeight: number, unit: "kg" | "lb"): { weight: number; reps: number }[] {
  return [
    { pct: 0.5, reps: 8 },
    { pct: 0.7, reps: 4 },
    { pct: 0.85, reps: 2 },
  ].map(({ pct, reps }) => ({ weight: roundToPlates(workingWeight * pct, unit), reps }));
}
