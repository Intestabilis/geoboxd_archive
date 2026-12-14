import "reflect-metadata";
import { DataSource } from "typeorm";
import { User } from "./entities/User.js";
import { PointOfInterest } from "./entities/PointOfInterest.js";
import { Interaction } from "./entities/Interaction.js";
import dotenv from "dotenv";

dotenv.config();

export const AppDataSource = new DataSource({
  type: (process.env.DATABASE_TYPE as any) || "postgres",
  host: process.env.DATABASE_HOST || "localhost",
  port: +process.env.DATABASE_PORT! || 5432,
  username: process.env.DATABASE_USER || "postgres",
  password: process.env.DATABASE_PASSWORD || "root",
  database: process.env.DATABASE_NAME! || "Geoboxd",
  synchronize: true, // Для розробки. Створить таблиці автоматично.
  // logging: true,
  logging: false,
  entities: [User, PointOfInterest, Interaction],
  // subscribers: [],
  migrations: [],
});
