import type { Request, Response } from "express";
import { PoiService } from "../services/poi-service.js";
import {
  getPOIsSchema,
  getRecommendationsSchema,
  getRouteSchema,
} from "../validators/poi-validator.js";

const poiService = new PoiService();

export class PoiController {
  async getPOIs(req: Request, res: Response) {
    try {
      // Валідація query параметрів
      const { query } = getPOIsSchema.parse({ query: req.query });

      // Отримання даних у форматі GeoJSON
      const featureCollection = await poiService.getPoisAsGeoJSON(query);

      res.status(200).json(featureCollection);
    } catch (error: any) {
      if (error.name === "ZodError") {
        res
          .status(400)
          .json({ error: "Validation Error", details: error.errors });
        return;
      }
      console.error("Error fetching POIs:", error);
      res.status(500).json({ error: "Internal Server Error" });
    }
  }

  async getPoiById(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const poi = await poiService.getPoiById(id as string);

      if (!poi) {
        res.status(404).json({ error: "Об'єкт не знайдено" });
        return;
      }

      res.status(200).json(poi);
    } catch (error) {
      console.error("Error fetching POI details:", error);
      res.status(500).json({ error: "Internal Server Error" });
    }
  }

  async getRecommendations(req: Request, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: "Необхідна авторизація" });
        return;
      }

      const { query } = getRecommendationsSchema.parse({ query: req.query });
      const result = await poiService.getRecommendations(userId, query);

      res.status(200).json(result);
    } catch (error: any) {
      if (error.name === "ZodError") {
        res
          .status(400)
          .json({ error: "Validation Error", details: error.errors });
        return;
      }
      console.error("Error generating recommendations:", error);
      res.status(500).json({ error: "Internal Server Error" });
    }
  }

  async getRoute(req: Request, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: "Необхідна авторизація" });
        return;
      }

      const { query } = getRouteSchema.parse({ query: req.query });
      const routeData = await poiService.generateRoute(userId, query);
      res.status(200).json(routeData);
    } catch (error: any) {
      if (error.name === "ZodError") {
        res
          .status(400)
          .json({
            error: "Невалідні параметри маршруту",
            details: error.errors,
          });
        return;
      }
      console.error("Error generating route:", error);
      res.status(500).json({ error: "Internal Server Error" });
    }
  }
}
