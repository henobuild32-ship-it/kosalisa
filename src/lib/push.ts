import "server-only";
import webpush from "web-push";
import { db } from "@/lib/db";

let vapidReady = false;

function ensureVapid(): boolean {
  if (vapidReady) return true;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:henockaduma92@gmail.com";
  if (!publicKey || !privateKey) return false;
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidReady = true;
    return true;
  } catch {
    return false;
  }
}

type PushNotice = {
  title: string;
  body: string;
  type?: string;
  priority?: string;
  link?: string | null;
  refId?: string | null;
  groupKey?: string | null;
};

export async function sendPushToUser(userId: string, notice: PushNotice): Promise<void> {
  if (!ensureVapid()) return;
  const subscriptions = await db.webPushSubscription.findMany({
    where: { userId },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  const tab = notice.link || "activities";
  const url = tab.startsWith("/") ? tab : `/?tab=${encodeURIComponent(tab)}`;
  const payload = JSON.stringify({
    title: "Kosalisa",
    body: notice.title ? `${notice.title}: ${notice.body}` : notice.body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: notice.groupKey || notice.refId || notice.type || "kosalisa",
    data: { url },
    vibrate: notice.priority === "high" ? [120, 60, 120] : [40],
  });

  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await webpush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        payload,
        { TTL: notice.priority === "high" ? 3600 : 900, urgency: notice.priority === "high" ? "high" : "normal" }
      );
    } catch (error) {
      const statusCode = typeof error === "object" && error !== null && "statusCode" in error
        ? Number((error as { statusCode?: unknown }).statusCode)
        : 0;
      if (statusCode === 404 || statusCode === 410) {
        await db.webPushSubscription.deleteMany({ where: { id: subscription.id } }).catch(() => undefined);
      }
      // Push is best effort. A failed device must not break the API operation.
    }
  }));
}

export function getVapidPublicKey(): string {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY || "";
}
