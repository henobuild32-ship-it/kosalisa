"use client";

// Kosalisa - Hub d'accueil au style de la maquette officielle : heros bleu royal,
// 3 tuiles de services, recherche, annonces verifiees, bandeau de confiance.
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  CarFront,
  CarTaxiFront,
  Handshake,
  Search,
  ArrowRight,
  BadgeCheck,
  Camera,
  MapPin,
  ShieldCheck,
  Headset,
  ChevronRight,
} from "lucide-react";
import { useApp } from "@/stores/app-store";
import { api, formatCDF } from "@/lib/client/api";
import { toast } from "sonner";
import { FooterSignature, SectionHeader } from "@/components/kosalisa/shared";
import { KIN_COMMUNES } from "@/lib/kinshasa";
import type { CarDTO } from "@/types";

const CACHE_KEY = "kosalisa.cache.catalog.v1";
const HERO_PHOTO = "/places/kin_boulevard_real.jpg";

function readCachedCars(): CarDTO[] {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || "[]") as CarDTO[];
  } catch {
    return [];
  }
}

/** Communes mises en avant sur le hub (references locales Kinshasa). */
const POPULAR_COMMUNES = ["Gombe", "Limete", "Ngaliema", "Kintambo", "Lingwala", "Masina"];

/** Tuiles de services : couleurs de la maquette (bleu royal, bleu clair, orange). */
const SERVICE_TILES = [
  {
    key: "market" as const,
    icon: CarFront,
    label: "Acheter",
    chip: "bg-[#1b53db]/12",
    iconCls: "text-[#1b53db] dark:text-[#5e9bff]",
  },
  {
    key: "rent" as const,
    icon: Handshake,
    label: "Louer",
    chip: "bg-[#2d7ff0]/15",
    iconCls: "text-[#2d7ff0] dark:text-[#5e9bff]",
  },
  {
    key: "ride" as const,
    icon: CarTaxiFront,
    label: "Commander une course",
    chip: "bg-[#f97316]/15",
    iconCls: "text-[#f97316] dark:text-[#fb923c]",
  },
];

/** Bandeau de confiance (maquette : paiements, assistance, suivi, transparence). */
const TRUST_ITEMS = [
  { icon: ShieldCheck, label: "Paiements sécurisés" },
  { icon: Headset, label: "Assistance WhatsApp" },
  { icon: MapPin, label: "Suivi en temps réel" },
  { icon: Handshake, label: "Confiance & Transparence" },
];

export default function HomeView() {
  const user = useApp((s) => s.user);
  const setTab = useApp((s) => s.setTab);
  const setSellOpen = useApp((s) => s.setSellOpen);
  const openAuth = useApp((s) => s.openAuth);
  const openCar = useApp((s) => s.openCar);
  const [cars, setCars] = useState<CarDTO[] | null>(() => {
    const cached = readCachedCars().slice(0, 6);
    return cached.length > 0 ? cached : null;
  });

  useEffect(() => {
    let alive = true;
    api<{ cars: CarDTO[] }>("/api/cars")
      .then((data) => {
        if (!alive) return;
        setCars(data.cars.slice(0, 6));
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(data.cars.slice(0, 12)));
        } catch {
          /* quota */
        }
      })
      .catch(() => {
        /* hors ligne : le cache local reste affiche */
      });
    return () => {
      alive = false;
    };
  }, []);

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir";
  const firstName = user?.name ? user.name.split(" ")[0] : null;

  /** Vendre : un compte est requis avant l'assistant (photos hebergees, messagerie, notifications). */
  const startSelling = () => {
    if (!user) {
      useApp.getState().setPendingIntent("sell-car");
      openAuth("register");
      toast.info("Créez votre compte gratuitement pour vendre votre véhicule.");
      return;
    }
    const roles = user.roles?.length ? user.roles : [user.role];
    if (roles.includes("SELLER")) {
      setTab("market");
      toast.success("Bienvenue dans votre espace vendeur.");
      return;
    }
    setSellOpen(true);
  };

  /** Annonce ou location : prix affiche selon la disponibilite du vehicule. */
  const priceOf = (car: CarDTO) =>
    car.forSale && car.price ? formatCDF(car.price) : `${formatCDF(car.rentPricePerDay)}/j`;

  return (
    <div className="flex flex-col px-4 pt-4">
      {/* Salutation courte */}
      <div className="max-w-xl w-full mx-auto">
        <h1 className="text-xl font-bold tracking-tight">
          {firstName ? `${greet}, ${firstName}` : "Bienvenue sur Kosalisa"}
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">Que souhaitez-vous faire aujourd&apos;hui ?</p>
      </div>

      {/* Heros maquette : « Trouvez le vehicule de vos reves » */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="mt-4 max-w-xl w-full mx-auto"
        aria-label="Présentation Kosalisa"
      >
        <div className="relative rounded-3xl overflow-hidden shadow-card h-[220px] sm:h-[250px] bg-[#10306b]">
          <img
            src={HERO_PHOTO}
            alt="Boulevard de Kinshasa : taxis jaunes, immeubles de la Gombe et circulation au soleil"
            className="absolute inset-0 w-full h-full object-cover"
            loading="eager"
          />
          <div
            className="absolute inset-0 bg-gradient-to-r from-[#10306b]/95 via-[#1b53db]/62 to-transparent"
            aria-hidden
          />
          <div className="absolute inset-0 flex flex-col justify-center p-5">
            <h2 className="text-white text-[23px] sm:text-[27px] font-extrabold leading-tight tracking-tight max-w-[240px]">
              Trouvez le véhicule de vos rêves
            </h2>
            <button
              onClick={() => setTab("market")}
              className="mt-3.5 h-9 w-fit px-4 rounded-full bg-[#f5b301] text-[#0a1330] text-[13px] font-bold flex items-center gap-1.5 hover:bg-[#ffbe1d] transition-colors touch-target"
            >
              Explorer <ArrowRight className="w-4 h-4" aria-hidden />
            </button>
          </div>
        </div>
      </motion.section>

      {/* Tuiles de services (maquette : Acheter / Louer / Commander une course) */}
      <section className="mt-4 grid grid-cols-3 gap-2.5 max-w-xl w-full mx-auto" aria-label="Services principaux">
        {SERVICE_TILES.map((s) => (
          <button
            key={s.key}
            onClick={() => setTab(s.key)}
            className="rounded-2xl border border-border bg-card shadow-card py-3.5 px-2 flex flex-col items-center justify-start gap-2 hover:border-muted-foreground/40 transition-colors touch-target"
            aria-label={s.key === "ride" ? "Commander une course" : s.label}
          >
            <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${s.chip}`}>
              <s.icon className={`w-5.5 h-5.5 ${s.iconCls}`} aria-hidden />
            </span>
            <span className="text-[11.5px] font-bold leading-tight text-center">{s.label}</span>
          </button>
        ))}
      </section>

      {/* Barre de recherche (redirige vers l'onglet Recherche) */}
      <section className="mt-3 max-w-xl w-full mx-auto" aria-label="Recherche de véhicule">
        <button
          onClick={() => setTab("search")}
          className="w-full h-12 rounded-full border border-border bg-card shadow-card flex items-center gap-2.5 px-4 text-left hover:border-muted-foreground/40 transition-colors touch-target"
          aria-label="Rechercher un véhicule"
        >
          <Search className="w-4.5 h-4.5 text-muted-foreground shrink-0" aria-hidden />
          <span className="text-[13px] text-muted-foreground">Rechercher un véhicule…</span>
        </button>
      </section>

      {/* Appel a la vente de vehicule */}
      <section className="mt-4 max-w-xl w-full mx-auto" aria-label="Vendre votre véhicule">
        <button
          onClick={startSelling}
          className="w-full min-w-0 rounded-2xl border border-[#f5b301]/35 bg-gradient-to-r from-[#f5b301]/12 via-[#f5b301]/8 to-transparent p-4 flex items-center gap-3.5 text-left hover:border-[#f5b301]/60 transition-colors"
          aria-label="Vendre ma voiture avec Kosalisa"
        >
          <span className="w-11 h-11 rounded-xl bg-[#f5b301] flex items-center justify-center shrink-0">
            <Camera className="w-5.5 h-5.5 text-[#0a1330]" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold">{user?.roles?.includes("SELLER") || user?.role === "SELLER" ? "Ouvrir mon espace vendeur" : "Vendre ma voiture"}</span>
            <span className="block text-[11.5px] text-muted-foreground mt-0.5 leading-snug">
              Publiez votre annonce en 3 minutes — vérifiée par notre équipe avant publication.
            </span>
          </span>
          <ChevronRight className="w-4.5 h-4.5 text-[#f5b301] shrink-0" aria-hidden />
        </button>
      </section>

      {/* Nos véhicules préférés (annonces verifiees) */}
      <div className="max-w-xl w-full mx-auto">
        <SectionHeader
          title="Nos véhicules préférés"
          action="Voir tout"
          onAction={() => setTab("market")}
        />
        <div
          className="flex gap-3 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1 snap-x snap-mandatory"
          role="list"
          aria-label="Annonces de véhicules vérifiées"
        >
          {cars === null
            ? Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="shrink-0 w-56 snap-start rounded-2xl border border-border overflow-hidden shimmer bg-card h-[204px]"
                  aria-hidden
                />
              ))
            : cars.map((car) => (
                <button
                  key={car.id}
                  onClick={() => openCar(car.id)}
                  className="shrink-0 w-56 snap-start text-left rounded-2xl border border-border bg-card overflow-hidden shadow-card hover:scale-[1.02] transition-transform"
                  role="listitem"
                  aria-label={`${car.title}, ${priceOf(car)}`}
                >
                  <div className="relative h-32 bg-muted">
                    {car.imageUrl ? (
                      <img
                        src={car.imageUrl}
                        alt={`Photo : ${car.title}`}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                        <CarFront className="w-8 h-8" aria-hidden />
                      </div>
                    )}
                    {car.verified && (
                      <span className="absolute top-2 left-2 inline-flex items-center gap-1 bg-[#1a9e5c] text-white text-[9.5px] font-bold px-1.5 py-0.5 rounded-full">
                        <BadgeCheck className="w-3 h-3" aria-hidden /> Vérifié
                      </span>
                    )}
                  </div>
                  <div className="p-3">
                    <p className="text-[15px] font-extrabold text-[#1b53db] dark:text-[#5e9bff] leading-tight">
                      {priceOf(car)}
                    </p>
                    <p className="text-[13px] font-semibold truncate mt-1">{car.title}</p>
                    {(car.commune || car.city) && (
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                        <MapPin className="w-3 h-3 text-[#1b53db] dark:text-[#5e9bff] shrink-0" aria-hidden />
                        <span className="truncate">{car.commune || car.city}</span>
                      </p>
                    )}
                    <p className="text-[10.5px] text-muted-foreground mt-1">
                      {car.year} · {car.mileage.toLocaleString("fr-FR")} km
                    </p>
                  </div>
                </button>
              ))}
          {cars !== null && cars.length === 0 && (
            <p className="text-xs text-muted-foreground py-6">Aucune annonce publiée pour le moment.</p>
          )}
        </div>
      </div>

      {/* Bandeau de confiance (maquette) */}
      <section className="mt-6 max-w-xl w-full mx-auto" aria-label="Nos garanties">
        <div className="rounded-3xl border border-border bg-card shadow-card p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {TRUST_ITEMS.map((t) => (
            <div key={t.label} className="flex flex-col items-center text-center gap-2 py-1.5">
              <span className="w-10 h-10 rounded-xl bg-[#2d7ff0]/12 flex items-center justify-center">
                <t.icon className="w-5 h-5 text-[#1b53db] dark:text-[#5e9bff]" aria-hidden />
              </span>
              <span className="text-[11.5px] font-semibold leading-tight max-w-[110px]">{t.label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Ville : Kinshasa - communes populaires (decoratif) */}
      <section className="mt-6 max-w-xl w-full mx-auto" aria-label="Ville : Kinshasa">
        <SectionHeader title="Ville : Kinshasa" />
        <div className="flex flex-wrap gap-2">
          {POPULAR_COMMUNES.map((label) => {
            const known = KIN_COMMUNES.find((c) => c.label === label);
            return (
              <span
                key={label}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border border-border bg-card text-xs font-medium text-muted-foreground"
              >
                <MapPin className="w-3.5 h-3.5 text-[#1b53db] dark:text-[#5e9bff]" aria-hidden />
                {known?.label ?? label}
              </span>
            );
          })}
        </div>
      </section>

      <FooterSignature className="max-w-xl w-full mx-auto" />
    </div>
  );
}
