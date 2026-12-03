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
            images
        } = req.body;
        const roomData = {
            name,
            description,
            bedType,
            bedCount,
            capacity,
            pricePerNight,
            totalRooms,
            amenities,
            images
        }
        console.log("Room Data : ", roomData);

        if (!mongoose.Types.ObjectId.isValid(propertyId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid property ID.",
            });
        }

        const property = await Property.findOne({
            _id: propertyId,
            owner: req.user._id,
        });
 
        if (!property) {
            return res.status(404).json({
                success: false,
                message: "Property not found or you are not authorized.",
            });
        }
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
        const numericFields = {
            bedCount,
            capacity,
            pricePerNight,
            totalRooms,
        };

        for (const [field, value] of Object.entries(numericFields)) {
            if (value === "" || !Number.isFinite(Number(value))) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid ${field}.`,
                });
            }
        }

        if (
            Number(bedCount) < 1 ||
            Number(capacity) < 1 ||
            Number(pricePerNight) < 0 ||
            Number(totalRooms) < 1
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid room capacity, bed count, or price.",
            });
        }

        // Create room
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
            images,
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

        if (error.name === "ValidationError") {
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
}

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

    // Validate room ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid room ID.",
      });
    }

    // Find room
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

    // Allowed fields
    const allowedFields = [
      "name",
      "description",
      "bedType",
      "bedCount",
      "capacity",
      "pricePerNight",
      "totalRooms",
      "amenities",
      "images",
      "status",
    ];

    // Update only allowed fields
    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        room[field] = req.body[field];
      }
    });

    // Convert numeric fields
    const numericFields = [
      "bedCount",
      "capacity",
      "pricePerNight",
      "totalRooms",
    ];

    for (const field of numericFields) {
      if (req.body[field] !== undefined) {
        const value = Number(req.body[field]);

        if (!Number.isFinite(value)) {
          return res.status(400).json({
            success: false,
            message: `${field} must be a valid number.`,
          });
        }

        room[field] = value;
      }
    }

    // Save updated room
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
        message: "A room with this name already exists in this property.",
      });
    }

    if (error.name === "ValidationError") {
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

    // Validate room ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid room ID.",
      });
    }

    // Find room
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
        message: "You are not authorized to delete this room.",
      });
    }

    // Delete room
    await Room.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: "Room deleted successfully.",
    });
  } catch (error) {
    console.error("Delete room error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to delete room.",
    });
  }
};


