import mongoose from "mongoose";
import Room from "../model/room.model.js";
import Property from "../model/property.model.js";
import RoomInventory from "../model/roomInventory.model.js";

export const checkAvailability = async (req, res) => {
  try {
    const { roomId, checkIn, checkOut, rooms = 1 } = req.query;

    if (!roomId || !checkIn || !checkOut) {
      return res.status(400).json({
        success: false,
        message: "Room ID, check-in and check-out dates are required.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(roomId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid room ID.",
      });
    }

    const roomsRequested = Number(rooms);

    if (
      !Number.isInteger(roomsRequested) ||
      roomsRequested < 1 ||
      roomsRequested > 20
    ) {
      return res.status(400).json({
        success: false,
        message: "Rooms must be an integer between 1 and 20.",
      });
    }

    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

    if (!dateRegex.test(checkIn) || !dateRegex.test(checkOut)) {
      return res.status(400).json({
        success: false,
        message: "Dates must use YYYY-MM-DD format.",
      });
    }

    const startDate = new Date(`${checkIn}T00:00:00.000Z`);
    const endDate = new Date(`${checkOut}T00:00:00.000Z`);

    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      startDate.toISOString().slice(0, 10) !== checkIn ||
      endDate.toISOString().slice(0, 10) !== checkOut
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid calendar date.",
      });
    }

    if (startDate < new Date(new Date().toISOString().slice(0, 10))) {
      return res.status(400).json({
        success: false,
        message: "Check-in date cannot be in the past.",
      });
    }

    if (endDate <= startDate) {
      return res.status(400).json({
        success: false,
        message: "Check-out must be after check-in.",
      });
    }

    const room = await Room.findById(roomId);

    if (!room || room.status !== "active") {
      return res.status(404).json({
        success: false,
        message: "Active room not found.",
      });
    }

    const property = await Property.findOne({
      _id: room.property,
      status: "published",
    });

    if (!property) {
      return res.status(404).json({
        success: false,
        message: "Published property not found.",
      });
    }

    const numberOfNights = (endDate - startDate) / (1000 * 60 * 60 * 24);

    if (numberOfNights > 90) {
      return res.status(400).json({
        success: false,
        message: "Maximum booking duration is 90 nights.",
      });
    }

    const inventory = await RoomInventory.find({
      room: roomId,
      date: {
        $gte: startDate,
        $lt: endDate,
      },
    }).sort({ date: 1 });

    const inventoryByDate = new Map(
      inventory.map((item) => [item.date.toISOString().slice(0, 10), item]),
    );

    const dailyAvailability = [];

    for (let i = 0; i < numberOfNights; i++) {
      const date = new Date(startDate);
      date.setUTCDate(date.getUTCDate() + i);

      const dateKey = date.toISOString().slice(0, 10);
      const inventoryRecord = inventoryByDate.get(dateKey);

      // Before inventory is initialized, use room category capacity.
      const totalRooms = inventoryRecord?.totalRooms ?? room.totalRooms;

      const bookedRooms = inventoryRecord?.bookedRooms ?? 0;

      const availableRooms = Math.max(0, totalRooms - bookedRooms);

      dailyAvailability.push({
        date: dateKey,
        totalRooms,
        bookedRooms,
        availableRooms,
        available: availableRooms >= roomsRequested,
      });
    }

    const availableRooms = Math.min(
      ...dailyAvailability.map((day) => day.availableRooms),
    );

    return res.status(200).json({
      success: true,
      room: {
        _id: room._id,
        name: room.name,
        pricePerNight: room.pricePerNight,
        totalRooms: room.totalRooms,
      },
      checkIn,
      checkOut,
      numberOfNights,
      roomsRequested,
      availableRooms,
      isAvailable: dailyAvailability.every((day) => day.available),
      dailyAvailability,
    });
  } catch (error) {
    console.error("Check availability error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to check room availability.",
    });
  }
};
