import { Outlet, NavLink } from "react-router";
import { Map as MapIcon, Home, UserCircle, LogOut } from "lucide-react";
import { Button } from "../components/ui/button.tsx";
import { useAuth } from "../context/AuthContext.tsx";

export const MainLayout = () => {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="h-16 border-b flex items-center justify-between px-6 shrink-0">
        <div className="flex items-center gap-6">
          <NavLink
            to="/"
            className="font-bold text-xl tracking-tight text-primary"
          >
            GeoPOI
          </NavLink>
          <nav className="flex items-center gap-2">
            <Button asChild variant="ghost" className="shadow-none">
              <NavLink to="/">
                <div className="flex">
                  <Home className="w-4 h-4 mr-2" />
                  Головна
                </div>
              </NavLink>
            </Button>
            <Button asChild variant="ghost" className="shadow-none">
              <NavLink to="/map">
                <div className="flex">
                  <MapIcon className="w-4 h-4 mr-2" />
                  Мапа
                </div>
              </NavLink>
            </Button>
          </nav>
        </div>

        <div className="flex items-center gap-4">
          {user ? (
            <div className="flex items-center gap-2">
              <Button
                asChild
                variant="outline"
                className="shadow-none rounded-full"
              >
                <NavLink to="/profile">
                  <div className="flex">
                    <UserCircle className="w-5 h-5 mr-2" />
                    {user.username}
                  </div>
                </NavLink>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="shadow-none text-muted-foreground"
                onClick={logout}
              >
                <LogOut className="w-5 h-5" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Button asChild variant="ghost" className="shadow-none">
                <NavLink to="/login">Увійти</NavLink>
              </Button>
              <Button asChild className="shadow-none">
                <NavLink to="/register">Реєстрація</NavLink>
              </Button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 flex flex-col overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
};
