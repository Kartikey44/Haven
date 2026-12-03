import express from "express";

import {
  createRoom,
  getRoomsByProperty,
  getRoomById,
  updateRoom,
  deleteRoom,
} from "../controllers/room.controller.js";

import { protect, authorizeRoles } from "../middleware/auth.middleware.js";

const router = express.Router();

// Get all rooms belonging to a property
router.get("/property/:propertyId", getRoomsByProperty);

// Create a room for a property
router.post(
  "/property/:propertyId",
  protect,
  authorizeRoles("owner"),
  createRoom,
);

// Get room details
router.get("/:id", getRoomById);

// Update room
router.put("/:id", protect, authorizeRoles("owner"), updateRoom);

// Delete room
router.delete("/:id", protect, authorizeRoles("owner"), deleteRoom);

export default router;
