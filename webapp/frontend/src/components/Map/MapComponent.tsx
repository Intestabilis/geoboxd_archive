import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import MapGL, {
  Source,
  Layer,
  type MapRef,
  type MapLayerMouseEvent,
} from "react-map-gl/maplibre";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useQuery } from "@tanstack/react-query";
import { fetchPois, type RouteDayPlan } from "../../api/pois.ts";
import { CATEGORY_COLORS } from "./PoiFiltersBar.tsx";

maplibregl.setWorkerUrl(workerUrl);

const INITIAL_BBOX: [number, number, number, number] = [
  22.13, 44.38, 40.22, 52.37,
];

const CATEGORY_COLOR_MATCH_EXPRESSION: any = [
  "match",
  ["get", "primary_category"],
  ...Object.entries(CATEGORY_COLORS).flatMap(([cat, color]) => [cat, color]),
  "#0284c7", // Дефолтний колір
];

const calculateFeatureBbox = (
  geometry: any,
): [number, number, number, number] | null => {
  if (
    !geometry ||
    (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon")
  )
    return null;
  let minLng = 180,
    minLat = 90,
    maxLng = -180,
    maxLat = -90;

  const processCoordinates = (coords: any[]) => {
    coords.forEach((coord) => {
      if (Array.isArray(coord[0])) {
        processCoordinates(coord);
      } else {
        const [lng, lat] = coord;
        if (lng < minLng) minLng = lng;
        if (lat < minLat) minLat = lat;
        if (lng > maxLng) maxLng = lng;
        if (lat > maxLat) maxLat = lat;
      }
    });
  };

  processCoordinates(geometry.coordinates);
  return [minLng, minLat, maxLng, maxLat];
};

interface MapProps {
  selectedRegion: string | null;
  selectedPoiId: string | null;
  activeRouteDay?: RouteDayPlan | null;
  filters?: {
    is_indoor?: number;
    effort_level?: string;
    primary_category?: string;
  };
  onRegionSelect: (
    region: string,
    bbox?: [number, number, number, number],
  ) => void;
  onPoiSelect: (poi: any) => void;
  flyToTarget?: {
    lng: number;
    lat: number;
    region_name?: string;
    timestamp: number;
  } | null;
}

export const MapComponent = ({
  selectedRegion,
  selectedPoiId,
  activeRouteDay,
  filters,
  onRegionSelect,
  onPoiSelect,
  flyToTarget,
}: MapProps) => {
  const mapRef = useRef<MapRef>(null);
  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);
  const [currentBbox, setCurrentBbox] = useState<string | undefined>();

  const isMapLocked = selectedRegion === null;

  const [isMapLoaded, setIsMapLoaded] = useState(false);

  // Завантажуємо повний GeoJSON областей у пам'ять, щоб уникнути нарізки тайлів MapLibre
  const { data: regionsGeoJson } = useQuery({
    queryKey: ["ukraine-regions-geojson"],
    queryFn: async () => {
      const res = await fetch("/ukraine-regions.geojson");
      return res.json();
    },
    staleTime: Infinity,
  });

  // Хелпер для отримання точного BBOX області з повного GeoJSON
  const getRegionBounds = useCallback(
    (regionName: string) => {
      if (!regionsGeoJson?.features) return null;
      const feature = regionsGeoJson.features.find(
        (f: any) =>
          f.properties?.name === regionName ||
          f.properties?.["name:uk"] === regionName ||
          f.properties?.NAME_1 === regionName,
      );
      if (!feature) return null;

      const bbox = calculateFeatureBbox(feature.geometry);
      if (!bbox) return null;

      const lngDiff = bbox[2] - bbox[0];
      const latDiff = bbox[3] - bbox[1];

      // 15% буфер навколо області, щоб об'єкти біля меж вільно центрувалися на високому зумі
      const paddedBbox: [number, number, number, number] = [
        bbox[0] - lngDiff * 0.15,
        bbox[1] - latDiff * 0.15,
        bbox[2] + lngDiff * 0.15,
        bbox[3] + latDiff * 0.15,
      ];

      return { bbox, paddedBbox };
    },
    [regionsGeoJson],
  );

  const queryParams = useMemo(
    () => ({
      region_name: selectedRegion,
      bbox: currentBbox,
      ...filters,
    }),
    [selectedRegion, currentBbox, filters],
  );

  const { data: poiData } = useQuery({
    queryKey: ["pois", queryParams],
    queryFn: () => fetchPois(queryParams),
    enabled: !!selectedRegion,
    staleTime: 1000 * 60 * 5,
  });

  // Повернення до глобальної мапи України
  useEffect(() => {
    if (!selectedRegion && mapRef.current) {
      const map = mapRef.current.getMap();
      setCurrentBbox(undefined);
      map.setMaxBounds(null);
      map.setMinZoom(5);
      map.fitBounds(INITIAL_BBOX, {
        padding: 10,
        duration: 1000,
        essential: true,
      });
    }
  }, [selectedRegion]);

  // Переліт до обраного об'єкта зі списку рекомендацій
  useEffect(() => {
    if (!flyToTarget || !mapRef.current || !isMapLoaded) return;
    const map = mapRef.current.getMap();

    // Знімаємо обмеження перед початком польоту
    map.setMaxBounds(null);
    map.setMinZoom(5);

    // Зумимо на 15 рівень (більше ніж clusterMaxZoom=14, щоб точка точно вийшла з кластера)
    map.flyTo({
      center: [flyToTarget.lng, flyToTarget.lat],
      zoom: 15,
      duration: 1400,
      essential: true,
    });

    const lockToRegionOnMoveEnd = () => {
      if (!mapRef.current) return;
      const currentMap = mapRef.current.getMap();
      const targetRegion = flyToTarget.region_name || selectedRegion;

      if (targetRegion) {
        const boundsData = getRegionBounds(targetRegion);
        if (boundsData) {
          currentMap.setMaxBounds(boundsData.paddedBbox);
          currentMap.setMinZoom(6.5);
        }
      }
    };

    map.once("moveend", lockToRegionOnMoveEnd);

    return () => {
      map.off("moveend", lockToRegionOnMoveEnd);
    };
  }, [flyToTarget, selectedRegion, getRegionBounds, isMapLoaded]);

  const onMapClick = useCallback(
    async (event: MapLayerMouseEvent) => {
      const map = mapRef.current?.getMap();
      if (!map) return;

      const features = map.queryRenderedFeatures(event.point);
      if (!features.length) return;

      // 1. Клік по області (коли мапа на глобальному рівні)
      const regionFeature = features.find((f) => f.layer.id === "regions-fill");
      if (regionFeature && isMapLocked) {
        const regionName =
          regionFeature.properties.name ||
          regionFeature.properties["name:uk"] ||
          regionFeature.properties.NAME_1;

        if (!regionName) return;

        const boundsData = getRegionBounds(regionName);
        const bbox =
          boundsData?.bbox || calculateFeatureBbox(regionFeature.geometry);
        if (!bbox) return;

        const lngDiff = bbox[2] - bbox[0];
        const latDiff = bbox[3] - bbox[1];
        const paddedBbox: [number, number, number, number] =
          boundsData?.paddedBbox || [
            bbox[0] - lngDiff * 0.15,
            bbox[1] - latDiff * 0.15,
            bbox[2] + lngDiff * 0.15,
            bbox[3] + latDiff * 0.15,
          ];

        map.setMaxBounds(null);
        map.setMinZoom(5);
        onRegionSelect(regionName, paddedBbox);

        map.fitBounds(bbox, { padding: 40, duration: 1200, essential: true });

        map.once("moveend", () => {
          if (mapRef.current) {
            const currentMap = mapRef.current.getMap();
            currentMap.setMaxBounds(paddedBbox);
            currentMap.setMinZoom(Math.max(6, currentMap.getZoom() - 0.3));
          }
        });
        return;
      }

      // 2. Клік по кластеру
      const clusterFeature = features.find((f) => f.layer.id === "clusters");
      if (clusterFeature) {
        const clusterId = clusterFeature.properties.cluster_id;
        const source = map.getSource("pois-source") as maplibregl.GeoJSONSource;
        try {
          const zoom = await source.getClusterExpansionZoom(clusterId);
          map.easeTo({
            center: (clusterFeature.geometry as GeoJSON.Point).coordinates as [
              number,
              number,
            ],
            zoom: zoom + 1,
            duration: 500,
          });
        } catch (error) {
          console.error("Помилка зуму кластера:", error);
        }
        return;
      }

      // 3. Клік по конкретному POI на мапі
      const poiFeature = features.find(
        (f) => f.layer.id === "unclustered-point",
      );
      if (poiFeature) {
        onPoiSelect(poiFeature.properties);
      }
    },
    [isMapLocked, onRegionSelect, onPoiSelect, getRegionBounds],
  );

  const onMouseMove = useCallback(
    (event: MapLayerMouseEvent) => {
      const map = mapRef.current?.getMap();
      if (!map) return;

      if (isMapLocked) {
        const features = map.queryRenderedFeatures(event.point, {
          layers: ["regions-fill"],
        });
        if (features.length > 0) {
          map.getCanvas().style.cursor = "pointer";
          setHoveredRegion(
            features[0].properties.name ||
              features[0].properties["name:uk"] ||
              features[0].properties.NAME_1,
          );
        } else {
          map.getCanvas().style.cursor = "default";
          setHoveredRegion(null);
        }
      } else {
        // Усередині області міняємо курсор лише при наведенні на маркери або кластери
        const interactiveFeatures = map.queryRenderedFeatures(event.point, {
          layers: ["clusters", "unclustered-point"],
        });
        map.getCanvas().style.cursor =
          interactiveFeatures.length > 0 ? "pointer" : "grab";
      }
    },
    [isMapLocked],
  );

  const handleMapMoveEnd = useCallback(
    (evt: any) => {
      if (isMapLocked) return;
      const bounds = evt.target.getBounds();
      setCurrentBbox(
        `${bounds.getWest()},${bounds.getSouth()},${bounds.getEast()},${bounds.getNorth()}`,
      );
    },
    [isMapLocked],
  );

  // Формуємо GeoJSON для лінії маршруту та пронумерованих точок зупинок
  const routeGeoJson = useMemo(() => {
    if (!activeRouteDay || activeRouteDay.stops.length === 0) return null;

    return {
      line: {
        type: "Feature" as const,
        geometry: activeRouteDay.route_geometry,
        properties: {},
      },
      stops: {
        type: "FeatureCollection" as const,
        features: activeRouteDay.stops.map((s) => ({
          type: "Feature" as const,
          geometry: {
            type: "Point" as const,
            coordinates: [s.lng, s.lat],
          },
          properties: {
            id: s.id,
            name: s.name,
            order: s.order,
          },
        })),
      },
    };
  }, [activeRouteDay]);

  // Автоматичне масштабування мапи під усі точки активного дня маршруту
  useEffect(() => {
    if (
      !activeRouteDay ||
      activeRouteDay.stops.length === 0 ||
      !mapRef.current ||
      !isMapLoaded
    ) {
      return;
    }
    const map = mapRef.current.getMap();
    map.setMaxBounds(null);
    map.setMinZoom(5);

    if (activeRouteDay.stops.length === 1) {
      map.flyTo({
        center: [activeRouteDay.stops[0].lng, activeRouteDay.stops[0].lat],
        zoom: 14,
        duration: 1200,
      });
      return;
    }

    const lngs = activeRouteDay.stops.map((s) => s.lng);
    const lats = activeRouteDay.stops.map((s) => s.lat);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);

    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: 90, maxZoom: 15, duration: 1200 },
    );
  }, [activeRouteDay, isMapLoaded]);

  return (
    <MapGL
      ref={mapRef}
      initialViewState={{
        longitude: 31.1656,
        latitude: 48.3794,
        zoom: 5.5,
      }}
      mapStyle="https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json"
      onMoveEnd={handleMapMoveEnd}
      onClick={onMapClick}
      onMouseMove={onMouseMove}
      onMouseLeave={() => setHoveredRegion(null)}
      mapLib={maplibregl}
      style={{ width: "100%", height: "100%" }}
      dragPan={!isMapLocked}
      scrollZoom={!isMapLocked}
      doubleClickZoom={!isMapLocked}
      dragRotate={false}
      touchZoomRotate={!isMapLocked}
      onLoad={() => setIsMapLoaded(true)}
    >
      {regionsGeoJson && (
        <Source id="regions-source" type="geojson" data={regionsGeoJson}>
          <Layer
            id="regions-fill"
            type="fill"
            paint={{
              "fill-color": "#4a90e2",
              "fill-opacity": [
                "case",
                ["==", ["get", "name"], hoveredRegion],
                0.3,
                ["==", ["get", "name:uk"], hoveredRegion],
                0.3,
                [
                  "all",
                  ["!=", selectedRegion, null],
                  ["!=", ["get", "name"], selectedRegion],
                  ["!=", ["get", "name:uk"], selectedRegion],
                ],
                0.05,
                0.1,
              ],
            }}
          />
          <Layer
            id="regions-line"
            type="line"
            paint={{
              "line-color": "#2c3e50",
              "line-width": [
                "case",
                ["==", ["get", "name"], hoveredRegion],
                2,
                ["==", ["get", "name:uk"], hoveredRegion],
                2,
                0.5,
              ],
            }}
          />
        </Source>
      )}

      {poiData && selectedRegion && (
        <Source
          id="pois-source"
          type="geojson"
          data={poiData}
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
                "#51bbd6",
                100,
                "#f1f075",
                750,
                "#f28cb1",
              ],
              "circle-radius": [
                "step",
                ["get", "point_count"],
                20,
                100,
                30,
                750,
                40,
              ],
            }}
          />
          <Layer
            id="cluster-count"
            type="symbol"
            filter={["has", "point_count"]}
            layout={{
              "text-field": "{point_count_abbreviated}",
              "text-font": ["Open Sans Semibold", "Open Sans Regular"],
              "text-size": 12,
            }}
          />

          {/* Зовнішній ореол (підсвітка) для обраного об'єкта */}
          <Layer
            id="selected-poi-halo"
            type="circle"
            filter={[
              "all",
              ["!", ["has", "point_count"]],
              ["==", ["get", "id"], selectedPoiId || ""],
            ]}
            paint={{
              "circle-color": "#ffffff",
              "circle-opacity": 0.4,
              "circle-radius": 20,
              "circle-stroke-width": 3,
              "circle-stroke-color": "#111827",
              "circle-stroke-opacity": 0.9,
            }}
          />

          {/* Маркери окремих POI (обраний об'єкт виділяється кольором і розміром) */}
          <Layer
            id="unclustered-point"
            type="circle"
            filter={["!", ["has", "point_count"]]}
            paint={{
              "circle-color": CATEGORY_COLOR_MATCH_EXPRESSION,
              "circle-radius": [
                "case",
                ["==", ["get", "id"], selectedPoiId || ""],
                12, // Збільшений розмір для активного об'єкта
                8,
              ],
              "circle-stroke-width": [
                "case",
                ["==", ["get", "id"], selectedPoiId || ""],
                3.5,
                1.5,
              ],
              "circle-stroke-color": [
                "case",
                ["==", ["get", "id"], selectedPoiId || ""],
                "#111827", // Темна контрастна обводка для обраного маркера
                "#ffffff",
              ],
            }}
          />
        </Source>
      )}
      {/* Маршрути */}
      {routeGeoJson && (
        <>
          <Source
            id="route-line-source"
            type="geojson"
            data={routeGeoJson.line}
          >
            {/* Біла підкладка лінії для контрасту */}
            <Layer
              id="route-line-casing"
              type="line"
              layout={{ "line-join": "round", "line-cap": "round" }}
              paint={{
                "line-color": "#ffffff",
                "line-width": 8,
                "line-opacity": 0.9,
              }}
            />
            {/* Основна лінія маршруту */}
            <Layer
              id="route-line-main"
              type="line"
              layout={{ "line-join": "round", "line-cap": "round" }}
              paint={{
                "line-color": "#2563eb",
                "line-width": 4.5,
                "line-dasharray": [2, 1.5],
              }}
            />
          </Source>

          <Source
            id="route-stops-source"
            type="geojson"
            data={routeGeoJson.stops}
          >
            <Layer
              id="route-stops-circle"
              type="circle"
              paint={{
                "circle-color": [
                  "case",
                  ["==", ["get", "id"], selectedPoiId || ""],
                  "#ea580c",
                  "#1d4ed8",
                ],
                "circle-radius": 13,
                "circle-stroke-width": 2.5,
                "circle-stroke-color": "#ffffff",
              }}
            />
            <Layer
              id="route-stops-number"
              type="symbol"
              layout={{
                "text-field": ["to-string", ["get", "order"]],
                "text-size": 12,
                "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
                "text-allow-overlap": true,
              }}
              paint={{
                "text-color": "#ffffff",
              }}
            />
          </Source>
        </>
      )}
    </MapGL>
  );
};
