import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useNavigate } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { loginFn } from "../api/auth.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { Button } from "../components/ui/button.tsx";

const loginSchema = z.object({
  email: z.string().email("Введіть коректний email"),
  password: z.string().min(1, "Пароль є обов'язковим"),
});

type LoginForm = z.infer<typeof loginSchema>;

export const LoginPage = () => {
  const navigate = useNavigate();
  const { login } = useAuth();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  const mutation = useMutation({
    mutationFn: loginFn,
    onSuccess: (data) => {
      if (data.user) {
        login(data.user, data.token);
        navigate("/"); // Повертаємо на головну після успішного входу
      }
    },
  });

  const onSubmit = (data: LoginForm) => {
    mutation.mutate(data);
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[calc(100vh-4rem)] bg-muted/30 p-4">
      <div className="w-full max-w-sm p-8 bg-card border rounded-xl shadow-sm">
        <h1 className="text-2xl font-bold mb-2">З поверненням</h1>
        <p className="text-sm text-muted-foreground mb-6">
          Увійдіть у свій акаунт, щоб продовжити
        </p>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Email</label>
            <input
              {...register("email")}
              className="w-full flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
              placeholder="name@example.com"
            />
            {errors.email && (
              <p className="text-xs text-red-500 mt-1">
                {errors.email.message}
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
                "Помилка входу"}
            </p>
          )}

          <Button
            type="submit"
            className="w-full shadow-none"
            disabled={mutation.isPending}
          >
            {mutation.isPending ? "Вхід..." : "Увійти"}
          </Button>
        </form>

        <p className="text-sm text-center text-muted-foreground mt-6">
          Ще не маєте акаунту?{" "}
          <Link to="/register" className="text-primary hover:underline">
            Зареєструватися
          </Link>
        </p>
      </div>
    </div>
  );
};
