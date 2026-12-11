export const dynamic = "force-dynamic";
// Kosalisa - Liste des conversations de l'utilisateur
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, requireUser } from "@/lib/api";
import { toMessageDTO } from "@/app/api/_utils/serialize";
import type { ThreadDTO } from "@/types";

export async function GET(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;

  const messages = await db.message.findMany({
    where: { OR: [{ senderId: user.id }, { threadId: { contains: user.id } }] },
    orderBy: { createdAt: "desc" },
    take: 1000,
    include: { sender: { select: { name: true } } },
  });

  // Regroupement par conversation (le dernier message est le premier rencontre)
  const lastByThread = new Map<string, ReturnType<typeof toMessageDTO>>();
  const threadIds = new Set<string>();
  for (const message of messages) {
    if (!lastByThread.has(message.threadId)) {
      lastByThread.set(message.threadId, toMessageDTO(message));
    }
    threadIds.add(message.threadId);
  }

  const ids = [...threadIds];
  const [unreadRows, others] = await Promise.all([
    ids.length
      ? db.message.groupBy({
          by: ["threadId"],
          where: { threadId: { in: ids }, senderId: { not: user.id }, readAt: null },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    (async () => {
      const otherIds = new Set<string>();
      for (const threadId of ids) {
        const parts = threadId.split(":").filter((p) => p && p !== user.id);
        for (const p of parts) otherIds.add(p);
      }
      const list = [...otherIds];
      return list.length
        ? db.user.findMany({
            where: { id: { in: list } },
            select: { id: true, name: true, driverOnline: true },
          })
        : Promise.resolve([]);
    })(),
  ]);

  const unreadByThread = new Map<string, number>();
  for (const row of unreadRows) unreadByThread.set(row.threadId, row._count._all);
  const othersById = new Map(others.map((o) => [o.id, o] as const));

  const threads: ThreadDTO[] = ids
    .map((threadId) => {
      const last = lastByThread.get(threadId);
      const otherId = threadId.split(":").find((p) => p && p !== user.id) ?? "";
      const other = othersById.get(otherId);
      const dto: ThreadDTO = {
        threadId,
        otherId,
        otherName: other?.name ?? null,
        lastMessage: last?.content ?? "",
        lastAt: last?.createdAt ?? new Date(0).toISOString(),
        unread: unreadByThread.get(threadId) ?? 0,
        online: other?.driverOnline ?? false,
      };
      return dto;
    })
    .sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0));

  return ok({ threads });
}
