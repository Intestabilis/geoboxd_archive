import { Link } from "react-router";
import { Map, User, Compass } from "lucide-react";
import { Button } from "../../components/ui/button";

export const MainNavigation = () => {
  return (
    <header className="h-14 border-b border-slate-200 bg-white px-6 flex items-center justify-between shrink-0 z-50 shadow-sm">
      <Link
        to="/"
        className="flex items-center gap-2 text-slate-900 font-bold text-lg hover:opacity-80 transition-opacity"
      >
        <Compass className="w-6 h-6 text-blue-600" />
        Geo Letterboxd
      </Link>

      <nav className="flex items-center gap-4">
        <Link to="/">
          <Button variant="ghost" size="sm">
            <Map className="w-4 h-4 mr-2" />
            Мапа
          </Button>
        </Link>
        <Link to="/profile/me">
          <Button variant="ghost" size="sm">
            <User className="w-4 h-4 mr-2" />
            Профіль
          </Button>
        </Link>
      </nav>
    </header>
  );
};
