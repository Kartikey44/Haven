import multer from "multer";

// Store uploaded files temporarily in memory
const storage = multer.memoryStorage();

// Allowed image formats
const allowedMimeTypes = ["image/jpeg", "image/png", "image/webp"];

// Validate image format
const fileFilter = (req, file, cb) => {
  if (allowedMimeTypes.includes(file.mimetype)) {
    return cb(null, true);
  }

  const error = new Error("Only JPG, JPEG, PNG and WebP images are allowed.");

  error.statusCode = 415;

  return cb(error, false);
};

// Configure Multer
const upload = multer({
  storage,

  fileFilter,

  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB per image
    files: 10,
    fields: 10,
    fieldSize: 64 * 1024,
    parts: 20,
  },
});

// Handle Multer errors
const handleUpload = (uploadMiddleware) => {
  return (req, res, next) => {
    uploadMiddleware(req, res, (error) => {
      if (!error) {
        return next();
      }

      if (error instanceof multer.MulterError) {
        switch (error.code) {
          case "LIMIT_FILE_SIZE":
            return res.status(413).json({
              success: false,
              message: "Image size cannot exceed 5 MB.",
            });

          case "LIMIT_FILE_COUNT":
          case "LIMIT_UNEXPECTED_FILE":
            return res.status(400).json({
              success: false,
              message: "Invalid file field or too many images.",
            });

          default:
            return res.status(400).json({
              success: false,
              message: error.message,
            });
        }
      }

      return res.status(error.statusCode || 500).json({
        success: false,
        message: error.statusCode
          ? error.message
          : "Unable to process image upload.",
      });
    });
  };
};

// Upload a single profile image
export const uploadProfileImage = handleUpload(upload.single("profileImage"));

// Upload up to 10 property images
export const uploadPropertyImages = handleUpload(upload.array("images", 10));

// Upload up to 5 room images
export const uploadRoomImages = handleUpload(upload.array("images", 5));
