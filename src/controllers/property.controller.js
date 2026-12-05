import Property from '../model/property.model.js'
import mongoose from 'mongoose';



export const createProperty = async (req, res) => {
  try {
    const {
      title,
      description,
      propertyType,
      location,
      amenities,
      maxGuests,
      pricePerNight,
    } = req.body;

    // Validate required fields
    if (
      !title ||
      !description ||
      !location?.address ||
      !location?.city ||
      !location?.state ||
      !location?.country ||
      !location?.postalCode ||
      maxGuests === undefined ||
      pricePerNight === undefined
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required property details.",
      });
    }

    const guestCount = Number(maxGuests);
    const price = Number(pricePerNight);

    // Validate capacity and price
    if (
      !Number.isSafeInteger(guestCount) ||
      guestCount < 1 ||
      pricePerNight === null ||
      pricePerNight === "" ||
      !Number.isFinite(price) ||
      price < 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid guest capacity or property price.",
      });
    }

    // Create property without images
    const property = await Property.create({
      owner: req.user._id,
      title,
      description,
      propertyType,
      location,
      amenities,
      maxGuests: guestCount,
      pricePerNight: price,
      images: [],
      status: "draft",
    });

    return res.status(201).json({
      success: true,
      message: "Property created successfully.",
      property,
    });
  } catch (error) {
    console.error("Create property error:", error.message);

    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to create property.",
    });
  }
};


export const getAllProperties = async (req, res) => {
  try {
    // Get pagination parameters from query
    let { page = 1, limit = 10 } = req.query;

    page = Number(page);
    limit = Number(limit);

    // Validate pagination
    if (
      !Number.isInteger(page) ||
      !Number.isInteger(limit) ||
      page < 1 ||
      limit < 1
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid page or limit value.",
      });
    }

    // Maximum records per request
    limit = Math.min(limit, 50);

    // Calculate documents to skip
    const skip = (page - 1) * limit;

    // Fetch published properties
    const [properties, totalProperties] = await Promise.all([
      Property.find({ status: "published" })
        .populate("owner", "firstName lastName")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),

      Property.countDocuments({ status: "published" }),
    ]);

    const totalPages = Math.ceil(totalProperties / limit);

    return res.status(200).json({
      success: true,
      message: "Properties fetched successfully.",
      pagination: {
        currentPage: page,
        limit,
        totalProperties,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      properties,
    });
  } catch (error) {
    console.error("Get all properties error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch properties.",
    });
  }
};

export const getPropertyById = async (req, res) => {
  try {
    const { id } = req.params;

    // Validate MongoDB ObjectId
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid property ID.",
      });
    }

    // Find property by ID
    const property = await Property.findById(id).populate(
      "owner",
      "firstName lastName profileImage",
    );

    console.log("Property found:", property);
    console.log("Property status:", property?.status);

    if (!property || property.status !== "published") {
      return res.status(404).json({
        success: false,
        message: "Property not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Property details fetched successfully.",
      property,
    });
  } catch (error) {
    console.error("Get property by ID error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch property details.",
    });
  }
};

export const getMyProperties= async (req, res) => {
  try {
    const properties = await Property.find({
      owner: req.user._id,
    }).sort({ createdAt: -1 });
    return res.status(200).json({
      success: true,
      messsage: "Your properties fetched successfully",
      totalProperties: properties.length,
      properties,
    });

 } catch (error) {
    console.error("Get My Properties Error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Unable to fetch my properties."
    });
 }   
}

export const updateProperty = async (req, res) => {
  try {
    const { id } = req.params;

    // Validate MongoDB ObjectId
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid property ID.",
      });
    }

    // Find property owned by the logged-in user
    const property = await Property.findOne({
      _id: id,
      owner: req.user._id,
    });

    if (!property) {
      return res.status(404).json({
        success: false,
        message: "Property not found or you are not authorized to update it.",
      });
    }

    // Allowed fields for updating
   const allowedFields = [
     "title",
     "description",
     "propertyType",
     "location",
     "amenities",
     "maxGuests",
     "pricePerNight",
     "status",
   ];

    // Update only permitted fields
    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        property[field] = req.body[field];
      }
    });

    // Save updated property with schema validation
    await property.save();

    return res.status(200).json({
      success: true,
      message: "Property updated successfully.",
      property,
    });
  } catch (error) {
    console.error("Update property error:", error.message);

    if (error.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to update property.",
    });
  }
};



export const deleteProperty = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid property ID.",
      });
    }

    const property = await Property.findOneAndUpdate(
      {
        _id: id,
        owner: req.user._id,
      },
      {
        $set: {
          status: "inactive",
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!property) {
      return res.status(404).json({
        success: false,
        message: "Property not found or access denied.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Property deactivated successfully.",
      property,
    });
  } catch (error) {
    console.error("Delete property error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to deactivate property.",
    });
  }
};

