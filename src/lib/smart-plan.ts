/**
 * Smart Plan: builds a training week the way a coach would.
 *  - Each day is a list of movement slots written in training order: the most demanding lift first
 *    while you are fresh, then other compounds, then isolation work, core last.
 *  - Each slot has a ranked list of exercises, filtered by equipment, experience and injuries.
 *  - Sets, reps and rest depend on the goal and on the slot's role.
 *  - The session is trimmed to the time the user has.
 * Pure functions: no store, no UI.
 */
import { applyTrainingStyle, estimateMinutes } from "./training-style";
import type { Exercise, ExerciseRole, TrainingStyle, WorkoutExercise, WorkoutFocus } from "./types";

export type Level = 0 | 1 | 2; // beginner, intermediate, advanced

/** [exercise title in exercises.json, minimum level]. Best choice first. */
type Candidate = [string, Level];

const POOLS = {
  squat: [["Squat", 1], ["Hack Squat", 0], ["Leg Press", 0], ["Smith Machine Squat", 0], ["Front Squat", 2], ["Dumbbell Goblet Squat", 0], ["Bodyweight Squat", 0]],
  // Heavy hinge, used as a main lift.
  deadlift: [["Barbell Deadlift", 1], ["Barbell Romanian Deadlift", 1], ["Dumbbell Romanian Deadlift", 0], ["Smith Machine Romanian Deadlift", 0], ["Kettlebell Sumo Deadlift", 0], ["Cable Pull-Through", 0], ["Single Leg Bodyweight Deadlift", 0], ["Bodyweight Glute Bridge", 0]],
  // Lighter hinge after the main lift: a second deadlift from the floor would be too taxing.
  hinge: [["Barbell Romanian Deadlift", 1], ["Dumbbell Romanian Deadlift", 0], ["Dumbbell Stiff-Leg Deadlift", 0], ["Smith Machine Romanian Deadlift", 0], ["Cable Pull-Through", 0], ["Single Leg Bodyweight Deadlift", 0], ["Bodyweight Glute Bridge", 0]],
  hipThrust: [["Barbell Hip Thrust", 1], ["Hip Thrust Machine", 0], ["Dumbbell Hip Thrust", 0], ["Single-Leg Hip Thrust", 0], ["Single Leg Glute Bridge", 0], ["Bodyweight Glute Bridge", 0]],
  lunge: [["Dumbbell Bulgarian Split Squat", 1], ["Dumbbell Walking Lunge", 1], ["Dumbbell Reverse Lunge", 0], ["Single-Leg Press", 0], ["Dumbbell Step Up", 0], ["Lunge", 0], ["Bodyweight Bulgarian Split Squat", 0]],
  quadIso: [["Leg Extension", 0], ["Single Leg Extension", 0], ["Dumbbell Sumo Squat", 0], ["1.5 Rep Bodyweight Squats", 0]],
  hamCurl: [["Seated Leg Curl", 0], ["Lying Leg Curl", 0], ["Sliding Leg Curl", 1], ["Nordic Hamstring Curl", 2], ["Resistance Band Good Morning", 0], ["Single Leg Glute Bridge", 0]],
  calves: [["Standing Calf Raise", 0], ["Seated Calf Raise", 0], ["Leg Press Calf Raise", 0], ["Dumbbell Standing Calf Raise", 0], ["Single-Leg Calf Raise", 0]],
  press: [["Barbell Bench Press", 1], ["Dumbbell Bench Press", 1], ["Chest Press Machine", 0], ["Smith Machine Bench Press", 0], ["Dumbbell Floor Press", 0], ["Resistance Band Chest Press", 0], ["Push Ups", 0], ["Incline Push Up", 0]],
  incline: [["Incline Dumbbell Bench Press", 0], ["Incline Barbell Bench Press", 1], ["Incline Chest Press Machine", 0], ["Decline Push Up", 1], ["Push Ups", 0], ["Incline Push Up", 0]],
  chestIso: [["Peck Deck", 0], ["Cable Crossover", 0], ["Low-to-High Cable Fly", 0], ["Dumbbell Fly", 0], ["Incline Dumbbell Fly", 0], ["Push Ups", 0]],
  overhead: [["Standing Barbell Shoulder Press", 1], ["Dumbbell Shoulder Press", 0], ["Shoulder Press Machine", 0], ["Standing Dumbbell Shoulder Press", 0], ["Arnold Press", 1], ["Pike Push Up", 0]],
  row: [["Barbell Row", 1], ["Seated Cable Row", 0], ["Chest-Supported Dumbbell Row", 0], ["Seated Row Machine", 0], ["Dumbbell Bent-Over Row (Single Arm)", 0], ["Dumbbell Bent Over Rows", 0], ["Resistance Band Row", 0], ["Inverted Row", 0], ["Prone Y-T-W Raise", 0], ["Superman", 0]],
  verticalPull: [["Pull Up", 1], ["Wide-Grip Pulldown", 0], ["Close-Grip Pulldown", 0], ["Assisted Pull Up Machine", 0], ["Pull Up with a Supinated Grip", 1], ["Resistance Band Lat Pulldown", 0], ["Dumbbell Pullover", 0]],
  sideDelt: [["Dumbbell Lateral Raise", 0], ["Lateral Raise Machine", 0], ["Cable One-Arm Lateral Raise", 0], ["Resistance Band Lateral Raise", 0]],
  rearDelt: [["Face Pull", 0], ["Reverse Pec Deck", 0], ["Bent-Over Lateral Raise", 0], ["Band Pull Apart", 0]],
  traps: [["Dumbbell Shrugs", 0], ["Cable Shrug", 0], ["Smith Machine Shrug", 0], ["Barbell Shrug", 1], ["Incline Bench Y Raise", 0]],
  biceps: [["EZ Barbell Curl", 0], ["Alternating Dumbbell Curl", 0], ["Hammer Curl", 0], ["Incline Dumbbell Curl", 0], ["Straight Bar Low Pulley Cable Curl", 0], ["Preacher Curl Machine", 0], ["Resistance Band Curl", 0]],
  triceps: [["Triceps Pressdown", 0], ["Overhead Cable Triceps Extension", 0], ["Lying Dumbbell Triceps Extension", 0], ["Dumbbell Overhead Triceps Extension", 0], ["Resistance Band Triceps Pushdown", 0], ["Bench Dips", 0], ["Diamond Push Up", 1]],
  abs: [["Hanging Leg Raise", 1], ["Rope Ab Pulldown", 0], ["Crunch Machine", 0], ["Crunch", 0], ["Bent Knee Reverse Crunch", 0]],
  core: [["Pallof Press", 0], ["Dead Bug", 0], ["Bicycle Crunch", 0], ["Bird Dog", 0]],
} satisfies Record<string, Candidate[]>;

type Slot = keyof typeof POOLS;

/* ---------------- days ---------------- */

/** [slot, role, priority]. Written in training order; priority decides what a short session keeps. */
type DaySlot = [Slot, ExerciseRole, number];

export type DayKind = "fullA" | "fullB" | "fullC" | "upperA" | "upperB" | "lowerA" | "lowerB" | "push" | "pull" | "legs";

const DAYS: Record<DayKind, DaySlot[]> = {
  fullA: [["squat", "main", 1], ["press", "secondary", 2], ["row", "secondary", 3], ["hinge", "secondary", 4], ["sideDelt", "accessory", 5], ["biceps", "accessory", 6], ["triceps", "accessory", 7], ["abs", "core", 8]],
  fullB: [["deadlift", "main", 1], ["overhead", "secondary", 2], ["verticalPull", "secondary", 3], ["lunge", "secondary", 4], ["hamCurl", "accessory", 5], ["rearDelt", "accessory", 6], ["triceps", "accessory", 7], ["core", "core", 8]],
  fullC: [["squat", "main", 1], ["incline", "secondary", 2], ["row", "secondary", 3], ["hipThrust", "secondary", 4], ["quadIso", "accessory", 5], ["calves", "accessory", 6], ["biceps", "accessory", 7], ["abs", "core", 8]],
  upperA: [["press", "main", 1], ["row", "secondary", 2], ["overhead", "secondary", 3], ["verticalPull", "secondary", 4], ["sideDelt", "accessory", 7], ["triceps", "accessory", 5], ["biceps", "accessory", 6], ["abs", "core", 8]],
  upperB: [["verticalPull", "main", 1], ["incline", "secondary", 2], ["row", "secondary", 3], ["overhead", "secondary", 4], ["chestIso", "accessory", 7], ["rearDelt", "accessory", 8], ["biceps", "accessory", 5], ["triceps", "accessory", 6]],
  lowerA: [["squat", "main", 1], ["hinge", "secondary", 2], ["lunge", "secondary", 3], ["hamCurl", "accessory", 4], ["quadIso", "accessory", 7], ["calves", "accessory", 5], ["abs", "core", 6], ["core", "core", 8]],
  lowerB: [["deadlift", "main", 1], ["squat", "secondary", 2], ["hipThrust", "secondary", 3], ["lunge", "secondary", 7], ["quadIso", "accessory", 4], ["hamCurl", "accessory", 5], ["calves", "accessory", 6], ["core", "core", 8]],
  push: [["press", "main", 1], ["overhead", "secondary", 2], ["incline", "secondary", 3], ["sideDelt", "accessory", 4], ["chestIso", "accessory", 6], ["triceps", "accessory", 5], ["triceps", "accessory", 7], ["abs", "core", 8]],
  pull: [["row", "main", 1], ["verticalPull", "secondary", 2], ["row", "secondary", 5], ["rearDelt", "accessory", 4], ["traps", "accessory", 7], ["biceps", "accessory", 3], ["biceps", "accessory", 6], ["core", "core", 8]],
  legs: [["squat", "main", 1], ["hinge", "secondary", 2], ["lunge", "secondary", 3], ["hipThrust", "secondary", 8], ["quadIso", "accessory", 6], ["hamCurl", "accessory", 4], ["calves", "accessory", 5], ["abs", "core", 7]],
};

export type SmartDayLabel = "Full Body" | "Upper" | "Lower" | "Push" | "Pull" | "Legs";
export type SmartDay = { dayIndex: number; label: SmartDayLabel; kind: DayKind; variant: number };

const day = (label: SmartDayLabel, kind: DayKind, variant = 0) => ({ label, kind, variant });
const FULL = [day("Full Body", "fullA"), day("Full Body", "fullB", 1), day("Full Body", "fullC", 2)];

/** Every muscle about twice a week whenever the number of days allows it. */
const SPLITS: Record<number, Omit<SmartDay, "dayIndex">[]> = {
  1: [FULL[0]],
  2: [FULL[0], FULL[1]],
  3: FULL,
  4: [day("Upper", "upperA"), day("Lower", "lowerA"), day("Upper", "upperB", 1), day("Lower", "lowerB", 1)],
  5: [day("Push", "push"), day("Pull", "pull"), day("Legs", "legs"), day("Upper", "upperB", 1), day("Lower", "lowerB", 1)],
  6: [day("Push", "push"), day("Pull", "pull"), day("Legs", "legs"), day("Push", "push", 1), day("Pull", "pull", 1), day("Legs", "legs", 1)],
};

/** 0 = Sunday. */
const WEEKDAYS: Record<number, number[]> = {
  1: [3],
  2: [2, 5],
  3: [1, 3, 5],
  4: [1, 2, 4, 5],
  5: [1, 2, 3, 5, 6],
  6: [1, 2, 3, 4, 5, 6],
};

/** A week of training days. At most six: one full rest day is always kept. */
export function planWeek(frequency: number, bodyweightOnly: boolean): SmartDay[] {
  const f = Math.min(6, Math.max(1, Math.round(frequency)));
  // Without equipment there is little to pull with, so a push/pull split would leave days empty.
  const split = bodyweightOnly ? Array.from({ length: f }, (_, i) => FULL[i % FULL.length]) : SPLITS[f];
  return split.map((d, i) => ({ ...d, dayIndex: WEEKDAYS[f][i] }));
}

/* ---------------- equipment and injuries ---------------- */

const SMALL_GYM = ["Bodyweight", "Dumbbells", "Dumbbell", "Barbell", "Bench", "Incline Bench", "Weight Plates", "Squat Rack", "Pull-up Bar", "Kettlebell", "EZ Curl Bar"];
const HOME = ["Bodyweight", "Dumbbells", "Dumbbell", "Kettlebell", "Resistance Band", "Mini Resistance Band"];

/** Equipment names (as in exercises.json) available for the chosen places. null = a full gym has everything. */
export function equipmentFor(locations: string[]): Set<string> | null {
  if (locations.includes("large_gym")) return null;
  const available = new Set(["Bodyweight"]);
  if (locations.includes("small_gym")) SMALL_GYM.forEach((e) => available.add(e));
  if (locations.includes("home")) HOME.forEach((e) => available.add(e));
  return available;
}

/** Movements left out for each reported injury. A cautious filter, not medical advice. */
const AVOID: Record<string, string[]> = {
  shoulders: ["Standing Barbell Shoulder Press", "Dumbbell Shoulder Press", "Standing Dumbbell Shoulder Press", "Shoulder Press Machine", "Prone Y-T-W Raise", "Arnold Press", "Incline Barbell Bench Press", "Barbell Bench Press", "Pike Push Up", "Bench Dips", "Dumbbell Fly", "Incline Dumbbell Fly", "Pull Up", "Pull Up with a Supinated Grip", "Dumbbell Pullover", "Incline Bench Y Raise"],
  back: ["Barbell Romanian Deadlift", "Dumbbell Romanian Deadlift", "Standing Dumbbell Shoulder Press", "Prone Y-T-W Raise", "Squat", "Front Squat", "Barbell Deadlift", "Barbell Stiff-Leg Deadlift", "Dumbbell Stiff-Leg Deadlift", "Smith Machine Romanian Deadlift", "Smith Machine Squat", "Kettlebell Sumo Deadlift", "Barbell Row", "Dumbbell Bent Over Rows", "Standing Barbell Shoulder Press", "Superman", "Barbell Shrug", "Bent-Over Lateral Raise"],
  knees: ["Squat", "Front Squat", "Hack Squat", "Smith Machine Squat", "Dumbbell Bulgarian Split Squat", "Dumbbell Walking Lunge", "Dumbbell Reverse Lunge", "Lunge", "Bodyweight Bulgarian Split Squat", "Dumbbell Step Up", "Leg Extension", "Single Leg Extension", "1.5 Rep Bodyweight Squats", "Dumbbell Sumo Squat", "Nordic Hamstring Curl"],
  wrists: ["Incline Push Up", "Push Ups", "Decline Push Up", "Diamond Push Up", "Pike Push Up", "Bench Dips", "Front Squat", "EZ Barbell Curl", "Bird Dog"],
  elbows: ["Bench Dips", "Diamond Push Up", "Lying Dumbbell Triceps Extension", "Dumbbell Overhead Triceps Extension", "Overhead Cable Triceps Extension", "EZ Barbell Curl", "Preacher Curl Machine", "Nordic Hamstring Curl"],
  hips: ["Dumbbell Sumo Squat", "Kettlebell Sumo Deadlift", "Dumbbell Bulgarian Split Squat", "Bodyweight Bulgarian Split Squat", "Dumbbell Walking Lunge", "Lunge", "Barbell Deadlift", "Front Squat"],
};

/* ---------------- sets, reps, rest ---------------- */

type Rx = { sets: number; reps: number; restSeconds: number };
const rx = (sets: number, reps: number, restSeconds: number): Rx => ({ sets, reps, restSeconds });

const PRESCRIPTIONS: Record<WorkoutFocus, Record<ExerciseRole, Rx>> = {
  strength: { main: rx(4, 5, 180), secondary: rx(3, 6, 150), accessory: rx(3, 10, 90), core: rx(3, 12, 60) },
  hypertrophy: { main: rx(4, 8, 150), secondary: rx(3, 10, 120), accessory: rx(3, 12, 75), core: rx(3, 12, 60) },
  endurance: { main: rx(3, 12, 90), secondary: rx(3, 15, 60), accessory: rx(3, 15, 45), core: rx(3, 15, 45) },
};

/** Beginners do one set less and avoid very heavy low-rep sets. */
function prescribe(focus: WorkoutFocus, role: ExerciseRole, level: Level): Rx {
  const base = PRESCRIPTIONS[focus][role];
  if (level > 0) return { ...base };
  return {
    sets: role === "main" ? Math.min(3, base.sets) : Math.max(2, base.sets - 1),
    reps: focus === "strength" && role !== "accessory" && role !== "core" ? 6 : base.reps,
    restSeconds: base.restSeconds,
  };
}

/* ---------------- building a day ---------------- */

export type SmartProfile = {
  focus: WorkoutFocus;
  level: Level;
  locations: string[];
  injuries: string[];
  focusAreas: string[];
  duration: string | null;
};

const BUDGET: Record<string, { exercises: number; minutes: number }> = {
  quick: { exercises: 3, minutes: 20 },
  "20-40": { exercises: 5, minutes: 40 },
  "40-60": { exercises: 6, minutes: 60 },
  "60+": { exercises: 8, minutes: 80 },
};

/** Short sessions save time by alternating exercises. */
export const styleForDuration = (duration: string | null): TrainingStyle =>
  duration === "quick" || duration === "20-40" ? "alternate" : "straight";

const REGION: Partial<Record<Slot, "upper" | "lower">> = {
  quadIso: "lower", hamCurl: "lower", calves: "lower",
  chestIso: "upper", sideDelt: "upper", rearDelt: "upper", traps: "upper", biceps: "upper", triceps: "upper",
};

type Picked = { slot: Slot; role: ExerciseRole; priority: number; order: number; exercise: Exercise };

export type SmartExercise = Rx & { exercise: Exercise; role: ExerciseRole };

export function buildSmartDay(planDay: SmartDay, profile: SmartProfile, exercises: Exercise[]): SmartExercise[] {
  const byTitle = new Map(exercises.map((e) => [e.title, e]));
  const available = equipmentFor(profile.locations);
  const avoided = new Set(profile.injuries.flatMap((i) => AVOID[i] ?? []));
  const used = new Set<string>();

  const pick = ([slot, role, priority]: DaySlot, order: number): Picked | null => {
    const options = (POOLS[slot] as Candidate[]).flatMap(([title, minLevel]) => {
      const exercise = byTitle.get(title);
      if (!exercise || minLevel > profile.level || avoided.has(title) || used.has(title)) return [];
      if (available && !exercise.equipment.every((e) => available.has(e))) return [];
      return [exercise];
    });
    if (!options.length) return null;
    // Main lifts stay the best option so progress can be tracked. The rest rotates between A and B days,
    // but only among exercises with equipment: variety must not swap a loaded lift for an easier bodyweight one.
    const loaded = options.filter((e) => e.equipment.some((item) => item !== "Bodyweight"));
    const exercise = role === "main" || !loaded.length ? options[0] : loaded[planDay.variant % Math.min(loaded.length, 3)];
    used.add(exercise.title);
    return { slot, role, priority, order, exercise };
  };

  const template = DAYS[planDay.kind];
  const picked = template
    .map((slot, order) => ({ slot, order }))
    .sort((a, b) => a.slot[2] - b.slot[2])
    .map(({ slot, order }) => pick(slot, order))
    .filter((p): p is Picked => p !== null);

  const budget = BUDGET[profile.duration ?? ""] ?? BUDGET["40-60"];
  let kept = picked.slice(0, budget.exercises);
  // "Core" focus guarantees core work even in a short session.
  if (profile.focusAreas.includes("core") && !kept.some((p) => p.role === "core")) {
    const core = picked.find((p) => p.role === "core") ?? pick(["core", "core", 99], template.length);
    if (core) kept = [...kept.slice(0, budget.exercises - 1), core];
  }

  let session = kept
    .sort((a, b) => a.order - b.order)
    .map((p) => {
      const prescription = prescribe(profile.focus, p.role, profile.level);
      const region = REGION[p.slot];
      if (region && profile.focusAreas.includes(region)) prescription.sets += 1;
      return { ...p, ...prescription };
    });

  // Too long? First trim sets, then drop the least important exercise.
  const style = styleForDuration(profile.duration);
  const minutes = () => {
    const draft: WorkoutExercise[] = session.map((s, i) => ({
      instanceId: String(i), exerciseId: s.exercise._id, title: s.exercise.title, mainMuscle: s.exercise.targets[0],
      equipment: [], gif: "", steps: [], difficulty: "", completed: false, loggedSets: [],
      sets: s.sets, reps: s.reps, restSeconds: s.restSeconds, role: s.role,
    }));
    return estimateMinutes(applyTrainingStyle(draft, style, profile.focus, (id) => exercises.find((e) => e._id === id)));
  };
  while (minutes() > budget.minutes) {
    const trimmable = [...session].reverse().find((s) => s.sets > (s.role === "main" ? 3 : 2));
    if (trimmable) trimmable.sets -= 1;
    else if (session.length > 3) {
      const last = session.reduce((a, b) => (b.priority > a.priority && !(b.role === "core" && profile.focusAreas.includes("core")) ? b : a));
      session = session.filter((s) => s !== last);
    } else break;
  }

  return session.map(({ exercise, role, sets, reps, restSeconds }) => ({ exercise, role, sets, reps, restSeconds }));
}

export const SMART_PLAN_TITLES = [
  ...new Set([...Object.values(POOLS).flatMap((p) => (p as Candidate[]).map(([t]) => t)), ...Object.values(AVOID).flat()]),
];
