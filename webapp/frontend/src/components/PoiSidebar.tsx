import React from "react";
import { X, Star, BookmarkPlus, Navigation } from "lucide-react";
import { Button } from "../../components/ui/button";
import { type PoiProperties } from "./MapComponent";
import { useNavigate } from "react-router";

interface PoiSidebarProps {
  poi: PoiProperties | null;
  onClose: () => void;
}

export const PoiSidebar = ({ poi, onClose }: PoiSidebarProps) => {
  const navigate = useNavigate();

  if (!poi) return null;

  return (
    <div className="h-full flex flex-col bg-white overflow-y-auto">
      <div className="relative h-64 bg-slate-900 w-full shrink-0">
        <img
          src="https://images.unsplash.com/photo-1563865436874-9aef32095fad?q=80&w=1000&auto=format&fit=crop"
          alt={poi.name}
          className="w-full h-full object-cover opacity-70"
        />
        <Button
          variant="ghost"
          size="icon"
          onClick={onClose}
          className="absolute top-4 right-4 text-white hover:bg-white/20 rounded-full"
        >
          <X className="w-5 h-5" />
        </Button>
        <div className="absolute bottom-4 left-6">
          <span className="bg-blue-600 text-white px-3 py-1 text-xs font-bold uppercase tracking-wider rounded-md">
            {poi.category.replace("_", " ")}
          </span>
        </div>
      </div>

      <div className="p-6 flex-1 flex flex-col">
        <h2 className="text-2xl font-bold text-slate-900 mb-6">{poi.name}</h2>

        <div className="bg-slate-50 border border-slate-100 rounded-xl p-5 mb-6">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-3 text-center">
            Оцінити локацію
          </p>
          <div className="flex justify-center gap-1 mb-4">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                className="text-slate-300 hover:text-amber-400 transition-colors"
              >
                <Star className="w-8 h-8 fill-current" />
              </button>
            ))}
          </div>
          <Button className="w-full bg-emerald-600 hover:bg-emerald-700 text-white">
            <BookmarkPlus className="w-4 h-4 mr-2" /> Додати у Watchlist
          </Button>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed mb-8 flex-1">
          Завантаження опису об'єкта...
        </p>

        <Button
          onClick={() => navigate(`/poi/${poi.id}`)}
          className="w-full bg-slate-900 hover:bg-slate-800 text-white h-12"
        >
          Детальніше про об'єкт <Navigation className="w-4 h-4 ml-2" />
        </Button>
      </div>
    </div>
  );
};
