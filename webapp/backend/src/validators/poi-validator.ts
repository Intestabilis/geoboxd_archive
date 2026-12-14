import { z } from "zod";

export const getPOIsSchema = z.object({
  query: z.object({
    // "minLng,minLat,maxLng,maxLat"
    bbox: z
      .string()
      .optional()
      .transform((val) => {
        if (!val) return undefined;
        const coords = val.split(",").map(Number);
        if (coords.length !== 4 || coords.some(isNaN)) {
          throw new Error(
            "Invalid bbox format. Expected 'minLng,minLat,maxLng,maxLat'",
          );
        }
        return coords as [number, number, number, number];
      }),
    region_name: z.string().optional(),
    is_indoor: z
      .string()
      .optional()
      .transform((val) => (val ? Number(val) : undefined)),
    effort_level: z.string().optional(),
    primary_category: z.string().optional(),
  }),
});

export type GetPOIsQuery = z.infer<typeof getPOIsSchema>["query"];

export const getRecommendationsSchema = z.object({
  query: z.object({
    region_name: z.string().optional(),
    is_traveling: z
      .string()
      .optional()
      .transform((val) => (val === "0" || val === "false" ? 0.0 : 1.0)),
    is_indoor: z
      .string()
      .optional()
      .transform((val) =>
        val !== undefined && val !== "" ? Number(val) : undefined,
      ),
    effort_level: z.string().optional(),
    primary_category: z.string().optional(),
    limit: z
      .string()
      .optional()
      .transform((val) => (val ? Number(val) : 10)),
  }),
});

export type GetRecommendationsQuery = z.infer<
  typeof getRecommendationsSchema
>["query"];

export const getRouteSchema = z.object({
  query: z.object({
    region_name: z.string().optional(),
    transport_mode: z
      .enum(["walking", "driving"])
      .optional()
      .default("driving"),
    days: z.coerce.number().int().min(1).max(3).optional().default(1),
    hours_per_day: z.coerce.number().min(3).max(10).optional().default(6),
    is_traveling: z.coerce.number().min(0).max(1).optional().default(1),
    is_indoor: z.coerce.number().int().min(0).max(1).optional(),
    primary_category: z.string().optional(),
  }),
});

export type GetRouteQuery = z.infer<typeof getRouteSchema>["query"];
