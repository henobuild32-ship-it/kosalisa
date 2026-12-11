"use client";

// Kosalisa - Fiche vehicule detaillee : galerie, specs, documents, vendeur, avis, achat securise
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useCallback, useEffect, useState } from "react";
import {
  Heart,
  BadgeCheck,
  Gauge,
  CalendarDays,
  Fuel,
  Cog,
  MapPin,
  FileCheck,
  MessageCircle,
  KeyRound,
  ShieldCheck,
  Loader2,
  Smartphone,
  CreditCard,
  Banknote,
  CheckCircle2,
  Circle,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Carousel, CarouselContent, CarouselItem, type CarouselApi } from "@/components/ui/carousel";
import { useApp } from "@/stores/app-store";
import { api, ApiError, formatCDF, timeAgo } from "@/lib/client/api";
import { RatingStars, StatusBadge } from "@/components/kosalisa/shared";
import type { CarDTO, OrderDTO, ReviewDTO } from "@/types";

const ORDER_STEPS = ["PENDING_PAYMENT", "PAID", "IN_TRANSIT", "DELIVERED"];

export default function CarDetailSheet() {
  const carId = useApp((s) => s.carDetailId);
  const closeCar = useApp((s) => s.closeCar);
  const user = useApp((s) => s.user);
  const favorites = useApp((s) => s.favorites);
  const toggleFavorite = useApp((s) => s.toggleFavorite);
  const openAuth = useApp((s) => s.openAuth);
  const openChat = useApp((s) => s.openChat);
  const setTab = useApp((s) => s.setTab);
  const closeCarThen = useApp((s) => s.closeCar);

  const [car, setCar] = useState<CarDTO | null>(null);
  const [reviews, setReviews] = useState<ReviewDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [order, setOrder] = useState<OrderDTO | null>(null);
  const [payMethod, setPayMethod] = useState("MOBILE_MONEY");
  const [mmPhone, setMmPhone] = useState("");
  const [paying, setPaying] = useState(false);
  // Galerie carousel + bloc de contact fixe
  const [emblaApi, setEmblaApi] = useState<CarouselApi | null>(null);
  const [currentImg, setCurrentImg] = useState(0);

  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setCurrentImg(emblaApi.selectedScrollSnap());
    onSelect();
    emblaApi.on("select", onSelect);
    emblaApi.on("reInit", onSelect);
    return () => {
      emblaApi.off("select", onSelect);
      emblaApi.off("reInit", onSelect);
    };
  }, [emblaApi]);

  const load = useCallback(async (id: string) => {
    setLoading(true);
    setOrder(null);
    setCurrentImg(0);
    try {
      const d = await api<{ car: CarDTO }>(`/api/cars/${id}`);
      setCar(d.car);
      const r = await api<{ reviews: ReviewDTO[] }>(`/api/reviews?targetId=${d.car.sellerId}`);
      setReviews(r.reviews || []);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Fiche indisponible.");
      closeCarThen();
    } finally {
      setLoading(false);
    }
  }, [closeCarThen]);

  useEffect(() => {
    if (carId) load(carId);
    else setCar(null);
  }, [carId, load]);

  const toggleFav = async () => {
    if (!car) return;
    if (!user) {
      openAuth("login");
      return;
    }
    toggleFavorite(car.id);
    try {
      await api("/api/favorites/toggle", { method: "POST", body: { carId: car.id }, queue: true });
    } catch {
      /* offline queue */
    }
  };

  const buy = async () => {
    if (!car) return;
    if (!user) {
      openAuth("login");
      toast.info("Connectez-vous pour acheter ce vehicule.");
      return;
    }
    if (payMethod === "MOBILE_MONEY" && mmPhone.replace(/\D/g, "").length < 8) {
      toast.error("Saisissez un numero Mobile Money valide.");
      return;
    }
    setPaying(true);
    try {
      const d = await api<{ order: OrderDTO }>("/api/orders", {
        method: "POST",
        body: { carId: car.id, paymentMethod: payMethod, phone: payMethod === "MOBILE_MONEY" ? mmPhone : undefined },
      });
      setOrder(d.order);
      toast.success(`Commande creee — reference ${d.order.paymentRef}`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Commande impossible.");
    } finally {
      setPaying(false);
    }
  };

  // Contact vendeur : comptabilise le contact puis ouvre la conversation
  const contactSeller = async (intent: "CONTACT" | "TEST_DRIVE") => {
    if (!car) return;
    if (!user) {
      openAuth("login");
      toast.info("Connectez-vous pour contacter le vendeur.");
      return;
    }
    try {
      await api(`/api/cars/${car.id}/contact`, { method: "POST", body: { intent } });
    } catch {
      /* ne bloque jamais la conversation */
    }
    if (intent === "TEST_DRIVE") {
      try {
        sessionStorage.setItem(
          "kosalisa.chatDraft",
          `Bonjour, je souhaite réserver un essai du véhicule "${car.title}". Quand seriez-vous disponible ?`
        );
      } catch {
        /* stockage indisponible */
      }
    }
    closeCar();
    openChat(car.sellerId);
  };

  const confirmPay = async () => {
    if (!order) return;
    if (payMethod === "MOBILE_MONEY" && mmPhone.replace(/\D/g, "").length < 8) {
      toast.error("Saisissez un numero Mobile Money valide.");
      return;
    }
    setPaying(true);
    try {
      const d = await api<{ order: OrderDTO }>(`/api/orders/${order.id}/pay`, {
        method: "POST",
        body: payMethod === "MOBILE_MONEY" ? { phone: mmPhone } : undefined,
      });
      setOrder(d.order);
      setCar((c) => (c ? { ...c, status: "SOLD" } : c));
      toast.success("Paiement accepte. Le vendeur est notifie.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Paiement refuse.");
    } finally {
      setPaying(false);
    }
  };

  const fav = car ? favorites.includes(car.id) : false;
  const images = car?.images?.length ? car.images : car?.imageUrl ? [car.imageUrl] : [];
  const orderStep = order ? ORDER_STEPS.indexOf(order.status) : -1;

  return (
    <Drawer open={!!carId} onOpenChange={(v) => !v && closeCar()}>
      <DrawerContent className="max-h-[94dvh]">
        {/* Titre et description accessibles toujours presents : les branches
            skeleton / erreur n'affichent pas les elements visibles, Radix exige
            un DialogTitle et une Description montes en permanence. */}
        <DrawerTitle className="sr-only">Détail du véhicule</DrawerTitle>
        <DrawerDescription className="sr-only">
          Fiche complète : photos, prix ferme, vendeur vérifié et actions de contact.
        </DrawerDescription>
        <div className="mx-auto w-full max-w-md overflow-y-auto styled-scroll safe-bottom" style={{ maxHeight: "94dvh" }}>
          {loading && !car ? (
            <div className="p-8 space-y-3" aria-hidden>
              <div className="h-48 rounded-2xl shimmer bg-muted" />
              <div className="h-6 rounded shimmer bg-muted w-2/3" />
              <div className="h-4 rounded shimmer bg-muted w-1/2" />
            </div>
          ) : car ? (
            <>
              {/* Galerie : carousel embla + miniatures si plusieurs photos */}
              <div className="relative">
                {images.length > 1 ? (
                  <>
                    <div className="overflow-hidden rounded-t-3xl" aria-label="Galerie photos du vehicule">
                      <Carousel key={car.id} setApi={setEmblaApi} opts={{ loop: false }}>
                        <CarouselContent className="m-0">
                          {images.map((src, i) => (
                            <CarouselItem key={i} className="pl-0">
                              <img
                                src={src}
                                alt={`Photo ${i + 1} : ${car.title}`}
                                loading="lazy"
                                className="w-full h-56 object-cover"
                              />
                            </CarouselItem>
                          ))}
                        </CarouselContent>
                      </Carousel>
                    </div>
                    <span
                      className="absolute top-3 right-14 px-2 h-6 rounded-full bg-white/85 dark:bg-[#0a1330]/70 backdrop-blur text-[11px] font-bold text-[#0a1330] dark:text-white shadow-card flex items-center"
                      aria-label={`Photo ${currentImg + 1} sur ${images.length}`}
                    >
                      {currentImg + 1}/{images.length}
                    </span>
                  </>
                ) : (
                  <div className="flex overflow-x-auto no-scrollbar rounded-t-3xl" aria-label="Photo du vehicule">
                    {images.length > 0 ? (
                      <img
                        src={images[0]}
                        alt={`Photo 1 : ${car.title}`}
                        loading="lazy"
                        className="w-full h-56 object-cover"
                      />
                    ) : (
                      <div className="w-full h-56 bg-muted flex items-center justify-center text-muted-foreground">
                        <ShieldCheck className="w-8 h-8" aria-hidden />
                      </div>
                    )}
                  </div>
                )}
                <button
                  onClick={toggleFav}
                  className="absolute top-3 right-3 w-10 h-10 rounded-full bg-black/40 backdrop-blur flex items-center justify-center"
                  aria-label={fav ? "Retirer des favoris" : "Ajouter aux favoris"}
                  aria-pressed={fav}
                >
                  <Heart className={`w-5 h-5 ${fav ? "fill-[#e5352b] text-[#e5352b]" : "text-white"}`} aria-hidden />
                </button>
                {/* Pastille verte Verifie par-dessus la photo, comme sur la maquette */}
                {car.verified && (
                  <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-[#1a9e5c] px-2 py-0.5 text-[9.5px] font-bold text-white">
                    <BadgeCheck className="w-3 h-3" aria-hidden /> Vérifié
                  </span>
                )}
                {images.length > 1 && (
                  <div className="flex gap-2 px-5 pt-3 overflow-x-auto no-scrollbar" role="tablist" aria-label="Miniatures des photos">
                    {images.map((src, i) => (
                      <button
                        key={i}
                        onClick={() => {
                          setCurrentImg(i);
                          emblaApi?.scrollTo(i);
                        }}
                        role="tab"
                        aria-selected={currentImg === i}
                        aria-label={`Afficher la photo ${i + 1}`}
                        className={`shrink-0 w-14 h-14 rounded-xl overflow-hidden border-2 transition-colors ${
                          currentImg === i ? "border-[#f5b301]" : "border-transparent opacity-80"
                        }`}
                      >
                        <img src={src} alt="" loading="lazy" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="px-5 pb-8 pt-2">
                <DrawerHeader className="px-0 pt-1 pb-0">
                  <div className="flex items-start justify-between gap-3 w-full">
                    <div>
                      <DrawerTitle className="text-xl font-bold leading-tight">{car.title}</DrawerTitle>
                      <DrawerDescription className="mt-1 flex items-center gap-1.5 text-xs">
                        <MapPin className="w-3.5 h-3.5 text-[#1b53db] dark:text-[#5e9bff]" aria-hidden /> {car.commune || car.city}, {car.city}
                        {car.verified && (
                          <span className="inline-flex items-center gap-1 text-[#1a9e5c] font-semibold">
                            <BadgeCheck className="w-3.5 h-3.5" aria-hidden /> Annonce verifiee
                          </span>
                        )}
                      </DrawerDescription>
                    </div>
                    <StatusBadge status={car.status} />
                  </div>
                </DrawerHeader>

                <p className="mt-3 text-[26px] sm:text-3xl font-extrabold text-[#1b53db] dark:text-[#5e9bff]">{formatCDF(car.price)}</p>
                {car.forRent && car.rentPricePerDay && (
                  <button
                    onClick={() => {
                      closeCar();
                      setTab("rent");
                    }}
                    className="mt-1 text-xs font-semibold text-[#1a9e5c] underline underline-offset-2"
                  >
                    Also disponible en location — {formatCDF(car.rentPricePerDay)}/jour
                  </button>
                )}

                {/* Specs : rangee horizontale compacte de la maquette (icone + valeur) */}
                <dl className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="Specifications">
                  {[
                    { icon: CalendarDays, label: "Annee", value: String(car.year) },
                    { icon: Gauge, label: "Kilometrage", value: `${(car.mileage / 1000).toFixed(0)} 000 km` },
                    { icon: Fuel, label: "Carburant", value: car.fuel === "ESSENCE" ? "Essence" : car.fuel === "DIESEL" ? "Diesel" : car.fuel === "HYBRIDE" ? "Hybride" : "Electrique" },
                    { icon: Cog, label: "Transmission", value: car.transmission === "AUTOMATIQUE" ? "Automatique" : "Manuelle" },
                  ].map((s) => (
                    <div key={s.label} className="inline-flex items-center min-w-0">
                      <dt className="sr-only">{s.label}</dt>
                      <dd className="flex items-center gap-1.5 text-[12px] font-medium">
                        <s.icon className="w-4 h-4 text-[#1b53db] dark:text-[#5e9bff] shrink-0" aria-hidden />
                        {s.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                {/* Documents */}
                <div className="mt-4 rounded-xl border border-border p-3.5">
                  <p className="text-xs font-semibold mb-2 flex items-center gap-1.5">
                    <FileCheck className="w-4 h-4 text-[#1a9e5c]" aria-hidden /> Documents du vehicule
                  </p>
                  <ul className="space-y-1.5 text-xs">
                    <li className="flex items-center gap-2">
                      {car.docs?.carteGrise ? <CheckCircle2 className="w-4 h-4 text-[#1a9e5c]" aria-hidden /> : <Circle className="w-4 h-4 text-muted-foreground/40" aria-hidden />}
                      Carte grise {car.docs?.carteGrise ? "fournie et verifiee" : "non fournie"}
                    </li>
                    <li className="flex items-center gap-2">
                      {car.docs?.controleTechnique ? <CheckCircle2 className="w-4 h-4 text-[#1a9e5c]" aria-hidden /> : <Circle className="w-4 h-4 text-muted-foreground/40" aria-hidden />}
                      Controle technique {car.docs?.controleTechnique ? "valide" : "a renouveler"}
                    </li>
                    <li className="flex items-center gap-2">
                      {car.docs?.historique ? <CheckCircle2 className="w-4 h-4 text-[#1a9e5c]" aria-hidden /> : <Circle className="w-4 h-4 text-muted-foreground/40" aria-hidden />}
                      Carnet d&apos;entretien {car.docs?.historique ? "disponible" : "non fourni"}
                    </li>
                  </ul>
                </div>

                {/* Description */}
                {car.description && (
                  <div className="mt-4">
                    <p className="text-sm font-bold mb-1">Description</p>
                    <p className="text-[13px] text-muted-foreground leading-relaxed whitespace-pre-line">{car.description}</p>
                  </div>
                )}

                {/* Vendeur */}
                <div className="mt-4 rounded-xl border border-border bg-card p-3.5 flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full brand-gradient text-white font-bold flex items-center justify-center shrink-0">
                    {(car.sellerName || "V").charAt(0)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate">{car.sellerName || "Vendeur Kosalisa"}</p>
                    <RatingStars value={car.sellerRating ?? 5} />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="touch-target shrink-0"
                    onClick={() => {
                      closeCar();
                      openChat(car.sellerId);
                    }}
                  >
                    <MessageCircle className="w-4 h-4" aria-hidden /> Discuter
                  </Button>
                </div>

                {/* Avis */}
                {reviews.length > 0 && (
                  <div className="mt-4">
                    <p className="text-xs font-semibold mb-2">Avis verifies ({reviews.length})</p>
                    <ul className="space-y-2 max-h-44 overflow-y-auto styled-scroll pr-1" aria-label="Avis sur le vendeur">
                      {reviews.slice(0, 6).map((r) => (
                        <li key={r.id} className="rounded-xl bg-muted/50 border border-border p-3">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-semibold">{r.authorName || "Client"}</p>
                            <RatingStars value={r.rating} />
                          </div>
                          {r.comment && <p className="mt-1 text-xs text-muted-foreground leading-relaxed">{r.comment}</p>}
                          <p className="mt-1 text-[10px] text-muted-foreground/70">{timeAgo(r.createdAt)}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Achat / commande */}
                {!order ? (
                  <div className="mt-5 rounded-2xl border border-[#2d7ff0]/40 bg-[#2d7ff0]/6 p-4">
                    <p className="text-xs font-semibold flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#2d7ff0]" aria-hidden /> Paiement securise et protege
                    </p>
                    <div className="mt-3 grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Moyen de paiement">
                      {[
                        { key: "MOBILE_MONEY", label: "Mobile Money", icon: Smartphone },
                        { key: "CARD", label: "Carte", icon: CreditCard },
                        { key: "CASH", label: "A la livraison", icon: Banknote },
                      ].map((p) => (
                        <button
                          key={p.key}
                          role="radio"
                          aria-checked={payMethod === p.key}
                          onClick={() => setPayMethod(p.key)}
                          className={`h-16 rounded-xl border text-[10px] font-medium flex flex-col items-center justify-center gap-1 ${
                            payMethod === p.key ? "border-[#2d7ff0] bg-[#2d7ff0]/10 text-[#2d7ff0]" : "border-border text-muted-foreground"
                          }`}
                        >
                          <p.icon className="w-4 h-4" aria-hidden /> {p.label}
                        </button>
                      ))}
                    </div>
                    {payMethod === "MOBILE_MONEY" && (
                      <input
                        value={mmPhone}
                        onChange={(e) => setMmPhone(e.target.value)}
                        placeholder="Numero Mobile Money (+243...)"
                        inputMode="tel"
                        className="mt-2.5 w-full h-11 rounded-xl border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                        aria-label="Numero Mobile Money"
                      />
                    )}
                    <Button onClick={buy} disabled={paying} className="mt-3 w-full h-12 bg-[#f5b301] hover:bg-[#ffbe1d] text-[#0a1330] font-bold touch-target">
                      {paying ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : null} Acheter — {formatCDF(car.price)}
                    </Button>
                    <p className="mt-2 text-[10px] text-muted-foreground text-center">
                      Commission plateforme incluse. Livraison suivie par l&apos;equipe Kosalisa.
                    </p>
                  </div>
                ) : (
                  <div className="mt-5 rounded-2xl border border-border p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold">Commande {order.paymentRef}</p>
                      <StatusBadge status={order.status} />
                    </div>
                    <ol className="mt-4 space-y-0" aria-label="Suivi de commande">
                      {ORDER_STEPS.map((s, i) => (
                        <li key={s} className="flex gap-3">
                          <div className="flex flex-col items-center">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center border-2 ${
                                i <= orderStep ? "bg-[#1a9e5c] border-[#1a9e5c] text-white" : "border-muted text-muted-foreground"
                              }`}
                            >
                              {i <= orderStep ? <CheckCircle2 className="w-3.5 h-3.5" aria-hidden /> : <Circle className="w-3 h-3" aria-hidden />}
                            </span>
                            {i < ORDER_STEPS.length - 1 && <span className={`w-0.5 h-7 ${i < orderStep ? "bg-[#1a9e5c]" : "bg-muted"}`} />}
                          </div>
                          <div className="pb-3">
                            <p className={`text-xs font-semibold ${i <= orderStep ? "" : "text-muted-foreground"}`}>
                              {s === "PENDING_PAYMENT" ? "Paiement" : s === "PAID" ? "Paiement confirme" : s === "IN_TRANSIT" ? "Livraison en cours" : "Vehicule livre"}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ol>
                    {order.status === "PENDING_PAYMENT" && payMethod === "MOBILE_MONEY" && (
                      <div className="mt-2 rounded-xl bg-muted p-3">
                        <p className="text-xs text-muted-foreground mb-2">
                          Confirmez le paiement depuis votre application Mobile Money, puis validez ci-dessous.
                        </p>
                        <input
                          value={mmPhone}
                          onChange={(e) => setMmPhone(e.target.value)}
                          placeholder="Numero Mobile Money (+243...)"
                          inputMode="tel"
                          className="w-full h-11 rounded-xl border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                          aria-label="Numero Mobile Money"
                        />
                      </div>
                    )}
                    {order.status === "PENDING_PAYMENT" && (
                      <Button onClick={confirmPay} disabled={paying} className="mt-3 w-full h-11 font-semibold touch-target">
                        {paying ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : null} Valider le paiement
                      </Button>
                    )}
                    {order.status !== "PENDING_PAYMENT" && order.status !== "DELIVERED" && (
                      <p className="mt-3 text-xs text-muted-foreground">
                        Vous recevrez une notification a chaque etape de la livraison.
                      </p>
                    )}
                    {order.status === "DELIVERED" && (
                      <p className="mt-3 text-xs font-semibold text-[#1a9e5c] flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" aria-hidden /> Felicitations ! Votre vehicule est livre.
                      </p>
                    )}
                  </div>
                )}

                <p className="mt-5 text-center text-[10px] text-muted-foreground leading-relaxed">
                  © HenoBuild Entreprise — Tous droits reserves. Kosalisa™ est une marque deposee de HenoBuild Entreprise.
                </p>
              </div>

              {/* Bloc de contact fixe : prix + actions principales */}
              <div className="sticky bottom-0 z-20 bg-card border-t border-border p-3 safe-bottom">
                <div className="flex items-end justify-between gap-3">
                  <span className="min-w-0 block">
                    <span className="block text-[10px] text-muted-foreground">Prix</span>
                    <span className="block text-xl font-extrabold text-[#1b53db] dark:text-[#5e9bff] truncate">{formatCDF(car.price)}</span>
                  </span>
                  {car.forRent && car.rentPricePerDay && (
                    <span className="shrink-0 text-[10px] text-muted-foreground text-right">
                      Location : {formatCDF(car.rentPricePerDay)}/jour
                    </span>
                  )}
                </div>
                <div className="mt-2.5 flex gap-2">
                  <Button
                    onClick={() => contactSeller("CONTACT")}
                    className="flex-1 min-w-0 h-11 font-semibold touch-target px-2"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" aria-hidden />
                    <span className="truncate">Contacter le vendeur</span>
                  </Button>
                  <Button
                    onClick={() => contactSeller("TEST_DRIVE")}
                    variant="outline"
                    className="flex-1 min-w-0 h-11 bg-card font-semibold touch-target px-2"
                  >
                    <KeyRound className="w-4 h-4 shrink-0" aria-hidden />
                    <span className="truncate">Réserver un essai</span>
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
