import { z } from "zod";

export const registerSchema = z.object({
  body: z.object({
    email: z.email("Некоректний формат email"),
    username: z.string().min(3, "Ім'я має містити мінімум 3 символи").max(100),
    password: z.string().min(6, "Пароль має містити мінімум 6 символів"),
  }),
});

export const loginSchema = z.object({
  body: z.object({
    email: z.email("Некоректний формат email"),
    password: z.string().min(1, "Пароль є обов'язковим"),
  }),
});
