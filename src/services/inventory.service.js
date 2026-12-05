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
