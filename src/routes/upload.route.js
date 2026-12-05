import express from "express";

import {
  uploadProfileImageController,
  deleteProfileImageController,
  uploadPropertyImagesController,
  deletePropertyImageController,
  uploadRoomImagesController,
  deleteRoomImageController,
} from "../controllers/upload.controller.js";

import { protect, authorizeRoles } from "../middleware/auth.middleware.js";

import {
  uploadProfileImage,
  uploadPropertyImages,
  uploadRoomImages,
} from "../middleware/upload.middleware.js";

const router = express.Router();

// ==================== Profile Image Routes ====================

// Upload or replace profile image
router.put(
  "/profile",
  protect,
  uploadProfileImage,
  uploadProfileImageController,
);

// Delete profile image
router.delete("/profile", protect, deleteProfileImageController);

// ==================== Property Image Routes ====================

// Upload multiple property images
router.post(
  "/property/:id",
  protect,
  authorizeRoles("owner"),
  uploadPropertyImages,
  uploadPropertyImagesController,
);

// Delete a specific property image
router.delete(
  "/property/:id/:imageId",
  protect,
  authorizeRoles("owner"),
  deletePropertyImageController,
);

// ==================== Room Image Routes ====================

// Upload multiple room images
router.post(
  "/room/:id",
  protect,
  authorizeRoles("owner"),
  uploadRoomImages,
  uploadRoomImagesController,
);

// Delete a specific room image
router.delete(
  "/room/:id/:imageId",
  protect,
  authorizeRoles("owner"),
  deleteRoomImageController,
);

export default router;
