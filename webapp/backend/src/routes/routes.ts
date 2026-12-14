import { Router } from "express";
import { AuthController } from "../controllers/auth-controller.js";
import { PoiController } from "../controllers/poi-controller.js";
import { authenticateToken } from "../middlewares/auth.js";

const router = Router();

router.post("/auth/register", AuthController.register);
// router.post('/auth/login', AuthController.login);

router.get("/pois", PoiController.getMapPoints);
router.get("/pois/:id", PoiController.getPoiById);
// router.post(
//   "/recommendations",
//   authenticateToken,
//   PoiController.getRecommendations,
// );

export default router;
