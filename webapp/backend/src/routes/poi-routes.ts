import { Router } from "express";
import { PoiController } from "../controllers/poi-controller.js";
import { authenticate } from "../middlewares/auth-middleware.js";

const router = Router();
const poiController = new PoiController();

router.get("/", (req, res) => poiController.getPOIs(req, res));

router.get("/recommendations", authenticate, (req, res) =>
  poiController.getRecommendations(req, res),
);

router.get("/route", authenticate, (req, res) =>
  poiController.getRoute(req, res),
);

router.get("/:id", (req, res) => poiController.getPoiById(req, res));

export default router;
