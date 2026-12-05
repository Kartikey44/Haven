import cloudinary from "../config/cloudinary.js";
import { fileTypeFromBuffer } from "file-type";
import { randomUUID } from "node:crypto";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// ==================== Validate Image ====================

export const validateImage = async (file) => {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    const error = new Error("Valid image file is required.");
    error.statusCode = 400;
    throw error;
  }

  if (file.buffer.length === 0) {
    const error = new Error("Image file cannot be empty.");
    error.statusCode = 400;
    throw error;
  }

  if (file.buffer.length > MAX_FILE_SIZE) {
    const error = new Error("Image size cannot exceed 5 MB.");
    error.statusCode = 413;
    throw error;
  }

  let fileType;

  try {
    fileType = await fileTypeFromBuffer(file.buffer);
  } catch {
    const error = new Error("Invalid or corrupted image.");
    error.statusCode = 415;
    throw error;
  }

  if (!fileType || !ALLOWED_IMAGE_TYPES.includes(fileType.mime)) {
    const error = new Error("Only JPEG, PNG and WebP images are allowed.");

    error.statusCode = 415;
    throw error;
  }

  return fileType;
};

// ==================== Upload Single Image ====================

export const uploadImage = async (file, folder = "niwas/general") => {
  await validateImage(file);

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: randomUUID(),
        resource_type: "image",
        allowed_formats: ["jpg", "jpeg", "png", "webp"],
        overwrite: false,
      },
      (error, result) => {
        if (error || !result) {
          console.error("Cloudinary upload error:", error);

          const uploadError = new Error("Failed to upload image.");

          uploadError.statusCode = 502;

          return reject(uploadError);
        }

        return resolve({
          url: result.secure_url,
          publicId: result.public_id,
        });
      },
    );

    uploadStream.end(file.buffer);
  });
};

// ==================== Delete Single Image ====================

export const deleteImage = async (publicId) => {
  if (typeof publicId !== "string" || !publicId.trim()) {
    const error = new Error("Image public ID is required.");
    error.statusCode = 400;
    throw error;
  }

  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: "image",
      invalidate: true,
    });

    if (result.result !== "ok" && result.result !== "not found") {
      throw new Error("Cloudinary deletion failed.");
    }

    return result;
  } catch (error) {
    console.error("Cloudinary deletion error:", error);

    const deleteError = new Error("Failed to delete image.");

    deleteError.statusCode = 502;

    throw deleteError;
  }
};

// ==================== Delete Multiple Images ====================

export const deleteMultipleImages = async (publicIds) => {
  if (!Array.isArray(publicIds)) {
    const error = new Error("Image public IDs must be an array.");

    error.statusCode = 400;
    throw error;
  }

  const results = await Promise.allSettled(
    publicIds.map((publicId) => deleteImage(publicId)),
  );

  const deleted = [];
  const failed = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      deleted.push(publicIds[index]);
    } else {
      failed.push(publicIds[index]);
    }
  });

  return {
    deleted,
    failed,
  };
};

// ==================== Upload Multiple Images ====================

export const uploadMultipleImages = async (files, folder = "niwas/general") => {
  if (!Array.isArray(files) || files.length === 0 || files.length > 10) {
    const error = new Error("Please provide between 1 and 10 images.");

    error.statusCode = 400;
    throw error;
  }

  // Validate all images before starting uploads
  for (const file of files) {
    await validateImage(file);
  }

  const uploadedImages = [];

  try {
    // Upload sequentially to control resource usage
    for (const file of files) {
      const image = await uploadImage(file, folder);

      uploadedImages.push(image);
    }

    return uploadedImages;
  } catch (error) {
    // Clean up images if any upload fails
    const publicIds = uploadedImages.map((image) => image.publicId);

    if (publicIds.length > 0) {
      const cleanup = await deleteMultipleImages(publicIds);

      if (cleanup.failed.length > 0) {
        console.error("Failed to clean up images:", cleanup.failed);
      }
    }

    throw error;
  }
};
