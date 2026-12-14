import type { Request, Response } from "express";
import { InteractionService } from "../services/interaction-service.js";
import { upsertInteractionSchema } from "../validators/interaction-validator.js";
import jwt from "jsonwebtoken";

const interactionService = new InteractionService();
const JWT_SECRET = process.env.JWT_SECRET || "super-secret-dev-key";

export class InteractionController {
  async upsert(req: Request, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: "Необхідна авторизація" });
        return;
      }

      const { body } = upsertInteractionSchema.parse({ body: req.body });
      const result = await interactionService.upsertInteraction(userId, body);
      res.status(200).json(result);
    } catch (error: any) {
      if (error.name === "ZodError") {
        res
          .status(400)
          .json({ error: "Помилка валідації", details: error.errors });
        return;
      }
      console.error("Error saving interaction:", error);
      res.status(500).json({ error: "Internal Server Error" });
    }
  }

  async getByPoi(req: Request, res: Response) {
    try {
      const { poiId } = req.params;

      // Опціонально дістаємо userId з токена, якщо користувач залогінений
      let currentUserId: string | undefined;
      const authHeader = req.headers.authorization;
      if (authHeader?.startsWith("Bearer ")) {
        try {
          const decoded = jwt.verify(authHeader.split(" ")[1], JWT_SECRET) as {
            userId: string;
          };
          currentUserId = decoded.userId;
        } catch {
          // Ігноруємо невалідний токен для публічного перегляду
        }
      }

      const result = await interactionService.getPoiInteractions(
        poiId,
        currentUserId,
      );
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching POI interactions:", error);
      res.status(500).json({ error: "Internal Server Error" });
    }
  }

  async getMyActivity(req: Request, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: "Необхідна авторизація" });
        return;
      }

      const result = await interactionService.getUserActivity(userId);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching user activity:", error);
      res.status(500).json({ error: "Internal Server Error" });
    }
  }

  async deleteReview(req: Request, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: "Необхідна авторизація" });
        return;
      }

      const { poiId } = req.params;
      const result = await interactionService.deleteReview(userId, poiId);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error deleting review:", error);
      res.status(500).json({ error: "Internal Server Error" });
    }
  }
}
