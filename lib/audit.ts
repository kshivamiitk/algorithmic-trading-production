import { getDb } from "@/db";
import { auditEvents } from "@/db/schema";

export async function writeAuditEvent(input: {
  userId: string;
  action: string;
  subjectType: string;
  subjectId?: string;
  outcome: "allowed" | "blocked" | "failed";
  metadata?: Record<string, unknown>;
}) {
  await getDb().insert(auditEvents).values({
    id: crypto.randomUUID(),
    userId: input.userId,
    action: input.action,
    subjectType: input.subjectType,
    subjectId: input.subjectId,
    outcome: input.outcome,
    metadata: input.metadata ?? {},
  });
}
