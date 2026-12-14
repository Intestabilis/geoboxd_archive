import axios from "axios";

// Використовуємо змінну середовища для базового URL, або дефолтне значення для локальної розробки
// const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3000";
const BASE_URL = "http://localhost:3000";

export const axiosClient = axios.create({
  baseURL: BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Додаємо токен до кожного запиту
axiosClient.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Заготовка для інтерсептора (знадобиться пізніше для JWT токенів)
// axiosClient.interceptors.request.use((config) => {
//   const token = localStorage.getItem("token");
//   if (token) {
//     config.headers.Authorization = `Bearer ${token}`;
//   }
//   return config;
// });
