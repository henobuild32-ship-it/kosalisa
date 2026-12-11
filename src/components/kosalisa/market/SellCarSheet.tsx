"use client";

// Kosalisa - Assistant de vente : publier une annonce vehicule en 4 etapes
// (c) HenoBuild Entreprise - Tous droits reserves.
// L'annonce est soumise a la validation de l'equipe Kosalisa avant publication.
import { useMemo, useRef, useState } from "react";
import {
  Bell,
  Camera,
  Car,
  ChevronLeft,
  Check,
  Gauge,
  ImagePlus,
  Loader2,
  LockKeyhole,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { useApp } from "@/stores/app-store";
import { api, ApiError, formatCDF } from "@/lib/client/api";
import { compressImageFile, uploadImage } from "@/lib/client/image";
import { askPushPrimer } from "@/lib/client/notifications";
import { KIN_COMMUNES, KIN_QUARTIERS } from "@/lib/kinshasa";
import { FooterSignature } from "@/components/kosalisa/shared";

const BRANDS = [
  "Toyota", "Nissan", "Hyundai", "Ford", "Mercedes-Benz", "Kia", "Suzuki",
  "Mitsubishi", "Land Rover", "Volkswagen", "Honda", "Mazda", "Autre",
];
const FUELS = [
  { key: "ESSENCE", label: "Essence" },
  { key: "DIESEL", label: "Diesel" },
  { key: "HYBRIDE", label: "Hybride" },
  { key: "ELECTRIQUE", label: "Electrique" },
];
const TRANSMISSIONS = [
  { key: "MANUELLE", label: "Manuelle" },
  { key: "AUTOMATIQUE", label: "Automatique" },
];
const YEARS = Array.from({ length: 37 }, (_, i) => 2026 - i);

const STEPS = ["Photos", "Vehicule", "Prix & lieu", "Description"];

interface PhotoItem {
  url: string;
  uploading: boolean;
}

export default function SellCarSheet() {
  const open = useApp((s) => s.sellOpen);
  const setOpen = useApp((s) => s.setSellOpen);
  const user = useApp((s) => s.user);

  const [step, setStep] = useState(0);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Vehicule
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("2020");
  const [mileage, setMileage] = useState("");
  const [fuel, setFuel] = useState("ESSENCE");
  const [transmission, setTransmission] = useState("MANUELLE");
  const [condition, setCondition] = useState<"USED" | "NEW">("USED");

  // Objectif & prix
  const [goal, setGoal] = useState<"SALE" | "RENT" | "BOTH">("SALE");
  const [price, setPrice] = useState("");
  const [rentPrice, setRentPrice] = useState("");

  // Localisation
  const [commune, setCommune] = useState("");
  const [quartier, setQuartier] = useState("");

  // Description & documents
  const [description, setDescription] = useState("");
  const [docs, setDocs] = useState({ carteGrise: false, controleTechnique: false, historique: false });

  const fileRef = useRef<HTMLInputElement>(null);
  const uploadingCount = photos.filter((p) => p.uploading).length;

  const quartiers = useMemo(
    () => (commune ? KIN_QUARTIERS.filter((q) => q.commune === commune) : []),
    [commune]
  );

  const reset = () => {
    setStep(0);
    setPhotos([]);
    setBrand("");
    setModel("");
    setYear("2020");
    setMileage("");
    setFuel("ESSENCE");
    setTransmission("MANUELLE");
    setCondition("USED");
    setGoal("SALE");
    setPrice("");
    setRentPrice("");
    setCommune("");
    setQuartier("");
    setDescription("");
    setDocs({ carteGrise: false, controleTechnique: false, historique: false });
  };

  const close = (fully: boolean) => {
    setOpen(false);
    if (fully) reset();
  };

  /* ---------------- Photos ---------------- */
  const addPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (!user) {
      // Garde immediate : pas de session = pas de depot possible.
      useApp.getState().setPendingIntent("sell-car");
      useApp.getState().openAuth("register");
      toast.info("Créez votre compte pour déposer vos photos.");
      return;
    }
    const room = 6 - photos.length;
    if (room <= 0) {
      toast.error("Maximum 6 photos par annonce.");
      return;
    }
    const list = Array.from(files).slice(0, room);
    for (const f of list) {
      if (!f.type.startsWith("image/")) continue;
      setPhotos((prev) => [...prev, { url: "", uploading: true }]);
      try {
        const dataUrl = await compressImageFile(f);
        const url = await uploadImage(dataUrl);
        setPhotos((prev) => {
          const next = [...prev];
          const idx = next.findIndex((p) => p.uploading && p.url === "");
          if (idx >= 0) next[idx] = { url, uploading: false };
          return next;
        });
      } catch (e) {
        setPhotos((prev) => prev.filter((p) => !(p.uploading && p.url === "")));
        if (e instanceof ApiError && e.status === 401) {
          // Session expiree en cours de route : on invalide la session locale,
          // l'ecran "compte requis" prend le relais et l'intention est conservee.
          const s = useApp.getState();
          s.setUser(null);
          s.setPendingIntent("sell-car");
          toast.error("Session expirée. Connectez-vous pour déposer vos photos.");
        } else {
          toast.error(e instanceof ApiError ? e.message : "Depot de la photo impossible.");
        }
      }
    }
  };

  const removePhoto = (idx: number) => setPhotos((prev) => prev.filter((_, i) => i !== idx));

  /* ---------------- Garde compte (reprise automatique apres auth) ---------------- */
  const openRegister = () => {
    useApp.getState().setPendingIntent("sell-car");
    useApp.getState().openAuth("register");
  };
  const openLogin = () => {
    useApp.getState().setPendingIntent("sell-car");
    useApp.getState().openAuth("login");
  };

  /* ---------------- Validation par etape ---------------- */
  const stepErrors = useMemo(() => {
    if (step === 0) {
      if (uploadingCount > 0) return "Patientez pendant le depot des photos.";
      if (photos.filter((p) => !p.uploading).length === 0) return "Ajoutez au moins une photo du vehicule.";
      return "";
    }
    if (step === 1) {
      if (!brand) return "Choisissez la marque.";
      if (model.trim().length < 2) return "Indiquez le modele precise.";
      const y = Number(year);
      if (!Number.isInteger(y) || y < 1990 || y > 2026) return "Annee invalide.";
      const km = Number(mileage);
      if (!Number.isFinite(km) || km < 0) return "Kilometrage invalide.";
      return "";
    }
    if (step === 2) {
      if (goal === "SALE" && Number(price) <= 0) return "Indiquez le prix de vente.";
      if (goal === "RENT" && Number(rentPrice) <= 0) return "Indiquez le prix de location par jour.";
      if (goal === "BOTH" && (Number(price) <= 0 || Number(rentPrice) <= 0))
        return "Indiquez le prix de vente et le prix de location.";
      if (!commune) return "Choisissez la commune.";
      return "";
    }
    return "";
  }, [step, photos, uploadingCount, brand, model, year, mileage, goal, price, rentPrice, commune]);

  const canContinue = stepErrors === "";

  const next = () => {
    if (!canContinue) {
      toast.error(stepErrors);
      return;
    }
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  /* ---------------- Soumission ---------------- */
  const submit = async () => {
    if (!user) {
      useApp.getState().setPendingIntent("sell-car");
      useApp.getState().openAuth("register");
      toast.info("Créez votre compte pour publier une annonce.");
      return;
    }
    if (stepErrors && step < STEPS.length - 1) {
      setStep(STEPS.length - 1);
      return;
    }
    const readyPhotos = photos.filter((p) => !p.uploading && p.url).map((p) => p.url);
    if (readyPhotos.length === 0) {
      toast.error("Ajoutez au moins une photo du vehicule.");
      setStep(0);
      return;
    }
    setSubmitting(true);
    try {
      await api("/api/cars", {
        method: "POST",
        body: {
          title: `${brand} ${model}`.trim(),
          brand,
          model: model.trim(),
          year: Number(year),
          mileage: Math.max(0, Math.round(Number(mileage) || 0)),
          fuel,
          transmission,
          condition,
          price: goal !== "RENT" ? Number(price) || null : null,
          rentPricePerDay: goal !== "SALE" ? Number(rentPrice) || null : null,
          forSale: goal !== "RENT",
          forRent: goal !== "SALE",
          description: description.trim(),
          city: "Kinshasa",
          commune: quartier || commune,
          imageUrl: readyPhotos[0],
          docs,
        },
      });
      toast.success("Annonce envoyee ! L'equipe Kosalisa la valide avant publication. Vous serez notifie.");
      // Premier moment a valeur du vendeur : pre-permission push contextuelle.
      askPushPrimer("car_published");
      close(true);
    } catch (e) {
      if (e instanceof ApiError && e.data?.queued) {
        toast.info(e.message);
        close(true);
        return;
      }
      toast.error(e instanceof ApiError ? e.message : "Envoi impossible. Reessayez.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer open={open} onOpenChange={(v) => (v ? setOpen(true) : close(true))}>
      <DrawerContent className="max-h-[92dvh]">
        <div className="mx-auto w-full max-w-md px-5 pb-6 safe-bottom overflow-y-auto styled-scroll">
          <DrawerHeader className="px-0 pb-2">
            <div className="flex items-center justify-between">
              <DrawerTitle className="text-lg font-bold">Vendre mon vehicule</DrawerTitle>
              <button
                onClick={() => close(true)}
                className="w-9 h-9 rounded-full border border-border flex items-center justify-center text-muted-foreground hover:bg-accent shrink-0"
                aria-label="Fermer l'assistant de vente"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>
            <DrawerDescription className="text-xs">
              {user
                ? "Votre annonce sera verifiee par l'equipe Kosalisa avant d'etre visible dans le catalogue."
                : "Un compte gratuit est requis pour deposer vos photos, discuter avec les acheteurs et suivre votre annonce."}
            </DrawerDescription>
          </DrawerHeader>

          {!user ? (
            <AccountGate onStart={openRegister} onLogin={openLogin} />
          ) : (
          <>
          {/* Etapes */}
          <ol className="flex items-center gap-1.5 my-1" aria-label="Progression">
            {STEPS.map((label, i) => (
              <li key={label} className="flex-1 min-w-0">
                <span
                  className={`block h-1.5 rounded-full transition-colors ${i <= step ? "bg-[#f5b301]" : "bg-muted"}`}
                  aria-hidden
                />
                <span className={`mt-1 block text-[9px] font-semibold truncate ${i <= step ? "text-foreground" : "text-muted-foreground"}`}>
                  {label}
                </span>
              </li>
            ))}
          </ol>

          {/* Etape 1 : photos */}
          {step === 0 && (
            <section aria-label="Photos du vehicule">
              <div className="grid grid-cols-3 gap-2 mt-3">
                {photos.map((p, i) => (
                  <div key={`${p.url}-${i}`} className="relative aspect-square rounded-xl overflow-hidden border border-border bg-muted">
                    {p.uploading ? (
                      <span className="w-full h-full flex items-center justify-center">
                        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" aria-label="Depot en cours" />
                      </span>
                    ) : (
                      <img src={p.url} alt={`Photo ${i + 1} du vehicule`} className="w-full h-full object-cover" />
                    )}
                    {i === 0 && !p.uploading && (
                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-full bg-[#f5b301] text-[#0a1330] text-[8.5px] font-bold">
                        Principale
                      </span>
                    )}
                    {!p.uploading && (
                      <button
                        onClick={() => removePhoto(i)}
                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/55 text-white flex items-center justify-center"
                        aria-label={`Retirer la photo ${i + 1}`}
                      >
                        <Trash2 className="w-3 h-3" aria-hidden />
                      </button>
                    )}
                  </div>
                ))}
                {photos.length < 6 && (
                  <button
                    onClick={() => fileRef.current?.click()}
                    className="aspect-square rounded-xl border-2 border-dashed border-border flex flex-col items-center justify-center gap-1 text-muted-foreground hover:border-[#2d7ff0] hover:text-[#2d7ff0] transition-colors"
                    aria-label="Ajouter des photos"
                  >
                    <ImagePlus className="w-5 h-5" aria-hidden />
                    <span className="text-[9px] font-medium">Ajouter</span>
                  </button>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => {
                  addPhotos(e.target.files);
                  e.target.value = "";
                }}
                aria-hidden
              />
              <p className="mt-3 text-[11px] text-muted-foreground leading-relaxed">
                Jusqu&apos;a 6 photos nettes, en lumiere du jour. La premiere sera la photo principale de
                l&apos;annonce. Les photos sont reduites automatiquement avant l&apos;envoi.
              </p>
            </section>
          )}

          {/* Etape 2 : vehicule */}
          {step === 1 && (
            <section className="mt-3 space-y-3.5" aria-label="Informations du vehicule">
              <Field label="Marque">
                <select
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="ksl-input"
                  aria-label="Marque du vehicule"
                >
                  <option value="">Choisir la marque</option>
                  {BRANDS.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Modele">
                  <input
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="ex: Corolla, Prado..."
                    className="ksl-input"
                    aria-label="Modele du vehicule"
                  />
                </Field>
                <Field label="Annee">
                  <select value={year} onChange={(e) => setYear(e.target.value)} className="ksl-input" aria-label="Annee de mise en circulation">
                    {YEARS.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Kilometrage">
                <div className="relative">
                  <Gauge className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden />
                  <input
                    value={mileage}
                    onChange={(e) => setMileage(e.target.value.replace(/\D/g, ""))}
                    inputMode="numeric"
                    placeholder="ex: 65000"
                    className="ksl-input pl-9"
                    aria-label="Kilometrage du vehicule"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">km</span>
                </div>
              </Field>
              <Field label="Carburant">
                <div className="grid grid-cols-4 gap-1.5">
                  {FUELS.map((f) => (
                    <Choice key={f.key} active={fuel === f.key} onClick={() => setFuel(f.key)} label={f.label} />
                  ))}
                </div>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Transmission">
                  <div className="grid grid-cols-2 gap-1.5">
                    {TRANSMISSIONS.map((t) => (
                      <Choice key={t.key} active={transmission === t.key} onClick={() => setTransmission(t.key)} label={t.label} compact />
                    ))}
                  </div>
                </Field>
                <Field label="Etat">
                  <div className="grid grid-cols-2 gap-1.5">
                    <Choice active={condition === "USED"} onClick={() => setCondition("USED")} label="Occasion" compact />
                    <Choice active={condition === "NEW"} onClick={() => setCondition("NEW")} label="Neuf" compact />
                  </div>
                </Field>
              </div>
            </section>
          )}

          {/* Etape 3 : prix & localisation */}
          {step === 2 && (
            <section className="mt-3 space-y-3.5" aria-label="Prix et localisation">
              <Field label="Objectif de l'annonce">
                <div className="grid grid-cols-3 gap-1.5">
                  <Choice active={goal === "SALE"} onClick={() => setGoal("SALE")} label="Vente" />
                  <Choice active={goal === "RENT"} onClick={() => setGoal("RENT")} label="Location" />
                  <Choice active={goal === "BOTH"} onClick={() => setGoal("BOTH")} label="Les deux" />
                </div>
              </Field>
              {goal !== "RENT" && (
                <Field label="Prix de vente (FC)">
                  <input
                    value={price}
                    onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))}
                    inputMode="numeric"
                    placeholder="ex: 18500000"
                    className="ksl-input"
                    aria-label="Prix de vente en francs congolais"
                  />
                  {Number(price) > 0 && (
                    <p className="mt-1 text-[11px] font-semibold text-[#2d7ff0]">{formatCDF(Number(price))}</p>
                  )}
                </Field>
              )}
              {goal !== "SALE" && (
                <Field label="Location par jour (FC)">
                  <input
                    value={rentPrice}
                    onChange={(e) => setRentPrice(e.target.value.replace(/\D/g, ""))}
                    inputMode="numeric"
                    placeholder="ex: 120000"
                    className="ksl-input"
                    aria-label="Prix de location par jour en francs congolais"
                  />
                </Field>
              )}
              <Field label="Commune">
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden />
                  <select
                    value={commune}
                    onChange={(e) => {
                      setCommune(e.target.value);
                      setQuartier("");
                    }}
                    className="ksl-input pl-9 appearance-none"
                    aria-label="Commune du vehicule"
                  >
                    <option value="">Choisir la commune</option>
                    {KIN_COMMUNES.map((c) => (
                      <option key={c.label} value={c.label}>{c.label}</option>
                    ))}
                  </select>
                </div>
              </Field>
              <Field label="Quartier / avenue (facultatif)">
                <select
                  value={quartier}
                  onChange={(e) => setQuartier(e.target.value)}
                  disabled={!commune || quartiers.length === 0}
                  className="ksl-input disabled:opacity-50"
                  aria-label="Quartier ou avenue du vehicule"
                >
                  <option value="">{commune ? "Preciser le quartier" : "Choisir d'abord une commune"}</option>
                  {quartiers.map((q) => (
                    <option key={q.label} value={q.label}>{q.label}</option>
                  ))}
                </select>
              </Field>
            </section>
          )}

          {/* Etape 4 : description & documents */}
          {step === 3 && (
            <section className="mt-3 space-y-3.5" aria-label="Description et documents">
              <Field label="Description">
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value.slice(0, 1200))}
                  rows={5}
                  placeholder="Etat general, entretien, options, raison de la vente..."
                  className="ksl-input resize-none"
                  aria-label="Description du vehicule"
                />
                <p className="mt-1 text-[10px] text-muted-foreground text-right">{description.length}/1200</p>
              </Field>
              <div>
                <p className="text-xs font-semibold mb-2 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#1a9e5c]" aria-hidden /> Documents disponibles
                </p>
                <div className="space-y-1.5">
                  {[
                    ["carteGrise", "Carte grise"],
                    ["controleTechnique", "Controle technique a jour"],
                    ["historique", "Carnet d'entretien / historique"],
                  ].map(([key, label]) => (
                    <label
                      key={key}
                      className="flex items-center gap-3 h-11 px-3.5 rounded-xl border border-border bg-card cursor-pointer hover:bg-accent/50"
                    >
                      <input
                        type="checkbox"
                        checked={docs[key as keyof typeof docs]}
                        onChange={(e) => setDocs((d) => ({ ...d, [key]: e.target.checked }))}
                        className="accent-[#1a9e5c] w-4 h-4"
                        aria-label={label}
                      />
                      <span className="text-sm flex-1 min-w-0 truncate">{label}</span>
                      {docs[key as keyof typeof docs] && <Check className="w-4 h-4 text-[#1a9e5c] shrink-0" aria-hidden />}
                    </label>
                  ))}
                </div>
              </div>

              {/* Recapitulatif */}
              <div className="rounded-xl border border-border bg-muted/50 p-3.5">
                <p className="text-xs font-bold mb-2 flex items-center gap-1.5">
                  <Car className="w-3.5 h-3.5 text-[#2d7ff0]" aria-hidden /> Resume de l&apos;annonce
                </p>
                <dl className="text-[11.5px] space-y-1 text-muted-foreground">
                  <div className="flex justify-between gap-3"><dt className="shrink-0">Vehicule</dt><dd className="font-semibold text-foreground truncate">{brand} {model} · {year}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="shrink-0">Kilometrage</dt><dd className="font-semibold text-foreground">{mileage ? `${Number(mileage).toLocaleString("fr-FR")} km` : "—"}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="shrink-0">Objectif</dt><dd className="font-semibold text-foreground">{goal === "SALE" ? "Vente" : goal === "RENT" ? "Location" : "Vente et location"}</dd></div>
                  {goal !== "RENT" && <div className="flex justify-between gap-3"><dt className="shrink-0">Prix</dt><dd className="font-semibold text-foreground">{formatCDF(Number(price) || null)}</dd></div>}
                  {goal !== "SALE" && <div className="flex justify-between gap-3"><dt className="shrink-0">Location</dt><dd className="font-semibold text-foreground">{formatCDF(Number(rentPrice) || null)} / jour</dd></div>}
                  <div className="flex justify-between gap-3"><dt className="shrink-0">Localisation</dt><dd className="font-semibold text-foreground truncate">{commune}{quartier ? ` · ${quartier}` : ""}</dd></div>
                </dl>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed flex gap-1.5">
                <Tag className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden />
                Apres envoi, votre annonce entre en file de validation. L&apos;equipe Kosalisa verifie les
                informations et vous notifie de la decision. Les annonces refusees peuvent etre corrigees et
                soumises a nouveau.
              </p>
            </section>
          )}

          {/* Navigation */}
          <div className="mt-5 flex gap-2">
            {step > 0 && (
              <Button
                variant="outline"
                onClick={() => setStep((s) => s - 1)}
                disabled={submitting}
                className="h-12 px-4 rounded-xl shrink-0 touch-target"
                aria-label="Etape precedente"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden />
                <span className="hidden sm:inline">Retour</span>
              </Button>
            )}
            {step < STEPS.length - 1 ? (
              <Button
                onClick={next}
                className="flex-1 min-w-0 h-12 rounded-xl bg-[#2d7ff0] hover:bg-[#1d6be0] text-white font-bold touch-target"
              >
                Continuer
              </Button>
            ) : (
              <Button
                onClick={submit}
                disabled={submitting}
                className="flex-1 min-w-0 h-12 rounded-xl bg-[#f5b301] hover:bg-[#ffbe1d] text-[#0a1330] font-bold touch-target"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Envoi...
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4" aria-hidden />
                    <span className="truncate">Soumettre a la validation</span>
                  </>
                )}
              </Button>
            )}
          </div>

          <FooterSignature className="px-0" />
          </>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

/* ---------------- Sous-composants ---------------- */

const SELL_BENEFITS = [
  { Icon: ShieldCheck, color: "text-[#1a9e5c]", bg: "bg-[#1a9e5c]/10", text: "Annonce verifiee et badge de confiance apres controle" },
  { Icon: MessageSquare, color: "text-[#2d7ff0]", bg: "bg-[#2d7ff0]/10", text: "Discutez avec les acheteurs via la messagerie securisee" },
  { Icon: Bell, color: "text-[#f5b301]", bg: "bg-[#f5b301]/12", text: "Notifie a chaque etape : message, offre, validation" },
];

/** Ecran compte requis : affiche au lieu du formulaire tant que l'utilisateur n'est pas connecte. */
function AccountGate({ onStart, onLogin }: { onStart: () => void; onLogin: () => void }) {
  return (
    <section className="py-5 text-center" aria-label="Compte requis pour vendre">
      <span className="mx-auto w-16 h-16 rounded-2xl bg-[#f5b301]/15 flex items-center justify-center" aria-hidden>
        <LockKeyhole className="w-8 h-8 text-[#f5b301]" />
      </span>
      <h2 className="mt-3.5 text-base font-bold">Créez votre compte pour vendre</h2>
      <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed max-w-xs mx-auto">
        Gratuit et en moins de 2 minutes — votre progression dans l&apos;assistant est conservée.
      </p>
      <ul className="mt-5 space-y-2 text-left">
        {SELL_BENEFITS.map(({ Icon, color, bg, text }) => (
          <li
            key={text}
            className="flex items-center gap-3 min-w-0 h-14 px-3.5 rounded-xl border border-border bg-card"
          >
            <span className={`w-9 h-9 rounded-lg ${bg} flex items-center justify-center shrink-0`} aria-hidden>
              <Icon className={`w-4.5 h-4.5 ${color}`} />
            </span>
            <span className="text-xs font-medium leading-snug min-w-0">{text}</span>
          </li>
        ))}
      </ul>
      <Button
        onClick={onStart}
        className="mt-6 w-full h-12 rounded-xl bg-[#f5b301] hover:bg-[#ffbe1d] text-[#0a1330] font-bold touch-target"
      >
        Créer mon compte gratuitement
      </Button>
      <Button
        onClick={onLogin}
        variant="outline"
        className="mt-2 w-full h-12 rounded-xl font-semibold touch-target"
      >
        J&apos;ai déjà un compte
      </Button>
      <p className="mt-3.5 text-[10.5px] text-muted-foreground leading-relaxed">
        Vos données restent confidentielles. Les acheteurs ne voient que la commune de votre véhicule,
        jamais votre numéro avant que vous ne répondiez.
      </p>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold mb-1.5 block">{label}</span>
      {children}
    </label>
  );
}

function Choice({
  active,
  onClick,
  label,
  compact = false,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-w-0 truncate rounded-xl border text-xs font-medium transition-colors ${
        compact ? "h-10 px-2" : "h-10 px-2.5"
      } ${active ? "border-[#2d7ff0] bg-[#2d7ff0]/10 text-[#2d7ff0]" : "border-border text-muted-foreground hover:bg-accent/50"}`}
    >
      {label}
    </button>
  );
}
