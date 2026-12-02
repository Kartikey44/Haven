import express from "express";

import {
  createProperty,
  getAllProperties,
  getPropertyById,
  getMyProperties,
  updateProperty,
  deleteProperty,
} from "../controllers/property.controller.js";

import { protect, authorizeRoles } from "../middleware/auth.middleware.js";

const router = express.Router();

router.get("/", getAllProperties);

// Owner's properties — keep before /:id
router.get("/my-properties", protect, authorizeRoles("owner"), getMyProperties);

router.get("/:id", getPropertyById);

router.post("/", protect, authorizeRoles("owner"), createProperty);

router.put("/:id", protect, authorizeRoles("owner"), updateProperty);

router.delete("/:id", protect, authorizeRoles("owner"), deleteProperty);

export default router;
