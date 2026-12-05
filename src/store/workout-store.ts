import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import i18n from "@/i18n";
import { DEFAULT_EQUIPMENT } from "@/lib/constants";
import { focusLabel, muscleLabel } from "@/lib/constants-i18n";
import { canCreatePlan } from "@/lib/entitlements";
import { createId } from "@/lib/id";
import { countPersonalRecords } from "@/lib/progress";
import { createWorkoutExercise, generateWorkout, getAllExercises, getExerciseById } from "@/lib/exercises";
import { buildSmartDay, equipmentFor, planWeek, styleForDuration, type Level, type SmartProfile } from "@/lib/smart-plan";
import { applyTrainingStyle, nextAfterSet } from "@/lib/training-style";
import type {
  Difficulty,
  EquipmentId,
  GeneratorOptions,
  HistoryExercise,
  MuscleId,
  SavedWorkout,
  TrainingStyle,
  WorkoutExercise,
  WorkoutFocus,
  WorkoutHistoryEntry,
} from "@/lib/types";
import type { OnboardingStateData } from "./onboarding-store";
import { usePremiumStore } from "./premium-store";

/** The plan generated from onboarding answers. */
export const SMART_PLAN_ID = "default";

/* ---- Weekly plan types ---- */
export interface DayPlan {
  dayIndex: number; // 0=Sun, 1=Mon, ..., 6=Sat
  label: string; // "Push", "Pull", "Legs", "Rest", "Upper", "Lower", etc.
  isRest: boolean;
  exercises: WorkoutExercise[];
}

export interface WeekPlan {
  id: string;
  name: string;
  weekNumber: number;
  totalWeeks: number;
  phaseName: string;
  days: DayPlan[];
}

/* ---- Smart Plan helpers ---- */
/** "Push Day" in the current language. Day labels are stored as raw English ids ("Push", "Full Body"...). */
const dayWorkoutName = (label: string) =>
  i18n.t("workout:dayName", { label: i18n.t(`plan:presets.${label}`, { defaultValue: label }) });

function mapLocationToEquipment(locations: string[]): EquipmentId[] {
  const equip: EquipmentId[] = ["none"];
  if (locations.includes("large_gym")) {
    equip.push("dumbbell", "barbell", "bench", "cable", "leg-machine", "pull-up-bar", "kettlebell");
  }
  if (locations.includes("small_gym")) {
    equip.push("dumbbell", "barbell", "bench", "pull-up-bar", "kettlebell");
  }
  if (locations.includes("home")) {
    equip.push("dumbbell", "band", "kettlebell");
  }
  // bodyweight → only "none" which is already there
  return [...new Set(equip)];
}

function mapGoalToFocus(goal: string | null): WorkoutFocus {
  switch (goal) {
    case "build_muscle": return "hypertrophy";
    case "get_stronger": return "strength";
    case "lose_weight": return "endurance";
    case "maintain": return "hypertrophy";
    default: return "hypertrophy";
  }
}

const LEVELS: Record<string, Level> = { beginner: 0, intermediate: 1, advanced: 2 };

type State = {
  equipment: EquipmentId[];
  muscles: MuscleId[];
  focus: WorkoutFocus;
  exerciseCount: number;
  difficulties: Difficulty[];
  currentWorkout: WorkoutExercise[];
  workoutName: string;
  savedWorkouts: SavedWorkout[];
  history: WorkoutHistoryEntry[];
  plans: WeekPlan[];
  activePlanId: string | null;
  liveIndex: number;
  livePhase: "exercise" | "rest" | "done";
  liveSet: number;
  restRemaining: number;
  /** Epoch ms when the rest ends. The countdown follows the clock, so it stays right while the app is suspended. */
  restEndsAt: number | null;
  sessionStartedAt: string | null;
  toggleEquipment(id: EquipmentId): void;
  toggleMuscle(id: MuscleId): void;
  setFocus(v: WorkoutFocus): void;
  setExerciseCount(v: number): void;
  setWorkoutName(v: string): void;
  generate(): WorkoutExercise[];
  generateFromOnboarding(profile: OnboardingStateData): void;
  addExercise(e: WorkoutExercise): void;
  removeExercise(id: string): void;
  reorderExercises(from: number, to: number): boolean;
  updateExercise(id: string, patch: Partial<WorkoutExercise>): void;
  saveCurrentWorkout(): string;
  trainingStyle: TrainingStyle;
  setTrainingStyle(v: TrainingStyle): void;
  startLiveSession(style?: TrainingStyle): void;
  completeSet(reps?: number, weight?: number): void;
  skipRest(): void;
  addRestTime(seconds: number): void;
  reduceRestTime(seconds: number): void;
  tickRest(): void;
  finishWorkout(seconds: number): void;
  cancelWorkout(): void;
  loadDayWorkout(dayIndex: number): void;
  setActivePlan(id: string): void;
  /** Returns false (and adds nothing) when a free user has reached the plan limit. */
  addPlan(plan: WeekPlan): boolean;
  updatePlan(id: string, patch: Partial<Omit<WeekPlan, "id">>): void;
  deletePlan(id: string): void;
};

export const useWorkoutStore = create<State>()(
  persist(
    (set, get) => ({
      equipment: DEFAULT_EQUIPMENT,
      muscles: [],
      focus: "hypertrophy",
      exerciseCount: 6,
      difficulties: [],
      currentWorkout: [],
      workoutName: i18n.t("workout:defaultName"),
      savedWorkouts: [],
      history: [],
      plans: [],
      activePlanId: null,
      liveIndex: 0,
      livePhase: "exercise",
      liveSet: 1,
      restRemaining: 0,
      restEndsAt: null,
      sessionStartedAt: null,
      trainingStyle: "straight",

      setTrainingStyle: (trainingStyle) => set({ trainingStyle }),

      toggleEquipment: (id) =>
        set((s) => ({
          equipment: s.equipment.includes(id)
            ? s.equipment.filter((x) => x !== id)
            : [...s.equipment, id],
        })),

      toggleMuscle: (id) =>
        set((s) => ({
          muscles: s.muscles.includes(id)
            ? s.muscles.filter((x) => x !== id)
            : [...s.muscles, id],
          currentWorkout: [],
        })),

      setFocus: (focus) => set({ focus }),
      setExerciseCount: (exerciseCount) => set({ exerciseCount }),
      setWorkoutName: (workoutName) => set({ workoutName }),

      generate: () => {
        const s = get();
        const workout = generateWorkout(s.equipment, s.muscles, {
          exerciseCount: s.exerciseCount,
          focus: s.focus,
          difficulties: s.difficulties,
        } as GeneratorOptions);
        set({
          currentWorkout: workout,
          workoutName: `${s.muscles.slice(0, 2).map(muscleLabel).join(" + ") || i18n.t("workout:customName")} · ${focusLabel(s.focus)}`,
        });
        return workout;
      },

      generateFromOnboarding: (profile) => {
        const focus = mapGoalToFocus(profile.goal);
        const level = LEVELS[profile.experience ?? ""] ?? 0;
        const smartProfile: SmartProfile = {
          focus,
          level,
          locations: profile.location,
          injuries: profile.injuries,
          focusAreas: profile.focusArea,
          duration: profile.duration,
        };
        const bodyweightOnly = equipmentFor(profile.location)?.size === 1;
        const week = planWeek(profile.targetFrequency ?? 3, bodyweightOnly);
        const library = getAllExercises(true);

        const days: DayPlan[] = Array.from({ length: 7 }, (_, d) => {
          const planDay = week.find((w) => w.dayIndex === d);
          if (!planDay) return { dayIndex: d, label: "Rest", isRest: true, exercises: [] };
          return {
            dayIndex: d,
            label: planDay.label,
            isRest: false,
            exercises: buildSmartDay(planDay, smartProfile, library).map(({ exercise, ...prescription }) =>
              createWorkoutExercise(exercise, focus, prescription)
            ),
          };
        });

        const todayPlan = days[new Date().getDay()];
        const newPlan: WeekPlan = {
          id: SMART_PLAN_ID,
          name: i18n.t("workout:smartPlanName"),
          weekNumber: 1,
          totalWeeks: 5,
          // Phase name follows experience.
          phaseName: ["Foundations", "Building", "Peak"][level],
          days,
        };

        set((s) => ({
          equipment: mapLocationToEquipment(profile.location),
          focus,
          exerciseCount: Math.max(...days.map((d) => d.exercises.length)),
          trainingStyle: styleForDuration(profile.duration),
          // Rebuilding replaces the old Smart Plan and keeps the user's own plans.
          plans: s.plans.some((p) => p.id === SMART_PLAN_ID)
            ? s.plans.map((p) => (p.id === SMART_PLAN_ID ? newPlan : p))
            : [newPlan, ...s.plans],
          activePlanId: SMART_PLAN_ID,
          currentWorkout: todayPlan.isRest ? [] : todayPlan.exercises,
          workoutName: todayPlan.isRest ? i18n.t("workout:restDayName") : dayWorkoutName(todayPlan.label),
        }));
      },

      addExercise: (e) =>
        set((s) => ({ currentWorkout: [...s.currentWorkout, e] })),

      removeExercise: (id) =>
        set((s) => ({
          currentWorkout: s.currentWorkout.filter((e) => e.instanceId !== id),
        })),

      reorderExercises: (from, to) => {
        set((s) => {
          const list = [...s.currentWorkout];
          const [moved] = list.splice(from, 1);
          list.splice(to, 0, moved);
          return { currentWorkout: list };
        });
        return false;
      },

      updateExercise: (id, patch) =>
        set((s) => ({
          currentWorkout: s.currentWorkout.map((e) =>
            e.instanceId === id ? { ...e, ...patch } : e
          ),
        })),

      saveCurrentWorkout: () => {
        const s = get();
        const id = createId();
        set({
          savedWorkouts: [
            {
              id,
              name: s.workoutName,
              createdAt: new Date().toISOString(),
              focus: s.focus,
              equipment: s.equipment,
              muscles: s.muscles,
              exercises: s.currentWorkout,
            },
            ...s.savedWorkouts,
          ],
        });
        return id;
      },

      startLiveSession: (style = "straight") =>
        set((s) => ({
          liveIndex: 0,
          livePhase: "exercise",
          liveSet: 1,
          restRemaining: 0,
          restEndsAt: null,
          sessionStartedAt: new Date().toISOString(),
          currentWorkout: applyTrainingStyle(s.currentWorkout, style, s.focus, getExerciseById).map((e) => ({
            ...e,
            completed: false,
            loggedSets: [],
          })),
        })),

      completeSet: (reps, weight) => {
        const s = get(),
          e = s.currentWorkout[s.liveIndex];
        if (!e) return;
        const loggedSet = { 
          reps: reps ?? e.reps, 
          weight: weight ?? undefined, 
          completed: true 
        };
        const list = s.currentWorkout.map((x, i) => {
          if (i !== s.liveIndex) return x;
          const loggedSets = [...x.loggedSets, loggedSet];
          return { ...x, loggedSets, completed: loggedSets.length >= x.sets };
        });
        const next = nextAfterSet(list, s.liveIndex);
        if (!next) return set({ currentWorkout: list, livePhase: "done" });
        set({
          currentWorkout: list,
          liveIndex: next.index,
          liveSet: next.set,
          livePhase: "rest",
          restRemaining: next.rest,
          restEndsAt: Date.now() + next.rest * 1000,
        });
      },

      skipRest: () => set({ livePhase: "exercise", restRemaining: 0, restEndsAt: null }),
      
      addRestTime: (seconds) => set((s) => ({
        restRemaining: s.restRemaining + seconds,
        restEndsAt: s.restEndsAt ? s.restEndsAt + seconds * 1000 : s.restEndsAt,
      })),

      reduceRestTime: (seconds) => set((s) => ({
        restRemaining: Math.max(0, s.restRemaining - seconds),
        restEndsAt: s.restEndsAt ? s.restEndsAt - seconds * 1000 : s.restEndsAt,
      })),

      tickRest: () => {
        const s = get();
        if (s.livePhase !== "rest") return;
        // Follow the clock when we have an end time, so seconds missed while suspended are caught up.
        const remaining = s.restEndsAt
          ? Math.ceil((s.restEndsAt - Date.now()) / 1000)
          : s.restRemaining - 1;
        set(
          remaining <= 0
            ? { livePhase: "exercise", restRemaining: 0, restEndsAt: null }
            : { restRemaining: remaining }
        );
      },

      finishWorkout: (durationSeconds) => {
        const s = get();
        const exercises: HistoryExercise[] = s.currentWorkout
          .filter((e) => e.loggedSets.length > 0)
          .map((e) => ({
            exerciseId: e.exerciseId,
            title: e.title,
            mainMuscle: e.mainMuscle,
            sets: e.loggedSets.map((set) => ({ reps: set.reps, weight: set.weight })),
          }));
        const entry: WorkoutHistoryEntry = {
          id: createId(),
          workoutId: createId(),
          name: s.workoutName,
          completedAt: new Date().toISOString(),
          exerciseCount: s.currentWorkout.length,
          totalSets: s.currentWorkout.reduce((n, e) => n + e.loggedSets.length, 0),
          // Canonical kilograms; screens convert to the user's unit for display.
          totalVolume:
            Math.round(
              s.currentWorkout.reduce(
                (sum, e) =>
                  sum + e.loggedSets.reduce((n, set) => n + (set.weight ? set.weight * set.reps : 0), 0),
                0
              ) * 10
            ) / 10,
          durationSeconds,
          muscles: [...new Set(s.currentWorkout.map((e) => e.mainMuscle))],
          exercises,
          prCount: countPersonalRecords(exercises, s.history),
        };
        set({ history: [entry, ...s.history], livePhase: "done" });
      },

      cancelWorkout: () => set({ 
        sessionStartedAt: null, 
        currentWorkout: [], 
        livePhase: "done" // So it won't render LiveScreen logic anymore
      }),

      loadDayWorkout: (dayIndex) => {
        const s = get();
        const activePlan = s.plans.find((p) => p.id === s.activePlanId);
        if (!activePlan) return;
        const day = activePlan.days[dayIndex];
        if (!day || day.isRest) return;
        set({
          currentWorkout: day.exercises,
          workoutName: dayWorkoutName(day.label),
        });
      },

      setActivePlan: (id) => {
        const s = get();
        const plan = s.plans.find((p) => p.id === id);
        if (!plan) return;
        
        const todayDOW = new Date().getDay();
        const todayPlan = plan.days[todayDOW];

        set({
          activePlanId: id,
          currentWorkout: todayPlan && !todayPlan.isRest ? todayPlan.exercises : [],
          workoutName: todayPlan && !todayPlan.isRest ? dayWorkoutName(todayPlan.label) : i18n.t("workout:restDayName"),
        });
      },

      addPlan: (plan) => {
        const s = get();
        if (!canCreatePlan(s.plans.length, usePremiumStore.getState().isPremium)) return false;
        set({ plans: [...s.plans, plan], activePlanId: plan.id });
        return true;
      },
      updatePlan: (id, patch) =>
        set((s) => ({
          plans: s.plans.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })),
      deletePlan: (id) => set((s) => ({ plans: s.plans.filter((p) => p.id !== id), activePlanId: s.activePlanId === id ? (s.plans.find(p => p.id !== id)?.id ?? null) : s.activePlanId })),
    }),
    {
      name: "athletx-workout-store",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        equipment: s.equipment,
        muscles: s.muscles,
        focus: s.focus,
        exerciseCount: s.exerciseCount,
        difficulties: s.difficulties,
        currentWorkout: s.currentWorkout,
        workoutName: s.workoutName,
        savedWorkouts: s.savedWorkouts,
        history: s.history,
        plans: s.plans,
        activePlanId: s.activePlanId,
        trainingStyle: s.trainingStyle,
      }),
    }
  )
);
