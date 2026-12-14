import type { FeatureCollection } from "geojson";
import { axiosClient } from "./axios-client";

export interface PoiFilters {
  bbox?: string;
  region_name?: string | null;
  is_indoor?: number;
  effort_level?: string;
  primary_category?: string;
}

export interface RecommendedPoi {
  id: string;
  name: string;
  primary_category: string;
  effort_level: string;
  is_indoor: number;
  region_name: string;
  popularity_score: number;
  similarity: number | null;
  lng: number;
  lat: number;
}

export interface RecommendationsResponse {
  is_cold_start: boolean;
  items: RecommendedPoi[];
}

export interface RouteStop extends RecommendedPoi {
  order: number;
  arrival_time: string;
  departure_time: string;
  visit_duration_min: number;
  travel_to_next_min: number | null;
  distance_to_next_km: number | null;
}

export interface RouteDayPlan {
  day_number: number;
  region_name: string | null;
  total_distance_km: number;
  total_duration_hours: number;
  total_visit_minutes: number;
  total_travel_minutes: number;
  route_geometry: {
    type: "LineString";
    coordinates: [number, number][];
  };
  stops: RouteStop[];
}

export interface RouteItineraryResponse {
  is_cold_start: boolean;
  transport_mode: "walking" | "driving";
  days: RouteDayPlan[];
}

export const fetchPois = async (
  filters: PoiFilters,
): Promise<FeatureCollection> => {
  // Використовуємо axios. Запит піде на {BASE_URL}/api/pois
  const response = await axiosClient.get<FeatureCollection>("/api/pois", {
    params: filters,
  });

  return response.data;
};

export const fetchPoiById = async (id: string) => {
  const response = await axiosClient.get(`/api/pois/${id}`);
  return response.data;
};

export const fetchRecommendations = async (params: {
  region_name?: string | null;
  is_traveling?: number;
  is_indoor?: number;
  effort_level?: string;
  primary_category?: string;
  limit?: number;
}): Promise<RecommendationsResponse> => {
  const cleanParams: Record<string, any> = {
    is_traveling: params.is_traveling ?? 1,
    limit: params.limit ?? 10,
  };

  if (params.region_name) cleanParams.region_name = params.region_name;
  if (params.is_indoor !== undefined) cleanParams.is_indoor = params.is_indoor;
  if (params.effort_level) cleanParams.effort_level = params.effort_level;
  if (params.primary_category)
    cleanParams.primary_category = params.primary_category;

  const response = await axiosClient.get<RecommendationsResponse>(
    "/api/pois/recommendations",
    {
      params: cleanParams,
    },
  );
  return response.data;
};

export const fetchRouteItinerary = async (params: {
  region_name?: string | null;
  transport_mode: "walking" | "driving";
  days: number;
  hours_per_day: number;
  is_traveling?: number;
  is_indoor?: number;
  primary_category?: string;
}): Promise<RouteItineraryResponse> => {
  const cleanParams: Record<string, any> = {
    transport_mode: params.transport_mode,
    days: params.days,
    hours_per_day: params.hours_per_day,
    is_traveling: params.is_traveling ?? 1,
  };

  if (params.region_name) cleanParams.region_name = params.region_name;
  if (params.is_indoor !== undefined) cleanParams.is_indoor = params.is_indoor;
  if (params.primary_category)
    cleanParams.primary_category = params.primary_category;

  const response = await axiosClient.get<RouteItineraryResponse>(
    "/api/pois/route",
    {
      params: cleanParams,
    },
  );
  return response.data;
};
