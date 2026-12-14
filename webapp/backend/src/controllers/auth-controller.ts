import type { Request, Response } from "express";
import { AuthService } from "../services/auth-service.js";
import { registerSchema, loginSchema } from "../validators/auth-validator.js";

const authService = new AuthService();

export class AuthController {
  async register(req: Request, res: Response) {
    try {
      const validatedData = registerSchema.parse({ body: req.body });
      const token = await authService.register(validatedData.body);

      res.status(201).json({ message: "Реєстрація успішна", token });
    } catch (error: any) {
      if (error.name === "ZodError") {
        res
          .status(400)
          .json({ error: "Помилка валідації", details: error.errors });
        return;
      }
      res.status(400).json({ error: error.message || "Помилка реєстрації" });
    }
  }

  async login(req: Request, res: Response) {
    try {
      const validatedData = loginSchema.parse({ body: req.body });
      const result = await authService.login(validatedData.body);

      res.status(200).json(result);
    } catch (error: any) {
      if (error.name === "ZodError") {
        res
          .status(400)
          .json({ error: "Помилка валідації", details: error.errors });
        return;
      }
      res.status(401).json({ error: error.message || "Помилка авторизації" });
    }
  }
}
