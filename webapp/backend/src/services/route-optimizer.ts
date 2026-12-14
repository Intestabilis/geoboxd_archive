export type TransportMode = "walking" | "driving";

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface RouteCandidateInput extends GeoPoint {
  id: string;
  name: string;
  primary_category: string;
  effort_level: string;
  is_indoor: number;
  region_name: string;
  photo_url: string | null;
  popularity_score: number;
  similarity: number | null;
}

interface ScoredCandidate extends RouteCandidateInput {
  visit_minutes: number;
  base_score: number;
}

interface TransportConfig {
  maxStepRadiusKm: number;
  maxClusterRadiusKm: number;
  speedKmh: number;
  tortuosity: number;
  osrmProfile: "foot" | "driving";
}

interface OsrmRouteResult {
  geometry: {
    type: "LineString";
    coordinates: [number, number][];
  };
  legMinutes: number[];
  legDistanceKm: number[];
}

interface OsrmApiResponse {
  code?: string;
  routes?: Array<{
    geometry: {
      type: "LineString";
      coordinates: [number, number][];
    };
    legs?: Array<{
      distance: number;
      duration: number;
    }>;
  }>;
}

export interface RouteBuildOptions {
  regionName?: string;
  transportMode: TransportMode;
  days: number;
  hoursPerDay: number;
}

const EARTH_RADIUS_KM = 6371.0;
const DAY_START_MINUTES = 10 * 60; // 10:00
const MAX_STOPS_PER_DAY = 7;
const BUDGET_FLEX_MINUTES = 20;
const OSRM_TIMEOUT_MS = 3500;

const UTILITY_SIMILARITY_WEIGHT = 0.72;
const UTILITY_POPULARITY_WEIGHT = 0.28;
const MMR_CONSECUTIVE_PENALTY = 0.55;
const MMR_REPEATED_PENALTY = 0.4;

const EFFORT_MINUTES: Record<string, number> = {
  low: 45,
  medium: 90,
  high: 150,
};

const TRANSPORT_CONFIGS: Record<TransportMode, TransportConfig> = {
  walking: {
    maxStepRadiusKm: 3.5,
    maxClusterRadiusKm: 5.5,
    speedKmh: 4.5,
    tortuosity: 1.3,
    osrmProfile: "foot",
  },
  driving: {
    maxStepRadiusKm: 42.0,
    maxClusterRadiusKm: 65.0,
    speedKmh: 55.0,
    tortuosity: 1.35,
    osrmProfile: "driving",
  },
};

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function estimateTravelMinutes(
  distanceKm: number,
  config: TransportConfig,
): number {
  return Math.max(
    3,
    Math.round(((distanceKm * config.tortuosity) / config.speedKmh) * 60),
  );
}

function formatClockTime(totalMinutesFromMidnight: number): string {
  const hrs = Math.floor(totalMinutesFromMidnight / 60) % 24;
  const mins = Math.round(totalMinutesFromMidnight % 60);
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

/** 2-Opt Tsp optimization */
export function optimizeRouteOrder2Opt<T extends GeoPoint>(stops: T[]): T[] {
  if (stops.length <= 2) return stops;

  const route = [...stops];
  let improved = true;

  const totalDist = (arr: T[]): number => {
    let sum = 0;
    for (let i = 0; i < arr.length - 1; i++) {
      sum += haversineKm(
        arr[i].lat,
        arr[i].lng,
        arr[i + 1].lat,
        arr[i + 1].lng,
      );
    }
    return sum;
  };

  while (improved) {
    improved = false;
    for (let i = 0; i < route.length - 2; i++) {
      for (let k = i + 1; k < route.length; k++) {
        const newRoute = [
          ...route.slice(0, i),
          ...route.slice(i, k + 1).reverse(),
          ...route.slice(k + 1),
        ];
        if (totalDist(newRoute) + 0.05 < totalDist(route)) {
          route.splice(0, route.length, ...newRoute);
          improved = true;
        }
      }
    }
  }

  return route;
}

async function fetchOsrmGeometry(
  stops: GeoPoint[],
  mode: TransportMode,
): Promise<OsrmRouteResult> {
  const config = TRANSPORT_CONFIGS[mode];
  const fallbackCoords: [number, number][] = stops.map((s) => [s.lng, s.lat]);

  const fallbackDistances: number[] = [];
  const fallbackMinutes: number[] = [];

  for (let i = 0; i < stops.length - 1; i++) {
    const rawDist = haversineKm(
      stops[i].lat,
      stops[i].lng,
      stops[i + 1].lat,
      stops[i + 1].lng,
    );
    const roadDist = Number((rawDist * config.tortuosity).toFixed(1));
    const mins = Math.max(3, Math.round((roadDist / config.speedKmh) * 60));
    fallbackDistances.push(roadDist);
    fallbackMinutes.push(mins);
  }

  if (stops.length < 2) {
    return {
      geometry: { type: "LineString", coordinates: fallbackCoords },
      legMinutes: [],
      legDistanceKm: [],
    };
  }

  try {
    const coordsStr = stops.map((s) => `${s.lng},${s.lat}`).join(";");
    const url = `https://router.project-osrm.org/route/v1/${config.osrmProfile}/${coordsStr}?overview=full&geometries=geojson`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);

    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (response.ok) {
      const data = (await response.json()) as OsrmApiResponse;
      if (data.code === "Ok" && data.routes && data.routes.length > 0) {
        const route = data.routes[0];
        const legs = route.legs ?? [];

        return {
          geometry: route.geometry,
          legDistanceKm: legs.map((leg) =>
            Number((leg.distance / 1000).toFixed(1)),
          ),
          legMinutes: legs.map((leg, idx) => {
            const distKm = leg.distance / 1000;
            if (mode === "walking") {
              return Math.max(3, Math.round((distKm / config.speedKmh) * 60));
            }
            return (
              Math.max(3, Math.round(leg.duration / 60)) || fallbackMinutes[idx]
            );
          }),
        };
      }
    }
  } catch {
    // Silent fallback
  }

  return {
    geometry: { type: "LineString", coordinates: fallbackCoords },
    legMinutes: fallbackMinutes,
    legDistanceKm: fallbackDistances,
  };
}

function selectDayAnchor(
  available: ScoredCandidate[],
  previousAnchors: GeoPoint[],
  maxStepRadiusKm: number,
): ScoredCandidate {
  let bestAnchor = available[0];
  let bestAnchorScore = -Infinity;

  for (const cand of available) {
    const neighbors = available.filter(
      (other) =>
        other.id !== cand.id &&
        haversineKm(cand.lat, cand.lng, other.lat, other.lng) <=
          maxStepRadiusKm,
    );
    neighbors.sort((a, b) => b.base_score - a.base_score);

    const densityBonus = neighbors
      .slice(0, 5)
      .reduce((acc, neighbor) => acc + neighbor.base_score * 0.25, 0);

    let overlapPenalty = 0;
    for (const prev of previousAnchors) {
      if (
        haversineKm(cand.lat, cand.lng, prev.lat, prev.lng) <
        maxStepRadiusKm * 0.6
      ) {
        overlapPenalty += 0.4;
      }
    }

    const totalAnchorScore = cand.base_score + densityBonus - overlapPenalty;
    if (totalAnchorScore > bestAnchorScore) {
      bestAnchorScore = totalAnchorScore;
      bestAnchor = cand;
    }
  }

  return bestAnchor!;
}

function expandDayStopsWithMmr(
  anchor: ScoredCandidate,
  available: ScoredCandidate[],
  usedIds: Set<string>,
  dailyBudgetMinutes: number,
  config: TransportConfig,
): ScoredCandidate[] {
  const dayStops: ScoredCandidate[] = [anchor];
  usedIds.add(anchor.id);

  let spentMinutes = anchor.visit_minutes;
  const catCounts: Record<string, number> = {
    [anchor.primary_category]: 1,
  };

  while (
    spentMinutes < dailyBudgetMinutes &&
    dayStops.length < MAX_STOPS_PER_DAY
  ) {
    const lastStop = dayStops[dayStops.length - 1];
    let bestNext: ScoredCandidate | null = null;
    let bestTransitionScore = -Infinity;

    for (const cand of available) {
      if (usedIds.has(cand.id)) continue;

      const distFromLast = haversineKm(
        lastStop.lat,
        lastStop.lng,
        cand.lat,
        cand.lng,
      );
      const distFromAnchor = haversineKm(
        anchor.lat,
        anchor.lng,
        cand.lat,
        cand.lng,
      );

      if (
        distFromLast > config.maxStepRadiusKm ||
        distFromAnchor > config.maxClusterRadiusKm
      ) {
        continue;
      }

      const estTravelMinutes = estimateTravelMinutes(distFromLast, config);
      if (
        spentMinutes + estTravelMinutes + cand.visit_minutes >
        dailyBudgetMinutes + BUDGET_FLEX_MINUTES
      ) {
        continue;
      }

      let diversityMult = 1.0;
      if (cand.primary_category === lastStop.primary_category) {
        diversityMult *= MMR_CONSECUTIVE_PENALTY;
      }
      if ((catCounts[cand.primary_category] || 0) >= 2) {
        diversityMult *= MMR_REPEATED_PENALTY;
      }

      const distanceResistance = Math.pow(1 + estTravelMinutes / 25, 0.65);
      const stepScore = (cand.base_score * diversityMult) / distanceResistance;

      if (stepScore > bestTransitionScore) {
        bestTransitionScore = stepScore;
        bestNext = cand;
      }
    }

    if (!bestNext) break;

    const dist = haversineKm(
      lastStop.lat,
      lastStop.lng,
      bestNext.lat,
      bestNext.lng,
    );
    const travelMins = estimateTravelMinutes(dist, config);

    dayStops.push(bestNext);
    usedIds.add(bestNext.id);
    spentMinutes += travelMins + bestNext.visit_minutes;
    catCounts[bestNext.primary_category] =
      (catCounts[bestNext.primary_category] || 0) + 1;
  }

  return dayStops;
}

function buildDaySchedule(
  dayNumber: number,
  orderedStops: ScoredCandidate[],
  osrmData: OsrmRouteResult,
  fallbackRegion?: string,
) {
  let currentClock = DAY_START_MINUTES;
  let totalDayDistanceKm = 0;
  let totalTravelMinutes = 0;
  let totalVisitMinutes = 0;

  const formattedStops = orderedStops.map((stop, idx) => {
    const arrivalTime = formatClockTime(currentClock);
    const departureClock = currentClock + stop.visit_minutes;
    const departureTime = formatClockTime(departureClock);

    const nextTravelMin =
      idx < orderedStops.length - 1 ? osrmData.legMinutes[idx] || 0 : 0;
    const nextDistKm =
      idx < orderedStops.length - 1 ? osrmData.legDistanceKm[idx] || 0 : 0;

    totalVisitMinutes += stop.visit_minutes;
    totalTravelMinutes += nextTravelMin;
    totalDayDistanceKm += nextDistKm;
    currentClock = departureClock + nextTravelMin;

    return {
      order: idx + 1,
      id: stop.id,
      name: stop.name,
      primary_category: stop.primary_category,
      effort_level: stop.effort_level,
      is_indoor: stop.is_indoor,
      region_name: stop.region_name,
      photo_url: stop.photo_url,
      popularity_score: stop.popularity_score,
      similarity: stop.similarity,
      lat: stop.lat,
      lng: stop.lng,
      arrival_time: arrivalTime,
      departure_time: departureTime,
      visit_duration_min: stop.visit_minutes,
      travel_to_next_min: nextTravelMin > 0 ? nextTravelMin : null,
      distance_to_next_km: nextDistKm > 0 ? nextDistKm : null,
    };
  });

  return {
    day_number: dayNumber,
    region_name: orderedStops[0]?.region_name || fallbackRegion || null,
    total_distance_km: Number(totalDayDistanceKm.toFixed(1)),
    total_duration_hours: Number(
      ((totalVisitMinutes + totalTravelMinutes) / 60).toFixed(1),
    ),
    total_visit_minutes: totalVisitMinutes,
    total_travel_minutes: totalTravelMinutes,
    route_geometry: osrmData.geometry,
    stops: formattedStops,
  };
}

export async function buildMultiDayItinerary(
  items: RouteCandidateInput[],
  options: RouteBuildOptions,
) {
  const candidates: ScoredCandidate[] = items.map((item) => {
    const sim =
      item.similarity !== null ? item.similarity : item.popularity_score;
    return {
      ...item,
      visit_minutes: EFFORT_MINUTES[item.effort_level] || 90,
      base_score:
        UTILITY_SIMILARITY_WEIGHT * sim +
        UTILITY_POPULARITY_WEIGHT * item.popularity_score,
    };
  });

  if (candidates.length === 0) {
    return [];
  }

  const config = TRANSPORT_CONFIGS[options.transportMode];
  const dailyBudgetMinutes = options.hoursPerDay * 60;
  const usedIds = new Set<string>();
  const previousAnchors: GeoPoint[] = [];
  const daysResult = [];

  for (let dayIdx = 1; dayIdx <= options.days; dayIdx++) {
    const available = candidates.filter((c) => !usedIds.has(c.id));
    if (available.length === 0) break;

    const anchor = selectDayAnchor(
      available,
      previousAnchors,
      config.maxStepRadiusKm,
    );
    previousAnchors.push({ lat: anchor.lat, lng: anchor.lng });

    const dayStops = expandDayStopsWithMmr(
      anchor,
      available,
      usedIds,
      dailyBudgetMinutes,
      config,
    );
    const orderedStops = optimizeRouteOrder2Opt(dayStops);
    const osrmData = await fetchOsrmGeometry(
      orderedStops,
      options.transportMode,
    );

    daysResult.push(
      buildDaySchedule(dayIdx, orderedStops, osrmData, options.regionName),
    );
  }

  return daysResult;
}
