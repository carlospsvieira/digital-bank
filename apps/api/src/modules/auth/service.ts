import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { LoginRequest, RegisterRequest } from '@bank/contracts'
import { hash, verify } from '@node-rs/argon2'
import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { Db, Tx } from '../../db/client'
import { refreshTokens, users } from '../../db/schema'
import { AppError } from '../../lib/errors'
import { openAccount } from '../accounts/service'
import { audit } from '../audit/audit'
import { enqueue } from '../outbox/outbox'

export interface AuthDeps {
  db: Db
  signAccessToken: (userId: string) => string
  accessTokenTtlSeconds: number
  refreshTokenTtlDays: number
}

// Used to keep login timing similar whether or not the email exists (user enumeration).
const DUMMY_HASH = hash('not-a-real-password-just-for-timing')

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

async function issueTokens(
  tx: Tx,
  deps: AuthDeps,
  userId: string,
  familyId: string = randomUUID(),
) {
  // Refresh tokens are opaque random strings; only their hash is stored.
  const refreshToken = randomBytes(32).toString('base64url')
  await tx.insert(refreshTokens).values({
    userId,
    familyId,
    tokenHash: sha256(refreshToken),
    expiresAt: sql`now() + make_interval(days => ${deps.refreshTokenTtlDays})`,
  })
  return {
    accessToken: deps.signAccessToken(userId),
    refreshToken,
    expiresIn: deps.accessTokenTtlSeconds,
  }
}

export async function register(deps: AuthDeps, input: RegisterRequest, ip?: string) {
  const passwordHash = await hash(input.password) // argon2id by default
  return deps.db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ email: input.email, name: input.name, passwordHash })
      .onConflictDoNothing({ target: users.email })
      .returning()
    if (!user) throw new AppError('email_taken')

    await openAccount(tx, user.id, 'checking', ip)
    await audit(tx, {
      actorId: user.id,
      action: 'user.registered',
      entityType: 'user',
      entityId: user.id,
      ip,
    })
    await enqueue(tx, { type: 'user.registered', payload: { userId: user.id } })
    return { user, tokens: await issueTokens(tx, deps, user.id) }
  })
}

export async function login(deps: AuthDeps, input: LoginRequest, ip?: string) {
  const [user] = await deps.db.select().from(users).where(eq(users.email, input.email))
  const ok = await verify(user?.passwordHash ?? (await DUMMY_HASH), input.password)
  if (!user || !ok) {
    await audit(deps.db, {
      actorId: user?.id ?? null,
      action: 'auth.login_failed',
      entityType: 'user',
      ip,
    })
    throw new AppError('invalid_credentials')
  }
  return deps.db.transaction(async (tx) => {
    await audit(tx, {
      actorId: user.id,
      action: 'auth.login',
      entityType: 'user',
      entityId: user.id,
      ip,
    })
    return issueTokens(tx, deps, user.id)
  })
}

/** Concurrent requests (page + prefetches) may present the same token while it is being rotated. */
const ROTATION_GRACE_MS = 10_000

/**
 * Refresh-token rotation with reuse detection:
 * each refresh revokes the presented token and issues a new one in the same family.
 * Presenting a revoked token means it was stolen (or replayed) → revoke the whole family —
 * except within a short grace period after a legitimate rotation, so parallel requests from
 * the same browser don't log the user out. Trade-off: a thief replaying a token within
 * those 10 s is not detected (documented in adr/0006-bff-auth.md).
 */
export async function refresh(deps: AuthDeps, refreshToken: string, ip?: string) {
  const outcome = await deps.db.transaction(async (tx) => {
    // Row lock: concurrent refreshes of the same token are serialized.
    const [token] = await tx
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, sha256(refreshToken)))
      .for('update')
    if (!token || token.expiresAt.getTime() <= Date.now()) return { error: true as const }

    if (token.revokedAt) {
      const inGrace =
        token.revokedReason === 'rotated' &&
        Date.now() - token.revokedAt.getTime() < ROTATION_GRACE_MS
      const [killed] = await tx
        .select({ id: refreshTokens.id })
        .from(refreshTokens)
        .where(
          and(
            eq(refreshTokens.familyId, token.familyId),
            inArray(refreshTokens.revokedReason, ['logout', 'reuse_detected']),
          ),
        )
        .limit(1)
      if (inGrace && !killed)
        return { tokens: await issueTokens(tx, deps, token.userId, token.familyId) }

      await tx
        .update(refreshTokens)
        .set({ revokedAt: sql`now()`, revokedReason: 'reuse_detected' })
        .where(and(eq(refreshTokens.familyId, token.familyId), isNull(refreshTokens.revokedAt)))
      await audit(tx, {
        actorId: token.userId,
        action: 'auth.refresh_reuse_detected',
        entityType: 'refresh_token_family',
        entityId: token.familyId,
        ip,
      })
      return { error: true as const } // commit the revocation, then fail
    }

    await tx
      .update(refreshTokens)
      .set({ revokedAt: sql`now()`, revokedReason: 'rotated' })
      .where(eq(refreshTokens.id, token.id))
    return { tokens: await issueTokens(tx, deps, token.userId, token.familyId) }
  })
  if ('error' in outcome) throw new AppError('unauthorized', 'Invalid refresh token')
  return outcome.tokens
}

export async function logout(deps: AuthDeps, refreshToken: string) {
  const [token] = await deps.db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, sha256(refreshToken)))
  if (!token) return
  await deps.db
    .update(refreshTokens)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(refreshTokens.familyId, token.familyId), isNull(refreshTokens.revokedAt)))
  await audit(deps.db, {
    actorId: token.userId,
    action: 'auth.logout',
    entityType: 'user',
    entityId: token.userId,
  })
}

export async function getUser(db: Db, userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId))
  if (!user) throw new AppError('unauthorized')
  return user
}
