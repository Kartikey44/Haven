import express from "express";
import { checkAvailability } from "../controllers/availability.controller.js";

const router = express.Router();

router.get("/", checkAvailability);

export default router;
