import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  RouteItineraryResponse,
  RouteDayPlan,
  RouteStop,
} from "../../api/pois.ts";
import { saveInteraction } from "../../api/interactions.ts";
import {
  CATEGORY_LABELS,
  CATEGORY_COLORS,
  formatMatchPercentage,
} from "./PoiFiltersBar.tsx";
import { Button } from "../ui/button.tsx";
import {
  Footprints,
  Car,
  Calendar,
  Clock,
  Route,
  Sparkles,
  BookmarkPlus,
  Check,
  Navigation,
  X,
} from "lucide-react";

interface RoutePlannerPanelProps {
  selectedRegion: string | null;
  isGenerating: boolean;
  routeData: RouteItineraryResponse | null;
  activeDayNumber: number;
  selectedPoiId: string | null;
  onGenerate: (config: {
    transport_mode: "walking" | "driving";
    days: number;
    hours_per_day: number;
  }) => void;
  onSelectDay: (dayNumber: number) => void;
  onSelectStop: (stop: RouteStop) => void;
  onClearRoute: () => void;
}

export const RoutePlannerPanel = ({
  selectedRegion,
  isGenerating,
  routeData,
  activeDayNumber,
  selectedPoiId,
  onGenerate,
  onSelectDay,
  onSelectStop,
  onClearRoute,
}: RoutePlannerPanelProps) => {
  const queryClient = useQueryClient();

  const [transportMode, setTransportMode] = useState<"walking" | "driving">(
    "driving",
  );
  const [days, setDays] = useState<number>(1);
  const [hoursPerDay, setHoursPerDay] = useState<number>(6);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);

  const currentDayPlan: RouteDayPlan | undefined =
    routeData?.days.find((d) => d.day_number === activeDayNumber) ||
    routeData?.days[0];

  const saveAllToTravelListMutation = useMutation({
    mutationFn: async (stops: RouteStop[]) => {
      for (const stop of stops) {
        await saveInteraction({ poi_id: stop.id, in_travel_list: true });
      }
    },
    onSuccess: () => {
      setSavedSuccess(true);
      queryClient.invalidateQueries({ queryKey: ["my-activity"] });
      setTimeout(() => setSavedSuccess(false), 3000);
    },
  });

  const handleSaveCurrentDayToTravelList = () => {
    if (!currentDayPlan) return;
    saveAllToTravelListMutation.mutate(currentDayPlan.stops);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Панель параметрів генератора маршруту */}
      <div className="bg-muted/40 border rounded-xl p-4 flex flex-col gap-4">
        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1.5">
            Спосіб пересування
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setTransportMode("walking");
                setDays(1);
              }}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                transportMode === "walking"
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background hover:bg-muted text-foreground"
              }`}
            >
              <Footprints className="w-4 h-4" />
              Піша прогулянка
            </button>
            <button
              type="button"
              onClick={() => setTransportMode("driving")}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                transportMode === "driving"
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background hover:bg-muted text-foreground"
              }`}
            >
              <Car className="w-4 h-4" />
              На автомобілі
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {/* Тривалість у днях */}
          <div>
            <label className="flex items-center gap-1 text-xs font-medium text-muted-foreground mb-1.5">
              <Calendar className="w-3.5 h-3.5" />
              Кількість днів
            </label>
            <div className="grid grid-cols-3 gap-1">
              {[1, 2, 3].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`py-1.5 rounded-md border text-xs font-medium transition-colors ${
                    days === d
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background hover:bg-muted"
                  }`}
                >
                  {d} {d === 1 ? "день" : "дні"}
                </button>
              ))}
            </div>
          </div>

          {/* Годин на день */}
          <div>
            <label className="flex items-center gap-1 text-xs font-medium text-muted-foreground mb-1.5">
              <Clock className="w-3.5 h-3.5" />
              Темп (год/день)
            </label>
            <div className="grid grid-cols-3 gap-1">
              {[
                { label: "4 год", val: 4 },
                { label: "6 год", val: 6 },
                { label: "8 год", val: 8 },
              ].map((h) => (
                <button
                  key={h.val}
                  type="button"
                  onClick={() => setHoursPerDay(h.val)}
                  className={`py-1.5 rounded-md border text-xs font-medium transition-colors ${
                    hoursPerDay === h.val
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background hover:bg-muted"
                  }`}
                >
                  {h.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <Button
          className="w-full shadow-none"
          disabled={isGenerating}
          onClick={() =>
            onGenerate({
              transport_mode: transportMode,
              days,
              hours_per_day: hoursPerDay,
            })
          }
        >
          <Sparkles className="w-4 h-4 mr-2" />
          {isGenerating
            ? "Оптимізуємо маршрут..."
            : selectedRegion
              ? `Скласти маршрут (${selectedRegion.replace(" область", "")})`
              : "Скласти маршрут по Україні"}
        </Button>
      </div>

      {/* Відображення згенерованого маршруту */}
      {routeData && routeData.days.length > 0 && currentDayPlan && (
        <section className="flex flex-col gap-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Route className="w-4 h-4 text-primary" />
              <h3 className="font-bold text-sm uppercase tracking-wider">
                План подорожі
              </h3>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground"
              onClick={onClearRoute}
            >
              <X className="w-3.5 h-3.5 mr-1" />
              Очистити
            </Button>
          </div>

          {/* Перемикач днів, якщо маршрут багатоденний */}
          {routeData.days.length > 1 && (
            <div className="flex gap-1.5 bg-muted/50 p-1 rounded-lg border">
              {routeData.days.map((d) => (
                <button
                  key={d.day_number}
                  type="button"
                  onClick={() => onSelectDay(d.day_number)}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    currentDayPlan.day_number === d.day_number
                      ? "bg-background text-primary shadow-xs border"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  День {d.day_number} ({d.stops.length} лок.)
                </button>
              ))}
            </div>
          )}

          {/* Зведена статистика дня */}
          <div className="bg-primary/5 border border-primary/20 rounded-xl p-3.5 flex items-center justify-between text-xs">
            <div>
              <span className="text-muted-foreground block">
                Локацій за день
              </span>
              <span className="font-bold text-sm">
                {currentDayPlan.stops.length} зупинок
              </span>
            </div>
            <div className="h-7 w-px bg-border" />
            <div>
              <span className="text-muted-foreground block">Дистанція</span>
              <span className="font-bold text-sm">
                {currentDayPlan.total_distance_km} км
              </span>
            </div>
            <div className="h-7 w-px bg-border" />
            <div>
              <span className="text-muted-foreground block">Загальний час</span>
              <span className="font-bold text-sm">
                ~{currentDayPlan.total_duration_hours} год
              </span>
            </div>
          </div>

          {/* Таймлайн зупинок */}
          <div className="relative pl-4 border-l-2 border-primary/30 flex flex-col gap-3 my-1">
            {currentDayPlan.stops.map((stop) => {
              const isSelected = selectedPoiId === stop.id;
              const catColor =
                CATEGORY_COLORS[stop.primary_category] || "#2563eb";

              return (
                <div key={stop.id} className="flex flex-col gap-2">
                  <div
                    onClick={() => onSelectStop(stop)}
                    className={`relative bg-card border rounded-xl p-3.5 cursor-pointer transition-all hover:border-primary/60 ${
                      isSelected ? "border-primary ring-2 ring-primary/20" : ""
                    }`}
                  >
                    {/* Номер зупинки на лінії таймлайну */}
                    <span className="absolute -left-[27px] top-4 w-5 h-5 rounded-full bg-primary text-primary-foreground text-[11px] font-bold flex items-center justify-center shadow-xs">
                      {stop.order}
                    </span>

                    <div className="flex items-center justify-between text-[11px] text-muted-foreground mb-1">
                      <span className="font-semibold text-primary">
                        {stop.arrival_time} – {stop.departure_time}
                      </span>
                      <span>Огляд: {stop.visit_duration_min} хв</span>
                    </div>

                    <h4 className="font-semibold text-sm leading-snug mb-1.5">
                      {stop.name}
                    </h4>

                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full text-white"
                        style={{ backgroundColor: catColor }}
                      >
                        {CATEGORY_LABELS[stop.primary_category] ||
                          stop.primary_category}
                      </span>

                      {stop.similarity !== null && (
                        <span className="text-[11px] font-medium text-emerald-600">
                          {/* {Math.round(stop.similarity * 100)}% збіг */}
                          {formatMatchPercentage(stop.similarity)}% збіг
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Індикатор переїзду/переходу до наступної точки */}
                  {stop.travel_to_next_min !== null && (
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground pl-2 py-0.5">
                      <Navigation className="w-3 h-3 text-primary/70" />
                      <span>
                        {routeData.transport_mode === "walking"
                          ? "Пішки"
                          : "Переїзд"}
                        : <strong>{stop.travel_to_next_min} хв</strong> (
                        {stop.distance_to_next_km} км)
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Кнопка збереження всього маршруту у Travel List */}
          <Button
            variant="secondary"
            className="w-full shadow-none"
            disabled={saveAllToTravelListMutation.isPending || savedSuccess}
            onClick={handleSaveCurrentDayToTravelList}
          >
            {savedSuccess ? (
              <>
                <Check className="w-4 h-4 mr-2 text-emerald-600" />
                Маршрут додано у Travel List!
              </>
            ) : (
              <>
                <BookmarkPlus className="w-4 h-4 mr-2 text-primary" />
                Зберегти всі точки дня у Travel List
              </>
            )}
          </Button>
        </section>
      )}
    </div>
  );
};
