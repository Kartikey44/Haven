import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import propertyRoutes from "./src/routes/property.route.js";
import userRoutes from "./src/routes/user.route.js";

const app = express();

// CORS configuration
app.use(
  cors({
    origin: "http://localhost:5173",
    credentials: true,
  }),
);

// Body parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Cookie parser
app.use(cookieParser());

// Test route
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Niwas Backend API is working!",
  });
});

// User routes
app.use("/api/users", userRoutes);
app.use("/api/properties", propertyRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

export default app;
