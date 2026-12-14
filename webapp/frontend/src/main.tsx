import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { queryClient } from "./queryClient.tsx";
import { QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, RouterProvider } from "react-router";

import { MainLayout } from "./layout/MainLayout";
import { HomePage } from "./pages/HomePage.tsx";
import { MapPage } from "./pages/MapPage.tsx";
import { ProfilePage } from "./pages/ProfilePage.tsx";

import "./styles/globals.css";
import { AuthProvider } from "./context/AuthContext.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { RegisterPage } from "./pages/RegisterPage.tsx";
import { PoiPage } from "./pages/PoiPage.tsx";

const router = createBrowserRouter([
  {
    path: "/",
    element: <MainLayout />,
    children: [
      {
        index: true,
        element: <HomePage />,
      },
      {
        path: "map",
        element: <MapPage />,
      },
      { path: "poi/:id", element: <PoiPage /> },
      {
        path: "profile",
        element: <ProfilePage />,
      },
      { path: "login", element: <LoginPage /> },
      { path: "register", element: <RegisterPage /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />;
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
