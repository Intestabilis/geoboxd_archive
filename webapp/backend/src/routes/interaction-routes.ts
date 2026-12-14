import { Router } from "express";
import { InteractionController } from "../controllers/interaction-controller.js";
import { authenticate } from "../middlewares/auth-middleware.js";

const router = Router();
const controller = new InteractionController();

router.post("/", authenticate, (req, res) => controller.upsert(req, res));
router.get("/me", authenticate, (req, res) =>
  controller.getMyActivity(req, res),
);
router.get("/poi/:poiId", (req, res) => controller.getByPoi(req, res));
router.delete("/poi/:poiId", authenticate, (req, res) =>
  controller.deleteReview(req, res),
);

export default router;
