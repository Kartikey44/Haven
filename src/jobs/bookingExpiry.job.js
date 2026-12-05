import cron from "node-cron";
import { expirePendingBookings } from "../controllers/bookingExpiry.controller.js";

let isRunning = false;
let scheduledTask = null;

const runBookingExpiry = async () => {
  // Prevent overlapping executions
  if (isRunning) {
    return;
  }

  isRunning = true;

  try {
    await expirePendingBookings();
  } catch (error) {
    console.error("Booking expiry job error:", error.message);
  } finally {
    isRunning = false;
  }
};

const startBookingExpiryJob = () => {
  // Prevent duplicate scheduler registration
  if (scheduledTask) {
    return scheduledTask;
  }

  // Execute every minute
  scheduledTask = cron.schedule("* * * * *", runBookingExpiry);

  // Process expired bookings immediately on server startup
  void runBookingExpiry();

  console.log("Booking expiry job started successfully.");

  return scheduledTask;
};

export const stopBookingExpiryJob = () => {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;

    console.log("Booking expiry job stopped.");
  }
};

export default startBookingExpiryJob;