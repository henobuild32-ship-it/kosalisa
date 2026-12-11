"use client";

// Kosalisa - Module Location : catalogue de locations, calendrier, contrat
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, CalendarClock, CarFront, FileSignature, KeyRound } from "lucide-react";
import { useApp } from "@/stores/app-store";
import { api, formatCDF, timeAgo } from "@/lib/client/api";
import { FooterSignature, StatusBadge, EmptyState, SectionHeader } from "@/components/kosalisa/shared";
import RentalSheet from "./RentalSheet";
import type { CarDTO, RentalDTO } from "@/types";

export default function RentView() {
  const user = useApp((s) => s.user);
  const setTab = useApp((s) => s.setTab);
  const openAuth = useApp((s) => s.openAuth);
  const [cars, setCars] = useState<CarDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [rentals, setRentals] = useState<RentalDTO[]>([]);
  const [selectedCar, setSelectedCar] = useState<CarDTO | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api<{ cars: CarDTO[] }>("/api/cars?forRent=true&sort=price_asc");
      setCars(d.cars);
    } catch {
      /* hors ligne */
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRentals = useCallback(async () => {
    if (!user) return setRentals([]);
    try {
      const d = await api<{ rentals: RentalDTO[] }>("/api/rentals/mine");
      setRentals(d.rentals || []);
    } catch {
      /* hors ligne */
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadRentals();
  }, [loadRentals]);

  const startBooking = (car: CarDTO) => {
    if (!user) {
      openAuth("login");
      return;
    }
    setSelectedCar(car);
  };

  const cancelRental = async (id: string) => {
    try {
      await api(`/api/rentals/${id}/status`, { method: "PATCH", body: { status: "CANCELLED" } });
      loadRentals();
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="flex flex-col px-4 pt-4">
      <div className="max-w-xl w-full mx-auto">
        <button
          onClick={() => setTab("home")}
          className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 px-1.5 py-1.5 -ml-1.5 touch-target min-w-0"
          aria-label="Retour a l'accueil"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden /> <span className="truncate">Accueil</span>
        </button>
        <h1 className="text-lg font-bold tracking-tight">Location de voitures</h1>
        <p className="text-xs text-muted-foreground">Calendrier de disponibilite en temps reel, contrat numerique signe.</p>

        {/* Mes locations */}
        {user && rentals.length > 0 && (
          <>
            <SectionHeader title="Mes locations" />
            <ul className="space-y-2" aria-label="Mes locations">
              {rentals.slice(0, 4).map((r) => (
                <li key={r.id} className="rounded-2xl border border-border bg-card p-3 flex items-center gap-3 shadow-card">
                  {r.carImage ? (
                    <img src={r.carImage} alt={`Vehicule loué : ${r.carTitle}`} className="w-14 h-11 rounded-lg object-cover shrink-0" />
                  ) : (
                    <div className="w-14 h-11 rounded-lg bg-muted flex items-center justify-center shrink-0">
                      <CarFront className="w-5 h-5 text-muted-foreground" aria-hidden />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold truncate">{r.carTitle}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {new Date(r.startDate).toLocaleDateString("fr-FR")} → {new Date(r.endDate).toLocaleDateString("fr-FR")} · {r.days} j · {formatCDF(r.totalAmount)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <StatusBadge status={r.status} />
                    {(r.status === "PENDING" || r.status === "CONFIRMED") && (
                      <button onClick={() => cancelRental(r.id)} className="text-[10px] text-[#e5352b] hover:underline" aria-label={`Annuler la location de ${r.carTitle}`}>
                        Annuler
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        <SectionHeader title="Vehicules a louer" />
        {loading ? (
          <div className="grid grid-cols-2 gap-3" aria-hidden>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-border bg-card shimmer h-[210px]" />
            ))}
          </div>
        ) : cars.length === 0 ? (
          <EmptyState
            icon={KeyRound}
            title="Aucun vehicule en location"
            text="Les vehicules de location apparaitront ici des leur mise en ligne par les loueurs verifies."
          />
        ) : (
          <ul className="grid grid-cols-2 gap-3 list-none" aria-label="Vehicules disponibles a la location">
            {cars.map((car) => (
              <li key={car.id} className="rounded-2xl border border-border bg-card overflow-hidden shadow-card hover:scale-[1.015] transition-transform">
                <button onClick={() => startBooking(car)} className="w-full text-left" aria-label={`Louer ${car.title}`}>
                  <div className="relative h-28 bg-muted">
                    {car.imageUrl ? (
                      <img src={car.imageUrl} alt={`Photo : ${car.title}`} loading="lazy" className="w-full h-full object-cover" />
                    ) : (
                      <span className="w-full h-full flex items-center justify-center text-muted-foreground">
                        <CarFront className="w-8 h-8" aria-hidden />
                      </span>
                    )}
                    <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-[#0a1330]/80 text-white text-[10px] font-bold">
                      {formatCDF(car.rentPricePerDay)}/jour
                    </span>
                  </div>
                  <div className="p-3">
                    <p className="text-[13px] font-semibold truncate">{car.title}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {car.year} · {car.transmission === "AUTOMATIQUE" ? "Auto" : "Manuelle"} · {car.commune || car.city}
                    </p>
                    <p className="mt-1.5 text-[11px] font-medium text-[#1a9e5c] flex items-center gap-1">
                      <CalendarClock className="w-3.5 h-3.5" aria-hidden /> Reserver maintenant
                    </p>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}

        {/* Garanties location */}
        <div className="mt-5 rounded-2xl border border-border bg-card p-4">
          <p className="text-xs font-semibold flex items-center gap-1.5">
            <FileSignature className="w-4 h-4 text-[#f5b301]" aria-hidden /> Location protegee Kosalisa
          </p>
          <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
            <li>· Contrat de location genere et signe electroniquement</li>
            <li>· Caution bloquee et restituee apres verification</li>
            <li>· Annulation gratuite jusqu&apos;a 24 h avant le depart</li>
            <li>· Assistance routiere HenoBuild 7j/7</li>
          </ul>
        </div>

        <FooterSignature className="max-w-xl" />
      </div>

      {selectedCar && (
        <RentalSheet
          car={selectedCar}
          open={!!selectedCar}
          onClose={() => setSelectedCar(null)}
          onBooked={() => {
            loadRentals();
          }}
        />
      )}
    </div>
  );
}
