// Kosalisa - Types partagees (contrat API client <-> serveur)
// (c) HenoBuild Entreprise - Tous droits reserves.

export type Role = "CLIENT" | "DRIVER" | "SELLER" | "ADMIN";

export interface SafeUser {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  role: string;
  /** Roles cumulables du compte (ex : ["CLIENT","DRIVER"]). */
  roles: string[];
  /** Date de naissance (ISO) — controle d'age pour les services de transport. */
  birthDate: string | null;
  /** Telephone verifie par OTP. */
  phoneVerified: boolean;
  /** Adresse email du compte verifiee par OTP. */
  emailVerified: boolean;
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

export interface CarModerationDTO {
  status: "PENDING" | "APPROVED" | "REJECTED" | string;
  note: string | null;
  reviewedAt: string | null;
}

export interface CarDTO {
  id: string;
  sellerId: string;
  sellerName?: string | null;
  sellerRating?: number;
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
  images: string[];
  status: string;
  forSale: boolean;
  forRent: boolean;
  verified: boolean;
  docs: { carteGrise: boolean; controleTechnique: boolean; historique: boolean };
  /** Statistiques vendeur (vues et contacts, exposées au propriétaire et a l'admin). */
  views?: number;
  contactCount?: number;
  /** Expiration programmee de l'annonce (ISO) — null si illimitee. */
  expiresAt?: string | null;
  createdAt: string;
  /** Present uniquement pour le vendeur et l'administrateur. */
  moderation?: CarModerationDTO;
}

export interface OrderDTO {
  id: string;
  carId: string;
  carTitle: string;
  carImage: string | null;
  amount: number;
  commission: number;
  status: string;
  paymentMethod: string;
  paymentRef: string | null;
  createdAt: string;
}

export interface RentalDTO {
  id: string;
  carId: string;
  carTitle: string;
  carImage: string | null;
  clientId: string;
  clientName: string | null;
  ownerId: string;
  startDate: string;
  endDate: string;
  days: number;
  dailyPrice: number;
  totalAmount: number;
  deposit: number;
  status: string;
  contractSigned: boolean;
  signatureName: string | null;
  createdAt: string;
}

export interface RideDTO {
  id: string;
  passengerId: string;
  passengerName: string | null;
  /** Telephone du passager — expose uniquement au chauffeur affecte. */
  passengerPhone?: string | null;
  driverId: string | null;
  driverName: string | null;
  driverPhone: string | null;
  pickupLabel: string;
  destLabel: string;
  distanceKm: number;
  vehicleType: string;
  price: number;
  paymentMethod: string;
  status: string;
  scheduledFor?: string | null;
  passengerRating: number | null;
  driverRating: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface MessageDTO {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string | null;
  content: string;
  kind: string;
  createdAt: string;
  readAt: string | null;
}

export interface ThreadDTO {
  threadId: string;
  otherName: string | null;
  otherId: string;
  lastMessage: string;
  lastAt: string;
  unread: number;
  online: boolean;
}

export interface NotificationDTO {
  id: string;
  title: string;
  body: string;
  type: string;
  priority: string;
  link: string | null;
  refId: string | null;
  groupKey: string | null;
  actionLabel: string | null;
  expiresAt: string | null;
  read: boolean;
  createdAt: string;
}

export interface ReviewDTO {
  id: string;
  authorName: string | null;
  rating: number;
  comment: string | null;
  context: string;
  createdAt: string;
}

export interface FareQuote {
  vehicleType: "STANDARD" | "CONFORT" | "VAN";
  distanceKm: number;
  base: number;
  perKm: number;
  distanceCost: number;
  commission: number;
  total: number;
}

export interface FareEstimateDTO {
  distanceKm: number;
  fares: FareQuote[];
}

export interface DriverStatsDTO {
  online: boolean;
  kycStatus: string | null;
  rating: number;
  walletBalance: number;
  totalRides: number;
  completedRides: number;
  todayEarnings: number;
  weekEarnings: number;
  currentRide: RideDTO | null;
  pendingRide: RideDTO | null;
}

export interface AdminStatsDTO {
  users: number;
  clients: number;
  drivers: number;
  sellers: number;
  cars: number;
  pendingCars: number;
  pendingKyc: number;
  orders: number;
  revenueOrders: number;
  rentals: number;
  revenueRentals: number;
  rides: number;
  revenueRides: number;
  commissionTotal: number;
  /** Retraits Mobile Money en attente de validation financiere. */
  pendingWithdrawals: number;
  revenueSeries: { label: string; orders: number; rentals: number; rides: number }[];
}

export interface AdminUserDTO extends SafeUser {
  createdAt: string;
  carsCount: number;
}

export interface AuditDTO {
  id: string;
  actor: string;
  action: string;
  target: string | null;
  details: string | null;
  ip: string | null;
  createdAt: string;
}

export interface KosalisaSettingsDTO {
  currency: string;
  commissionPct: number;
  depositPct: number;
  cancellationHours: number;
  ride: {
    STANDARD: { base: number; perKm: number };
    CONFORT: { base: number; perKm: number };
    VAN: { base: number; perKm: number };
  };
}

export interface WithdrawalDTO {
  id: string;
  driverId: string;
  driverName: string | null;
  amount: number;
  method: string;
  phone: string;
  status: string;
  note: string | null;
  createdAt: string;
}

/** Statistiques vendeur : performance des annonces et portefeuille. */
export interface SellerStatsDTO {
  listingsTotal: number;
  listingsActive: number;
  listingsPending: number;
  listingsSold: number;
  totalViews: number;
  totalContacts: number;
  /** Taux de conversion vues -> contacts, en pourcentage. */
  conversionPct: number;
  salesCount: number;
  salesRevenue: number;
  commissionPaid: number;
  walletBalance: number;
  /** Commandes des 7 derniers jours : [{ label, commandes }]. */
  series: { label: string; commandes: number }[];
  /** Top annonces par vues. */
  topListings: { id: string; title: string; views: number; contactCount: number; status: string }[];
  /** Annonces arrivant a expiration sous 5 jours (relance proposee). */
  expiringSoon: { id: string; title: string; expiresAt: string }[];
}

/** Statuts d'annonce cote vendeur. */
export type ListingStatus = "AVAILABLE" | "PAUSED" | "SOLD" | "RENTED" | "HIDDEN";
