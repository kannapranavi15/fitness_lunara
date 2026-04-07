const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    firebaseUid: { type: String, required: true, unique: true },
    name: String,
    age: Number,
    gender: String,
    height: Number, // cm
    weight: Number, // kg
    healthConditions: [String],
    goal: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
