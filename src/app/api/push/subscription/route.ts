export const dynamic = "force-dynamic";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { getVapidPublicKey } from "@/lib/push";
import { readJson } from "@/app/api/_utils/serialize";

export async function GET() {
  return ok({ publicKey: getVapidPublicKey() });
}

export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);
  const subscription = body.subscription;
  if (!subscription || typeof subscription !== "object" || Array.isArray(subscription)) {
    return fail("Abonnement push invalide.", 400);
  }
  const input = subscription as Record<string, unknown>;
  const endpoint = typeof input.endpoint === "string" ? input.endpoint.trim() : "";
  const keys = input.keys && typeof input.keys === "object" && !Array.isArray(input.keys)
    ? input.keys as Record<string, unknown>
    : {};
  const p256dh = typeof keys.p256dh === "string" ? keys.p256dh : "";
  const auth = typeof keys.auth === "string" ? keys.auth : "";
  let endpointUrl: URL | null = null;
  try {
    endpointUrl = new URL(endpoint);
  } catch {
    endpointUrl = null;
  }
  const hostname = endpointUrl?.hostname.toLowerCase() || "";
  const approvedPushHost =
    hostname === "fcm.googleapis.com" ||
    hostname === "push.services.mozilla.com" || hostname.endsWith(".push.services.mozilla.com") ||
    hostname === "push.apple.com" || hostname.endsWith(".push.apple.com") ||
    hostname.endsWith(".notify.windows.com") || hostname.endsWith(".notify.windows.net") ||
    hostname === "push.services.opera.com" || hostname.endsWith(".push.services.opera.com");
  if (
    endpoint.length > 2048 || !endpointUrl || endpointUrl.protocol !== "https:" || endpointUrl.username || endpointUrl.password ||
    !approvedPushHost || !p256dh || !auth || p256dh.length > 256 || auth.length > 128
  ) {
    return fail("Abonnement push incomplet ou invalide.", 400);
  }
  const expirationDate = typeof input.expirationTime === "number" && Number.isFinite(input.expirationTime)
    ? new Date(input.expirationTime)
    : null;
  const expiration = expirationDate && !Number.isNaN(expirationDate.getTime()) ? expirationDate : null;
  const saved = await db.webPushSubscription.upsert({
    where: { endpoint },
    update: { userId: user.id, p256dh, auth, expirationTime: expiration },
    create: { userId: user.id, endpoint, p256dh, auth, expirationTime: expiration },
    select: { id: true },
  });
  await audit(user.email, "PUSH_SUBSCRIPTION_CREATED", saved.id, undefined, req);
  return ok({ subscribed: true });
}

export async function DELETE(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);
  const endpoint = sanitize(body.endpoint, 2048);
  let endpointUrl: URL | null = null;
  try {
    endpointUrl = new URL(endpoint);
  } catch {
    endpointUrl = null;
  }
  if (endpointUrl?.protocol !== "https:") return fail("Abonnement push invalide.", 400);
  await db.webPushSubscription.deleteMany({ where: { userId: user.id, endpoint } });
  await audit(user.email, "PUSH_SUBSCRIPTION_REMOVED", undefined, undefined, req);
  return ok({ subscribed: false });
}
