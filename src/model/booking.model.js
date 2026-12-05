import mongoose from "mongoose";

const bookingSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    property: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Property",
      required: true,
    },

    room: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Room",
      required: true,
    },

    checkIn: {
      type: Date,
      required: true,
    },

    checkOut: {
      type: Date,
      required: true,
    },

    guests: {
      type: Number,
      required: true,
      min: 1,
    },

    roomsBooked: {
      type: Number,
      required: true,
      min: 1,
    },

    numberOfNights: {
      type: Number,
      required: true,
      min: 1,
    },

    // Price snapshot at the time of booking
    pricePerNight: {
      type: Number,
      required: true,
      min: 0,
    },

    totalPrice: {
      type: Number,
      required: true,
      min: 0,
    },

    status: {
      type: String,
      enum: ["pending", "confirmed", "cancelled", "completed", "expired"],
      default: "pending",
    },

    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "refunded"],
      default: "pending",
    },

    paymentMethod: {
      type: String,
      enum: ["online", "cash"],
    },

    // Online payment deadline
    expiresAt: {
      type: Date,
      default: null,
    },

    cancellationReason: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  {
    timestamps: true,
  },
);

// Check-out must be after check-in
bookingSchema.pre("validate", function () {
  if (this.checkIn && this.checkOut) {
    if (this.checkOut <= this.checkIn) {
      this.invalidate(
        "checkOut",
        "Check-out date must be after check-in date.",
      );
    }
  }
});

// Indexes for booking queries and availability checks
bookingSchema.index({
  user: 1,
  createdAt: -1,
});

bookingSchema.index({
  property: 1,
  createdAt: -1,
});

bookingSchema.index({
  room: 1,
  checkIn: 1,
  checkOut: 1,
  status: 1,
});

// Index for automatic expiry lookup
bookingSchema.index({
  status: 1,
  paymentStatus: 1,
  expiresAt: 1,
});

const Booking = mongoose.model("Booking", bookingSchema);

export default Booking;
