import mongoose from 'mongoose'
import Property from './property.model.js';
const roomSchema = mongoose.    Schema({
    property: {
        type: mongoose.Schema.Types.ObjectId,
        ref: Property,
        required: true,
    },
    name: {
        type: String,
        required: true,
        trim:true
    },
    descriprion: {
        type: String,
        requied: true,
        trim: true,
    },
    bedType: {
        type: String,
        enum: ["single ", "double", "king", "queen", "twin", "bunk"],
        required:true
    },
    bedCount: {
        type: Number,
        required: true,
        min:1
    },
    capacity: {
        type: Number,
        required: true,
        min:1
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
    },

    amenities: [
      {
        type: String,
        trim: true,
      },
    ],

    images: [
      {
        url: {
          type: String,
          required: true,
        },
        publicId: String,
      },
    ],

    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate room type names within the same property
roomSchema.index(
  { property: 1, name: 1 },
  { unique: true }
);

const Room = mongoose.model("Room", roomSchema);

export default Room;