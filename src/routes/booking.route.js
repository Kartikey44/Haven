import express from "express";

import {
  createBooking,
  getMyBookings,
  getBookingById,
  cancelBooking,
  getOwnerBookings,
  updateBookingStatus,
} from "../controllers/booking.controller.js";

import { protect, authorizeRoles } from "../middleware/auth.middleware.js";

const router = express.Router();

// Customer routes
router.post("/", protect, authorizeRoles("customer"), createBooking);

router.get("/my-bookings", protect, authorizeRoles("customer"), getMyBookings);

router.put("/:id/cancel", protect, authorizeRoles("customer"), cancelBooking);

// // Owner routes
router.get("/owner", protect, authorizeRoles("owner"), getOwnerBookings);

router.put(
  "/:id/status",
  protect,
  authorizeRoles("owner"),
  updateBookingStatus,
);

// Common authenticated route
router.get("/:id", protect, getBookingById);

export default router;