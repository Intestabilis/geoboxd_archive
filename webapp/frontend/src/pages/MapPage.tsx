import { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router";
import { useMutation } from "@tanstack/react-query";
import {
  fetchRecommendations,
  fetchRouteItinerary,
  type RecommendedPoi,
  type RecommendationsResponse,
  type PoiFilters,
  type RouteItineraryResponse,
  type RouteStop,
} from "../api/pois.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { MapComponent } from "../components/Map/MapComponent.tsx";
import { MapLegend } from "../components/Map/MapLegend.tsx";
import { PoiFiltersBar } from "../components/Map/PoiFiltersBar.tsx";
import { RecommendationsList } from "../components/Map/RecommendationsList.tsx";
import { PoiDetailsPanel } from "../components/Map/PoiDetailsPanel.tsx";
import { Button } from "../components/ui/button.tsx";
import { ArrowLeft, Sparkles, LogIn, Compass, Route } from "lucide-react";
import { RoutePlannerPanel } from "../components/Map/RoutePlannerPanel.tsx";

export const MapPage = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const [isTraveling, setIsTraveling] = useState<boolean>(true);
  const [filters, setFilters] = useState<
    Omit<PoiFilters, "bbox" | "region_name">
  >({});

  const [recommendations, setRecommendations] =
    useState<RecommendationsResponse | null>(null);

  const [flyToTarget, setFlyToTarget] = useState<{
    lng: number;
    lat: number;
    region_name?: string;
    timestamp: number;
  } | null>(null);

  // стейти для маршруту
  const [sidebarMode, setSidebarMode] = useState<"recommendations" | "route">(
    "recommendations",
  );
  const [routeData, setRouteData] = useState<RouteItineraryResponse | null>(
    null,
  );
  const [activeRouteDayNumber, setActiveRouteDayNumber] = useState<number>(1);

  const activeRouteDay =
    routeData?.days.find((d) => d.day_number === activeRouteDayNumber) ||
    routeData?.days[0] ||
    null;

  const routeMutation = useMutation({
    mutationFn: (config: {
      transport_mode: "walking" | "driving";
      days: number;
      hours_per_day: number;
    }) =>
      fetchRouteItinerary({
        region_name: selectedRegion,
        transport_mode: config.transport_mode,
        days: config.days,
        hours_per_day: config.hours_per_day,
        is_traveling: isTraveling ? 1 : 0,
        is_indoor: filters.is_indoor,
        primary_category: filters.primary_category,
      }),
    onSuccess: (data) => {
      setRouteData(data);
      setActiveRouteDayNumber(1);
      setSelectedPoiId(null);
      if (!selectedRegion && data.days[0]?.region_name) {
        setSelectedRegion(data.days[0].region_name);
      }
    },
  });

  // Обробка переходу зі сторінки /poi/:id ("Показати на мапі")
  useEffect(() => {
    const poiIdParam = searchParams.get("poiId");
    const regionParam = searchParams.get("region");
    const latParam = searchParams.get("lat");
    const lngParam = searchParams.get("lng");

    if (poiIdParam && latParam && lngParam) {
      if (regionParam) {
        setSelectedRegion(regionParam);
      }
      setSelectedPoiId(poiIdParam);
      setFlyToTarget({
        lng: Number(lngParam),
        lat: Number(latParam),
        region_name: regionParam || undefined,
        timestamp: Date.now(),
      });
      // Очищуємо URL-параметри після зчитування
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const recMutation = useMutation({
    mutationFn: (region: string | null) =>
      fetchRecommendations({
        region_name: region,
        is_traveling: isTraveling ? 1 : 0,
        ...filters,
        limit: 10,
      }),
    onSuccess: (data) => {
      setRecommendations(data);
      setSelectedPoiId(null);
    },
  });

  const handleRegionSelect = (region: string) => {
    setSelectedRegion(region);
    setSelectedPoiId(null);
    setRecommendations(null);
  };

  const handleResetMap = () => {
    setSelectedRegion(null);
    setSelectedPoiId(null);
    setRecommendations(null);
    setFlyToTarget(null);
  };

  const handleMapPoiSelect = (poiProperties: any) => {
    setSelectedPoiId(poiProperties.id);
  };

  const handleRecommendationSelect = (poi: RecommendedPoi) => {
    if (!selectedRegion && poi.region_name) {
      setSelectedRegion(poi.region_name);
    }
    setSelectedPoiId(poi.id);
    setFlyToTarget({
      lng: poi.lng,
      lat: poi.lat,
      region_name: poi.region_name || selectedRegion || undefined,
      timestamp: Date.now(),
    });
  };

  return (
    <div className="flex w-full h-[calc(100vh-4rem)] overflow-hidden">
      {/* Ліва частина: Мапа + Легенда категорій */}
      <div className="flex-1 relative bg-muted">
        <div className="w-full h-full">
          <MapComponent
            selectedRegion={selectedRegion}
            selectedPoiId={selectedPoiId}
            activeRouteDay={sidebarMode === "route" ? activeRouteDay : null}
            filters={filters}
            onRegionSelect={handleRegionSelect}
            onPoiSelect={handleMapPoiSelect}
            flyToTarget={flyToTarget}
          />
        </div>

        {/* Інтерактивна легенда кольорів категорій показується всередині обраної області */}
        {selectedRegion && (
          <MapLegend
            activeCategory={filters.primary_category}
            onSelectCategory={(cat) =>
              setFilters((prev) => ({ ...prev, primary_category: cat }))
            }
          />
        )}
      </div>

      {/* Права частина: Сайдбар */}
      <aside className="w-[450px] border-l bg-card flex flex-col shrink-0 overflow-y-auto">
        <div className="p-6 flex flex-col gap-6">
          {selectedRegion && !selectedPoiId && (
            <Button
              variant="ghost"
              className="w-fit shadow-none -ml-4 text-muted-foreground"
              onClick={handleResetMap}
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              До карти України
            </Button>
          )}

          {/* 
          <div className="flex flex-col gap-3">
                    <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={isTraveling}
                        onChange={(e) => setIsTraveling(e.target.checked)}
                        className="rounded border-input text-primary focus:ring-primary"
                      />
                      Режим мандрівника (фокус на визначних пам'ятках)
                    </label>

                    <Button
                      className="shadow-none w-full"
                      disabled={recMutation.isPending}
                      onClick={() => recMutation.mutate(selectedRegion)}
                    >
                      <Sparkles className="w-4 h-4 mr-2" />
                      {recMutation.isPending
                        ? "Підбираємо локації..."
                        : selectedRegion
                          ? "Згенерувати для області"
                          : "Згенерувати топ по Україні"}
                    </Button>
                  </div>
          */}

          {selectedPoiId ? (
            <PoiDetailsPanel
              poiId={selectedPoiId}
              hasActiveRecommendations={!!recommendations}
              onClose={() => setSelectedPoiId(null)}
            />
          ) : (
            <>
              {/* Перемикач режиму роботи: Топ локацій vs Генератор маршрутів */}
              <div className="grid grid-cols-2 gap-1.5 bg-muted p-1 rounded-xl border">
                <button
                  type="button"
                  onClick={() => setSidebarMode("recommendations")}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                    sidebarMode === "recommendations"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                  Топ локацій
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarMode("route")}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                    sidebarMode === "route"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Route className="w-3.5 h-3.5 text-primary" />
                  Скласти маршрут
                </button>
              </div>

              {sidebarMode === "recommendations" ? (
                <div className="flex flex-col gap-3">
                  <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isTraveling}
                      onChange={(e) => setIsTraveling(e.target.checked)}
                      className="rounded border-input text-primary focus:ring-primary"
                    />
                    Режим мандрівника (фокус на визначних пам'ятках)
                  </label>

                  <Button
                    className="shadow-none w-full"
                    disabled={recMutation.isPending}
                    onClick={() => recMutation.mutate(selectedRegion)}
                  >
                    <Sparkles className="w-4 h-4 mr-2" />
                    {recMutation.isPending
                      ? "Підбираємо локації..."
                      : selectedRegion
                        ? "Згенерувати для області"
                        : "Згенерувати топ по Україні"}
                  </Button>
                </div>
              ) : user ? (
                <RoutePlannerPanel
                  selectedRegion={selectedRegion}
                  isGenerating={routeMutation.isPending}
                  routeData={routeData}
                  activeDayNumber={activeRouteDayNumber}
                  selectedPoiId={selectedPoiId}
                  onGenerate={(cfg) => routeMutation.mutate(cfg)}
                  onSelectDay={(dayNum) => setActiveRouteDayNumber(dayNum)}
                  onSelectStop={(stop: RouteStop) =>
                    handleRecommendationSelect(stop)
                  }
                  onClearRoute={() => setRouteData(null)}
                />
              ) : (
                <div className="bg-muted/40 p-5 rounded-xl text-center border border-dashed">
                  <p className="text-xs text-muted-foreground mb-3">
                    Побудова персональних маршрутів доступна лише авторизованим
                    мандрівникам.
                  </p>
                  <Button
                    asChild
                    variant="outline"
                    className="shadow-none w-full"
                  >
                    <Link to="/login">Увійти в акаунт</Link>
                  </Button>
                </div>
              )}

              <PoiFiltersBar
                filters={filters}
                onChange={setFilters}
                onReset={() => setFilters({})}
              />

              {sidebarMode === "recommendations" && recommendations && (
                <RecommendationsList
                  items={recommendations.items}
                  isColdStart={recommendations.is_cold_start}
                  selectedPoiId={selectedPoiId}
                  onSelectPoi={handleRecommendationSelect}
                  onClear={() => setRecommendations(null)}
                />
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
};
