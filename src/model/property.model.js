import mongoose from "mongoose";

const propertySchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxLength: 150,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    propertyType: {
      type: String,
      enum: ["hotel", "resort", "hostel", "guesthouse", "villa"],
      default: "hotel",
      required: true,
    },
    location: {
      address: {
        type: String,
        required: true,
        trim: true,
      },
      city: {
        type: String,
        required: true,
        trim: true,
      },
      state: {
        type: String,
        required: true,
        trim: true,
      },
      country: {
        type: String,
        required: true,
        trim: true,
      },
      postalCode: {
        type: String,
        required: true,
        trim: true,
      },
      coordinate: {
        latitude: Number,
        longitude: Number,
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
          return images.length <= 10;
        },
        message: "Maximum 10 images are allowed per property.",
      },
    },
    maxGuests: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Guest capacity must be a positive integer.",
      },
    },
    pricePerNight: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ["draft", "published", "inactive"],
      default: "draft",
    },

    averageRating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },

    reviewCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  },
);

const Property = mongoose.model("Property", propertySchema);
export default Property