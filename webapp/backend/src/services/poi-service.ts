import type { SelectQueryBuilder } from "typeorm";
import { AppDataSource } from "../data-source.js";
import { PointOfInterest } from "../entities/PointOfInterest.js";
import type {
  GetPOIsQuery,
  GetRecommendationsQuery,
  GetRouteQuery,
} from "../validators/poi-validator.js";
import { buildMultiDayItinerary } from "./route-optimizer.js";

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://localhost:8000";
const ROUTE_CANDIDATES_POOL_SIZE = 120;
const SBERT_VECTOR_DIM = 384;

interface CommonPoiFilters {
  region_name?: string;
  is_indoor?: number;
  effort_level?: string;
  primary_category?: string;
}

export class PoiService {
  private poiRepository = AppDataSource.getRepository(PointOfInterest);

  async getPoiById(id: string) {
    const poi = await this.poiRepository.findOne({ where: { id } });
    if (!poi) return null;

    const rawCoords = (poi.coordinates as { coordinates?: unknown } | null)
      ?.coordinates;
    const lng = Array.isArray(rawCoords) ? Number(rawCoords[0]) : null;
    const lat = Array.isArray(rawCoords) ? Number(rawCoords[1]) : null;

    return {
      ...poi,
      lng,
      lat,
    };
  }

  async getPoisAsGeoJSON(filters: GetPOIsQuery) {
    const query = this.poiRepository
      .createQueryBuilder("poi")
      .select([
        "poi.id AS id",
        "poi.name AS name",
        "poi.primary_category AS primary_category",
        "poi.effort_level AS effort_level",
        "poi.is_indoor AS is_indoor",
        "poi.has_photo AS has_photo",
        "poi.region_name AS region_name",
        "ST_AsGeoJSON(poi.coordinates)::json AS geometry",
      ]);

    if (filters.bbox) {
      const [minLng, minLat, maxLng, maxLat] = filters.bbox;
      query.andWhere(
        "ST_MakeEnvelope(:minLng, :minLat, :maxLng, :maxLat, 4326) ~ poi.coordinates",
        { minLng, minLat, maxLng, maxLat },
      );
    }

    this.applyCommonFilters(query, filters);

    const rawResult = await query.getRawMany();

    return {
      type: "FeatureCollection",
      features: rawResult.map((row) => ({
        type: "Feature",
        geometry: row.geometry,
        properties: {
          id: row.id,
          name: row.name,
          primary_category: row.primary_category,
          effort_level: row.effort_level,
          is_indoor: row.is_indoor,
          has_photo: row.has_photo,
          region_name: row.region_name,
        },
      })),
    };
  }

  async getRecommendations(userId: string, filters: GetRecommendationsQuery) {
    const userRows = await AppDataSource.query(
      `SELECT id, nlp_profile::text AS nlp_profile FROM users WHERE id = $1`,
      [userId],
    );

    if (!userRows || userRows.length === 0) {
      throw new Error("Користувача не знайдено");
    }

    const rawNlpProfile: string | null = userRows[0].nlp_profile;

    const query = this.poiRepository
      .createQueryBuilder("poi")
      .select([
        "poi.id AS id",
        "poi.name AS name",
        "poi.primary_category AS primary_category",
        "poi.effort_level AS effort_level",
        "poi.is_indoor AS is_indoor",
        "poi.quality_tier AS quality_tier",
        "poi.popularity_score AS popularity_score",
        "poi.region_name AS region_name",
        "poi.photo_url AS photo_url",
        "ST_X(poi.coordinates) AS lng",
        "ST_Y(poi.coordinates) AS lat",
      ]);

    this.applyCommonFilters(query, filters);

    query.andWhere(
      `NOT EXISTS (
        SELECT 1 FROM interactions i
        WHERE i.poi_id = poi.id
          AND i.user_id = :currentUserId
          AND i.rating IS NOT NULL
      )`,
      { currentUserId: userId },
    );

    const userVectorString = await this.fetchUserEmbeddingVector(
      rawNlpProfile,
      filters.is_traveling ?? 1.0,
      userId,
    );
    const isColdStart = userVectorString === null;

    if (!isColdStart) {
      query.andWhere("poi.embedding IS NOT NULL");
      query.addSelect(
        "1 - (poi.embedding <=> CAST(:userVector AS vector))",
        "similarity",
      );
      query.orderBy("poi.embedding <=> CAST(:userVector AS vector)", "ASC");
      query.setParameter("userVector", userVectorString);
    } else {
      query.addSelect("NULL", "similarity");
      query
        .orderBy("poi.quality_tier", "ASC")
        .addOrderBy("poi.popularity_score", "DESC");
    }

    query.limit(filters.limit || 10);

    const items = await query.getRawMany();

    return {
      is_cold_start: isColdStart,
      items: items.map((row) => ({
        id: row.id,
        name: row.name,
        primary_category: row.primary_category,
        effort_level: row.effort_level,
        is_indoor: row.is_indoor,
        region_name: row.region_name,
        photo_url: row.photo_url,
        popularity_score: Number(row.popularity_score),
        similarity: row.similarity !== null ? Number(row.similarity) : null,
        lng: Number(row.lng),
        lat: Number(row.lat),
      })),
    };
  }

  async generateRoute(userId: string, params: GetRouteQuery) {
    const recResult = await this.getRecommendations(userId, {
      region_name: params.region_name,
      is_traveling: params.is_traveling ?? 1,
      is_indoor: params.is_indoor,
      primary_category: params.primary_category,
      limit: ROUTE_CANDIDATES_POOL_SIZE,
    });

    if (recResult.items.length === 0) {
      return {
        is_cold_start: recResult.is_cold_start,
        transport_mode: params.transport_mode,
        days: [],
      };
    }

    const mode = params.transport_mode || "driving";
    const days = await buildMultiDayItinerary(recResult.items, {
      regionName: params.region_name,
      transportMode: mode,
      days: params.days || 1,
      hoursPerDay: params.hours_per_day || 6,
    });

    return {
      is_cold_start: recResult.is_cold_start,
      transport_mode: mode,
      days,
    };
  }

  private applyCommonFilters(
    query: SelectQueryBuilder<PointOfInterest>,
    filters: CommonPoiFilters,
  ): void {
    if (filters.region_name) {
      query.andWhere("poi.region_name = :region", {
        region: filters.region_name,
      });
    }
    if (filters.is_indoor !== undefined) {
      query.andWhere("poi.is_indoor = :isIndoor", {
        isIndoor: filters.is_indoor,
      });
    }
    if (filters.effort_level) {
      query.andWhere("poi.effort_level = :effortLevel", {
        effortLevel: filters.effort_level,
      });
    }
    if (filters.primary_category) {
      query.andWhere("poi.primary_category = :category", {
        category: filters.primary_category,
      });
    }
  }

  private async fetchUserEmbeddingVector(
    rawNlpProfile: string | null,
    isTraveling: number,
    userId: string,
  ): Promise<string | null> {
    if (!rawNlpProfile) return null;

    try {
      const profileVector: number[] =
        typeof rawNlpProfile === "string"
          ? JSON.parse(rawNlpProfile)
          : rawNlpProfile;

      if (
        !Array.isArray(profileVector) ||
        profileVector.length !== SBERT_VECTOR_DIM
      ) {
        return null;
      }

      const mlResponse = await fetch(`${ML_SERVICE_URL}/api/get_user_vector`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_profile_vector: profileVector,
          is_traveling: isTraveling,
        }),
      });

      if (!mlResponse.ok) {
        console.error(
          "[ML] Помилка відповіді /api/get_user_vector:",
          await mlResponse.text(),
        );
        return null;
      }

      const { user_vector } = (await mlResponse.json()) as {
        user_vector: number[];
      };
      console.log(
        `[ML] Згенеровано персональні рекомендації для користувача ${userId}`,
      );
      return `[${user_vector.join(",")}]`;
    } catch (err) {
      console.error(
        "[ML] Помилка виклику ML-сервісу, використовуємо Cold Start фолбек:",
        err,
      );
      return null;
    }
  }
}
