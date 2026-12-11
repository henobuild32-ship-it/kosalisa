// Kosalisa - Emission unifiee de notifications serveur
// (c) HenoBuild Entreprise - Tous droits reserves.
// Kosalisa(tm) est une marque deposee de HenoBuild Entreprise.
//
// Source unique de creation de notifications. Chaque emission porte :
//  - une priorite ("high" course/SOS, "normal" message/KYC/paiement, "low" relance)
//  - un deep link vers l'ecran exact (jamais l'accueil)
//  - un groupKey pour le regroupement intelligent (pattern WhatsApp/iMessage)
//  - une date d'expiration optionnelle (relances, offres)
import { db } from "@/lib/db";

export type NotifPriority = "high" | "normal" | "low";
export type NotifType = "INFO" | "ORDER" | "RENTAL" | "RIDE" | "KYC" | "ALERT" | "MESSAGE" | "PAYMENT";
export type NotifLink = "activities" | "messages" | "market" | "profile" | "ride" | "search";

interface NotifyInput {
  userId: string;
  title: string;
  body: string;
  type: NotifType;
  priority?: NotifPriority;
  link?: NotifLink;
  refId?: string;
  groupKey?: string;
  actionLabel?: string;
  expiresAt?: Date;
}

/** Creer une notification avec priorite et deep link garantis. */
export async function notify(input: NotifyInput): Promise<void> {
  try {
    await db.notification.create({
      data: {
        userId: input.userId,
        title: input.title,
        body: input.body,
        type: input.type,
        priority: input.priority ?? "normal",
        link: input.link ?? null,
        refId: input.refId ?? null,
        groupKey: input.groupKey ?? null,
        actionLabel: input.actionLabel ?? null,
        expiresAt: input.expiresAt ?? null,
      },
    });
  } catch {
    /* une emission ratee ne doit jamais casser le flux metier */
  }
}

/** Creer plusieurs notifications en masse (admin, reports). */
export async function notifyMany(inputs: NotifyInput[]): Promise<void> {
  if (inputs.length === 0) return;
  try {
    await db.notification.createMany({
      data: inputs.map((input) => ({
        userId: input.userId,
        title: input.title,
        body: input.body,
        type: input.type,
        priority: input.priority ?? "normal",
        link: input.link ?? null,
        refId: input.refId ?? null,
        groupKey: input.groupKey ?? null,
        actionLabel: input.actionLabel ?? null,
        expiresAt: input.expiresAt ?? null,
      })),
    });
  } catch {
    /* idem */
  }
}

/** Relance d'expiration d'annonce : J-3 et J-1 (priorite low, jamais reveillante). */
export function listingExpiry(carId: string, daysLeft: number, title: string) {
  const d = new Date();
  d.setDate(d.getDate() + daysLeft);
  return {
    type: "ORDER" as NotifType,
    priority: "low" as NotifPriority,
    link: "market" as NotifLink,
    refId: carId,
    groupKey: `expiry:${carId}`,
    actionLabel: "Voir l'annonce",
    expiresAt: d,
  };
}
