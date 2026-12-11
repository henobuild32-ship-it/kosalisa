import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

type PushNotice = {
  userId?: string;
  title?: string;
  body?: string;
  type?: string;
  priority?: string;
  link?: string | null;
  refId?: string | null;
  groupKey?: string | null;
};

type DeliverablePushNotice = PushNotice & { userId: string; title: string; body: string };

function notifyDevices(records: PushNotice[]) {
  const latestByUser = new Map<string, DeliverablePushNotice>();
  for (const record of records) {
    if (typeof record.userId === "string" && typeof record.title === "string" && typeof record.body === "string") {
      latestByUser.set(record.userId, record as DeliverablePushNotice);
    }
  }
  if (latestByUser.size === 0) return;
  void import("@/lib/push")
    .then(async ({ sendPushToUser }) => {
      const entries = [...latestByUser.entries()];
      for (let offset = 0; offset < entries.length; offset += 25) {
        const batch = entries.slice(offset, offset + 25);
        await Promise.all(batch.map(([userId, notice]) => sendPushToUser(userId, notice)));
      }
    })
    .catch(() => {
      // Une panne du service push ne doit jamais annuler une action Kosalisa.
    });
}

const basePrisma = globalForPrisma.prisma ?? new PrismaClient({ log: ["error"] });

export const db = basePrisma.$extends({
  query: {
    notification: {
      async create({ args, query }) {
        const result = await query(args);
        notifyDevices([args.data as unknown as PushNotice]);
        return result;
      },
      async createMany({ args, query }) {
        const result = await query(args);
        const records = Array.isArray(args.data) ? args.data : [args.data];
        notifyDevices(records as unknown as PushNotice[]);
        return result;
      },
    },
  },
});

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = basePrisma;
