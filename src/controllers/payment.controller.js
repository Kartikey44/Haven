import crypto from "crypto";
import mongoose from "mongoose";
import Payment from "../model/payment.model.js";
import Booking from "../model/booking.model.js";




const mockEnabled = () =>
  process.env.NODE_ENV !== "production" &&
  process.env.PAYMENT_MOCK_ENABLED === "true";

const hasExpired = (booking) =>
  booking.status === "expired" ||
  (booking.paymentMethod === "online" &&
    (!booking.expiresAt || booking.expiresAt.getTime() <= Date.now()));



    

export const createPayment = async (req, res) => {
  try {
    // Disable mock payments in production
    if (!mockEnabled()) {
      return res.status(403).json({
        success: false,
        message: "Mock payments are disabled.",
      });
    }

    const { bookingId } = req.body;

    // Validate booking ID
    if (!bookingId || !mongoose.Types.ObjectId.isValid(bookingId)) {
      return res.status(400).json({
        success: false,
        message: "Valid booking ID is required.",
      });
    }

    // Find booking belonging to customer
    const booking = await Booking.findOne({
      _id: bookingId,
      user: req.user._id,
    });

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Booking not found.",
      });
    }

    // Check booking expiry
    if (
      booking.status === "expired" ||
      (booking.status === "pending" && hasExpired(booking))
    ) {
      return res.status(409).json({
        success: false,
        message: "Booking has expired. Please create a new booking.",
      });
    }

    // Check booking eligibility
    if (booking.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: "Payment is allowed only for pending bookings.",
      });
    }

    if (booking.paymentStatus === "paid") {
      return res.status(400).json({
        success: false,
        message: "This booking has already been paid.",
      });
    }

    if (booking.paymentMethod !== "online") {
      return res.status(400).json({
        success: false,
        message: "This booking is not configured for online payment.",
      });
    }

    // Prevent duplicate successful payments
    const successfulPayment = await Payment.findOne({
      booking: booking._id,
      status: "success",
    });

    if (successfulPayment) {
      return res.status(409).json({
        success: false,
        message: "A successful payment already exists for this booking.",
      });
    }

    // Recheck expiry before creating payment
    if (hasExpired(booking)) {
      return res.status(409).json({
        success: false,
        message: "Booking payment deadline has passed.",
      });
    }

    // Generate transaction ID
    const transactionId = `NIWAS-${crypto.randomUUID()}`;

    // Create payment record
    const payment = await Payment.create({
      user: req.user._id,
      booking: booking._id,
      transactionId,
      amount: booking.totalPrice,
      currency: "INR",
      provider: "mock",
      status: "created",
    });

    return res.status(201).json({
      success: true,
      message: "Payment initiated successfully.",
      payment: {
        _id: payment._id,
        transactionId: payment.transactionId,
        booking: payment.booking,
        amount: payment.amount,
        currency: payment.currency,
        status: payment.status,
        expiresAt: booking.expiresAt,
      },
    });
  } catch (error) {
    console.error("Create payment error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to initiate payment.",
    });
  }
};





export const processMockPayment = async (req, res) => {
  let session;

  try {
    // Disable mock payments in production
    if (!mockEnabled()) {
      return res.status(403).json({
        success: false,
        message: "Mock payments are disabled.",
      });
    }

    const { id } = req.params;
    const { outcome, failureReason } = req.body;

    // Validate payment ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment ID.",
      });
    }

    // Validate payment outcome
    if (!["success", "failed"].includes(outcome)) {
      return res.status(400).json({
        success: false,
        message: "Outcome must be success or failed.",
      });
    }

    // Validate failure reason
    if (
      failureReason !== undefined &&
      (typeof failureReason !== "string" || failureReason.trim().length > 500)
    ) {
      return res.status(400).json({
        success: false,
        message: "Failure reason must be a string of up to 500 characters.",
      });
    }

    session = await mongoose.startSession();

    let result;

    await session.withTransaction(async () => {
      // Find payment belonging to customer
      const payment = await Payment.findOne({
        _id: id,
        user: req.user._id,
      }).session(session);

      if (!payment) {
        const error = new Error("Payment not found.");
        error.statusCode = 404;
        throw error;
      }

      // Prevent processing an existing payment
      if (payment.status !== "created") {
        const error = new Error(
          `Payment cannot be processed because its status is ${payment.status}.`,
        );

        error.statusCode = 400;
        throw error;
      }

      // Find associated booking
      const booking = await Booking.findOne({
        _id: payment.booking,
        user: req.user._id,
      }).session(session);

      if (!booking) {
        const error = new Error("Associated booking not found.");
        error.statusCode = 404;
        throw error;
      }

      // Validate booking expiry
      if (
        booking.status === "expired" ||
        (booking.status === "pending" && hasExpired(booking))
      ) {
        const error = new Error(
          "Booking has expired. Payment cannot be processed.",
        );

        error.statusCode = 409;
        throw error;
      }

      // Validate booking status
      if (
        booking.status !== "pending" ||
        !["pending", "failed"].includes(booking.paymentStatus)
      ) {
        const error = new Error(
          "This booking is no longer eligible for payment.",
        );

        error.statusCode = 400;
        throw error;
      }

      // Validate payment integrity
      if (
        booking.paymentMethod !== "online" ||
        payment.provider !== "mock" ||
        payment.currency !== "INR" ||
        payment.amount !== booking.totalPrice
      ) {
        const error = new Error("Payment details do not match the booking.");

        error.statusCode = 409;
        throw error;
      }

      // Prevent duplicate successful payments
      const successfulPayment = await Payment.findOne({
        booking: booking._id,
        status: "success",
      }).session(session);

      if (successfulPayment) {
        const error = new Error(
          "A successful payment already exists for this booking.",
        );

        error.statusCode = 409;
        throw error;
      }

      // Final expiry validation
      if (hasExpired(booking)) {
        const error = new Error("Booking payment deadline has passed.");

        error.statusCode = 409;
        throw error;
      }

      payment.processedAt = new Date();

      // Process successful payment
      if (outcome === "success") {
        payment.status = "success";
        payment.failureReason = undefined;

        booking.paymentStatus = "paid";
        booking.status = "confirmed";
      } else {
        // Process failed payment
        payment.status = "failed";

        payment.failureReason =
          failureReason?.trim() || "Simulated payment failure.";

        booking.paymentStatus = "failed";
      }

      // Save payment and booking atomically
      await payment.save({ session });
      await booking.save({ session });

      result = {
        payment: {
          _id: payment._id,
          transactionId: payment.transactionId,
          amount: payment.amount,
          currency: payment.currency,
          status: payment.status,
          failureReason: payment.failureReason,
          processedAt: payment.processedAt,
        },

        booking: {
          _id: booking._id,
          status: booking.status,
          paymentStatus: booking.paymentStatus,
          expiresAt: booking.expiresAt,
        },
      };
    });

    return res.status(200).json({
      success: true,
      message:
        outcome === "success"
          ? "Mock payment successful. Booking confirmed."
          : "Mock payment failed.",
      ...result,
    });
  } catch (error) {
    console.error("Process mock payment error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Payment conflict. Please refresh the booking details.",
      });
    }

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : "Failed to process mock payment.",
    });
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};


export const getPaymentById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment ID.",
      });
    }

    const payment = await Payment.findOne({
      _id: id,
      user: req.user._id,
    }).populate({
      path: "booking",
      select:
        "checkIn checkOut guests roomsBooked numberOfNights totalPrice status paymentStatus paymentMethod expiresAt property room",
      populate: [
        {
          path: "property",
          select: "title location images",
        },
        {
          path: "room",
          select: "name bedType capacity",
        },
      ],
    });

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: "Payment not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Payment details fetched successfully.",
      payment,
    });
  } catch (error) {
    console.error("Get payment by ID error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch payment details.",
    });
  }
};

export const getPaymentHistory = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);

    const limit = Math.min(
      50,
      Math.max(1, parseInt(req.query.limit, 10) || 10),
    );

    const skip = (page - 1) * limit;

    const allowedStatuses = ["created", "success", "failed", "refunded"];

    const filter = {
      user: req.user._id,
    };

    if (req.query.status) {
      if (!allowedStatuses.includes(req.query.status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid payment status filter.",
        });
      }

      filter.status = req.query.status;
    }

    const [payments, totalPayments] = await Promise.all([
      Payment.find(filter)
        .populate({
          path: "booking",
          select:
            "checkIn checkOut totalPrice status paymentStatus paymentMethod expiresAt property room",
          populate: [
            {
              path: "property",
              select: "title location",
            },
            {
              path: "room",
              select: "name bedType",
            },
          ],
        })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),

      Payment.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      message: "Payment history fetched successfully.",
      payments,
      pagination: {
        totalPayments,
        currentPage: page,
        totalPages: Math.ceil(totalPayments / limit),
        limit,
      },
    });
  } catch (error) {
    console.error("Get payment history error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch payment history.",
    });
  }
};

export const refundPayment = async (req, res) => {
  let session;

  try {
    // Disable mock refunds in production
    if (
      process.env.NODE_ENV === "production" ||
      process.env.PAYMENT_MOCK_ENABLED !== "true"
    ) {
      return res.status(403).json({
        success: false,
        message: "Mock refunds are disabled.",
      });
    }

    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment ID.",
      });
    }

    session = await mongoose.startSession();

    let result;

    await session.withTransaction(async () => {
      const payment = await Payment.findOne({
        _id: id,
        user: req.user._id,
      }).session(session);

      if (!payment) {
        const error = new Error("Payment not found.");
        error.statusCode = 404;
        throw error;
      }

      if (payment.status === "refunded") {
        const error = new Error("This payment has already been refunded.");
        error.statusCode = 400;
        throw error;
      }

      if (payment.status !== "success") {
        const error = new Error("Only successful payments can be refunded.");
        error.statusCode = 400;
        throw error;
      }

      const booking = await Booking.findOne({
        _id: payment.booking,
        user: req.user._id,
      }).session(session);

      if (!booking) {
        const error = new Error("Associated booking not found.");
        error.statusCode = 404;
        throw error;
      }

      if (booking.status !== "cancelled" || booking.paymentStatus !== "paid") {
        const error = new Error(
          "Refund is allowed only for cancelled bookings with paid status.",
        );
        error.statusCode = 400;
        throw error;
      }

      // Simulate successful refund
      payment.status = "refunded";
      payment.refundedAt = new Date();

      booking.paymentStatus = "refunded";

      await payment.save({ session });
      await booking.save({ session });

      result = {
        payment: {
          _id: payment._id,
          transactionId: payment.transactionId,
          amount: payment.amount,
          currency: payment.currency,
          status: payment.status,
          refundedAt: payment.refundedAt,
        },
        booking: {
          _id: booking._id,
          status: booking.status,
          paymentStatus: booking.paymentStatus,
        },
      };
    });

    return res.status(200).json({
      success: true,
      message: "Mock refund processed successfully.",
      ...result,
    });
  } catch (error) {
    console.error("Refund payment error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode ? error.message : "Failed to process refund.",
    });
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};


export const refundPayment = async (req, res) => {
  let session;

  try {
    // Disable mock refunds in production
    if (!mockEnabled()) {
      return res.status(403).json({
        success: false,
        message: "Mock refunds are disabled.",
      });
    }

    const { id } = req.params;

    // Validate payment ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment ID.",
      });
    }

    session = await mongoose.startSession();

    let result;

    await session.withTransaction(async () => {
      // Find payment belonging to the customer
      const payment = await Payment.findOne({
        _id: id,
        user: req.user._id,
      }).session(session);

      if (!payment) {
        const error = new Error("Payment not found.");
        error.statusCode = 404;
        throw error;
      }

      // Prevent duplicate refunds
      if (payment.status === "refunded") {
        const error = new Error("This payment has already been refunded.");
        error.statusCode = 400;
        throw error;
      }

      // Only successful payments can be refunded
      if (payment.status !== "success") {
        const error = new Error("Only successful payments can be refunded.");
        error.statusCode = 400;
        throw error;
      }

      // Find associated booking
      const booking = await Booking.findOne({
        _id: payment.booking,
        user: req.user._id,
      }).session(session);

      if (!booking) {
        const error = new Error("Associated booking not found.");
        error.statusCode = 404;
        throw error;
      }

      // Validate booking eligibility
      if (booking.status !== "cancelled" || booking.paymentStatus !== "paid") {
        const error = new Error(
          "Refund is allowed only for cancelled bookings with paid status.",
        );
        error.statusCode = 400;
        throw error;
      }

      // Validate payment integrity
      if (
        payment.provider !== "mock" ||
        booking.paymentMethod !== "online" ||
        payment.amount !== booking.totalPrice ||
        payment.currency !== "INR"
      ) {
        const error = new Error("Payment details do not match the booking.");
        error.statusCode = 409;
        throw error;
      }

      // Simulate successful refund
      payment.status = "refunded";
      payment.refundedAt = new Date();

      // Update booking payment status
      booking.paymentStatus = "refunded";

      // Save both documents atomically
      await payment.save({ session });
      await booking.save({ session });

      result = {
        payment: {
          _id: payment._id,
          transactionId: payment.transactionId,
          amount: payment.amount,
          currency: payment.currency,
          status: payment.status,
          refundedAt: payment.refundedAt,
        },

        booking: {
          _id: booking._id,
          status: booking.status,
          paymentStatus: booking.paymentStatus,
        },
      };
    });

    return res.status(200).json({
      success: true,
      message: "Mock refund processed successfully.",
      ...result,
    });
  } catch (error) {
    console.error("Refund payment error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode ? error.message : "Failed to process refund.",
    });
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};
