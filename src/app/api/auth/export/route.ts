export const dynamic = "force-dynamic";
// Kosalisa - Export RGPD des donnees personnelles (portabilite)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, requireUser } from "@/lib/api";
import {
  safeUserShape,
  toCarDTO,
  toOrderDTO,
  toRentalDTO,
  toMessageDTO,
  toReviewDTO,
  fetchSellerRatings,
} from "@/app/api/_utils/serialize";
import { mapRideDTO } from "@/lib/ride-mapper";

export async function GET(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;

  const [cars, orders, rentals, rides, favorites, reviews, messages] = await Promise.all([
    db.car.findMany({
      where: { sellerId: user.id },
      include: { seller: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    db.order.findMany({
      where: { buyerId: user.id },
      include: { car: { select: { title: true, imageUrl: true } } },
      orderBy: { createdAt: "desc" },
    }),
    db.rental.findMany({
      where: { OR: [{ clientId: user.id }, { ownerId: user.id }] },
      include: {
        car: { select: { title: true, imageUrl: true, brand: true, model: true, year: true } },
        client: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.ride.findMany({
      where: { OR: [{ passengerId: user.id }, { driverId: user.id }] },
      include: {
        passenger: { select: { name: true } },
        driver: { select: { name: true, phone: true, driverRating: true, username: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.favorite.findMany({
      where: { userId: user.id },
      include: { car: { include: { seller: { select: { name: true } } } } },
      orderBy: { createdAt: "desc" },
    }),
    db.review.findMany({
      where: { authorId: user.id },
      include: { author: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    db.message.findMany({
      where: { OR: [{ senderId: user.id }, { threadId: { contains: user.id } }] },
      include: { sender: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 1000,
    }),
  ]);

  const ratings = await fetchSellerRatings(cars.map((c) => c.sellerId));

  return ok({
    user: safeUserShape(user),
    cars: cars.map((c) => toCarDTO(c, ratings.get(c.sellerId))),
    orders: orders.map(toOrderDTO),
    rentals: rentals.map(toRentalDTO),
    rides: rides.map((r) => mapRideDTO(r, user.id)),
    favorites: favorites.map((f) => toCarDTO(f.car)),
    reviews: reviews.map(toReviewDTO),
    messages: messages.map(toMessageDTO),
  });
}
