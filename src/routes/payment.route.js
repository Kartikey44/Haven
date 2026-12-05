import express from "express";

import {
  createPayment,
  processMockPayment,
  getPaymentById,
  getPaymentHistory,
  refundPayment,
} from "../controllers/payment.controller.js";

import { protect, authorizeRoles } from "../middleware/auth.middleware.js";

const router = express.Router();

// Create payment attempt
router.post(
  "/create-order",
  protect,
  authorizeRoles("customer"),
  createPayment,
);

// Process simulated payment
router.post(
  "/:id/process",
  protect,
  authorizeRoles("customer"),
  processMockPayment,
);

// Get customer payment history
router.get("/history", protect, authorizeRoles("customer"), getPaymentHistory);

// Process simulated refund
router.post("/:id/refund", protect, authorizeRoles("customer"), refundPayment);

// Get payment details by ID
router.get("/:id", protect, authorizeRoles("customer"), getPaymentById);

export default router;
