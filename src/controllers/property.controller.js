import Property from '../model/property.model.js'
import mongoose from 'mongoose';
import User from '../model/user.model.js';

export const createProperty = async (req, res) => {
  try {
    console.log("================ PROPERY CREATION STARTED ======================");
    const {
      title,
      description,
      propertyType,
      location,
      amenities,
      images,
      maxGuests,
      status,
      pricePerNight
    } = req.body;
    const propertyData = {
      title,
      description,
      propertyType,
      location,
      amenities,
      images,
      maxGuests,
      pricePerNight
    }
    console.log("Property Data : ", propertyData);
    if (
      !title ||
      !description ||
      !status||
      !location?.address ||
      !location?.city ||
      !location?.state ||
      !location?.country ||
      !maxGuests ||
      pricePerNight === undefined
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required property details.",
      });
    }
    if (
      !Number.isFinite(Number(maxGuests)) ||
      Number(maxGuests) < 1 ||
      !Number.isFinite(Number(pricePerNight)) ||
      Number(pricePerNight) < 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid guest capacity or property price.",
      });
    } const property = await Property.create({
      owner: req.user._id,
      title,
      description,
      status,
      propertyType,
      location,
      amenities,
      images,
      maxGuests: Number(maxGuests),
      pricePerNight: Number(pricePerNight),
    });
    console.log("============== PROPERTY CREATED SUCCESSFULLY ===========");
    return res.status(201).json({
      success: true,
      message: "Property created successfully.",
      property,
    });
  } catch (error) {
    console.error("Create property error:", error.message);

    if (error.name === "ValidationError") {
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
  finally {
    console.log("====================== PROPERTY CREATION FINISHED ===================");
  }
}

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
      "images",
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
        message: "Property not found or you are not authorized to delete it.",
      });
    }

    // Delete property
    await Property.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: "Property deleted successfully.",
    });
  } catch (error) {
    console.error("Delete property error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to delete property.",
    });
  }
};
