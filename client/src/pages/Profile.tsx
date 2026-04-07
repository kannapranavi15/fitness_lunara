import { useState } from "react";
import { auth, db } from "../firebase";
import { doc, setDoc } from "firebase/firestore";
import { uploadToCloudinary } from "../utils/cloudinary";
import { useNavigate } from "react-router-dom";

const Profile = () => {
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: "",
    age: "",
    gender: "",
    height: "",
    weight: "",
    healthConditions: "",
    goal: "",
  });

  const [frontImage, setFrontImage] = useState<File | null>(null);
  const [sideImage, setSideImage] = useState<File | null>(null);
  const [backImage, setBackImage] = useState<File | null>(null);

  const [loading, setLoading] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSingleImageChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    type: "front" | "side" | "back"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (type === "front") setFrontImage(file);
    if (type === "side") setSideImage(file);
    if (type === "back") setBackImage(file);
  };

  const handleSubmit = async () => {
    if (!auth.currentUser) {
      alert("User not logged in");
      return;
    }

    if (!frontImage || !sideImage || !backImage) {
      alert("Please upload front, side, and back view images");
      return;
    }

    try {
      setLoading(true);

      const [frontUrl, sideUrl, backUrl] = await Promise.all([
        uploadToCloudinary(frontImage),
        uploadToCloudinary(sideImage),
        uploadToCloudinary(backImage),
      ]);

      await setDoc(doc(db, "users", auth.currentUser.uid), {
        ...form,
        age: Number(form.age),
        height: Number(form.height),
        weight: Number(form.weight),
        healthConditions: form.healthConditions
          ? form.healthConditions.split(",").map((item) => item.trim())
          : [],
        bodyImages: {
          front: frontUrl,
          side: sideUrl,
          back: backUrl,
        },
        createdAt: new Date(),
      });

      alert("Profile saved successfully ✅");
      navigate("/dashboard");
    } catch (err) {
      console.error(err);
      alert("Something went wrong ❌");
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    "border border-[#2a2a2a] bg-[#0f0f0f] text-white p-3 w-full outline-none";
  const labelClass =
    "block text-sm tracking-widest uppercase text-[#aaa] font-semibold mb-2";

  return (
    <div className="min-h-screen bg-[#080808] text-white px-4 py-10">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="bg-[#0f0f0f] border border-[#1e1e1e] p-8 relative">
          <div className="absolute top-0 left-0 w-16 h-[3px] bg-[#b4ff50]" />
          <p className="text-xs tracking-[0.25em] uppercase text-[#777] mb-2">
            Complete your details
          </p>
          <h1 className="text-3xl font-black tracking-widest uppercase">
            Profile Setup
          </h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className={labelClass}>Name</label>
            <input
              name="name"
              placeholder="Enter your name"
              onChange={handleChange}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Age</label>
            <input
              name="age"
              placeholder="Enter your age"
              onChange={handleChange}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Gender</label>
            <input
              name="gender"
              placeholder="Enter your gender"
              onChange={handleChange}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Height (cm)</label>
            <input
              name="height"
              placeholder="Enter your height"
              onChange={handleChange}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Weight (kg)</label>
            <input
              name="weight"
              placeholder="Enter your weight"
              onChange={handleChange}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Goal</label>
            <input
              name="goal"
              placeholder="Weight loss / Muscle gain / General fitness"
              onChange={handleChange}
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label className={labelClass}>Health Conditions</label>
          <input
            name="healthConditions"
            placeholder="Comma separated (example: knee pain, back pain)"
            onChange={handleChange}
            className={inputClass}
          />
        </div>

        <div className="bg-[#0f0f0f] border border-[#1e1e1e] p-8 space-y-6">
          <div>
            <p className="text-sm tracking-[0.2em] uppercase text-[#aaa] font-semibold mb-2">
              Upload Body Images
            </p>
            <p className="text-sm text-[#777] leading-relaxed">
              Please upload 3 full-body images of the same person:
              <br />
              1. Front view
              <br />
              2. Side view
              <br />
              3. Back view
              <br />
              Make sure full body is visible, lighting is clear, and background is simple.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div>
              <label className={labelClass}>Front View</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleSingleImageChange(e, "front")}
                className={inputClass}
              />
              {frontImage && (
                <p className="text-xs text-[#777] mt-2">{frontImage.name}</p>
              )}
            </div>

            <div>
              <label className={labelClass}>Side View</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleSingleImageChange(e, "side")}
                className={inputClass}
              />
              {sideImage && (
                <p className="text-xs text-[#777] mt-2">{sideImage.name}</p>
              )}
            </div>

            <div>
              <label className={labelClass}>Back View</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleSingleImageChange(e, "back")}
                className={inputClass}
              />
              {backImage && (
                <p className="text-xs text-[#777] mt-2">{backImage.name}</p>
              )}
            </div>
          </div>
        </div>

        <button
          onClick={handleSubmit}
          disabled={loading}
          className="w-full bg-[#b4ff50] text-[#080808] font-black text-lg tracking-widest uppercase py-4 hover:bg-[#c8ff6e] transition-all"
        >
          {loading ? "Saving..." : "Save Profile"}
        </button>
      </div>
    </div>
  );
};

export default Profile;