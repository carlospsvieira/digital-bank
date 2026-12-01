import { sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'

export async function healthRoutes(app: FastifyInstance) {
  // Liveness: the process is up.
  app.get('/health', { schema: { tags: ['ops'], hide: true } }, async () => ({ status: 'ok' }))

  // Readiness: dependencies reachable. Used by Render and the deploy smoke test.
  app.get('/ready', { schema: { tags: ['ops'], hide: true } }, async (request, reply) => {
    try {
      await app.db.execute(sql`select 1`)
      return { status: 'ready' }
    } catch (err) {
      request.log.warn({ err }, 'readiness check failed')
      return reply.status(503).send({ status: 'unavailable' })
    }
  })
}
