import { AppDataSource } from "../data-source.js";
import { Interaction } from "../entities/Interaction.js";

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://localhost:8000";
const MAX_REVIEWS_PER_POI = 30;
const MAX_PROFILE_INTERACTIONS = 30;

export interface UpsertInteractionInput {
  poi_id: string;
  rating?: number | null;
  comment?: string | null;
  in_travel_list?: boolean;
}

function getInteractionWeight(rating: number | null): number {
  if (rating === 5) return 1.5;
  if (rating === 4) return 1.2;
  if (rating === 3) return 0.7;
  return 0.9;
}

export class InteractionService {
  private interactionRepo = AppDataSource.getRepository(Interaction);

  async upsertInteraction(userId: string, data: UpsertInteractionInput) {
    let interaction = await this.interactionRepo.findOne({
      where: { user_id: userId, poi_id: data.poi_id },
    });

    if (!interaction) {
      interaction = this.interactionRepo.create({
        user_id: userId,
        poi_id: data.poi_id,
        rating: data.rating ?? null,
        comment: data.comment ?? null,
        in_travel_list: data.in_travel_list ?? false,
      });
    } else {
      if (data.rating !== undefined) interaction.rating = data.rating;
      if (data.comment !== undefined) interaction.comment = data.comment;
      if (data.in_travel_list !== undefined) {
        interaction.in_travel_list = data.in_travel_list;
      }
    }

    const saved = await this.interactionRepo.save(interaction);
    await this.recalculateUserNlpProfile(userId);
    return saved;
  }

  async deleteReview(userId: string, poiId: string) {
    const interaction = await this.interactionRepo.findOne({
      where: { user_id: userId, poi_id: poiId },
    });

    if (!interaction) {
      return { deleted: false };
    }

    if (interaction.in_travel_list) {
      interaction.rating = null;
      interaction.comment = null;
      await this.interactionRepo.save(interaction);
    } else {
      await this.interactionRepo.remove(interaction);
    }

    await this.recalculateUserNlpProfile(userId);
    return { deleted: true };
  }

  async getPoiInteractions(poiId: string, currentUserId?: string) {
    const reviews = await this.interactionRepo
      .createQueryBuilder("interaction")
      .innerJoin("interaction.user", "user")
      .select([
        "interaction.id AS id",
        "interaction.rating AS rating",
        "interaction.comment AS comment",
        "interaction.updated_at AS updated_at",
        "user.id AS user_id",
        "user.username AS username",
      ])
      .where("interaction.poi_id = :poiId", { poiId })
      .andWhere(
        "(interaction.rating IS NOT NULL OR (interaction.comment IS NOT NULL AND interaction.comment != ''))",
      )
      .orderBy("interaction.updated_at", "DESC")
      .limit(MAX_REVIEWS_PER_POI)
      .getRawMany();

    const stats = await this.interactionRepo
      .createQueryBuilder("interaction")
      .select("AVG(interaction.rating)", "avg_rating")
      .addSelect("COUNT(interaction.rating)", "ratings_count")
      .where("interaction.poi_id = :poiId", { poiId })
      .andWhere("interaction.rating IS NOT NULL")
      .getRawOne();

    const distRows = await this.interactionRepo
      .createQueryBuilder("interaction")
      .select("interaction.rating", "rating")
      .addSelect("COUNT(*)", "count")
      .where("interaction.poi_id = :poiId", { poiId })
      .andWhere("interaction.rating IS NOT NULL")
      .groupBy("interaction.rating")
      .getRawMany();

    const rating_distribution: Record<number, number> = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
    };
    for (const row of distRows) {
      const star = Number(row.rating);
      if (star >= 1 && star <= 5) {
        rating_distribution[star] = Number(row.count);
      }
    }

    const travelListCount = await this.interactionRepo.count({
      where: { poi_id: poiId, in_travel_list: true },
    });

    const myInteraction = currentUserId
      ? await this.interactionRepo.findOne({
          where: { poi_id: poiId, user_id: currentUserId },
        })
      : null;

    return {
      stats: {
        avg_rating: stats?.avg_rating
          ? Number(Number(stats.avg_rating).toFixed(1))
          : null,
        ratings_count: Number(stats?.ratings_count || 0),
        travel_list_count: travelListCount,
        rating_distribution,
      },
      my_interaction: myInteraction,
      reviews,
    };
  }

  async getUserActivity(userId: string) {
    const items = await this.interactionRepo
      .createQueryBuilder("interaction")
      .innerJoin("interaction.poi", "poi")
      .select([
        "interaction.id AS id",
        "interaction.poi_id AS poi_id",
        "interaction.rating AS rating",
        "interaction.comment AS comment",
        "interaction.in_travel_list AS in_travel_list",
        "interaction.updated_at AS updated_at",
        "poi.name AS poi_name",
        "poi.primary_category AS primary_category",
        "poi.region_name AS region_name",
      ])
      .where("interaction.user_id = :userId", { userId })
      .orderBy("interaction.updated_at", "DESC")
      .getRawMany();

    return {
      reviews: items.filter(
        (i) => i.rating !== null || (i.comment && i.comment.trim() !== ""),
      ),
      travel_list: items.filter((i) => i.in_travel_list),
    };
  }

  private async recalculateUserNlpProfile(userId: string): Promise<void> {
    try {
      const positiveInteractions = await this.interactionRepo
        .createQueryBuilder("interaction")
        .innerJoin("interaction.poi", "poi")
        .select([
          "poi.ml_text AS ml_text",
          "interaction.rating AS rating",
          "interaction.in_travel_list AS in_travel_list",
        ])
        .where("interaction.user_id = :userId", { userId })
        .andWhere(
          "(interaction.rating >= 3 OR interaction.in_travel_list = true)",
        )
        .andWhere("poi.ml_text IS NOT NULL AND poi.ml_text != ''")
        .orderBy("interaction.updated_at", "DESC")
        .limit(MAX_PROFILE_INTERACTIONS)
        .getRawMany();

      if (positiveInteractions.length === 0) {
        await AppDataSource.query(
          `UPDATE users SET nlp_profile = NULL WHERE id = $1`,
          [userId],
        );
        console.log(
          `[ML] Профіль користувача ${userId} очищено (немає активних оцінок).`,
        );
        return;
      }

      const texts: string[] = [];
      const weights: number[] = [];

      for (const item of positiveInteractions) {
        texts.push(item.ml_text);
        weights.push(getInteractionWeight(item.rating));
      }

      const response = await fetch(`${ML_SERVICE_URL}/api/build_nlp_profile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts, weights }),
      });

      if (!response.ok) {
        console.error(
          "[ML] FastAPI /api/build_nlp_profile повернув помилку:",
          await response.text(),
        );
        return;
      }

      const { nlp_profile } = (await response.json()) as {
        nlp_profile: number[];
      };
      const vectorString = `[${nlp_profile.join(",")}]`;

      await AppDataSource.query(
        `UPDATE users SET nlp_profile = $1::vector WHERE id = $2`,
        [vectorString, userId],
      );

      console.log(
        `[ML] nlp_profile користувача ${userId} успішно оновлено (на основі ${texts.length} локацій).`,
      );
    } catch (err) {
      console.error("[ML] Критична помилка перерахунку nlp_profile:", err);
    }
  }
}
