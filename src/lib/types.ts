export type Difficulty = "Beginner" | "Intermediate" | "Advanced" | "Yoga";

export type WorkoutFocus = "strength" | "hypertrophy" | "endurance";

export type EquipmentId =
  | "none"
  | "dumbbell"
  | "barbell"
  | "kettlebell"
  | "band"
  | "plate"
  | "pull-up-bar"
  | "bench"
  | "cable"
  | "leg-machine"
  | "trx"
  | "filter";

export type MuscleId =
  | "Abdominals"
  | "Biceps"
  | "Calves"
  | "Chest"
  | "Forearms"
  | "Glutes"
  | "Hamstrings"
  | "Lats"
  | "Lower back"
  | "Obliques"
  | "Quads"
  | "Shoulders"
  | "Traps"
  | "Triceps";

export interface Exercise {
  _id: string;
  title: string;
  steps: string[];
  category: string;
  difficulty: Difficulty | string;
  targets: string[];
  primary_muscles?: string[];
  secondary_muscles?: string[];
  image: string;
  equipment: string[];
  mainMuscle?: string;
}

export interface WorkoutSet {
  reps: number;
  weight?: number;
  completed: boolean;
}

/** Place of an exercise in a session: the heavy lift, other compounds, isolation work, core. */
export type ExerciseRole = "main" | "secondary" | "accessory" | "core";

/** Straight sets, or alternating pairs (supersets). */
export type TrainingStyle = "straight" | "alternate";

export interface WorkoutExercise {
  instanceId: string;
  exerciseId: string;
  title: string;
  mainMuscle: string;
  equipment: string[];
  gif: string;
  steps: string[];
  difficulty: string;
  sets: number;
  reps: number;
  restSeconds: number;
  completed: boolean;
  loggedSets: WorkoutSet[];
  role?: ExerciseRole;
  /** Exercises sharing this value are alternated. */
  superset?: string;
}

export interface SavedWorkout {
  id: string;
  name: string;
  createdAt: string;
  completedAt?: string;
  focus: WorkoutFocus;
  equipment: EquipmentId[];
  muscles: MuscleId[];
  exercises: WorkoutExercise[];
  totalVolume?: number;
  durationSeconds?: number;
}

/** Sets logged for one exercise in a finished workout (weights are kilograms). */
export interface HistoryExercise {
  exerciseId: string;
  title: string;
  mainMuscle: string;
  sets: { reps: number; weight?: number }[];
}

export interface WorkoutHistoryEntry {
  id: string;
  workoutId: string;
  name: string;
  completedAt: string;
  exerciseCount: number;
  totalSets: number;
  totalVolume: number;
  durationSeconds: number;
  muscles: string[];
  /** Per-exercise sets. Missing on workouts saved before this was recorded. */
  exercises?: HistoryExercise[];
  /** Exercises where the best set beat every earlier workout. Missing on older workouts. */
  prCount?: number;
}

export interface GeneratorOptions {
  exerciseCount: number;
  focus: WorkoutFocus;
  difficulties: Difficulty[];
}
