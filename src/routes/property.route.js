import express from "express";

import {
  createProperty,
  getAllProperties,
  getPropertyById,
  updateProperty,
  deleteProperty,
  getMyProperties,
} from "../controllers/property.controller.js";

import { protect, authorizeRoles } from "../middleware/auth.middleware.js";

const router = express.Router();

// Public routes
router.get("/", getAllProperties);
router.get("/:id", getPropertyById);

// Owner-only routes
router.post("/", protect, authorizeRoles("owner"), createProperty);

router.get("/my-properties", protect, authorizeRoles("owner"), getMyProperties);

router.put("/:id", protect, authorizeRoles("owner"), updateProperty);

router.delete("/:id", protect, authorizeRoles("owner"), deleteProperty);

export default router;
