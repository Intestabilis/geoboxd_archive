import { z } from "zod";

export const upsertInteractionSchema = z.object({
  body: z.object({
    poi_id: z.string().min(1, "ID локації є обов'язковим"),
    rating: z.number().int().min(1).max(5).nullable().optional(),
    comment: z
      .string()
      .max(2000, "Відгук занадто довгий")
      .nullable()
      .optional(),
    in_travel_list: z.boolean().optional(),
  }),
});
