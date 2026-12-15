import { auditLogs } from "@pom/db";
import type { Transaction } from "../../infrastructure/database.js";
import { type Actor } from "../auth/auth.guards.js";
export const audit = async (tx: Transaction, actor: Actor, action: string) => {
  await tx.insert(auditLogs).values({
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action,
  });
};
