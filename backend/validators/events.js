import { z } from 'zod';

const eventFields = {
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000),
  venue: z.string().trim().min(1).max(200),
  starts_at: z.string().datetime({ offset: true }),
  capacity: z.number().int().positive(),
};

export const createEventSchema = z.object(eventFields).strict();
export const updateEventSchema = z.object(eventFields)
  .partial()
  .strict()
  .refine((input) => Object.keys(input).length > 0, 'At least one event field is required');
