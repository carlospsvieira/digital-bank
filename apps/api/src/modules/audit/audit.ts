import type { DbOrTx } from '../../db/client'
import { auditLog } from '../../db/schema'

export interface AuditEntry {
  actorId: string | null
  action: string
  entityType: string
  entityId?: string
  metadata?: Record<string, unknown>
  ip?: string
}

/** Append an audit record. Call inside the same transaction as the action being audited. */
export async function audit(tx: DbOrTx, entry: AuditEntry) {
  await tx.insert(auditLog).values({
    actorId: entry.actorId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    metadata: entry.metadata ?? {},
    ip: entry.ip ?? null,
  })
}
