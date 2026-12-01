import { z } from 'zod'

export const Email = z
  .email()
  .max(254)
  .transform((v) => v.toLowerCase())

export const RegisterRequest = z.object({
  name: z.string().trim().min(1).max(100),
  email: Email,
  password: z.string().min(8, 'must be at least 8 characters').max(128),
})
export type RegisterRequest = z.infer<typeof RegisterRequest>

export const LoginRequest = z.object({
  email: Email,
  password: z.string().min(1).max(128),
})
export type LoginRequest = z.infer<typeof LoginRequest>

export const RefreshRequest = z.object({
  refreshToken: z.string().min(1),
})
export type RefreshRequest = z.infer<typeof RefreshRequest>

export const TokenPair = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  /** Seconds until the access token expires. */
  expiresIn: z.number().int(),
})
export type TokenPair = z.infer<typeof TokenPair>

export const User = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  createdAt: z.iso.datetime(),
})
export type User = z.infer<typeof User>
