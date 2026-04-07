import { EXERCISE_DATABASE } from "./exerciseDatabase";

export type WorkoutMode = "full_body" | "weekly_split";

export type PlanInput = {
  age: number;
  bmiCategory: string; // currently not used deeply; kept for future upgrades
  goal: string; // "weight_loss" | "muscle_gain" | "general_fitness" (you can map from UI text)
  healthConditions: string[];
  mode: WorkoutMode;
  dayIndex?: number; // 1..5 (only for weekly_split)
};

export type PlanExercise = {
  name: string;
  durationSec: number; // seconds
  sets?: number;
  reps?: number;
  category: "warmup" | "strength" | "cardio" | "mobility";
  muscleGroup: "arms" | "legs" | "core" | "full";
};

export type StructuredPlan = {
  warmup: PlanExercise[];   // ~10 min
  main: PlanExercise[];     // ~40 min
  cooldown: PlanExercise[]; // ~10 min
};

type DbExercise = {
  name: string;
  muscleGroup: string;
  category: string;
  difficulty: string;
  duration: number;
  avoidFor: string[];
  equipment?: string;
};

function normalizeGoal(goal: string): "weight_loss" | "muscle_gain" | "general_fitness" {
  const g = (goal || "").toLowerCase();
  if (g.includes("muscle")) return "muscle_gain";
  if (g.includes("lose") || g.includes("fat") || g.includes("weight")) return "weight_loss";
  return "general_fitness";
}

function getDifficultyByAge(age: number) {
  // safe, realistic baseline
  if (age < 18) return "beginner";
  if (age >= 18 && age <= 40) return "intermediate";
  return "beginner";
}

function filterByHealth(exercises: DbExercise[], healthConditions: string[]) {
  return exercises.filter((ex) => !ex.avoidFor?.some((c) => healthConditions.includes(c)));
}

function pickRandom<T>(arr: T[], count: number) {
  const copy = [...arr];
  copy.sort(() => Math.random() - 0.5);
  return copy.slice(0, Math.min(count, copy.length));
}

function mapToPlanExercise(ex: DbExercise): PlanExercise {
  return {
    name: ex.name,
    durationSec: ex.duration,
    sets: undefined,
    reps: undefined,
    category: ex.category as any,
    muscleGroup: ex.muscleGroup as any,
  };
}

/**
 * Build Warmup: target ~600 sec (10 min)
 * Approach: pick 4 exercises; each typically 120–180 sec in DB
 */
function buildWarmup(pool: DbExercise[]) {
  const warm = pool.filter((e) => e.category === "warmup").map(mapToPlanExercise);
  return pickRandom(warm, 4);
}

/**
 * Build Cooldown: target ~600 sec (10 min)
 * Approach: pick 4 mobility exercises
 */
function buildCooldown(pool: DbExercise[]) {
  const cool = pool.filter((e) => e.category === "mobility").map(mapToPlanExercise);
  return pickRandom(cool, 4);
}

/**
 * Main workout block for FULL BODY: target ~40 min
 * Realistic design: 8 exercises × (3 sets) with time/reps and rest implicitly.
 * We output exercises with sets+reps (strength) or sets+duration (cardio).
 */
function buildMainFullBody(pool: DbExercise[], goal: "weight_loss" | "muscle_gain" | "general_fitness") {
  const strength = pool.filter((e) => e.category === "strength").map(mapToPlanExercise);
  const cardio = pool.filter((e) => e.category === "cardio").map(mapToPlanExercise);

  let selected: PlanExercise[] = [];

  if (goal === "weight_loss") {
    selected = [...pickRandom(cardio, 3), ...pickRandom(strength, 5)];
  } else if (goal === "muscle_gain") {
    selected = [...pickRandom(strength, 6), ...pickRandom(cardio, 2)];
  } else {
    selected = [...pickRandom(strength, 6), ...pickRandom(cardio, 2)];
  }

  // Attach realistic prescription
  return selected.map((e) => {
    if (e.category === "strength") {
      return {
        ...e,
        sets: 3,
        reps: 10,
        durationSec: e.durationSec || 60,
      };
    }
    // cardio
    return {
      ...e,
      sets: 3,
      reps: undefined,
      durationSec: e.durationSec || 60,
    };
  });
}

/**
 * Weekly split: dayIndex 1..5
 * Day1 Arms, Day2 Legs, Day3 Core, Day4 Cardio/Low impact, Day5 Full strength mix
 * Still returns warmup/main/cooldown so session flow stays consistent.
 */
function buildMainWeekly(pool: DbExercise[], dayIndex: number) {
  const mapped = pool.map(mapToPlanExercise);

  const arms = mapped.filter((e) => e.category === "strength" && e.muscleGroup === "arms");
  const legs = mapped.filter((e) => e.category === "strength" && e.muscleGroup === "legs");
  const core = mapped.filter((e) => e.category === "strength" && e.muscleGroup === "core");
  const cardio = mapped.filter((e) => e.category === "cardio");
  const strengthAll = mapped.filter((e) => e.category === "strength");

  let selected: PlanExercise[] = [];

  switch (dayIndex) {
    case 1:
      selected = [...pickRandom(arms, 6), ...pickRandom(core, 2)];
      break;
    case 2:
      selected = [...pickRandom(legs, 6), ...pickRandom(core, 2)];
      break;
    case 3:
      selected = [...pickRandom(core, 6), ...pickRandom(arms, 2)];
      break;
    case 4:
      selected = pickRandom(cardio, 8);
      break;
    default:
      selected = pickRandom(strengthAll, 8);
      break;
  }

  return selected.map((e) => {
    if (e.category === "strength") {
      return { ...e, sets: 3, reps: 10, durationSec: e.durationSec || 60 };
    }
    return { ...e, sets: 3, reps: undefined, durationSec: e.durationSec || 60 };
  });
}

export function generateWorkoutPlan(input: PlanInput): StructuredPlan {
  const goal = normalizeGoal(input.goal);
  const difficulty = getDifficultyByAge(input.age);

  // 1) start from DB
  let pool: DbExercise[] = EXERCISE_DATABASE as any;

  // 2) remove unsafe
  pool = filterByHealth(pool, input.healthConditions || []);

  // 3) difficulty filter (keep beginner always allowed)
  pool = pool.filter((e) => e.difficulty === "beginner" || e.difficulty === difficulty);

  // 4) age safety: if senior/teen, avoid advanced cardio by category-level selection already.
  // (You can enhance later by tags)

  const warmup = buildWarmup(pool);
  const cooldown = buildCooldown(pool);

  const main =
    input.mode === "weekly_split"
      ? buildMainWeekly(pool, input.dayIndex || 1)
      : buildMainFullBody(pool, goal);

  return { warmup, main, cooldown };
}