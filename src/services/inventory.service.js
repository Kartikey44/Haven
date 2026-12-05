import RoomInventory from "../model/roomInventory.model.js";

const DAY_IN_MS = 24 * 60 * 60 * 1000;

// ==================== Generate Booking Dates ====================

export const getBookingDates = (checkIn, checkOut) => {
  const dates = [];

  for (
    let timestamp = checkIn.getTime();
    timestamp < checkOut.getTime();
    timestamp += DAY_IN_MS
  ) {
    dates.push(new Date(timestamp));
  }

  return dates;
};

// ==================== Reserve Room Inventory ====================

export const reserveRoomInventory = async ({
  room,
  checkIn,
  checkOut,
  roomsBooked,
  session,
}) => {
  if (!session?.inTransaction()) {
    throw new Error("An active transaction is required.");
  }

  if (!Number.isSafeInteger(roomsBooked) || roomsBooked < 1) {
    const error = new Error("Invalid room quantity.");
    error.statusCode = 400;
    throw error;
  }

  const dates = getBookingDates(checkIn, checkOut);

  for (const date of dates) {
    // Initialize inventory for the selected date
    await RoomInventory.updateOne(
      {
        room: room._id,
        date,
      },
      {
        $setOnInsert: {
          room: room._id,
          date,
          totalRooms: room.totalRooms,
          bookedRooms: 0,
        },
      },
      {
        upsert: true,
        session,
      },
    );

    // Reserve only if sufficient rooms are available
    const result = await RoomInventory.updateOne(
      {
        room: room._id,
        date,
        $expr: {
          $lte: [{ $add: ["$bookedRooms", roomsBooked] }, "$totalRooms"],
        },
      },
      {
        $inc: {
          bookedRooms: roomsBooked,
        },
      },
      {
        session,
      },
    );

    if (result.modifiedCount !== 1) {
      const error = new Error(
        `Not enough rooms available on ${date.toISOString().split("T")[0]}.`,
      );

      error.statusCode = 409;
      throw error;
    }
  }
};

// ==================== Release Room Inventory ====================

export const releaseRoomInventory = async ({
  roomId,
  checkIn,
  checkOut,
  roomsBooked,
  session,
}) => {
  if (!session?.inTransaction()) {
    throw new Error("An active transaction is required.");
  }

  if (!Number.isSafeInteger(roomsBooked) || roomsBooked < 1) {
    throw new Error("Invalid room quantity.");
  }

  const dates = getBookingDates(checkIn, checkOut);

  for (const date of dates) {
    // Release reserved rooms without allowing negative inventory
    const result = await RoomInventory.updateOne(
      {
        room: roomId,
        date,
        bookedRooms: {
          $gte: roomsBooked,
        },
      },
      {
        $inc: {
          bookedRooms: -roomsBooked,
        },
      },
      {
        session,
      },
    );

    if (result.modifiedCount !== 1) {
      const error = new Error(
        `Unable to release inventory for ${date.toISOString().split("T")[0]}.`,
      );

      error.statusCode = 500;
      throw error;
    }
  }
};
