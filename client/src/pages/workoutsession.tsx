
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { getExerciseDemo } from "../services/exerciseapi";
import { speak } from "../utils/voice";
import { PoseLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { EXERCISE_DATABASE } from "../utils/exerciseDatabase";
import { createPoseCoach, getProfileForExercise } from "../utils/poseCoach";

type SessionExercise = {
  name: string;
  durationSec?: number;
  reps?: number;
  sets?: number;
};

type StructuredPlan = {
  warmup: SessionExercise[];
  main: SessionExercise[];
  cooldown: SessionExercise[];
};

type DemoData = {
  name?: string;
  target?: string;
  bodyPart?: string;
  equipment?: string;
  gifUrl?: string;
  instructions?: string[];
};

function normalizeKey(name: string) {
  return (name || "").toLowerCase().replace(/[^a-z]/g, "");
}

function getDbInstructions(exerciseName: string): string[] {
  const key = normalizeKey(exerciseName);

  const found =
    (EXERCISE_DATABASE as any[]).find((e) => normalizeKey(e.name) === key) ||
    (EXERCISE_DATABASE as any[]).find((e) =>
      normalizeKey(e.name).includes(key)
    ) ||
    (EXERCISE_DATABASE as any[]).find((e) =>
      key.includes(normalizeKey(e.name))
    );

  return Array.isArray(found?.instructions) ? found.instructions : [];
}

function getDbExercise(exerciseName: string) {
  const key = normalizeKey(exerciseName);

  return (
    (EXERCISE_DATABASE as any[]).find((e) => normalizeKey(e.name) === key) ||
    (EXERCISE_DATABASE as any[]).find((e) =>
      normalizeKey(e.name).includes(key)
    ) ||
    (EXERCISE_DATABASE as any[]).find((e) =>
      key.includes(normalizeKey(e.name))
    ) ||
    null
  );
}

const WorkoutSession = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const structuredPlan: StructuredPlan | undefined = location.state?.plan;

  if (!structuredPlan) {
    return (
      <div className="min-h-screen bg-[#080808] text-white flex items-center justify-center">
        <div className="text-center space-y-4">
          <p className="text-[#b4ff50] font-black text-2xl tracking-widest uppercase">
            No workout plan received
          </p>
          <p className="text-[#777]">
            Go back to Dashboard and click{" "}
            <span className="text-white">Start Workout</span>.
          </p>
          <button
            onClick={() => navigate("/dashboard")}
            className="bg-[#b4ff50] text-[#080808] font-black tracking-widest uppercase px-8 py-4"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const workoutPlan: SessionExercise[] = useMemo(
    () => [
      ...structuredPlan.warmup,
      ...structuredPlan.main,
      ...structuredPlan.cooldown,
    ],
    [structuredPlan]
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [phase, setPhase] = useState<"demo" | "exercise">("demo");

  const [demo, setDemo] = useState<DemoData | null>(null);
  const [instructions, setInstructions] = useState<string[]>([]);

  const [timer, setTimer] = useState(0);
  const [repsDone, setRepsDone] = useState(0);
  const [paused, setPaused] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [postureOk, setPostureOk] = useState(true);

  const [sessionSec, setSessionSec] = useState(60 * 60);
  const sessionStartedRef = useRef(false);

  const [completedSet, setCompletedSet] = useState<Set<number>>(new Set());

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const poseRef = useRef<PoseLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const voiceStoppedRef = useRef(false);
  const speakingQueueRef = useRef<number>(0);

  const coachRef = useRef<ReturnType<typeof createPoseCoach> | null>(null);
  const detectingRef = useRef(false);

  const currentExercise = workoutPlan[currentIndex];
  const exerciseData = currentExercise ? getDbExercise(currentExercise.name) : null;

  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const stopVoice = () => {
    voiceStoppedRef.current = true;
    speakingQueueRef.current += 1;
    window.speechSynthesis.cancel();
  };

  const playVoice = (lines: string[], autoStartAfter: boolean) => {
    stopVoice();
    voiceStoppedRef.current = false;

    const myQueueId = ++speakingQueueRef.current;

    if (!lines || lines.length === 0) {
      speak(`Next exercise is ${currentExercise.name}`);
      return;
    }

    let i = 0;
    let spokeAtLeastOne = false;

    const speakNext = () => {
      if (voiceStoppedRef.current) return;
      if (speakingQueueRef.current !== myQueueId) return;

      if (i >= lines.length) {
        if (autoStartAfter && spokeAtLeastOne && !voiceStoppedRef.current) {
          startWorkout();
        }
        return;
      }

      const utterance = new SpeechSynthesisUtterance(lines[i]);
      i++;

      utterance.onstart = () => {
        spokeAtLeastOne = true;
      };

      utterance.onend = () => {
        speakNext();
      };

      utterance.onerror = () => {
        return;
      };

      window.speechSynthesis.speak(utterance);
    };

    speakNext();
  };

  useEffect(() => {
    if (!currentExercise) return;

    const profile = getProfileForExercise(currentExercise.name);
    coachRef.current = createPoseCoach(profile);

    setRepsDone(0);
    setPostureOk(true);
    setFeedback("");
  }, [currentIndex, currentExercise]);

  useEffect(() => {
    if (!currentExercise) return;

    stopVoice();
    setDemo(null);
    setInstructions([]);
    setPaused(false);
    setTimer(0);
    setRepsDone(0);
    setPhase("demo");
    setFeedback("");
    setPostureOk(true);
    detectingRef.current = false;

    const load = async () => {
      try {
        const apiData = await getExerciseDemo(currentExercise.name);
        const d: DemoData = apiData || {};
        setDemo(d);

        const apiInstr = Array.isArray(d.instructions) ? d.instructions : [];
        const dbInstr = getDbInstructions(currentExercise.name);
        const bestInstr = apiInstr.length > 0 ? apiInstr : dbInstr;

        const headerLines: string[] = [];
        headerLines.push(`Next exercise: ${currentExercise.name}`);
        if (d.target) headerLines.push(`Target muscle: ${d.target}`);
        if (d.bodyPart) headerLines.push(`Body part: ${d.bodyPart}`);
        if (d.equipment) headerLines.push(`Equipment: ${d.equipment}`);
        if (currentExercise.reps) {
          headerLines.push(`Repetitions: ${currentExercise.reps}`);
        }
        if (currentExercise.durationSec) {
          headerLines.push(`Time: ${currentExercise.durationSec} seconds`);
        }

        const finalInstr = [...headerLines, ...bestInstr];
        setInstructions(finalInstr);
        playVoice(finalInstr, true);
      } catch {
        const dbInstr = getDbInstructions(currentExercise.name);

        const headerLines: string[] = [];
        headerLines.push(`Next exercise: ${currentExercise.name}`);
        if (currentExercise.reps) {
          headerLines.push(`Repetitions: ${currentExercise.reps}`);
        }
        if (currentExercise.durationSec) {
          headerLines.push(`Time: ${currentExercise.durationSec} seconds`);
        }

        const finalInstr =
          dbInstr.length > 0 ? [...headerLines, ...dbInstr] : headerLines;

        setInstructions(finalInstr);
        playVoice(finalInstr, true);
      }
    };

    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex]);

  useEffect(() => {
    if (!sessionStartedRef.current) return;
    if (paused) return;
    if (phase !== "exercise") return;
    if (sessionSec <= 0) return;

    const t = setInterval(() => {
      setSessionSec((s) => Math.max(0, s - 1));
    }, 1000);

    return () => clearInterval(t);
  }, [sessionSec, paused, phase]);

  useEffect(() => {
    if (phase !== "exercise") return;
    if (paused) return;
    if (!postureOk) return;
    if (!currentExercise?.durationSec) return;
    if (timer <= 0) return;

    const t = setInterval(() => {
      setTimer((prev) => {
        if (prev <= 1) {
          markCompleted(currentIndex);
          goNextAuto();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer, paused, postureOk, phase, currentIndex]);

  useEffect(() => {
    const setupExerciseCamera = async () => {
      if (phase !== "exercise") return;
      if (!videoRef.current) return;

      if (!poseRef.current) {
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm"
        );

        poseRef.current = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
          },
          runningMode: "VIDEO",
          numPoses: 1,
        });
      }

      if (!streamRef.current) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        streamRef.current = stream;
        videoRef.current.srcObject = stream;
      } else {
        videoRef.current.srcObject = streamRef.current;
      }

      await videoRef.current.play();
      detectPoseLoop();
    };

    setupExerciseCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const markCompleted = (idx: number) => {
    setCompletedSet((prev) => {
      const next = new Set(prev);
      next.add(idx);
      return next;
    });
  };

  const goNextAuto = () => {
    stopVoice();
    detectingRef.current = false;
    setPhase("demo");
    setTimer(0);
    setRepsDone(0);
    setFeedback("");
    setPostureOk(true);

    setCurrentIndex((i) => {
      const next = i + 1;
      if (next >= workoutPlan.length) {
        speak("Workout completed. Great job.");
        return i;
      }
      return next;
    });
  };

  const skipExercise = () => {
    stopVoice();
    detectingRef.current = false;
    setPhase("demo");
    setTimer(0);
    setRepsDone(0);
    setFeedback("");
    setPostureOk(true);

    setCurrentIndex((i) => {
      const next = i + 1;
      if (next >= workoutPlan.length) {
        speak("Workout completed. Great job.");
        return i;
      }
      return next;
    });
  };

  const startWorkout = async () => {
    if (!currentExercise) return;
    if (voiceStoppedRef.current) return;

    stopVoice();
    setPhase("exercise");
    detectingRef.current = true;

    if (!sessionStartedRef.current) {
      sessionStartedRef.current = true;
      setSessionSec(60 * 60);
    }

    if (currentExercise.durationSec) {
      setTimer(currentExercise.durationSec);
    } else {
      setTimer(0);
    }
  };

  const detectPoseLoop = () => {
    if (!videoRef.current || !canvasRef.current || !poseRef.current) return;
    if (!detectingRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d")!;

    const loop = async () => {
      if (!detectingRef.current) return;

      const video = videoRef.current;
      if (!video || !poseRef.current) return;

      if (video.readyState < 2) {
        requestAnimationFrame(loop);
        return;
      }

      if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
      if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (!paused) {
        const res = poseRef.current.detectForVideo(video, performance.now());

        if (res.landmarks?.length) {
          const lm = res.landmarks[0];

          lm.forEach((p) => {
            ctx.beginPath();
            ctx.arc(p.x * canvas.width, p.y * canvas.height, 4, 0, Math.PI * 2);
            ctx.fillStyle = "#b4ff50";
            ctx.fill();
          });

          const coach = coachRef.current;
          if (coach) {
            const result = coach.update(lm);

            setPostureOk(result.postureOk);

            if (result.feedback) {
              setFeedback(result.feedback);
              speak(result.feedback);
            } else if (result.motivation) {
              setFeedback(result.motivation);
              speak(result.motivation);
            } else {
              setFeedback("");
            }

            if (currentExercise?.reps && result.repInc > 0) {
              setRepsDone((r) => {
                const next = r + result.repInc;

                if (next >= currentExercise.reps!) {
                  speak("Exercise complete");
                  markCompleted(currentIndex);
                  goNextAuto();
                }

                return next;
              });
            }
          }
        } else {
          setFeedback("Step back so your full body is visible.");
          setPostureOk(false);
        }
      }

      requestAnimationFrame(loop);
    };

    requestAnimationFrame(loop);
  };

  useEffect(() => {
    return () => {
      detectingRef.current = false;
      stopVoice();

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const jumpToExercise = (idx: number) => {
    stopVoice();
    detectingRef.current = false;
    setTimer(0);
    setRepsDone(0);
    setPaused(false);
    setPhase("demo");
    setFeedback("");
    setPostureOk(true);
    setCurrentIndex(idx);
  };

  const nextManual = () => {
    if (currentExercise?.reps && repsDone < currentExercise.reps) {
      speak("Finish the repetitions first.");
      return;
    }

    markCompleted(currentIndex);
    goNextAuto();
  };

  const progress = Math.round((currentIndex / workoutPlan.length) * 100);

  return (
    <div className="min-h-screen bg-[#080808] text-white flex flex-col">
      <div className="border-b border-[#1a1a1a] px-10 py-5 flex items-center justify-between shrink-0">
        <div>
          <h1 className="font-black text-3xl tracking-widest uppercase">
            LUNARA<span className="text-[#b4ff50]">.</span>FIT
          </h1>
          <p className="text-xs tracking-[0.2em] uppercase text-[#555] mt-1">
            Session Time: <span className="text-[#b4ff50]">{formatClock(sessionSec)}</span>
          </p>
        </div>
        <p className="text-xs tracking-[0.2em] uppercase text-[#555]">
          Workout Session
        </p>
      </div>

      <div className="border-b border-[#1a1a1a] px-6 py-3 flex gap-3 overflow-x-auto shrink-0">
        {workoutPlan.map((ex, i) => {
          const active = i === currentIndex;
          const done = completedSet.has(i);

          return (
            <button
              key={`${ex.name}-${i}`}
              onClick={() => jumpToExercise(i)}
              className={`shrink-0 flex items-center gap-2 px-4 py-2 border text-xs tracking-widest uppercase font-semibold transition-all ${
                active
                  ? "border-[#b4ff50] text-[#b4ff50]"
                  : done
                  ? "border-[#222] text-[#444] line-through"
                  : "border-[#1e1e1e] text-[#666] hover:text-[#aaa] hover:border-[#2a2a2a]"
              }`}
              title={done ? "Completed" : "Tap to jump"}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  active ? "bg-[#b4ff50]" : done ? "bg-[#333]" : "bg-[#2a2a2a]"
                }`}
              />
              {ex.name}
            </button>
          );
        })}
      </div>

      <div className="w-full h-[2px] bg-[#1a1a1a] shrink-0">
        <div
          className="h-full bg-[#b4ff50] transition-all duration-700"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="flex-1 px-10 py-8 flex flex-col gap-6">
        {phase === "demo" && (
          <>
            <div className="relative w-full bg-[#0f0f0f] border border-[#1e1e1e] px-10 py-10 text-center">
              <div className="absolute top-0 left-0 w-8 h-[2px] bg-[#b4ff50]" />

              <p className="text-[#777] tracking-widest uppercase text-xs mb-4">
                Video Demo
              </p>

              {exerciseData?.video ? (
                <div className="w-full aspect-video">
                  <iframe
                    src={exerciseData.video.replace("watch?v=", "embed/")}
                    title="Exercise Demo"
                    className="w-full h-full border-0"
                    allowFullScreen
                  />
                </div>
              ) : (
                <p className="text-[#444] mt-2">
                  Demo video not available for this exercise.
                </p>
              )}
            </div>

            <div className="relative w-full bg-[#0f0f0f] border border-[#1e1e1e] px-10 py-8">
              <div className="absolute top-0 left-0 w-8 h-[2px] bg-[#b4ff50]" />
              <p className="text-xs tracking-[0.2em] uppercase text-[#777] font-semibold mb-5">
                Instructions
              </p>

              {instructions.length === 0 ? (
                <p className="text-[#666]">Loading instructions...</p>
              ) : (
                <div className="grid grid-cols-2 gap-x-12 gap-y-4">
                  {instructions.map((s, i) => (
                    <div key={i} className="flex items-start gap-3">
                      <span className="mt-[6px] w-2 h-2 rounded-full bg-[#b4ff50] shrink-0" />
                      <span className="text-base text-[#ccc] leading-relaxed">
                        {s}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-4 w-full">
              <button
                onClick={() => playVoice(instructions, true)}
                className="bg-[#141414] border border-[#2a2a2a] text-[#aaa] text-sm tracking-widest uppercase font-semibold py-5 hover:border-[#b4ff50] hover:text-white transition-all duration-150"
              >
                Restart Voice
              </button>

              <button
                onClick={stopVoice}
                className="bg-[#141414] border border-[#2a2a2a] text-[#aaa] text-sm tracking-widest uppercase font-semibold py-5 hover:border-[#b4ff50] hover:text-white transition-all duration-150"
              >
                Stop Voice
              </button>

              <button
                onClick={() => {
                  voiceStoppedRef.current = false;
                  startWorkout();
                }}
                className="bg-[#b4ff50] text-[#080808] text-sm tracking-widest uppercase font-black py-5 hover:bg-[#c8ff6e] active:scale-[0.99] transition-all duration-150"
              >
                Let&apos;s Go
              </button>
            </div>
          </>
        )}

        {phase === "exercise" && (
          <>
            <div className="relative w-full bg-[#0f0f0f] border border-[#1e1e1e] px-10 py-6 flex items-center justify-between">
              <div className="absolute top-0 left-0 w-20 h-[3px] bg-[#b4ff50]" />

              <div>
                <p className="text-xs tracking-[0.3em] uppercase text-[#777] mb-1">
                  Now training
                </p>
                <h2 className="font-black text-5xl tracking-widest text-white uppercase">
                  {currentExercise?.name}
                </h2>
              </div>

              <div className="text-center">
                <p className="text-xs tracking-[0.2em] uppercase text-[#777] mb-1">
                  {currentExercise?.reps ? "Reps" : "Time Remaining"}
                </p>
                <p className="font-black text-8xl text-white leading-none">
                  {currentExercise?.reps ? repsDone : timer}
                </p>
                <p className="text-sm text-[#555] mt-1">
                  {currentExercise?.reps ? `of ${currentExercise.reps}` : "seconds"}
                </p>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setPaused((p) => !p)}
                  className="bg-[#141414] border border-[#2a2a2a] text-[#aaa] text-sm tracking-widest uppercase font-semibold px-8 py-4 hover:border-[#b4ff50] hover:text-white transition-all duration-150"
                >
                  {paused ? "Resume" : "Pause"}
                </button>

                <button
                  onClick={skipExercise}
                  className="bg-[#141414] border border-[#2a2a2a] text-[#aaa] text-sm tracking-widest uppercase font-semibold px-8 py-4 hover:border-[#b4ff50] hover:text-white transition-all duration-150"
                >
                  Skip
                </button>

                <button
                  onClick={nextManual}
                  className="bg-[#b4ff50] text-[#080808] text-sm tracking-widest uppercase font-black px-8 py-4 hover:bg-[#c8ff6e] active:scale-[0.99] transition-all duration-150"
                >
                  Next
                </button>
              </div>
            </div>

            {feedback && (
              <div className="w-full bg-[#1a0a0a] border border-red-900 px-8 py-4 text-center">
                <p className="text-red-400 text-base font-semibold tracking-widest uppercase">
                  {feedback}
                </p>
              </div>
            )}

            <div
              className="relative w-full border border-[#1e1e1e] overflow-hidden flex-1"
              style={{ minHeight: "480px" }}
            >
              <div className="absolute top-0 left-0 w-8 h-[2px] bg-[#b4ff50] z-10" />
              <video ref={videoRef} className="w-full h-full object-cover block" muted />
              <canvas ref={canvasRef} className="absolute top-0 left-0 w-full h-full" />

              {paused && (
                <div className="absolute inset-0 bg-[#080808]/75 flex items-center justify-center z-10">
                  <p className="text-[#b4ff50] font-black text-6xl tracking-widest uppercase">
                    Paused
                  </p>
                </div>
              )}

              {!postureOk && !paused && (
                <div className="absolute top-4 right-4 bg-[#1a0a0a] border border-red-900 px-4 py-2">
                  <p className="text-red-400 text-xs tracking-widest uppercase font-semibold">
                    Form Check Active
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default WorkoutSession;

