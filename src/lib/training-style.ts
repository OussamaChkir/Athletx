/**
 * Two ways to run a workout:
 *  - "straight":  finish every set of one exercise, then move on.
 *  - "alternate": pair exercises for different muscles and switch between them (supersets).
 * Pure functions so the order logic can be tested on its own.
 */
import type { ExerciseRole, TrainingStyle, WorkoutExercise, WorkoutFocus } from "./types";

type Lookup = (exerciseId: string) => { primary_muscles?: string[] } | undefined;

const PUSH = ["Chest", "Front Delts", "Side Delts", "Triceps"];
const PULL = ["Lats", "Upper Back", "Rear Delts", "Biceps", "Brachialis", "Forearms", "Traps"];

/** Muscles that would tire each other out. Upper body is grouped by push/pull, legs stay specific. */
function families(muscles: string[]): Set<string> {
  return new Set(
    muscles.map((m) => {
      if (PUSH.includes(m)) return "push";
      if (PULL.includes(m)) return "pull";
      if (["Abs", "Core", "Obliques", "Hip Flexors"].includes(m)) return "core";
      if (["Hamstrings", "Glutes", "Lower Back"].includes(m)) return "posterior";
      return m;
    }),
  );
}

/** The heavy lift is never paired. Hand-built workouts have no roles, so their first exercise counts as it. */
const roleOf = (e: WorkoutExercise, index: number): ExerciseRole => e.role ?? (index === 0 ? "main" : "accessory");

/**
 * Tag (and bring together) pairs for the chosen style. The input is not modified.
 * With heavy strength work only the small exercises are paired.
 */
export function applyTrainingStyle(
  exercises: WorkoutExercise[],
  style: TrainingStyle,
  focus: WorkoutFocus,
  lookup: Lookup,
): WorkoutExercise[] {
  const list = exercises.map((e, i) => ({ ...e, superset: undefined as string | undefined, role: roleOf(e, i) }));
  if (style !== "alternate") return list;

  const pairable = (role: ExerciseRole) => role !== "main" && !(focus === "strength" && role === "secondary");
  const muscles = (e: WorkoutExercise) => families(lookup(e.exerciseId)?.primary_muscles ?? [e.mainMuscle]);

  for (let i = 0; i < list.length - 1; i++) {
    const first = list[i];
    if (first.superset || !pairable(first.role!)) continue;
    const taken = muscles(first);
    const j = list.findIndex(
      (other, k) => k > i && !other.superset && pairable(other.role!) && [...muscles(other)].every((m) => !taken.has(m)),
    );
    if (j < 0) continue;
    const [partner] = list.splice(j, 1);
    list.splice(i + 1, 0, partner);
    first.superset = partner.superset = first.instanceId;
    i++;
  }
  return list;
}

/** Shorter rest between paired exercises: the first muscle also rests while the second one works. */
export const pairedRest = (restSeconds: number) => Math.min(restSeconds, Math.max(30, Math.round(restSeconds / 30) * 15));

const setsLeft = (e: WorkoutExercise) => e.sets - e.loggedSets.length;

/**
 * Where to go after a set was logged on `list[index]`.
 * Returns null when the workout is finished.
 */
export function nextAfterSet(list: WorkoutExercise[], index: number): { index: number; set: number; rest: number } | null {
  const current = list[index];
  const group = list
    .map((e, i) => ({ e, i }))
    .filter(({ e, i }) => i === index || (!!current.superset && e.superset === current.superset));
  // Within a pair, whoever has done fewer sets goes next (the first one wins a tie).
  const open = group.filter(({ e }) => setsLeft(e) > 0).sort((a, b) => a.e.loggedSets.length - b.e.loggedSets.length || a.i - b.i);

  if (open.length) {
    const rest = open.length > 1 ? pairedRest(current.restSeconds) : current.restSeconds;
    return { index: open[0].i, set: open[0].e.loggedSets.length + 1, rest };
  }
  const next = Math.max(...group.map((g) => g.i)) + 1;
  if (next >= list.length) return null;
  return { index: next, set: list[next].loggedSets.length + 1, rest: current.restSeconds };
}

/** Rough session length in minutes: ~45 s of work per set plus the rest. */
export function estimateMinutes(exercises: { sets: number; restSeconds: number; superset?: string }[]): number {
  return Math.round(
    exercises.reduce((n, e) => n + e.sets * (0.75 + (e.superset ? pairedRest(e.restSeconds) : e.restSeconds) / 60), 0),
  );
}
