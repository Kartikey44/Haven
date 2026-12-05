import dotenv from "dotenv";
import app from "./app.js";
import connectDB from "./src/config/db.js";
import startBookingExpiryJob from "./src/jobs/bookingExpiry.job.js";

dotenv.config();

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();

    // Start automatic booking expiry
    startBookingExpiryJob();

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup error:", error.message);
    process.exit(1);
  }
};

startServer();
