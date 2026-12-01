import express from 'express'
import app from './app.js'
import dotenv, { config } from 'dotenv'
dotenv.config();
import connectDB from "./src/config/db.js";

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
};

startServer();