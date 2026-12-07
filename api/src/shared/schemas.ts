import { z } from 'zod';
export const competencia = z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/, 'use AAAA-MM');
export const centavos = z.number().int().positive();
export const centavosOuZero = z.number().int().min(0);
export const dono = z.enum(['casa', 'eu', 'ela']);
export const uuid = z.string().uuid();
export const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use AAAA-MM-DD');
export const mesParams = z.object({ mes: competencia });
export const idParams = z.object({ id: uuid });
