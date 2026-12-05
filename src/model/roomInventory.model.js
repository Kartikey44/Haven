import mongoose from "mongoose";

const roomInventorySchema = new mongoose.Schema(
  {
    room: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Room",
      required: true,
    },

    date: {
      type: Date,
      required: true,
    },

    totalRooms: {
      type: Number,
      required: true,
      min: 0,
    },

    bookedRooms: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  },
);

// One inventory record per room category per date
roomInventorySchema.index({ room: 1, date: 1 }, { unique: true });

// Find inventory by date
roomInventorySchema.index({ date: 1 });

const RoomInventory = mongoose.model("RoomInventory", roomInventorySchema);

export default RoomInventory;
