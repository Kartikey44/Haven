import mongoose from "mongoose";

import Booking from "../model/booking.model.js";
import Room from "../model/room.model.js";
import Property from "../model/property.model.js";

// ============================================
// 1. CREATE BOOKING
// ============================================

export const createBooking = async (req, res) => {
  try {
    const { roomId, checkIn, checkOut, guests, roomsBooked, paymentMethod } =
      req.body;

    // Validate required fields
    if (
      !roomId ||
      !checkIn ||
      !checkOut ||
      guests === undefined ||
      roomsBooked === undefined
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required booking details.",
      });
    }

    // Validate room ID
    if (!mongoose.Types.ObjectId.isValid(roomId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid room ID.",
      });
    }

    // Validate date format
    const isValidDate = (date) => {
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return false;
      }

      const parsedDate = new Date(`${date}T00:00:00.000Z`);

      return (
        !Number.isNaN(parsedDate.getTime()) &&
        parsedDate.toISOString().slice(0, 10) === date
      );
    };

    if (!isValidDate(checkIn) || !isValidDate(checkOut)) {
      return res.status(400).json({
        success: false,
        message: "Please provide valid dates in YYYY-MM-DD format.",
      });
    }

    const checkInDate = new Date(`${checkIn}T00:00:00.000Z`);
    const checkOutDate = new Date(`${checkOut}T00:00:00.000Z`);

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    // Validate booking dates
    if (checkInDate < today) {
      return res.status(400).json({
        success: false,
        message: "Check-in date cannot be in the past.",
      });
    }

    if (checkOutDate <= checkInDate) {
      return res.status(400).json({
        success: false,
        message: "Check-out date must be after check-in date.",
      });
    }

    // Validate guests and rooms
    const guestCount = Number(guests);
    const roomCount = Number(roomsBooked);

    if (
      !Number.isInteger(guestCount) ||
      !Number.isInteger(roomCount) ||
      guestCount < 1 ||
      roomCount < 1
    ) {
      return res.status(400).json({
        success: false,
        message: "Guests and rooms must be positive integers.",
      });
    }

    // Validate payment method
    if (
      paymentMethod !== undefined &&
      !["online", "cash"].includes(paymentMethod)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment method.",
      });
    }

    // Find active room
    const room = await Room.findOne({
      _id: roomId,
      status: "active",
    });

    if (!room) {
      return res.status(404).json({
        success: false,
        message: "Room not found or inactive.",
      });
    }

    // Check published property
    const property = await Property.findOne({
      _id: room.property,
      status: "published",
    });

    if (!property) {
      return res.status(404).json({
        success: false,
        message: "Property not found or unavailable.",
      });
    }

    // Validate room capacity
    const maxGuests = room.capacity * roomCount;

    if (guestCount > maxGuests) {
      return res.status(400).json({
        success: false,
        message: `Maximum capacity for ${roomCount} room(s) is ${maxGuests} guests.`,
      });
    }

    // Validate total inventory
    if (roomCount > room.totalRooms) {
      return res.status(400).json({
        success: false,
        message: "Requested rooms exceed total room inventory.",
      });
    }

    // Find bookings overlapping the requested dates
    const existingBookings = await Booking.find({
      room: roomId,
      status: { $in: ["pending", "confirmed"] },
      checkIn: { $lt: checkOutDate },
      checkOut: { $gt: checkInDate },
    }).select("checkIn checkOut roomsBooked");

    // Calculate maximum occupancy on each requested night
    let minimumAvailableRooms = room.totalRooms;

    for (
      let night = checkInDate.getTime();
      night < checkOutDate.getTime();
      night += 24 * 60 * 60 * 1000
    ) {
      const currentNight = night;

      const reservedRooms = existingBookings.reduce((total, booking) => {
        const bookingStart = booking.checkIn.getTime();
        const bookingEnd = booking.checkOut.getTime();

        if (bookingStart <= currentNight && bookingEnd > currentNight) {
          return total + booking.roomsBooked;
        }

        return total;
      }, 0);

      const availableRooms = room.totalRooms - reservedRooms;

      minimumAvailableRooms = Math.min(minimumAvailableRooms, availableRooms);
    }

    if (roomCount > minimumAvailableRooms) {
      return res.status(409).json({
        success: false,
        message: "Not enough rooms available for the selected dates.",
        availableRooms: Math.max(0, minimumAvailableRooms),
      });
    }

    // Calculate nights and total price
    const numberOfNights =
      (checkOutDate.getTime() - checkInDate.getTime()) / (24 * 60 * 60 * 1000);

    const pricePerNight = room.pricePerNight;

    const totalPrice = pricePerNight * numberOfNights * roomCount;

    // Create booking
    const booking = await Booking.create({
      user: req.user._id,
      property: room.property,
      room: room._id,
      checkIn: checkInDate,
      checkOut: checkOutDate,
      guests: guestCount,
      roomsBooked: roomCount,
      numberOfNights,
      pricePerNight,
      totalPrice,
      paymentMethod,
      status: "pending",
      paymentStatus: "pending",
    });

    return res.status(201).json({
      success: true,
      message: "Booking created successfully.",
      booking,
    });
  } catch (error) {
    console.error("Create booking error:", error);

    if (error.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to create booking.",
    });
  }
};

// ============================================
// 2. GET MY BOOKINGS
// ============================================

export const getMyBookings = async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);

    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 10),
    );

    const skip = (page - 1) * limit;

    // Fetch customer bookings and total count
    const [bookings, totalBookings] = await Promise.all([
      Booking.find({
        user: req.user._id,
      })
        .populate("property", "title location images")
        .populate("room", "name bedType capacity pricePerNight images")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),

      Booking.countDocuments({
        user: req.user._id,
      }),
    ]);

    return res.status(200).json({
      success: true,
      message: "Your bookings fetched successfully.",

      pagination: {
        totalBookings,
        currentPage: page,
        totalPages: Math.ceil(totalBookings / limit),
        limit,
      },

      bookings,
    });
  } catch (error) {
    console.error("Get my bookings error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch your bookings.",
    });
  }
};

// ============================================
// 3. GET BOOKING BY ID
// ============================================

export const getBookingById = async (req, res) => {
  try {
    const { id } = req.params;

    // Validate booking ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking ID.",
      });
    }

    // Find booking and populate related documents
    const booking = await Booking.findById(id)
      .populate("user", "firstName lastName email profileImage")
      .populate("property", "title location images owner")
      .populate("room", "name bedType capacity pricePerNight images");

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Booking not found.",
      });
    }

    // Check customer ownership
    if (req.user.role === "customer") {
      const bookingUserId = booking.user?._id?.toString();

      if (bookingUserId !== req.user._id.toString()) {
        return res.status(403).json({
          success: false,
          message: "You are not authorized to view this booking.",
        });
      }
    }

    // Check property ownership for owner
    else if (req.user.role === "owner") {
      const propertyOwnerId = booking.property?.owner?.toString();

      if (propertyOwnerId !== req.user._id.toString()) {
        return res.status(403).json({
          success: false,
          message: "You are not authorized to view this booking.",
        });
      }
    }

    // Admin can access all bookings
    else if (req.user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Access denied.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Booking details fetched successfully.",
      booking,
    });
  } catch (error) {
    console.error("Get booking by ID error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch booking details.",
    });
  }
};

export const cancelBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { cancellationReason } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking ID.",
      });
    }

    const booking = await Booking.findOne({
      _id: id,
      user: req.user._id,
    });

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Booking not found.",
      });
    }

    if (!["pending", "confirmed"].includes(booking.status)) {
      return res.status(400).json({
        success: false,
        message: `Booking cannot be cancelled because its status is ${booking.status}.`,
      });
    }

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const checkInDate = new Date(booking.checkIn);
    checkInDate.setUTCHours(0, 0, 0, 0);

    if (checkInDate <= today) {
      return res.status(400).json({
        success: false,
        message: "Booking cannot be cancelled on or after the check-in date.",
      });
    }

    if (
      cancellationReason !== undefined &&
      (typeof cancellationReason !== "string" ||
        cancellationReason.trim().length > 500)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Cancellation reason must be a string of up to 500 characters.",
      });
    }

    booking.status = "cancelled";
    booking.cancellationReason = cancellationReason?.trim() || "";

    await booking.save();

    return res.status(200).json({
      success: true,
      message: "Booking cancelled successfully.",
      booking,
    });
  } catch (error) {
    console.error("Cancel booking error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to cancel booking.",
    });
  }
};

export const getOwnerBookings = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, parseInt(req.query.limit, 10) || 10),
    );
    const skip = (page - 1) * limit;

    // Find all properties owned by the logged-in owner
    const properties = await Property.find({
      owner: req.user._id,
    }).select("_id");

    const propertyIds = properties.map((property) => property._id);

    if (propertyIds.length === 0) {
      return res.status(200).json({
        success: true,
        message: "No properties found for this owner.",
        bookings: [],
        pagination: {
          totalBookings: 0,
          currentPage: page,
          totalPages: 0,
          limit,
        },
      });
    }

    // Fetch bookings associated with owner's properties
    const [bookings, totalBookings] = await Promise.all([
      Booking.find({
        property: { $in: propertyIds },
      })
        .populate("user", "firstName lastName email profileImage")
        .populate("property", "title location images")
        .populate("room", "name bedType capacity pricePerNight")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),

      Booking.countDocuments({
        property: { $in: propertyIds },
      }),
    ]);

    return res.status(200).json({
      success: true,
      message: "Owner bookings fetched successfully.",
      bookings,
      pagination: {
        totalBookings,
        currentPage: page,
        totalPages: Math.ceil(totalBookings / limit),
        limit,
      },
    });
  } catch (error) {
    console.error("Get owner bookings error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch owner bookings.",
    });
  }
};

export const updateBookingStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking ID.",
      });
    }

    if (!["confirmed", "completed"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status. Allowed values: confirmed, completed.",
      });
    }

    const booking = await Booking.findById(id);

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Booking not found.",
      });
    }

    // Verify that the logged-in owner owns this booking's property
    const property = await Property.findOne({
      _id: booking.property,
      owner: req.user._id,
    });

    if (!property) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to update this booking.",
      });
    }

    // Validate status transitions
    const allowedTransitions = {
      pending: ["confirmed"],
      confirmed: ["completed"],
      cancelled: [],
      completed: [],
    };

    if (!allowedTransitions[booking.status]?.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot change booking status from ${booking.status} to ${status}.`,
      });
    }

    // Prevent completing a stay before checkout
    if (status === "completed" && new Date() < booking.checkOut) {
      return res.status(400).json({
        success: false,
        message: "Booking can only be completed after the check-out date.",
      });
    }

    // Confirm online bookings only after payment is verified
    if (
      status === "confirmed" &&
      booking.paymentMethod === "online" &&
      booking.paymentStatus !== "paid"
    ) {
      return res.status(400).json({
        success: false,
        message: "Online booking must be paid before confirmation.",
      });
    }

    booking.status = status;

    await booking.save();

    return res.status(200).json({
      success: true,
      message: `Booking ${status} successfully.`,
      booking,
    });
  } catch (error) {
    console.error("Update booking status error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update booking status.",
    });
  }
};
