import { EXERCISE_DATABASE } from "../utils/exerciseDatabase";

type ExerciseDemo = {
  name: string;
  gifUrl?: string;
  target?: string;
  bodyPart?: string;
  equipment?: string;
  instructions: string[];
  source: "exercisedb" | "apininjas" | "database";
};

const EXERCISEDB_URL = "https://exercisedb.p.rapidapi.com/exercises/name";
const NINJAS_URL = "https://api.api-ninjas.com/v1/exercises";

function normalize(name: string) {
  return name.toLowerCase().replace(/[^a-z]/g, "");
}

function splitInstructions(text: string): string[] {
  const cleaned = (text || "").replace(/\s+/g, " ").trim();

  if (!cleaned) return [];

  return cleaned
    .split(/(?<=[.?!])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
}

function pickBestMatch(list: any[], exerciseName: string) {
  if (!Array.isArray(list) || list.length === 0) return null;

  const target = normalize(exerciseName);

  const exact = list.find((ex) => normalize(ex?.name || "") === target);
  if (exact) return exact;

  const includes = list.find((ex) =>
    normalize(ex?.name || "").includes(target)
  );
  if (includes) return includes;

  return list[0];
}

function getFromDatabase(exerciseName: string): ExerciseDemo | null {
  const target = normalize(exerciseName);

  const match = EXERCISE_DATABASE.find(
    (ex: any) => normalize(ex.name) === target
  );

  if (!match) return null;

  return {
    name: match.name,
    gifUrl: "",
    target: "",
    bodyPart: match.muscleGroup || "",
    equipment: match.equipment || "",
    instructions: match.instructions || [],
    source: "database",
  };
}

/* ---------------- ExerciseDB ---------------- */

async function getFromExerciseDB(
  exerciseName: string
): Promise<ExerciseDemo | null> {
  const res = await fetch(
    `${EXERCISEDB_URL}/${encodeURIComponent(exerciseName)}`,
    {
      headers: {
        "X-RapidAPI-Key": import.meta.env.VITE_EXERCISE_API_KEY,
        "X-RapidAPI-Host": "exercisedb.p.rapidapi.com",
      },
    }
  );

  if (!res.ok) return null;

  const data = await res.json();

  const matched = pickBestMatch(data, exerciseName);
  if (!matched) return null;

  const apiInstructions: string[] = Array.isArray(matched.instructions)
    ? matched.instructions
    : [];

  const descInstructions = splitInstructions(matched.description || "");

  const instructions =
    apiInstructions.length > 0
      ? apiInstructions
      : descInstructions.length > 0
      ? descInstructions
      : [];

  return {
    name: matched.name || exerciseName,
    gifUrl: matched.gifUrl || "",
    target: matched.target || "",
    bodyPart: matched.bodyPart || "",
    equipment: matched.equipment || "",
    instructions,
    source: "exercisedb",
  };
}

/* ---------------- API Ninjas ---------------- */

async function getFromApiNinjas(
  exerciseName: string
): Promise<ExerciseDemo | null> {
  const key = import.meta.env.VITE_NINJAS_API_KEY;

  if (!key) return null;

  const res = await fetch(
    `${NINJAS_URL}?name=${encodeURIComponent(exerciseName)}`,
    {
      headers: {
        "X-Api-Key": key,
      },
    }
  );

  if (!res.ok) return null;

  const data = await res.json();

  const matched = pickBestMatch(data, exerciseName);

  if (!matched) return null;

  const instructions =
    typeof matched.instructions === "string"
      ? splitInstructions(matched.instructions)
      : [];

  return {
    name: matched.name || exerciseName,
    gifUrl: "",
    target: matched.muscle || "",
    bodyPart: matched.type || "",
    equipment: matched.equipment || "",
    instructions,
    source: "apininjas",
  };
}

/* ---------------- MAIN FUNCTION ---------------- */

export const getExerciseDemo = async (
  exerciseName: string
): Promise<ExerciseDemo> => {
  // 1️⃣ Try ExerciseDB
  const ex1 = await getFromExerciseDB(exerciseName);

  if (ex1 && ex1.instructions.length > 0) {
    return ex1;
  }

  // 2️⃣ Try API Ninjas
  const ex2 = await getFromApiNinjas(exerciseName);

  if (ex2 && ex2.instructions.length > 0) {
    return ex2;
  }

  // 3️⃣ Use instructions from your EXERCISE_DATABASE
  const db = getFromDatabase(exerciseName);

  if (db) {
    return db;
  }

  // if absolutely nothing matches return minimal structure
  return {
    name: exerciseName,
    gifUrl: "",
    target: "",
    bodyPart: "",
    equipment: "",
    instructions: [],
    source: "database",
  };
};