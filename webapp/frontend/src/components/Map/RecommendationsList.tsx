import type { RecommendedPoi } from "../../api/pois.ts";
import { Button } from "../ui/button.tsx";
import { MapPin, Sparkles, X, Flame } from "lucide-react";
import {
  CATEGORY_LABELS,
  CATEGORY_COLORS,
  formatMatchPercentage,
} from "./PoiFiltersBar.tsx";

interface RecommendationsListProps {
  items: RecommendedPoi[];
  isColdStart: boolean;
  selectedPoiId: string | null;
  onSelectPoi: (poi: RecommendedPoi) => void;
  onClear: () => void;
}

export const RecommendationsList = ({
  items,
  isColdStart,
  selectedPoiId,
  onSelectPoi,
  onClear,
}: RecommendationsListProps) => {
  return (
    <section className="flex flex-col gap-3 animate-in fade-in duration-200">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" />
          <h3 className="font-bold text-sm uppercase tracking-wider">
            Рекомендовані локації ({items.length})
          </h3>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs text-muted-foreground shadow-none"
          onClick={onClear}
        >
          <X className="w-3.5 h-3.5 mr-1" />
          Очистити
        </Button>
      </div>

      {isColdStart && (
        <div className="bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs p-3 rounded-lg leading-relaxed">
          <strong>Профіль ще формується:</strong> оцініть декілька локацій або
          додайте їх у Travel List, щоб активувати нейромережеву персоналізацію.
          Зараз показано найвідоміші пам'ятки.
        </div>
      )}

      {items.length === 0 ? (
        <div className="text-center py-8 text-xs text-muted-foreground border border-dashed rounded-xl">
          За обраними фільтрами локацій не знайдено. Спробуйте змінити параметри
          пошуку.
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {items.map((poi, idx) => {
            const isSelected = selectedPoiId === poi.id;
            const matchPercent = formatMatchPercentage(poi.similarity);
            const categoryColor =
              CATEGORY_COLORS[poi.primary_category] || "#0284c7";

            return (
              <div
                key={poi.id}
                onClick={() => onSelectPoi(poi)}
                className={`p-3.5 rounded-xl border bg-card cursor-pointer transition-all hover:border-primary/60 ${
                  isSelected ? "border-primary ring-2 ring-primary/20" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <h4 className="font-semibold text-sm leading-snug">
                    {poi.name}
                  </h4>

                  {matchPercent !== null ? (
                    <>
                      <span className="shrink-0 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 text-[11px] font-semibold px-2 py-0.5 rounded-full">
                        {matchPercent}% збіг
                      </span>
                    </>
                  ) : (
                    <span className="shrink-0 bg-primary/10 text-primary text-[11px] font-medium px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                      <Flame className="w-3 h-3" />
                      Топ
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground mt-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground/90">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: categoryColor }}
                    />
                    {CATEGORY_LABELS[poi.primary_category] ||
                      poi.primary_category}
                  </span>

                  {poi.region_name && (
                    <span className="inline-flex items-center gap-1 text-[11px]">
                      <MapPin className="w-3 h-3" />
                      {poi.region_name}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
