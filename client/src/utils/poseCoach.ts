// src/utils/poseCoach.ts
import { angleABC, mid, visibleEnough, type Lm } from "./poseMath";

type CoachResult = {
  postureOk: boolean;          // if false -> pause timer
  repInc: number;              // +1 when a full rep is detected
  feedback?: string;           // correction message (throttled)
  motivation?: string;         // milestone message (throttled)
};

type CoachState = {
  phase: "up" | "down";        // for rep counting
  lastFeedbackAt: number;
  lastMotivationAt: number;
  reps: number;
};

function nowMs() {
  return Date.now();
}

function canSpeak(lastAt: number, gapMs: number) {
  return nowMs() - lastAt >= gapMs;
}

function normName(name: string) {
  return (name || "").toLowerCase().replace(/[^a-z]/g, "");
}

/**
 * Map your DB exercise names to profiles.
 * Add more names anytime — no need to write new logic.
 */
export function getProfileForExercise(exerciseName: string):
  | "SQUAT"
  | "LUNGE"
  | "PUSH"
  | "PLANK"
  | "CARDIO"
  | "UNKNOWN" {
  const n = normName(exerciseName);

  // squat family
  if (["squats", "jumpsquats", "chairsquats", "bulgariansplitsquats"].includes(n)) return "SQUAT";

  // lunge family
  if (["lunges", "reverselunges", "sidelunges", "jumplunges"].includes(n)) return "LUNGE";

  // push family
  if (["pushups", "diamondpushups", "inclinepushups", "declinepushups", "closegrippushups"].includes(n)) return "PUSH";

  // plank family
  if (["plank", "sideplank"].includes(n)) return "PLANK";

  // cardio family (no reps, mostly time + posture reminders)
  if (["jumpingjacks", "highknees", "buttkicks", "jumprope", "burpees", "skaters", "boxjumps", "walkinginplace", "steptouch"].includes(n)) return "CARDIO";

  return "UNKNOWN";
}

/**
 * Create a coach instance for current exercise.
 * You keep it in a ref in WorkoutSession so state persists.
 */
export function createPoseCoach(profile: ReturnType<typeof getProfileForExercise>) {
  const state: CoachState = {
    phase: "up",
    lastFeedbackAt: 0,
    lastMotivationAt: 0,
    reps: 0,
  };

  function feedback(msg: string): CoachResult {
    // throttle: 3s gap
    if (canSpeak(state.lastFeedbackAt, 3000)) {
      state.lastFeedbackAt = nowMs();
      return { postureOk: false, repInc: 0, feedback: msg };
    }
    return { postureOk: false, repInc: 0 };
  }

  function motivate(msg: string): CoachResult {
    // throttle: 6s gap
    if (canSpeak(state.lastMotivationAt, 6000)) {
      state.lastMotivationAt = nowMs();
      return { postureOk: true, repInc: 0, motivation: msg };
    }
    return { postureOk: true, repInc: 0 };
  }

  function ok(repInc = 0): CoachResult {
    return { postureOk: true, repInc };
  }

  /**
   * MediaPipe Pose landmark indexes (common):
   * 11 left shoulder, 12 right shoulder
   * 23 left hip, 24 right hip
   * 25 left knee, 26 right knee
   * 27 left ankle, 28 right ankle
   * 13 left elbow, 14 right elbow
   * 15 left wrist, 16 right wrist
   */
  function update(lm: Lm[]): CoachResult {
    // basic visibility check
    const neededIdx = [11, 12, 23, 24, 25, 26, 27, 28];
    for (const i of neededIdx) {
      if (!lm[i] || !visibleEnough(lm[i], 0.35)) {
        // don’t pause hard; just ask user to adjust camera
        return feedback("I can't see your full body clearly. Step back and face the camera.");
      }
    }

    const LShoulder = lm[11], RShoulder = lm[12];
    const LHip = lm[23], RHip = lm[24];
    const LKnee = lm[25], RKnee = lm[26];
    const LAnkle = lm[27], RAnkle = lm[28];

    const shoulderMid = mid(LShoulder, RShoulder);
    const hipMid = mid(LHip, RHip);
    const kneeMid = mid(LKnee, RKnee);
    const ankleMid = mid(LAnkle, RAnkle);

    // common posture check: avoid extreme torso lean (rough)
    const torsoLean = Math.abs(shoulderMid.x - hipMid.x); // normalized coords
    // if too much lean, coaching
    if (torsoLean > 0.14 && profile !== "PLANK") {
      return feedback("Keep your chest up and body centered. Don't lean too much.");
    }

    // PROFILE LOGIC
    if (profile === "PLANK") {
      // plank = straight line: shoulder-hip-ankle alignment
      const lineDiff = Math.abs(shoulderMid.y - hipMid.y) + Math.abs(hipMid.y - ankleMid.y);
      // if hips too high or too low -> lineDiff grows
      if (lineDiff > 0.22) {
        return feedback("Keep your body straight. Tighten your core and adjust your hips.");
      }
      // motivation occasionally
      return motivate("Good hold. Breathe steadily.");
    }

    if (profile === "SQUAT") {
      // Use knee angle: hip-knee-ankle (both legs)
      const leftKneeAngle = angleABC(LHip, LKnee, LAnkle);
      const rightKneeAngle = angleABC(RHip, RKnee, RAnkle);
      const kneeAngle = Math.min(leftKneeAngle, rightKneeAngle);

      // Form check: knees collapsing inward (rough: knee x too close to mid vs ankle x)
      const kneeIn = Math.abs(kneeMid.x - hipMid.x) < Math.abs(ankleMid.x - hipMid.x) * 0.65;
      if (kneeIn) return feedback("Push your knees slightly outward. Keep them aligned with your toes.");

      // Rep state machine
      // down when knee angle < 110, up when > 160
      if (state.phase === "up" && kneeAngle < 115) {
        state.phase = "down";
        return ok(0);
      }
      if (state.phase === "down" && kneeAngle > 160) {
        state.phase = "up";
        state.reps += 1;

        // motivation milestones
        if (state.reps === 3) return { postureOk: true, repInc: 1, motivation: "Nice! Keep the same tempo." };
        if (state.reps === 6) return { postureOk: true, repInc: 1, motivation: "Great work! Stay strong." };

        return ok(1);
      }

      return ok(0);
    }

    if (profile === "LUNGE") {
      // lunge: knee angle should bend, torso upright
      const leftKneeAngle = angleABC(LHip, LKnee, LAnkle);
      const rightKneeAngle = angleABC(RHip, RKnee, RAnkle);
      const minAngle = Math.min(leftKneeAngle, rightKneeAngle);

      // Basic form: too much forward knee (very rough)
      // if knee y far lower than ankle y, you're collapsing
      if (kneeMid.y > ankleMid.y + 0.08) {
        return feedback("Control your movement. Keep your front knee stable.");
      }

      if (state.phase === "up" && minAngle < 120) {
        state.phase = "down";
        return ok(0);
      }
      if (state.phase === "down" && minAngle > 155) {
        state.phase = "up";
        state.reps += 1;
        return ok(1);
      }
      return ok(0);
    }

    if (profile === "PUSH") {
      // pushup: elbow angle + hips not sagging
      const LElbow = lm[13], RElbow = lm[14];
      const LWrist = lm[15], RWrist = lm[16];
      if (!LElbow || !RElbow || !LWrist || !RWrist) {
        return feedback("I need to see your upper body clearly. Adjust the camera angle.");
      }

      const leftElbowAngle = angleABC(LShoulder, LElbow, LWrist);
      const rightElbowAngle = angleABC(RShoulder, RElbow, RWrist);
      const elbowAngle = Math.min(leftElbowAngle, rightElbowAngle);

      // hips sag check (rough)
      if (hipMid.y > shoulderMid.y + 0.18) {
        return feedback("Tighten your core. Don't let your hips drop.");
      }

      if (state.phase === "up" && elbowAngle < 105) {
        state.phase = "down";
        return ok(0);
      }
      if (state.phase === "down" && elbowAngle > 155) {
        state.phase = "up";
        state.reps += 1;
        return ok(1);
      }
      return ok(0);
    }

    if (profile === "CARDIO") {
      // Cardio: mostly time-based. Don’t rep count.
      // Give occasional reminders if posture seems unstable (torsoLean already checked)
      return motivate("Good energy. Keep breathing.");
    }

    // Unknown exercise:
    // don’t pause timer; just keep points drawn and give soft coaching sometimes
    return motivate("Keep your form controlled and breathe.");
  }

  return { update, getReps: () => state.reps, resetReps: () => (state.reps = 0), resetPhase: () => (state.phase = "up") };
}