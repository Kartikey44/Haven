import Property from "../model/property.model.js";
import Room from "../model/room.model.js";
import mongoose from "mongoose";


export const createRoom = async (req, res) => {
  try {
    const { propertyId } = req.params;

    const {
      name,
      description,
      bedType,
      bedCount,
      capacity,
      pricePerNight,
      totalRooms,
      amenities,
    } = req.body;

    // Validate property ID
    if (!mongoose.Types.ObjectId.isValid(propertyId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid property ID.",
      });
    }

    // Verify property ownership
    const property = await Property.findOne({
      _id: propertyId,
      owner: req.user._id,
      status: { $ne: "inactive" },
    });

    if (!property) {
      return res.status(404).json({
        success: false,
        message: "Property unavailable or access denied.",
      });
    }

    // Validate required fields
    if (
      !name ||
      !description ||
      !bedType ||
      bedCount === undefined ||
      capacity === undefined ||
      pricePerNight === undefined ||
      totalRooms === undefined
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required room details.",
      });
    }

    const integerFields = {
      bedCount,
      capacity,
      totalRooms,
    };

    // Validate integer values
    for (const [field, value] of Object.entries(integerFields)) {
      if (
        !["string", "number"].includes(typeof value) ||
        !Number.isSafeInteger(Number(value)) ||
        Number(value) < 1
      ) {
        return res.status(400).json({
          success: false,
          message: `${field} must be a positive integer.`,
        });
      }
    }

    // Validate price
    if (
      !["string", "number"].includes(typeof pricePerNight) ||
      String(pricePerNight).trim() === "" ||
      !Number.isFinite(Number(pricePerNight)) ||
      Number(pricePerNight) < 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid room price.",
      });
    }

    // Create room without images
    const room = await Room.create({
      property: propertyId,
      name,
      description,
      bedType,
      bedCount: Number(bedCount),
      capacity: Number(capacity),
      pricePerNight: Number(pricePerNight),
      totalRooms: Number(totalRooms),
      amenities,
      images: [],
    });

    return res.status(201).json({
      success: true,
      message: "Room created successfully.",
      room,
    });
  } catch (error) {
    console.error("Create room error:", error.message);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This room type already exists for this property.",
      });
    }

    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to create room.",
    });
  }
};

export const getRoomsByProperty = async (req, res) => {
    try {
        const { propertyId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(propertyId)) {
            return res.status(400).json({

                success: false,
                message: "Invalid Property ID"
            });
        }
        

const property = await Property.findById(propertyId);

console.log("Property ID:", propertyId);
console.log("Property found:", property);
console.log("Property status:", property?.status);

if (!property) {
  return res.status(404).json({
    success: false,
    message: "No property exists with this ID.",
  });
}

if (property.status !== "published") {
  return res.status(400).json({
    success: false,
    message: `Property is not published. Current status: ${property.status}`,
  });
}
          const rooms = await Room.find({
            property: propertyId,
            status: "active",
          }).sort({ createdAt: -1 });
            return res.status(200).json({
              success: true,
              message: "Rooms fetched successfully.",
              property: {
                id: property._id,
                title: property.title,
              },
              totalRooms: rooms.length,
              rooms,
            });
    } catch (error) {
         console.error("Get rooms by property error:", error.message);

         return res.status(500).json({
           success: false,
           message: "Unable to fetch rooms.",
         });
    }    
}
export const getRoomById = async (req, res) => {
    try {
        const { id } = req.params
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid room ID.",
            });
        }
         const room = await Room.findOne({
           _id: id,
           status: "active",
         }).populate("property", "title location propertyType status");
          if (!room || !room.property || room.property.status !== "published") {
            return res.status(404).json({
              success: false,
              message: "Room not found.",
            });
        }
        console.log("Room Data : ", room);

          return res.status(200).json({
            success: true,
            message: "Room fetched successfully.",
            room,
          });
    }
    catch (error) {
          console.error("Get room by ID error:", error.message);

          return res.status(500).json({
            success: false,
            message: "Unable to fetch room.",
          });
    }
}


export const updateRoom = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid room ID.",
      });
    }

    const room = await Room.findById(id);

    if (!room) {
      return res.status(404).json({
        success: false,
        message: "Room not found.",
      });
    }

    // Verify property ownership
    const property = await Property.findOne({
      _id: room.property,
      owner: req.user._id,
    });

    if (!property) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to update this room.",
      });
    }

    // Prevent unsynchronized inventory modification
    if (
      req.body.totalRooms !== undefined &&
      Number(req.body.totalRooms) !== room.totalRooms
    ) {
      return res.status(400).json({
        success: false,
        message: "Room inventory cannot be changed through this endpoint.",
      });
    }

    // Allowed fields
    const allowedFields = [
      "name",
      "description",
      "bedType",
      "bedCount",
      "capacity",
      "pricePerNight",
      "amenities",
      "status",
    ];

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        room[field] = req.body[field];
      }
    }

    const integerFields = ["bedCount", "capacity"];

    for (const field of integerFields) {
      if (req.body[field] !== undefined) {
        const value = Number(req.body[field]);

        if (
          !["string", "number"].includes(typeof req.body[field]) ||
          !Number.isSafeInteger(value) ||
          value < 1
        ) {
          return res.status(400).json({
            success: false,
            message: `${field} must be a positive integer.`,
          });
        }

        room[field] = value;
      }
    }

    // Validate price
    if (req.body.pricePerNight !== undefined) {
      const price = Number(req.body.pricePerNight);

      if (
        !["string", "number"].includes(typeof req.body.pricePerNight) ||
        String(req.body.pricePerNight).trim() === "" ||
        !Number.isFinite(price) ||
        price < 0
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid room price.",
        });
      }

      room.pricePerNight = price;
    }

    await room.save();

    return res.status(200).json({
      success: true,
      message: "Room updated successfully.",
      room,
    });
  } catch (error) {
    console.error("Update room error:", error.message);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A room with this name already exists.",
      });
    }

    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to update room.",
    });
  }
};




export const deleteRoom = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid room ID.",
      });
    }

    const room = await Room.findById(id);

    if (!room) {
      return res.status(404).json({
        success: false,
        message: "Room not found.",
      });
    }

    // Verify ownership
    const property = await Property.findOne({
      _id: room.property,
      owner: req.user._id,
    });

    if (!property) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to delete this room.",
      });
    }

    // Soft delete
    room.status = "inactive";

    await room.save();

    return res.status(200).json({
      success: true,
      message: "Room deactivated successfully.",
      room,
    });
  } catch (error) {
    console.error("Delete room error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to deactivate room.",
    });
  }
};



