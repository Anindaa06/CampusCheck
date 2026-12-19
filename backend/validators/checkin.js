import { z } from 'zod';

export const checkinSchema = z.object({ token: z.string().min(1) }).strict();
