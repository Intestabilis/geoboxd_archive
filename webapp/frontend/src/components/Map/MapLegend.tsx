import { useState } from "react";
import { CATEGORY_LABELS, CATEGORY_COLORS } from "./PoiFiltersBar.tsx";
import { ChevronDown, ChevronUp, Layers } from "lucide-react";

interface MapLegendProps {
  activeCategory?: string;
  onSelectCategory?: (category: string | undefined) => void;
}

export const MapLegend = ({
  activeCategory,
  onSelectCategory,
}: MapLegendProps) => {
  const [isOpen, setIsOpen] = useState<boolean>(true);

  return (
    <div className="absolute bottom-5 left-5 z-10 bg-card/95 backdrop-blur border rounded-xl shadow-md w-64 overflow-hidden transition-all">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-semibold hover:bg-muted/50 transition-colors"
      >
        <span className="flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-primary" />
          Умовні позначення (Категорії)
        </span>
        {isOpen ? (
          <ChevronDown className="w-4 h-4" />
        ) : (
          <ChevronUp className="w-4 h-4" />
        )}
      </button>

      {isOpen && (
        <div className="px-2.5 pb-2.5 pt-1 max-h-64 overflow-y-auto border-t flex flex-col gap-0.5">
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => {
            const color = CATEGORY_COLORS[key] || "#0284c7";
            const isSelected = activeCategory === key;

            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectCategory?.(isSelected ? undefined : key)}
                className={`flex items-center gap-2.5 px-2 py-1 rounded-md text-left text-xs transition-colors ${
                  isSelected
                    ? "bg-primary/15 font-semibold text-primary"
                    : "hover:bg-muted/60 text-foreground/90"
                }`}
                title="Натисніть для швидкої фільтрації за цією категорією"
              >
                <span
                  className="w-3 h-3 rounded-full shrink-0 border border-white shadow-xs"
                  style={{ backgroundColor: color }}
                />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
