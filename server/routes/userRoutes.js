const express = require("express");
const router = express.Router();
const User = require("../models/user");

router.post("/profile", async (req, res) => {
  try {
    const user = await User.create(req.body);
    res.status(201).json(user);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

module.exports = router;
