import { z } from "zod";

export const uuidSchema = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  "Invalid UUID"
);

export const createOrderSchema = z.object({
  request_id: uuidSchema,
  items: z.array(z.object({
    id: uuidSchema,
    qty: z.number().int().min(1).max(99),
  })).min(1).max(50),
  fulfillment_type: z.enum(["delivery", "takeout"]).default("delivery"),
  policy_accepted: z.literal(true),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
