import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useNavigate } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { registerFn } from "../api/auth.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { Button } from "../components/ui/button.tsx";

const registerSchema = z.object({
  email: z.string().email("Введіть коректний email"),
  username: z.string().min(3, "Ім'я має містити мінімум 3 символи"),
  password: z.string().min(6, "Пароль має містити мінімум 6 символів"),
});

type RegisterForm = z.infer<typeof registerSchema>;

export const RegisterPage = () => {
  const navigate = useNavigate();
  const { login } = useAuth();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
  });

  const mutation = useMutation({
    mutationFn: registerFn,
    onSuccess: (data, variables) => {
      // Оскільки реєстрація на бекенді повертає лише токен,
      // ми формуємо об'єкт юзера локально для контексту
      const newUser = {
        id: "temp-id",
        email: variables.email,
        username: variables.username,
      };
      login(newUser, data.token);
      navigate("/");
    },
  });

  const onSubmit = (data: RegisterForm) => {
    mutation.mutate(data);
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[calc(100vh-4rem)] bg-muted/30 p-4">
      <div className="w-full max-w-sm p-8 bg-card border rounded-xl shadow-sm">
        <h1 className="text-2xl font-bold mb-2">Створення акаунту</h1>
        <p className="text-sm text-muted-foreground mb-6">
          Приєднуйтесь, щоб зберігати та оцінювати локації
        </p>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Email</label>
            <input
              {...register("email")}
              className="w-full flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            {errors.email && (
              <p className="text-xs text-red-500 mt-1">
                {errors.email.message}
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Ім'я користувача
            </label>
            <input
              {...register("username")}
              className="w-full flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            {errors.username && (
              <p className="text-xs text-red-500 mt-1">
                {errors.username.message}
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Пароль</label>
            <input
              type="password"
              {...register("password")}
              className="w-full flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            {errors.password && (
              <p className="text-xs text-red-500 mt-1">
                {errors.password.message}
              </p>
            )}
          </div>

          {mutation.isError && (
            <p className="text-sm text-red-500 bg-red-500/10 p-2 rounded">
              {(mutation.error as any)?.response?.data?.error ||
                "Помилка реєстрації"}
            </p>
          )}

          <Button
            type="submit"
            className="w-full shadow-none"
            disabled={mutation.isPending}
          >
            {mutation.isPending ? "Реєстрація..." : "Зареєструватися"}
          </Button>
        </form>

        <p className="text-sm text-center text-muted-foreground mt-6">
          Вже маєте акаунт?{" "}
          <Link to="/login" className="text-primary hover:underline">
            Увійти
          </Link>
        </p>
      </div>
    </div>
  );
};
