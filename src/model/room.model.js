import mongoose from "mongoose";

const roomSchema = new mongoose.Schema(
  {
    property: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Property",
      required: true,
      immutable: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    description: {
      type: String,
      required: true,
      trim: true,
    },

    bedType: {
      type: String,
      enum: ["single", "double", "king", "queen", "twin", "bunk"],
      required: true,
    },

    bedCount: {
      type: Number,
      required: true,
      min: 1,

      validate: {
        validator: Number.isSafeInteger,
        message: "Bed count must be a positive integer.",
      },
    },

    capacity: {
      type: Number,
      required: true,
      min: 1,

      validate: {
        validator: Number.isSafeInteger,
        message: "Room capacity must be a positive integer.",
      },
    },

    pricePerNight: {
      type: Number,
      required: true,
      min: 0,
    },

    totalRooms: {
      type: Number,
      required: true,
      min: 1,

      validate: {
        validator: Number.isSafeInteger,
        message: "Total rooms must be a positive integer.",
      },
    },

    amenities: [
      {
        type: String,
        trim: true,
      },
    ],

    images: {
      type: [
        {
          url: {
            type: String,
            required: true,
            trim: true,
          },

          publicId: {
            type: String,
            required: true,
            trim: true,
          },
        },
      ],

      default: [],

      validate: {
        validator: function (images) {
          return images.length <= 5;
        },
        message: "Maximum 5 images are allowed per room.",
      },
    },

    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },
  },
  {
    timestamps: true,
  },
);

// Prevent duplicate room categories within a property
roomSchema.index({ property: 1, name: 1 }, { unique: true });

export default mongoose.model("Room", roomSchema);
