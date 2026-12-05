import mongoose from "mongoose";
import Booking from "../model/booking.model.js";
import { releaseRoomInventory } from "../services/inventory.service.js";

export const expirePendingBookings = async () => {
  const now = new Date();

  // Find expired unpaid online bookings
  const expiredBookings = await Booking.find({
    status: "pending",
    paymentStatus: { $in: ["pending", "failed"] },
    paymentMethod: "online",
    expiresAt: {
      $ne: null,
      $lte: now,
    },
  })
    .select("_id")
    .sort({ expiresAt: 1 })
    .limit(100);

  let expiredCount = 0;
  let failedCount = 0;

  for (const candidate of expiredBookings) {
    let session;

    try {
      session = await mongoose.startSession();

      const wasExpired = await session.withTransaction(async () => {
        // Recheck booking inside the transaction
        const booking = await Booking.findOne({
          _id: candidate._id,
          status: "pending",
          paymentStatus: { $in: ["pending", "failed"] },
          paymentMethod: "online",
          expiresAt: {
            $ne: null,
            $lte: new Date(),
          },
        }).session(session);

        // Skip already processed bookings
        if (!booking) {
          return false;
        }

        // Release reserved room inventory
        await releaseRoomInventory({
          roomId: booking.room,
          checkIn: booking.checkIn,
          checkOut: booking.checkOut,
          roomsBooked: booking.roomsBooked,
          session,
        });

        // Update booking status
        booking.status = "expired";

        await booking.save({ session });

        return true;
      });

      // Increment only after successful transaction
      if (wasExpired) {
        expiredCount++;

        console.log(`Booking expired: ${candidate._id}`);
      }
    } catch (error) {
      failedCount++;

      console.error(
        `Failed to expire booking ${candidate._id}:`,
        error.message,
      );
    } finally {
      if (session) {
        await session.endSession();
      }
    }
  }

  if (expiredCount > 0 || failedCount > 0) {
    console.log(
      `Booking expiry: ${expiredCount} expired, ${failedCount} failed.`,
    );
  }

  return {
    checked: expiredBookings.length,
    expired: expiredCount,
    failed: failedCount,
  };
};
