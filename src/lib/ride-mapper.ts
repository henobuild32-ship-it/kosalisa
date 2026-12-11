// Kosalisa - Mapping uniforme des courses (Ride) vers le DTO client
// (c) HenoBuild Entreprise - Tous droits reserves.
import type { RideDTO } from "@/types";

/** Structure attendue d'une course chargee avec ses relations passenger/driver. */
export interface RideRecordWithUsers {
  id: string;
  passengerId: string;
  driverId: string | null;
  pickupLabel: string;
  destLabel: string;
  distanceKm: number;
  vehicleType: string;
  price: number;
  paymentMethod: string;
  status: string;
  scheduledFor?: Date | null;
  passengerRating: number | null;
  driverRating: number | null;
  createdAt: Date;
  updatedAt: Date;
  passenger?: { name: string | null } | null;
  driver?: {
    name: string | null;
    phone: string | null;
    driverRating: number;
    username?: string | null;
  } | null;
}

/**
 * Convertit une course en RideDTO.
 * - driverPhone : visible uniquement par le passager, une fois le chauffeur assigne.
 * - driverRating (DTO) : moyenne persistante du chauffeur (User.driverRating).
 * - passengerRating : note laisse sur cette course (Ride.passengerRating).
 */
export function mapRideDTO(ride: RideRecordWithUsers, viewerId?: string): RideDTO {
  const isPassenger = typeof viewerId === "string" && viewerId === ride.passengerId;
  const driver = ride.driver ?? null;
  return {
    id: ride.id,
    passengerId: ride.passengerId,
    passengerName: ride.passenger?.name ?? null,
    driverId: ride.driverId,
    driverName: driver?.name ?? null,
    driverPhone: isPassenger && driver ? driver.phone : null,
    driverRating: driver?.driverRating ?? 0,
    pickupLabel: ride.pickupLabel,
    destLabel: ride.destLabel,
    distanceKm: ride.distanceKm,
    vehicleType: ride.vehicleType,
    price: ride.price,
    paymentMethod: ride.paymentMethod,
    status: ride.status,
    scheduledFor: ride.scheduledFor?.toISOString() ?? null,
    passengerRating: ride.passengerRating,
    createdAt: ride.createdAt.toISOString(),
    updatedAt: ride.updatedAt.toISOString(),
  };
}
