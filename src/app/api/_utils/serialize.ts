// Kosalisa - Helpers de serialisation partages entre les routes API
// (c) HenoBuild Entreprise - Tous droits reserves.
import { db } from "@/lib/db";
import { decryptAtRest } from "@/lib/crypto";
import type {
  AuditDTO,
  CarDTO,
  MessageDTO,
  NotificationDTO,
  OrderDTO,
  RentalDTO,
  ReviewDTO,
  SafeUser,
} from "@/types";

// ---------------------------------------------------------------------------
// Corps de requete et coercitions
// ---------------------------------------------------------------------------

export type JsonBody = Record<string, unknown>;

export async function readJson(req: Request): Promise<JsonBody> {
  try {
    const data: unknown = await req.json();
    if (data && typeof data === "object" && !Array.isArray(data)) return data as JsonBody;
    return {};
  } catch {
    return {};
  }
}

export function toBool(value: unknown): boolean {
  return value === true || value === "true";
}

export function toNum(value: unknown): number | null {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Identifiant de conversation 1-1 : [idA, idB].sort().join(":") */
export function threadIdFor(a: string, b: string): string {
  return [a, b].sort().join(":");
}

// ---------------------------------------------------------------------------
// Utilisateurs
// ---------------------------------------------------------------------------

export interface UserRow {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  role: string;
  roles?: string | null;
  birthDate?: Date | null;
  phoneVerified?: boolean;
  emailVerified?: boolean;
  status: string;
  city: string | null;
  avatarUrl: string | null;
  twoFactorEnabled: boolean;
  kycStatus: string | null;
  driverOnline: boolean;
  driverRating: number;
  walletBalance: number;
  username: string | null;
}

/** Parse le tableau de roles cumulables (JSON) en fusionnant toujours le role principal. */
export function parseRoles(raw: string | null | undefined, fallbackRole: string): string[] {
  let parsed: string[] = [];
  if (raw) {
    try {
      const value: unknown = JSON.parse(raw);
      if (Array.isArray(value) && value.every((r) => typeof r === "string") && value.length > 0) {
        parsed = value as string[];
      }
    } catch {
      /* repli ci-dessous */
    }
  }
  const primary = fallbackRole || "CLIENT";
  // Comptes anterieurs a la migration multi-roles : le role principal est toujours inclus
  if (!parsed.includes(primary)) parsed = [primary, ...parsed];
  // CLIENT en fin de liste (les roles actifs d'abord)
  const others = parsed.filter((r) => r !== "CLIENT" && r !== primary);
  return primary === "CLIENT" ? ["CLIENT", ...others] : [primary, ...others, "CLIENT"];
}

/** Forme publique d'un utilisateur (jamais de passwordHash ni de secret). */
export function safeUserShape(user: UserRow): SafeUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    role: user.role,
    roles: parseRoles(user.roles, user.role),
    birthDate: user.birthDate ? user.birthDate.toISOString() : null,
    phoneVerified: user.phoneVerified === true,
    emailVerified: user.emailVerified === true,
    status: user.status,
    city: user.city,
    avatarUrl: user.avatarUrl,
    twoFactorEnabled: user.twoFactorEnabled,
    kycStatus: user.kycStatus,
    driverOnline: user.driverOnline,
    driverRating: user.driverRating,
    walletBalance: user.walletBalance,
    username: user.username,
  };
}

export interface KycDocument {
  type: string;
  fileName: string;
  uploadedAt?: string;
}

export function parseKycDocuments(raw: string | null | undefined): KycDocument[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((d): d is Record<string, unknown> => !!d && typeof d === "object" && !Array.isArray(d))
      .map((d) => ({
        type: typeof d.type === "string" ? d.type : "",
        fileName: typeof d.fileName === "string" ? d.fileName : "",
        uploadedAt: typeof d.uploadedAt === "string" ? d.uploadedAt : undefined,
      }));
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Voitures
// ---------------------------------------------------------------------------

export function parseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === "string");
  } catch {
    return [];
  }
}

export interface CarDocs {
  carteGrise: boolean;
  controleTechnique: boolean;
  historique: boolean;
}

export function parseCarDocs(raw: string | null | undefined): CarDocs {
  const fallback: CarDocs = { carteGrise: false, controleTechnique: false, historique: false };
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fallback;
    const o = parsed as Record<string, unknown>;
    return {
      carteGrise: o.carteGrise === true,
      controleTechnique: o.controleTechnique === true,
      historique: o.historique === true,
    };
  } catch {
    return fallback;
  }
}

export interface CarWithSeller {
  id: string;
  sellerId: string;
  title: string;
  brand: string;
  model: string;
  year: number;
  mileage: number;
  fuel: string;
  transmission: string;
  price: number | null;
  rentPricePerDay: number | null;
  condition: string;
  description: string | null;
  city: string;
  commune: string | null;
  imageUrl: string | null;
  images: string | null;
  status: string;
  moderationStatus?: string;
  moderationNote?: string | null;
  reviewedAt?: Date | null;
  forSale: boolean;
  forRent: boolean;
  verified: boolean;
  docs: string | null;
  views?: number;
  contactCount?: number;
  expiresAt?: Date | null;
  createdAt: Date;
  seller?: { name: string | null } | null;
}

/** Bloc moderation expose uniquement au vendeur et a l'administrateur. */
export function moderationBlock(car: CarWithSeller): CarDTO["moderation"] {
  if (typeof car.moderationStatus !== "string") return undefined;
  return {
    status: car.moderationStatus,
    note: car.moderationNote ?? null,
    reviewedAt: car.reviewedAt ? car.reviewedAt.toISOString() : null,
  };
}

export function toCarDTO(car: CarWithSeller, sellerRating?: number | null, withModeration = false): CarDTO {
  return {
    id: car.id,
    sellerId: car.sellerId,
    sellerName: car.seller?.name ?? null,
    sellerRating: sellerRating ?? undefined,
    title: car.title,
    brand: car.brand,
    model: car.model,
    year: car.year,
    mileage: car.mileage,
    fuel: car.fuel,
    transmission: car.transmission,
    price: car.price,
    rentPricePerDay: car.rentPricePerDay,
    condition: car.condition,
    description: car.description,
    city: car.city,
    commune: car.commune,
    imageUrl: car.imageUrl,
    images: parseJsonArray(car.images),
    status: car.status,
    forSale: car.forSale,
    forRent: car.forRent,
    verified: car.verified,
    docs: parseCarDocs(car.docs),
    views: car.views ?? 0,
    contactCount: car.contactCount ?? 0,
    expiresAt: car.expiresAt ? car.expiresAt.toISOString() : null,
    createdAt: car.createdAt.toISOString(),
    ...(withModeration ? { moderation: moderationBlock(car) } : {}),
  };
}

/** Moyenne des avis (Review.targetId) pour une liste de vendeurs. */
export async function fetchSellerRatings(sellerIds: string[]): Promise<Map<string, number>> {
  const unique = [...new Set(sellerIds)].filter((id) => id.length > 0);
  const map = new Map<string, number>();
  if (unique.length === 0) return map;
  const rows = await db.review.groupBy({
    by: ["targetId"],
    where: { targetId: { in: unique } },
    _avg: { rating: true },
  });
  for (const row of rows) {
    if (row._avg.rating !== null) map.set(row.targetId, row._avg.rating);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Commandes
// ---------------------------------------------------------------------------

export interface OrderWithCar {
  id: string;
  carId: string;
  amount: number;
  commission: number;
  status: string;
  paymentMethod: string;
  paymentRef: string | null;
  createdAt: Date;
  car?: { title: string; imageUrl: string | null } | null;
  buyer?: { name: string | null } | null;
}

export function toOrderDTO(order: OrderWithCar): OrderDTO {
  return {
    id: order.id,
    carId: order.carId,
    carTitle: order.car?.title ?? "",
    carImage: order.car?.imageUrl ?? null,
    amount: order.amount,
    commission: order.commission,
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentRef: order.paymentRef,
    createdAt: order.createdAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Locations
// ---------------------------------------------------------------------------

export interface RentalWithRelations {
  id: string;
  carId: string;
  ownerId: string;
  clientId: string;
  startDate: Date;
  endDate: Date;
  days: number;
  dailyPrice: number;
  totalAmount: number;
  deposit: number;
  status: string;
  contractSigned: boolean;
  signatureName: string | null;
  createdAt: Date;
  car?: {
    title: string;
    imageUrl: string | null;
    brand?: string;
    model?: string;
    year?: number;
  } | null;
  client?: { name: string | null } | null;
}

export type RentalDTOFull = RentalDTO & {
  carBrand?: string | null;
  carModel?: string | null;
  carYear?: number | null;
};

export function toRentalDTO(rental: RentalWithRelations): RentalDTOFull {
  return {
    id: rental.id,
    carId: rental.carId,
    carTitle: rental.car?.title ?? "",
    carImage: rental.car?.imageUrl ?? null,
    clientId: rental.clientId,
    clientName: rental.client?.name ?? null,
    ownerId: rental.ownerId,
    startDate: rental.startDate.toISOString(),
    endDate: rental.endDate.toISOString(),
    days: rental.days,
    dailyPrice: rental.dailyPrice,
    totalAmount: rental.totalAmount,
    deposit: rental.deposit,
    status: rental.status,
    contractSigned: rental.contractSigned,
    signatureName: rental.signatureName,
    createdAt: rental.createdAt.toISOString(),
    carBrand: rental.car?.brand ?? undefined,
    carModel: rental.car?.model ?? undefined,
    carYear: rental.car?.year ?? undefined,
  };
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export interface MessageRow {
  id: string;
  threadId: string;
  senderId: string;
  content: string;
  kind: string;
  createdAt: Date;
  readAt: Date | null;
  sender?: { name: string | null } | null;
}

export function toMessageDTO(message: MessageRow): MessageDTO {
  return {
    id: message.id,
    threadId: message.threadId,
    senderId: message.senderId,
    senderName: message.sender?.name ?? null,
    content: decryptAtRest(message.content),
    kind: message.kind,
    createdAt: message.createdAt.toISOString(),
    readAt: message.readAt ? message.readAt.toISOString() : null,
  };
}

// ---------------------------------------------------------------------------
// Notifications / avis / audit
// ---------------------------------------------------------------------------

export function toNotificationDTO(n: {
  id: string;
  title: string;
  body: string;
  type: string;
  priority?: string;
  link?: string | null;
  refId?: string | null;
  groupKey?: string | null;
  actionLabel?: string | null;
  expiresAt?: Date | null;
  read: boolean;
  createdAt: Date;
}): NotificationDTO {
  return {
    id: n.id,
    title: n.title,
    body: n.body,
    type: n.type,
    priority: n.priority ?? "normal",
    link: n.link ?? null,
    refId: n.refId ?? null,
    groupKey: n.groupKey ?? null,
    actionLabel: n.actionLabel ?? null,
    expiresAt: n.expiresAt ? n.expiresAt.toISOString() : null,
    read: n.read,
    createdAt: n.createdAt.toISOString(),
  };
}

export function toReviewDTO(review: {
  id: string;
  rating: number;
  comment: string | null;
  context: string;
  createdAt: Date;
  author?: { name: string | null } | null;
}): ReviewDTO {
  return {
    id: review.id,
    authorName: review.author?.name ?? null,
    rating: review.rating,
    comment: review.comment,
    context: review.context,
    createdAt: review.createdAt.toISOString(),
  };
}

export function toAuditDTO(entry: {
  id: string;
  actor: string;
  action: string;
  target: string | null;
  details: string | null;
  ip: string | null;
  createdAt: Date;
}): AuditDTO {
  return {
    id: entry.id,
    actor: entry.actor,
    action: entry.action,
    target: entry.target,
    details: entry.details,
    ip: entry.ip,
    createdAt: entry.createdAt.toISOString(),
  };
}
