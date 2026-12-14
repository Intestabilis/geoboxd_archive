import React, { useState, useRef, useCallback } from "react";
import Map, { Source, Layer, type MapRef } from "react-map-gl/maplibre";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { ArrowLeft, Star, BookmarkPlus, Navigation, X } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { useNavigate } from "react-router";

maplibregl.setWorkerUrl(workerUrl);

const UKRAINE_BOUNDS: [number, number, number, number] = [
  22.137, 44.386, 40.228, 52.379,
];

export interface PoiProperties {
  id: string;
  name: string;
  category: string;
}

export const MapComponent = () => {
  const mapRef = useRef<MapRef>(null);
  const navigate = useNavigate();

  const [activeRegion, setActiveRegion] = useState<string | null>(null);
  const [bounds, setBounds] = useState<string | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<PoiProperties | null>(null);

  const [filters, setFilters] = useState({
    effort_level: null as string | null,
    is_indoor: null as number | null,
  });

  const { data: poiGeoJson } = useQuery({
    queryKey: ["pois", bounds, activeRegion, filters],
    queryFn: async () => {
      if (!activeRegion || !bounds) return null;

      let url = `http://localhost:3000/api/pois?bounds=${bounds}&region=${activeRegion}`;

      if (filters.effort_level) url += `&effort_level=${filters.effort_level}`;
      if (filters.is_indoor !== null) url += `&is_indoor=${filters.is_indoor}`;

      const res = await axios.get(url);
      const data = res.data;

      // Гарантоване перетворення на FeatureCollection, щоб маркери з'явилися
      if (Array.isArray(data)) {
        return {
          type: "FeatureCollection",
          features: data.map((poi: any) => ({
            type: "Feature",
            geometry:
              typeof poi.coordinates === "string"
                ? JSON.parse(poi.coordinates)
                : poi.coordinates,
            properties: {
              id: poi.id,
              name: poi.name,
              category: poi.primary_category || poi.category,
            },
          })),
        };
      }
      return data;
    },
    enabled: !!activeRegion && !!bounds,
  });

  console.log(poiGeoJson);

  const handleMoveEnd = useCallback((e: any) => {
    const mapBounds = e.target.getBounds();
    if (mapBounds) {
      setBounds(
        `${mapBounds.getWest()},${mapBounds.getSouth()},${mapBounds.getEast()},${mapBounds.getNorth()}`,
      );
    }
  }, []);

  const handleMapClick = useCallback(
    (e: any) => {
      const feature = e.features?.[0];

      if (!feature) {
        setSelectedPoi(null);
        return;
      }

      if (feature.layer.id === "unclustered-point") {
        setSelectedPoi(feature.properties as PoiProperties);
        return;
      }

      if (feature.layer.id === "clusters") {
        const clusterId = feature.properties.cluster_id;
        const pointSource = mapRef.current?.getSource("tourist-pois") as any;
        if (pointSource) {
          pointSource.getClusterExpansionZoom(
            clusterId,
            (err: any, zoom: number) => {
              if (err) return;
              mapRef.current?.easeTo({
                center: (feature.geometry as any).coordinates,
                zoom: zoom + 1.5,
                duration: 500,
              });
            },
          );
        }
        return;
      }

      if (feature.layer.id === "regions-fill" && !activeRegion) {
        const regionName =
          feature.properties["name:en"] || feature.properties.name;
        setActiveRegion(regionName);

        mapRef.current?.flyTo({
          center: e.lngLat,
          zoom: 7.5,
          duration: 1500,
          essential: true,
        });
      }
    },
    [activeRegion],
  );

  const handleResetMap = () => {
    setActiveRegion(null);
    setSelectedPoi(null);
    mapRef.current?.flyTo({
      center: [31.1656, 48.3794],
      zoom: 5.5,
      duration: 1500,
      essential: true,
    });
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-zinc-950">
      {activeRegion && (
        <div className="absolute top-6 left-6 z-10">
          <Button
            onClick={handleResetMap}
            className="bg-zinc-900/90 hover:bg-zinc-800 text-white backdrop-blur-md shadow-lg border border-zinc-700 font-semibold"
          >
            <ArrowLeft className="w-4 h-4 mr-2" /> Назад до мапи України
          </Button>
          <div className="mt-2 ml-1">
            <span className="text-zinc-400 text-sm font-medium tracking-wide drop-shadow-md">
              Поточний регіон:{" "}
              <span className="text-white font-bold">{activeRegion}</span>
            </span>
          </div>
        </div>
      )}

      <Map
        ref={mapRef}
        style={{ width: "100vw", height: "100vh" }}
        initialViewState={{
          longitude: 31.1656,
          latitude: 48.3794,
          zoom: 5.5,
        }}
        maxBounds={UKRAINE_BOUNDS}
        mapStyle="https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json"
        onLoad={handleMoveEnd}
        onMoveEnd={handleMoveEnd}
        onClick={handleMapClick}
        interactiveLayerIds={["clusters", "unclustered-point", "regions-fill"]}
        cursor={activeRegion ? "pointer" : "crosshair"}
        dragPan={!!activeRegion}
        scrollZoom={!!activeRegion}
        doubleClickZoom={!!activeRegion}
        touchZoomRotate={!!activeRegion}
      >
        {!activeRegion && (
          <Source
            id="ukraine-regions"
            type="geojson"
            data="/ukraine-regions.geojson"
          >
            <Layer
              id="regions-fill"
              type="fill"
              paint={{
                "fill-color": "#3b82f6",
                "fill-opacity": [
                  "case",
                  ["boolean", ["feature-state", "hover"], false],
                  0.3,
                  0.05,
                ],
              }}
            />
            <Layer
              id="regions-line"
              type="line"
              paint={{
                "line-color": "#3b82f6",
                "line-width": 1,
                "line-opacity": 0.4,
              }}
            />
          </Source>
        )}

        {activeRegion && poiGeoJson && (
          <Source
            id="tourist-pois"
            type="geojson"
            data={poiGeoJson}
            cluster={true}
            clusterMaxZoom={14}
            clusterRadius={50}
          >
            <Layer
              id="clusters"
              type="circle"
              filter={["has", "point_count"]}
              paint={{
                "circle-color": [
                  "step",
                  ["get", "point_count"],
                  "#10b981",
                  10,
                  "#3b82f6",
                  50,
                  "#8b5cf6",
                ],
                "circle-radius": [
                  "step",
                  ["get", "point_count"],
                  15,
                  10,
                  20,
                  50,
                  25,
                ],
                "circle-stroke-width": 2,
                "circle-stroke-color": "#18181b",
              }}
            />
            <Layer
              id="cluster-count"
              type="symbol"
              filter={["has", "point_count"]}
              layout={{
                "text-field": "{point_count_abbreviated}",
                "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
                "text-size": 13,
              }}
              paint={{ "text-color": "#ffffff" }}
            />
            <Layer
              id="unclustered-point"
              type="circle"
              filter={["!", ["has", "point_count"]]}
              paint={{
                "circle-color": "#f59e0b",
                "circle-radius": 7,
                "circle-stroke-width": 2,
                "circle-stroke-color": "#18181b",
              }}
            />
          </Source>
        )}
      </Map>

      {/* Сайдбар з абсолютним позиціонуванням поверх мапи */}
      <div
        className={`absolute top-0 right-0 h-full bg-zinc-50 border-l border-slate-200 shadow-2xl transition-transform duration-300 ease-in-out z-20 ${
          selectedPoi ? "translate-x-0 w-[400px]" : "translate-x-full w-[400px]"
        }`}
      >
        {selectedPoi && (
          <div className="w-full h-full flex flex-col overflow-y-auto">
            <div className="relative h-64 bg-zinc-900 w-full shrink-0">
              <img
                src="https://images.unsplash.com/photo-1563865436874-9aef32095fad?q=80&w=1000&auto=format&fit=crop"
                alt="Плейсхолдер"
                className="w-full h-full object-cover opacity-60"
              />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSelectedPoi(null)}
                className="absolute top-4 right-4 text-white hover:bg-white/20 rounded-full"
              >
                <X className="w-5 h-5" />
              </Button>
              <div className="absolute bottom-4 left-6">
                <Badge
                  variant="secondary"
                  className="bg-zinc-800/80 text-zinc-100 border-none px-3 py-1 uppercase tracking-wider text-xs font-bold"
                >
                  {selectedPoi.category.replace("_", " ")}
                </Badge>
              </div>
            </div>

            <div className="p-6 flex-1 flex flex-col">
              <h2 className="text-3xl font-black tracking-tight leading-tight text-slate-900 mb-6">
                {selectedPoi.name}
              </h2>

              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm mb-6">
                <div className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-3 text-center">
                  Ваша оцінка
                </div>
                <div className="flex justify-center gap-1 mb-4">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      className="text-slate-200 hover:text-amber-400 transition-colors"
                    >
                      <Star className="w-8 h-8 fill-current" />
                    </button>
                  ))}
                </div>
                <Button className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">
                  <BookmarkPlus className="w-4 h-4 mr-2" /> Додати до списку
                </Button>
              </div>

              <div className="prose prose-sm text-slate-600 mb-8 flex-1">
                <p>
                  Детальний опис об'єкта підтягуватиметься сюди після
                  підключення API для повної інформації.
                </p>
              </div>

              <Button
                onClick={() => navigate(`/poi/${selectedPoi.id}`)}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white h-12 text-md font-semibold"
              >
                Детальніше про об'єкт <Navigation className="w-4 h-4 ml-2" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
