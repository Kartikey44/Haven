import mongoose from "mongoose";

import User from "../model/user.model.js";
import Property from "../model/property.model.js";
import Room from "../model/room.model.js";

import {
  uploadImage,
  uploadMultipleImages,
  deleteImage,
  deleteMultipleImages,
} from "../services/upload.service.js";

const MAX_PROPERTY_IMAGES = 10;
const MAX_ROOM_IMAGES = 5;

// Create custom error
const createError = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

// Validate MongoDB ObjectId
const validateId = (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw createError("Invalid resource ID.", 400);
  }
};

// Common error response
const handleError = (res, error, message) => {
  console.error(message, error);

  return res.status(error.statusCode || 500).json({
    success: false,
    message: error.statusCode ? error.message : message,
  });
};

// Clean up Cloudinary images without failing the response
const cleanupImages = async (publicIds) => {
  if (!publicIds.length) return;

  try {
    const result = await deleteMultipleImages(publicIds);

    if (result.failed.length > 0) {
      console.error("Image cleanup failed:", result.failed);
    }
  } catch (error) {
    console.error("Cloudinary cleanup error:", error);
  }
};

// Verify property ownership
const findOwnedProperty = async (id, userId) => {
  validateId(id);

  const property = await Property.findOne({
    _id: id,
    owner: userId,
  });

  if (!property) {
    throw createError("Property not found or access denied.", 404);
  }

  return property;
};

// Verify room ownership through its property
const findOwnedRoom = async (id, userId) => {
  validateId(id);

  const room = await Room.findById(id);

  if (!room) {
    throw createError("Room not found.", 404);
  }

  await findOwnedProperty(room.property, userId);

  return room;
};

export const uploadProfileImageController = async (req, res) => {
  let uploadedImage;

  try {
    if (!req.file) {
      throw createError("Please provide a profile image.", 400);
    }

    const user = await User.findById(req.user._id);

    if (!user) {
      throw createError("User not found.", 404);
    }

    const oldPublicId = user.profileImage?.publicId || "";

    uploadedImage = await uploadImage(req.file, `niwas/profiles/${user._id}`);

    // Prevent concurrent profile image replacement
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        "profileImage.publicId": oldPublicId,
      },
      {
        $set: {
          profileImage: uploadedImage,
        },
      },
      {
        new: true,
        runValidators: true,
      },
    ).select("profileImage");

    if (!updatedUser) {
      await cleanupImages([uploadedImage.publicId]);

      throw createError(
        "Profile image changed concurrently. Please retry.",
        409,
      );
    }

    // Delete old image only after database update
    if (oldPublicId) {
      await cleanupImages([oldPublicId]);
    }

    return res.status(200).json({
      success: true,
      message: "Profile image updated successfully.",
      profileImage: updatedUser.profileImage,
    });
  } catch (error) {
    return handleError(res, error, "Failed to upload profile image.");
  }
};

export const deleteProfileImageController = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      throw createError("User not found.", 404);
    }

    const publicId = user.profileImage?.publicId;

    if (!publicId) {
      throw createError("Profile image not found.", 404);
    }

    // Remove image reference from MongoDB
    const result = await User.updateOne(
      {
        _id: user._id,
        "profileImage.publicId": publicId,
      },
      {
        $set: {
          profileImage: {
            url: "",
            publicId: "",
          },
        },
      },
    );

    if (result.modifiedCount !== 1) {
      throw createError(
        "Profile image changed concurrently. Please retry.",
        409,
      );
    }

    // Delete image from Cloudinary
    await cleanupImages([publicId]);

    return res.status(200).json({
      success: true,
      message: "Profile image deleted successfully.",
      profileImage: {
        url: "",
        publicId: "",
      },
    });
  } catch (error) {
    return handleError(res, error, "Failed to delete profile image.");
  }
};

export const uploadPropertyImagesController = async (req, res) => {
  try {
    const { id } = req.params;

    // Verify property ownership
    const property = await findOwnedProperty(id, req.user._id);

    const files = req.files || [];

    if (files.length === 0) {
      throw createError("Please provide property images.", 400);
    }

    const existingCount = property.images.length;

    if (existingCount + files.length > MAX_PROPERTY_IMAGES) {
      throw createError(
        `Maximum ${MAX_PROPERTY_IMAGES} images are allowed per property.`,
        400,
      );
    }

    // Upload images to Cloudinary
    const uploadedImages = await uploadMultipleImages(
      files,
      `niwas/properties/${property._id}`,
    );

    // Atomically enforce total image limit
    const updatedProperty = await Property.findOneAndUpdate(
      {
        _id: property._id,
        owner: req.user._id,
        $expr: {
          $lte: [
            {
              $add: [
                {
                  $size: {
                    $ifNull: ["$images", []],
                  },
                },
                uploadedImages.length,
              ],
            },
            MAX_PROPERTY_IMAGES,
          ],
        },
      },
      {
        $push: {
          images: {
            $each: uploadedImages,
          },
        },
      },
      {
        new: true,
        runValidators: true,
      },
    ).select("images");

    if (!updatedProperty) {
      await cleanupImages(uploadedImages.map((image) => image.publicId));

      throw createError(
        "Property unavailable or image limit exceeded. Please retry.",
        409,
      );
    }

    return res.status(201).json({
      success: true,
      message: "Property images uploaded successfully.",
      totalImages: updatedProperty.images.length,
      images: updatedProperty.images,
    });
  } catch (error) {
    return handleError(res, error, "Failed to upload property images.");
  }
};

export const deletePropertyImageController = async (req, res) => {
  try {
    const { id, imageId } = req.params;

    validateId(imageId);

    // Verify ownership
    const property = await findOwnedProperty(id, req.user._id);

    // Find image subdocument
    const image = property.images.id(imageId);

    if (!image) {
      throw createError("Property image not found.", 404);
    }

    const publicId = image.publicId;

    // Remove image from database
    const result = await Property.updateOne(
      {
        _id: property._id,
        owner: req.user._id,
        "images._id": imageId,
      },
      {
        $pull: {
          images: {
            _id: imageId,
          },
        },
      },
    );

    if (result.modifiedCount !== 1) {
      throw createError("Image already removed or property unavailable.", 409);
    }

    // Delete Cloudinary image
    await cleanupImages([publicId]);

    return res.status(200).json({
      success: true,
      message: "Property image deleted successfully.",
      imageId,
    });
  } catch (error) {
    return handleError(res, error, "Failed to delete property image.");
  }
};

export const uploadRoomImagesController = async (req, res) => {
  try {
    const { id } = req.params;

    // Verify room ownership
    const room = await findOwnedRoom(id, req.user._id);

    const files = req.files || [];

    if (files.length === 0) {
      throw createError("Please provide room images.", 400);
    }

    if (room.images.length + files.length > MAX_ROOM_IMAGES) {
      throw createError(
        `Maximum ${MAX_ROOM_IMAGES} images are allowed per room.`,
        400,
      );
    }

    // Upload images to Cloudinary
    const uploadedImages = await uploadMultipleImages(
      files,
      `niwas/rooms/${room._id}`,
    );

    // Atomically enforce total image limit
    const updatedRoom = await Room.findOneAndUpdate(
      {
        _id: room._id,
        property: room.property,
        $expr: {
          $lte: [
            {
              $add: [
                {
                  $size: {
                    $ifNull: ["$images", []],
                  },
                },
                uploadedImages.length,
              ],
            },
            MAX_ROOM_IMAGES,
          ],
        },
      },
      {
        $push: {
          images: {
            $each: uploadedImages,
          },
        },
      },
      {
        new: true,
        runValidators: true,
      },
    ).select("images");

    if (!updatedRoom) {
      await cleanupImages(uploadedImages.map((image) => image.publicId));

      throw createError(
        "Room unavailable or image limit exceeded. Please retry.",
        409,
      );
    }

    return res.status(201).json({
      success: true,
      message: "Room images uploaded successfully.",
      totalImages: updatedRoom.images.length,
      images: updatedRoom.images,
    });
  } catch (error) {
    return handleError(res, error, "Failed to upload room images.");
  }
};

export const deleteRoomImageController = async (req, res) => {
  try {
    const { id, imageId } = req.params;

    validateId(imageId);

    // Verify ownership
    const room = await findOwnedRoom(id, req.user._id);

    const image = room.images.id(imageId);

    if (!image) {
      throw createError("Room image not found.", 404);
    }

    const publicId = image.publicId;

    // Remove image reference from MongoDB
    const result = await Room.updateOne(
      {
        _id: room._id,
        property: room.property,
        "images._id": imageId,
      },
      {
        $pull: {
          images: {
            _id: imageId,
          },
        },
      },
    );

    if (result.modifiedCount !== 1) {
      throw createError("Image already removed or room unavailable.", 409);
    }

    // Delete image from Cloudinary
    await cleanupImages([publicId]);

    return res.status(200).json({
      success: true,
      message: "Room image deleted successfully.",
      imageId,
    });
  } catch (error) {
    return handleError(res, error, "Failed to delete room image.");
  }
};
