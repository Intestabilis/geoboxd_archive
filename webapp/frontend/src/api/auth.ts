import { axiosClient } from "./axios-client.ts";

export interface User {
  id: string;
  email: string;
  username: string;
}

interface AuthResponse {
  token: string;
  user?: User; // бекенд логіну повертає user, реєстрації - ні, але ми можемо це уніфікувати
}

export const loginFn = async (data: any): Promise<AuthResponse> => {
  const response = await axiosClient.post("/api/auth/login", data);
  return response.data;
};

export const registerFn = async (data: any): Promise<AuthResponse> => {
  const response = await axiosClient.post("/api/auth/register", data);
  return response.data;
};
