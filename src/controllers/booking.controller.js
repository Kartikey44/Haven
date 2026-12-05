import mongoose from "mongoose";
import Booking from "../model/booking.model.js";
import Room from "../model/room.model.js";
import Property from "../model/property.model.js";
import User from "../model/user.model.js";

import {
  reserveRoomInventory,
  releaseRoomInventory,
} from "../services/inventory.service.js";
// ============================================
// 1. CREATE BOOKING
// ============================================



export const createBooking = async (req, res) => {
  let session;

  try {
    const { roomId, checkIn, checkOut, guests, roomsBooked, paymentMethod } =
      req.body;

    // Validate required fields
    if (
      !roomId ||
      !checkIn ||
      !checkOut ||
      guests === undefined ||
      roomsBooked === undefined ||
      !paymentMethod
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

    // Calculate number of nights
    const numberOfNights =
      (checkOutDate.getTime() - checkInDate.getTime()) / (24 * 60 * 60 * 1000);

    if (numberOfNights > 90) {
      return res.status(400).json({
        success: false,
        message: "Booking cannot exceed 90 nights.",
      });
    }

    // Validate guests and rooms
    const guestCount = Number(guests);
    const roomCount = Number(roomsBooked);

    if (
      !Number.isSafeInteger(guestCount) ||
      !Number.isSafeInteger(roomCount) ||
      guestCount < 1 ||
      roomCount < 1 ||
      roomCount > 20
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Guests and rooms must be positive integers. Maximum 20 rooms per booking.",
      });
    }

    // Validate payment method
    if (!["online", "cash"].includes(paymentMethod)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment method.",
      });
    }

    // Start database session
    session = await mongoose.startSession();

    let booking;

    await session.withTransaction(async () => {
      // Find active room
      const room = await Room.findOne({
        _id: roomId,
        status: "active",
      }).session(session);

      if (!room) {
        const error = new Error("Room not found or inactive.");
        error.statusCode = 404;
        throw error;
      }

      // Check published property
      const property = await Property.findOne({
        _id: room.property,
        status: "published",
      }).session(session);

      if (!property) {
        const error = new Error("Property not found or unavailable.");
        error.statusCode = 404;
        throw error;
      }

      // Validate room capacity
      const maxGuests = room.capacity * roomCount;

      if (guestCount > maxGuests) {
        const error = new Error(
          `Maximum capacity for ${roomCount} room(s) is ${maxGuests} guests.`,
        );
        error.statusCode = 400;
        throw error;
      }

      // Validate total room inventory
      if (roomCount > room.totalRooms) {
        const error = new Error("Requested rooms exceed total room inventory.");
        error.statusCode = 400;
        throw error;
      }

      // Calculate booking price
      const pricePerNight = room.pricePerNight;

      const totalPrice = pricePerNight * numberOfNights * roomCount;

      // Reserve room inventory
      await reserveRoomInventory({
        room,
        checkIn: checkInDate,
        checkOut: checkOutDate,
        roomsBooked: roomCount,
        session,
      });

      // Set expiry for online payments only
      const expiresAt =
        paymentMethod === "online"
          ? new Date(Date.now() + 15 * 60 * 1000)
          : null;

      // Create booking
      const bookings = await Booking.create(
        [
          {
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
            expiresAt,
          },
        ],
        { session },
      );

      booking = bookings[0];
    });

    return res.status(201).json({
      success: true,
      message:
        paymentMethod === "online"
          ? "Booking created. Please complete payment within 15 minutes."
          : "Booking created successfully.",
      booking,
    });
  } catch (error) {
    console.error("Create booking error:", error);

    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Inventory conflict. Please retry your booking.",
      });
    }

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode ? error.message : "Unable to create booking.",
    });
  } finally {
    if (session) {
      await session.endSession();
    }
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
  let session;

  try {
    const { id } = req.params;
    const { cancellationReason } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking ID.",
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

    session = await mongoose.startSession();

    let cancelledBooking;

    await session.withTransaction(async () => {
      const booking = await Booking.findOne({
        _id: id,
        user: req.user._id,
      }).session(session);

      if (!booking) {
        const error = new Error("Booking not found.");
        error.statusCode = 404;
        throw error;
      }

      if (!["pending", "confirmed"].includes(booking.status)) {
        const error = new Error(
          `Booking cannot be cancelled because its status is ${booking.status}.`,
        );
        error.statusCode = 400;
        throw error;
      }

      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);

      const checkInDate = new Date(booking.checkIn);
      checkInDate.setUTCHours(0, 0, 0, 0);

      if (checkInDate <= today) {
        const error = new Error(
          "Booking cannot be cancelled on or after the check-in date.",
        );
        error.statusCode = 400;
        throw error;
      }

      // Release reserved inventory
      await releaseRoomInventory({
        roomId: booking.room,
        checkIn: booking.checkIn,
        checkOut: booking.checkOut,
        roomsBooked: booking.roomsBooked,
        session,
      });

      booking.status = "cancelled";
      booking.cancellationReason = cancellationReason?.trim() || "";

      await booking.save({ session });

      cancelledBooking = booking;
    });

    return res.status(200).json({
      success: true,
      message: "Booking cancelled and inventory released successfully.",
      booking: cancelledBooking,
    });
  } catch (error) {
    console.error("Cancel booking error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message:
        error.statusCode && error.statusCode < 500
          ? error.message
          : "Failed to cancel booking.",
    });
  } finally {
    if (session) {
      await session.endSession();
    }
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

    // Validate booking ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking ID.",
      });
    }

    // Validate requested status
    if (!["confirmed", "completed"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status. Allowed values: confirmed, completed.",
      });
    }

    // Find booking
    const booking = await Booking.findById(id);

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Booking not found.",
      });
    }

    // Verify property ownership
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

    // Allowed booking status transitions
    const allowedTransitions = {
      pending: ["confirmed"],
      confirmed: ["completed"],
      cancelled: [],
      completed: [],
      expired: [],
    };

    if (!allowedTransitions[booking.status]?.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot change booking status from ${booking.status} to ${status}.`,
      });
    }

    // Prevent completing a booking before checkout
    if (status === "completed" && new Date() < booking.checkOut) {
      return res.status(400).json({
        success: false,
        message: "Booking can only be completed after the check-out date.",
      });
    }

    // Online bookings are confirmed by payment processing
    if (status === "confirmed" && booking.paymentMethod !== "cash") {
      return res.status(400).json({
        success: false,
        message:
          "Online bookings are confirmed automatically after successful payment.",
      });
    }

    // Prevent confirmation of an outdated reservation
    if (status === "confirmed" && booking.checkOut <= new Date()) {
      return res.status(400).json({
        success: false,
        message: "A booking cannot be confirmed after its check-out date.",
      });
    }

    // Atomic conditional update
    const updatedBooking = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        property: property._id,
        status: booking.status,
        paymentStatus: booking.paymentStatus,
        paymentMethod: booking.paymentMethod,
      },
      {
        $set: {
          status,
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );

    // Another operation may have changed the booking
    if (!updatedBooking) {
      return res.status(409).json({
        success: false,
        message: "Booking status has changed. Please refresh and try again.",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Booking ${status} successfully.`,
      booking: updatedBooking,
    });
  } catch (error) {
    console.error("Update booking status error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update booking status.",
    });
  }
};

