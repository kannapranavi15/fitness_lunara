import { useEffect, useState } from "react";
import { auth, db } from "../firebase";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { calculateBMI, getBMICategory } from "../utils/health";
import { generateWorkoutPlan } from "../utils/workoutPlan";
import type { WorkoutMode } from "../utils/workoutPlan";
import { useNavigate } from "react-router-dom";
import { getImagePoseLandmarks } from "../utils/imagePose";
import { analyzeBodyFromLandmarks } from "../utils/bodyAnalysis";

type CircleMark = {
  area: "arms" | "midsection" | "lower_body" | "full_body";
  x: number;
  y: number;
  radius: number;
};

type BodyAnalysisResult = {
  focusAreas: ("arms" | "midsection" | "lower_body" | "full_body")[];
  summary: string;
  confidence: "low" | "medium";
  circles: CircleMark[];
};

type ImageAnalysisItem = {
  imageUrl: string;
  label: string;
  result: BodyAnalysisResult | null;
  loading: boolean;
  error: string | null;
};

const Dashboard = () => {
  const navigate = useNavigate();

  const [profile, setProfile] = useState<any>(null);
  const [plan, setPlan] = useState<string[]>([]);
  const [bmi, setBmi] = useState(0);
  const [category, setCategory] = useState("");
  const [activeTab, setActiveTab] = useState("home");
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<any>({});
  const [structuredPlan, setStructuredPlan] = useState<any>(null);

  const [workoutMode, setWorkoutMode] = useState<WorkoutMode>("full_body");
  const [weeklyDay, setWeeklyDay] = useState<number>(1);

  const [bodyImages, setBodyImages] = useState<string[]>([]);
  const [imageAnalyses, setImageAnalyses] = useState<ImageAnalysisItem[]>([]);

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    if (m > 0 && s === 0) return `${m} min`;
    if (m > 0) return `${m} min ${s} sec`;
    return `${s} sec`;
  };

  const getImageLabel = (index: number) => {
    if (index === 0) return "Front View";
    if (index === 1) return "Side View";
    return "Back View";
  };

  const generatePlan = (
    data: any,
    mode: WorkoutMode = "full_body",
    day: number = 1
  ) => {
    const userBmi = calculateBMI(Number(data.weight), Number(data.height));
    const userCategory = getBMICategory(userBmi);

    setBmi(userBmi);
    setCategory(userCategory);

    const planObj = generateWorkoutPlan({
      age: Number(data.age),
      bmiCategory: userCategory,
      goal: (data.goal || "general_fitness") as string,
      healthConditions: Array.isArray(data.healthConditions)
        ? data.healthConditions
        : [],
      mode,
      dayIndex: day,
    });

    setStructuredPlan(planObj);

    const display: string[] = [];

    display.push("— Warmup —");
    planObj.warmup.forEach((e: any) => {
      display.push(`${e.name} (${formatTime(e.durationSec)})`);
    });

    display.push("— Main —");
    planObj.main.forEach((e: any) => {
      if (e.reps) {
        display.push(`${e.name} (${e.sets} sets × ${e.reps} reps)`);
      } else {
        display.push(
          `${e.name} (${e.sets} sets × ${formatTime(e.durationSec)})`
        );
      }
    });

    display.push("— Cooldown —");
    planObj.cooldown.forEach((e: any) => {
      display.push(`${e.name} (${formatTime(e.durationSec)})`);
    });

    setPlan(display);
  };

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(async (user) => {
      if (!user) return;

      const ref = doc(db, "users", user.uid);
      const snap = await getDoc(ref);

      if (snap.exists()) {
        const data = snap.data();

        const healthConditions = Array.isArray(data.healthConditions)
          ? data.healthConditions
          : [];

        const userProfile = { ...data, healthConditions };

        setProfile(userProfile);
        setForm(userProfile);

        const imagesFromDb = data.bodyImages
          ? [
              data.bodyImages.front,
              data.bodyImages.side,
              data.bodyImages.back,
            ].filter(Boolean)
          : [];

        setBodyImages(imagesFromDb);

        generatePlan(userProfile, workoutMode, weeklyDay);
      }
    });

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!profile) return;
    generatePlan(profile, workoutMode, weeklyDay);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workoutMode, weeklyDay]);

  useEffect(() => {
    let cancelled = false;

    const runAnalysis = async () => {
      if (!bodyImages.length) {
        setImageAnalyses([]);
        return;
      }

      setImageAnalyses(
        bodyImages.map((img, index) => ({
          imageUrl: img,
          label: getImageLabel(index),
          result: null,
          loading: true,
          error: null,
        }))
      );

      const results: ImageAnalysisItem[] = await Promise.all(
        bodyImages.map(async (img, index) => {
          try {
            const poseData = await getImagePoseLandmarks(img);
            const analysis = analyzeBodyFromLandmarks(poseData.landmarks);

            return {
              imageUrl: img,
              label: getImageLabel(index),
              result: analysis,
              loading: false,
              error: null,
            };
          } catch {
            return {
              imageUrl: img,
              label: getImageLabel(index),
              result: null,
              loading: false,
              error: "Could not analyze this image.",
            };
          }
        })
      );

      if (!cancelled) {
        setImageAnalyses(results);
      }
    };

    runAnalysis();

    return () => {
      cancelled = true;
    };
  }, [bodyImages]);

  const handleChange = (e: any) =>
    setForm({ ...form, [e.target.name]: e.target.value });

  const saveProfile = async () => {
    if (!auth.currentUser) return;

    const ref = doc(db, "users", auth.currentUser.uid);

    const updated = {
      ...form,
      age: Number(form.age),
      height: Number(form.height),
      weight: Number(form.weight),
    };

    await updateDoc(ref, updated);

    setProfile(updated);
    setForm(updated);

    const updatedImages = updated.bodyImages
      ? [
          updated.bodyImages.front,
          updated.bodyImages.side,
          updated.bodyImages.back,
        ].filter(Boolean)
      : bodyImages;

    setBodyImages(updatedImages);

    generatePlan(updated, workoutMode, weeklyDay);
    setEditing(false);
  };

  if (!profile)
    return (
      <div className="min-h-screen bg-[#080808] flex items-center justify-center">
        <p className="text-[#aaa] text-base tracking-widest uppercase animate-pulse">
          Loading...
        </p>
      </div>
    );

  const tabs = [
    { id: "home", label: "Home" },
    { id: "personal", label: "Personal Details" },
    { id: "workout", label: "Workout" },
  ];

  const inputClass = `w-full bg-[#0a0a0a] border text-white text-base px-4 py-3 outline-none transition-colors duration-200 ${
    editing
      ? "border-[#2a2a2a] focus:border-[#b4ff50]"
      : "border-[#1a1a1a] text-[#888] cursor-not-allowed"
  }`;

  return (
    <div className="min-h-screen bg-[#080808] text-white flex flex-col">
      <div className="border-b border-[#1a1a1a] px-10 py-5 flex items-center justify-between shrink-0">
        <h1 className="font-black text-3xl tracking-widest uppercase">
          LUNARA<span className="text-[#b4ff50]">.</span>FIT
        </h1>
        <p className="text-xs tracking-[0.2em] uppercase text-[#555]">
          Dashboard
        </p>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <div className="w-52 border-r border-[#1a1a1a] py-10 px-6 flex flex-col gap-1 shrink-0">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`w-full text-left px-4 py-3 text-sm tracking-widest uppercase font-semibold transition-all duration-150 relative ${
                activeTab === tab.id
                  ? "text-[#b4ff50]"
                  : "text-[#555] hover:text-[#aaa]"
              }`}
            >
              {activeTab === tab.id && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-[#b4ff50]" />
              )}
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-12 py-10">
          {activeTab === "home" && (
            <div className="h-full flex flex-col gap-6">
              <div className="relative bg-[#0f0f0f] border border-[#1e1e1e] px-12 py-10 w-full">
                <div className="absolute top-0 left-0 w-24 h-[3px] bg-[#b4ff50]" />
                <p className="text-xs tracking-[0.3em] uppercase text-[#777] mb-2">
                  Welcome back
                </p>
                <h2 className="font-black text-5xl tracking-widest text-white uppercase mb-3">
                  {profile.name}
                </h2>
                <p className="text-base text-[#777] max-w-lg">
                  This is your personal dashboard. View your health details,
                  uploaded body photos, and analysis.
                </p>
              </div>

              <div className="grid grid-cols-4 gap-4 w-full">
                {[
                  { label: "BMI", value: bmi, sub: category },
                  { label: "Weight", value: profile.weight, sub: "kg" },
                  { label: "Height", value: profile.height, sub: "cm" },
                  { label: "Age", value: profile.age, sub: "years" },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="relative bg-[#0f0f0f] border border-[#1e1e1e] px-7 py-7"
                  >
                    <div className="absolute top-0 left-0 w-8 h-[2px] bg-[#b4ff50]" />
                    <p className="text-xs tracking-[0.2em] uppercase text-[#777] mb-2">
                      {stat.label}
                    </p>
                    <p className="font-black text-4xl text-white">
                      {stat.value}
                    </p>
                    <p className="text-sm text-[#555] mt-1">{stat.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-4 w-full">
                <div className="relative bg-[#0f0f0f] border border-[#1e1e1e] px-8 py-7">
                  <div className="absolute top-0 left-0 w-8 h-[2px] bg-[#b4ff50]" />
                  <p className="text-xs tracking-[0.2em] uppercase text-[#777] mb-3">
                    Health Conditions
                  </p>
                  <p className="text-base text-[#ccc] font-medium">
                    {profile.healthConditions?.length > 0
                      ? profile.healthConditions.join(", ")
                      : "None"}
                  </p>
                </div>
                <div className="relative bg-[#0f0f0f] border border-[#1e1e1e] px-8 py-7">
                  <div className="absolute top-0 left-0 w-8 h-[2px] bg-[#b4ff50]" />
                  <p className="text-xs tracking-[0.2em] uppercase text-[#777] mb-3">
                    Fitness Goal
                  </p>
                  <p className="text-base text-[#ccc] font-medium">
                    {profile.goal || "Not set"}
                  </p>
                </div>
              </div>

              <div className="relative bg-[#0f0f0f] border border-[#1e1e1e] px-8 py-8 w-full">
                <div className="absolute top-0 left-0 w-16 h-[3px] bg-[#b4ff50]" />
                <p className="text-xs tracking-[0.25em] uppercase text-[#777] mb-2">
                  Body Analysis
                </p>
                <h3 className="font-black text-2xl tracking-widest text-white uppercase mb-6">
                  Uploaded Photos
                </h3>

                {imageAnalyses.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {imageAnalyses.map((item, index) => (
                      <div
                        key={index}
                        className="relative bg-[#0a0a0a] border border-[#1a1a1a] p-3"
                      >
                        <p className="text-xs tracking-[0.2em] uppercase text-[#777] mb-3">
                          {item.label}
                        </p>

                        <div className="relative w-full h-[420px] overflow-hidden border border-[#1e1e1e]">
                          <img
                            src={item.imageUrl}
                            alt={item.label}
                            className="w-full h-full object-cover"
                          />

                          {item.result?.circles.map((circle, idx) => (
                            <div
                              key={idx}
                              className="absolute border-2 border-[#ff5c5c] rounded-full"
                              style={{
                                left: `${(circle.x - circle.radius) * 100}%`,
                                top: `${(circle.y - circle.radius) * 100}%`,
                                width: `${circle.radius * 2 * 100}%`,
                                height: `${circle.radius * 2 * 100}%`,
                              }}
                            >
                              <span className="absolute -top-6 left-0 text-[10px] tracking-wider uppercase bg-[#ff5c5c] text-white px-2 py-1 whitespace-nowrap">
                                {circle.area.replace("_", " ")}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="mt-4 space-y-2">
                          {item.loading ? (
                            <p className="text-[#777] text-sm">
                              Analyzing image...
                            </p>
                          ) : item.error ? (
                            <p className="text-red-400 text-sm">{item.error}</p>
                          ) : item.result ? (
                            <>
                              <p className="text-sm text-[#ccc] leading-relaxed">
                                {item.result.summary}
                              </p>
                              <p className="text-xs tracking-widest uppercase text-[#777]">
                                Confidence: {item.result.confidence}
                              </p>
                              <p className="text-xs text-[#888]">
                                Focus Areas: {item.result.focusAreas.join(", ")}
                              </p>
                            </>
                          ) : (
                            <p className="text-[#777] text-sm">
                              No analysis available.
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-[#0a0a0a] border border-[#1a1a1a] px-6 py-6">
                    <p className="text-[#777]">
                      No body images found in dashboard.
                    </p>
                    <p className="text-[#555] text-sm mt-2">
                      Make sure your Firestore user document contains:
                    </p>
                    <pre className="text-[#888] text-xs mt-3 bg-[#080808] border border-[#1a1a1a] p-3 overflow-x-auto">
{`bodyImages: {
  front: "https://...",
  side: "https://...",
  back: "https://..."
}`}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "personal" && (
            <div className="h-full flex flex-col gap-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs tracking-[0.25em] uppercase text-[#777] mb-1">
                    Your info
                  </p>
                  <h2 className="font-black text-4xl tracking-widest text-white uppercase">
                    Personal Details
                  </h2>
                </div>
                <button
                  onClick={() => (editing ? saveProfile() : setEditing(true))}
                  className={`text-sm tracking-widest uppercase font-black px-8 py-4 transition-all duration-150 ${
                    editing
                      ? "bg-[#b4ff50] text-[#080808] hover:bg-[#c8ff6e]"
                      : "bg-[#141414] border border-[#2a2a2a] text-[#aaa] hover:border-[#b4ff50] hover:text-white"
                  }`}
                >
                  {editing ? "Save Changes" : "Edit Profile"}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-6 w-full">
                {[
                  { name: "name", label: "Full Name" },
                  { name: "age", label: "Age" },
                  { name: "height", label: "Height (cm)" },
                  { name: "weight", label: "Weight (kg)" },
                ].map((field) => (
                  <div
                    key={field.name}
                    className="relative bg-[#0f0f0f] border border-[#1e1e1e] px-8 py-7"
                  >
                    <div className="absolute top-0 left-0 w-6 h-[2px] bg-[#b4ff50]" />
                    <label className="block text-sm tracking-widest uppercase text-[#aaa] font-semibold mb-3">
                      {field.label}
                    </label>
                    <input
                      name={field.name}
                      value={form[field.name] || ""}
                      disabled={!editing}
                      onChange={handleChange}
                      className={inputClass}
                    />
                  </div>
                ))}
              </div>

              <div className="relative bg-[#0f0f0f] border border-[#1e1e1e] px-10 py-8 w-full">
                <div className="absolute top-0 left-0 w-16 h-[3px] bg-[#b4ff50]" />
                <p className="text-xs tracking-[0.2em] uppercase text-[#777] mb-3">
                  Calculated BMI
                </p>
                <div className="flex items-center gap-4">
                  <span className="font-black text-5xl text-white">{bmi}</span>
                  <span className="text-sm tracking-widest uppercase font-black text-[#080808] bg-[#b4ff50] px-4 py-2">
                    {category}
                  </span>
                </div>
              </div>
            </div>
          )}

          {activeTab === "workout" && (
            <div className="h-full flex flex-col gap-6">
              <div className="flex items-start justify-between gap-6">
                <div>
                  <p className="text-xs tracking-[0.25em] uppercase text-[#777] mb-1">
                    Personalized for you
                  </p>
                  <h2 className="font-black text-4xl tracking-widest text-white uppercase">
                    Workout Plan
                  </h2>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => setWorkoutMode("full_body")}
                    className={`px-5 py-3 text-xs tracking-widest uppercase font-black border transition-all ${
                      workoutMode === "full_body"
                        ? "bg-[#b4ff50] text-[#080808] border-[#b4ff50]"
                        : "bg-[#141414] text-[#aaa] border-[#2a2a2a] hover:border-[#b4ff50] hover:text-white"
                    }`}
                  >
                    Full Body
                  </button>

                  <button
                    onClick={() => setWorkoutMode("weekly_split")}
                    className={`px-5 py-3 text-xs tracking-widest uppercase font-black border transition-all ${
                      workoutMode === "weekly_split"
                        ? "bg-[#b4ff50] text-[#080808] border-[#b4ff50]"
                        : "bg-[#141414] text-[#aaa] border-[#2a2a2a] hover:border-[#b4ff50] hover:text-white"
                    }`}
                  >
                    Weekly Split
                  </button>
                </div>
              </div>

              {workoutMode === "weekly_split" && (
                <div className="flex gap-2 flex-wrap">
                  {[1, 2, 3, 4, 5].map((d) => (
                    <button
                      key={d}
                      onClick={() => setWeeklyDay(d)}
                      className={`px-4 py-2 text-xs tracking-widest uppercase font-black border transition-all ${
                        weeklyDay === d
                          ? "border-[#b4ff50] text-[#b4ff50]"
                          : "border-[#2a2a2a] text-[#777] hover:border-[#b4ff50] hover:text-white"
                      }`}
                    >
                      Day {d}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-4 w-full">
                {plan.map((item, i) => (
                  <div
                    key={i}
                    className="relative bg-[#0f0f0f] border border-[#1e1e1e] px-7 py-6 flex items-center gap-4"
                  >
                    <div className="absolute top-0 left-0 w-6 h-[2px] bg-[#b4ff50]" />
                    <span className="font-black text-2xl text-[#b4ff50] w-8 shrink-0">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="text-base text-[#ccc]">{item}</span>
                  </div>
                ))}
              </div>

              <button
                onClick={() => {
                  if (!structuredPlan) {
                    alert("Workout plan not ready yet. Please wait a second.");
                    return;
                  }

                  navigate("/workout", { state: { plan: structuredPlan } });
                }}
                className="w-full bg-[#b4ff50] text-[#080808] font-black text-xl tracking-widest uppercase py-6 hover:bg-[#c8ff6e] active:scale-[0.99] transition-all duration-150 mt-2"
              >
                Start Workout
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;