import { z } from 'zod';

const idem = z.string().regex(/^[A-Za-z0-9_-]{8,80}$/);
const token = z.string().trim().min(20).max(300);   // raw token or full /c/<token> URL; parsed in SQL

export const PinBody = z.object({ pin: z.string().regex(/^\d{4}$/) });
export const LookupBody = z.object({ token });
export const StampBody = z
  .object({ token: token.optional(), customerId: z.string().uuid().optional(), idempotencyKey: idem })
  .refine((b) => !!b.token !== !!b.customerId, 'token xor customerId');
export const RedeemBody = z.object({ customerId: z.string().uuid(), idempotencyKey: idem });
export const RegisterBody = z.object({
  fullName: z.string().trim().min(2).max(120).transform((s) => s.replace(/[<>]/g, '')),
  phone: z.string().trim().min(9).max(20),
  cardToken: token.optional().nullable(),
  referrer: z.string().trim().max(40).optional().nullable(),
  notifyOptIn: z.boolean().default(true),
});
export const SearchQuery = z.string().trim().min(2).max(40);
