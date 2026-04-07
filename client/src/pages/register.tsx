import { createUserWithEmailAndPassword } from "firebase/auth";
import { auth } from "../firebase";
import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";

const Register = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const navigate = useNavigate();

  const handleRegister = async () => {
    try {
      await createUserWithEmailAndPassword(auth, email, password);
      alert("Account created");
      navigate("/profile");
    } catch (error: any) {
      alert(error.message);
    }
  };

  return (
    <div className="min-h-screen bg-[#080808] flex items-center justify-center px-4">

      {/* Card */}
      <div className="w-full max-w-lg bg-[#0f0f0f] border border-[#1e1e1e] px-14 py-16 relative">

        {/* Top accent bar */}
        <div className="absolute top-0 left-0 w-16 h-[3px] bg-[#b4ff50]" />

        {/* Brand */}
        <h1 className="font-black text-5xl tracking-widest text-white uppercase mb-1">
          LUNARA<span className="text-[#b4ff50]">.</span>FIT
        </h1>
        <p className="text-sm tracking-[0.2em] uppercase text-gray-500 mb-2 font-light">
          Create your account
        </p>
        <p className="text-xs tracking-wide text-gray-600 mb-12 font-light">
          Join thousands already crushing their goals
        </p>

        {/* Email Field */}
        <div className="mb-6">
          <label className="block text-xs tracking-[0.2em] uppercase text-gray-400 font-medium mb-2">
            Email
          </label>
          <input
            type="email"
            placeholder="you@example.com"
            onChange={(e) => setEmail(e.target.value)}
            className="w-full bg-[#141414] border border-[#2a2a2a] text-gray-100 text-base font-light px-5 py-4 outline-none placeholder-gray-600 focus:border-[#b4ff50] transition-colors duration-200"
          />
        </div>

        {/* Password Field */}
        <div className="mb-8">
          <label className="block text-xs tracking-[0.2em] uppercase text-gray-400 font-medium mb-2">
            Password
          </label>
          <input
            type="password"
            placeholder="••••••••"
            onChange={(e) => setPassword(e.target.value)}
            className="w-full bg-[#141414] border border-[#2a2a2a] text-gray-100 text-base font-light px-5 py-4 outline-none placeholder-gray-600 focus:border-[#b4ff50] transition-colors duration-200"
          />
        </div>

        {/* Register Button */}
        <button
          onClick={handleRegister}
          className="w-full bg-[#b4ff50] text-[#080808] font-black text-lg tracking-widest uppercase py-5 hover:bg-[#c8ff6e] active:scale-[0.99] transition-all duration-150"
        >
          Create Account
        </button>

        {/* Divider */}
        <div className="w-full h-px bg-[#1a1a1a] mt-10 mb-8" />

        {/* Login Link */}
        <p className="text-center text-sm text-gray-500 font-light tracking-wide">
          Already have an account?{" "}
          <Link to="/" className="text-[#b4ff50] font-semibold hover:opacity-70 transition-opacity">
            Login
          </Link>
        </p>
      </div>
    </div>
  );
};

export default Register;