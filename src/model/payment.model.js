import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
    },

    transactionId: {
      type: String,
      required: true,
      unique: true,
      immutable: true,
    },

    amount: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
    },

    currency: {
      type: String,
      enum: ["INR"],
      default: "INR",
    },

    provider: {
      type: String,
      enum: ["mock"],
      default: "mock",
    },

    status: {
      type: String,
      enum: ["created", "success", "failed", "refunded"],
      default: "created",
    },

    failureReason: {
      type: String,
      trim: true,
      maxlength: 500,
    },

    processedAt: {
      type: Date,
    },

    refundedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  },
);

// Optimize customer payment history
paymentSchema.index({
  user: 1,
  createdAt: -1,
});

// Optimize booking payment history
paymentSchema.index({
  booking: 1,
  createdAt: -1,
});

// Prevent multiple successful or refunded payments
// for the same booking
paymentSchema.index(
  { booking: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ["success", "refunded"] },
    },
  },
);

const Payment = mongoose.model("Payment", paymentSchema);

export default Payment;
