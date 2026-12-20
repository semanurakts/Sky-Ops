import type {
  AuditAction,
  AuditTargetType,
  Prisma,
} from "../generated/prisma/client.js";

interface WriteAuditLogInput {
  tx: Prisma.TransactionClient;

  actorUserId: string;
  actorEmail: string;
  actorSessionId?: string | null;

  targetUserId: string;
  targetUserEmail: string;

  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string;

  metadata?: Prisma.InputJsonValue;
}

/**
 * Create an immutable audit record inside the caller's transaction.
 *
 * The audit record and the business operation are committed or rolled
 * back together. Sensitive authentication data must never be included
 * in metadata.
 */
export async function writeAuditLog(
  input: WriteAuditLogInput,
): Promise<void> {
  await input.tx.auditLog.create({
    data: {
      actorUserId: input.actorUserId,
      actorEmail: input.actorEmail,
      actorSessionId: input.actorSessionId ?? null,

      targetUserId: input.targetUserId,
      targetUserEmail: input.targetUserEmail,

      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,

      ...(input.metadata !== undefined
        ? { metadata: input.metadata }
        : {}),
    },
  });
}