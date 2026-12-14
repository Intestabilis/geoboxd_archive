import "reflect-metadata";
import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import { AppDataSource } from "./data-source.js";

import poiRouter from "./routes/poi-routes.js";

import authRouter from "./routes/auth-routes.js";

import interactionRouter from "./routes/interaction-routes.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// app.use("/api", routes);

app.use("/api/pois", poiRouter);

app.use("/api/auth", authRouter);

app.use("/api/interactions", interactionRouter);

AppDataSource.initialize()
  .then(() => {
    console.log("Database connected");
    const PORT = process.env.PORT || 3000;
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch((err) => console.error("Database connection error:", err));
