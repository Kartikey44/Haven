import express from "express";

import {
  registerUser,
  loginUser,
  logoutUser,
  profileUser,
  updateProfile,
  deleteAccount,
  forgetPassword,
} from "../controllers/user.controller.js";

import { protect } from "../middleware/auth.middleware.js";

const router = express.Router();

// Public routes
router.post("/register", registerUser);
router.post("/login", loginUser);

// Protected routes
router.post("/logout", protect, logoutUser);
router.get("/profile", protect, profileUser);
router.put("/profile", protect, updateProfile);
router.patch("/change-password", protect, forgetPassword);
router.delete("/profile", protect, deleteAccount);

export default router;
