import crypto from "crypto";
import mongoose from "mongoose";
import Payment from "../model/payment.model.js";
import Booking from "../model/booking.model.js";

export const createPayment = async (req, res) => {
  try {
    const { bookingId } = req.body;

    // Validate booking ID
    if (!bookingId || !mongoose.Types.ObjectId.isValid(bookingId)) {
      return res.status(400).json({
        success: false,
        message: "Valid booking ID is required.",
      });
    }

    // Find booking belonging to the logged-in customer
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

    // Prevent another attempt if payment has already succeeded
    const successfulPayment = await Payment.findOne({
      booking: booking._id,
      status: "success",
    });

    if (successfulPayment) {
      return res.status(400).json({
        success: false,
        message: "A successful payment already exists for this booking.",
      });
    }

    // Generate unique transaction ID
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
    // Never allow simulated payments in production
    if (
      process.env.NODE_ENV === "production" ||
      process.env.PAYMENT_MOCK_ENABLED !== "true"
    ) {
      return res.status(403).json({
        success: false,
        message: "Mock payments are disabled.",
      });
    }

    const { id } = req.params;
    const { outcome, failureReason } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment ID.",
      });
    }

    if (!["success", "failed"].includes(outcome)) {
      return res.status(400).json({
        success: false,
        message: "Outcome must be success or failed.",
      });
    }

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
      const payment = await Payment.findOne({
        _id: id,
        user: req.user._id,
      }).session(session);

      if (!payment) {
        const error = new Error("Payment not found.");
        error.statusCode = 404;
        throw error;
      }

      if (payment.status !== "created") {
        const error = new Error(
          `Payment cannot be processed because its status is ${payment.status}.`,
        );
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

      if (booking.status !== "pending" || booking.paymentStatus === "paid") {
        const error = new Error(
          "This booking is no longer eligible for payment.",
        );
        error.statusCode = 400;
        throw error;
      }

      payment.processedAt = new Date();

      if (outcome === "success") {
        payment.status = "success";
        payment.failureReason = undefined;

        booking.paymentStatus = "paid";
        booking.status = "confirmed";
      } else {
        payment.status = "failed";
        payment.failureReason =
          failureReason?.trim() || "Simulated payment failure.";

        booking.paymentStatus = "failed";
      }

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
        "checkIn checkOut guests roomsBooked numberOfNights totalPrice status paymentStatus property room",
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
            "checkIn checkOut totalPrice status paymentStatus property room",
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
