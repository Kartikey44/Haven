import mongoose from "mongoose";

const propertySchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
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
            trim:true
        },
        city: {
            type: String,
            required: true,
            trim:true
        },
        state: {
            type: String,
            required: true,
            trim:true,
        },
        country: {
            type: String,
            required: true,
            trim:true
        },
        postalCode: {
            type: String,
            required: true,
            trim: true,
        },
        coordinate: {
            latitude: Number,
            longitude: Number
        },
    },
    amenties: [{
        type: String,
        trim: true
    }],

    image: [{
        url: {
            type: String,
            required:true
        },
        publicId : String,
    }],
    maxGuest: {
        type: Number,
        required: true,
        min:1
    },
    pricePerNight: {
        type: Number,
        required: true,
        min:0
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
  }
);

const Property = mongoose.model("Property", propertySchema);
export default Property