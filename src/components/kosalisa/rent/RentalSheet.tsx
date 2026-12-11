"use client";

// Kosalisa - Fiche de reservation de location : calendrier de plage, caution, contrat signe
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useMemo, useState } from "react";
import type { DateRange } from "react-day-picker";
import { addDays, differenceInCalendarDays, isBefore, startOfDay } from "date-fns";
import { CalendarRange, Loader2, PenLine, ShieldCheck, FileText, BadgeCheck, Download } from "lucide-react";
import { toast } from "sonner";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useApp } from "@/stores/app-store";
import { api, ApiError, formatCDF } from "@/lib/client/api";
import { generateRentalContractPdf, contractReference } from "@/lib/contract-pdf";
import type { CarDTO, RentalDTO } from "@/types";

export default function RentalSheet({
  car,
  open,
  onClose,
  onBooked,
}: {
  car: CarDTO;
  open: boolean;
  onClose: () => void;
  onBooked: () => void;
}) {
  const user = useApp((s) => s.user);
  const [range, setRange] = useState<DateRange | undefined>(undefined);
  const [signature, setSignature] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [contractOpen, setContractOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState<RentalDTO | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  const today = startOfDay(new Date());
  const days = range?.from && range?.to ? differenceInCalendarDays(range.to, range.from) : range?.from ? 1 : 0;
  const daily = car.rentPricePerDay ?? 0;
  const total = days * daily;
  const deposit = Math.round(total * 0.2);

  const disabledBefore = useMemo(() => isBefore(today, today) ? today : undefined, [today]);

  const book = async () => {
    if (!range?.from || !range?.to) return toast.error("Choisissez une periode sur le calendrier.");
    if (signature.trim().length < 3) return toast.error("Saisissez votre nom pour signer le contrat.");
    if (!acceptTerms) return toast.error("Vous devez accepter les conditions de location.");
    setLoading(true);
    try {
      const d = await api<{ rental: RentalDTO }>("/api/rentals", {
        method: "POST",
        body: {
          carId: car.id,
          startDate: range.from.toISOString(),
          endDate: range.to.toISOString(),
          signatureName: signature.trim(),
          acceptTerms: true,
        },
      });
      setDone(d.rental);
      toast.success("Demande de location envoyee au loueur.");
      onBooked();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Reservation impossible.");
    } finally {
      setLoading(false);
    }
  };

  /** Ferme la confirmation, la fiche et reinitialise le formulaire */
  const closeConfirmation = () => {
    setDone(null);
    setRange(undefined);
    setSignature("");
    setAcceptTerms(false);
    onClose();
  };

  const downloadContract = async (rental: RentalDTO) => {
    const signer = rental.signatureName || signature.trim() || user?.name || "Locataire";
    setPdfBusy(true);
    try {
      await generateRentalContractPdf({
        reference: contractReference(rental.id, rental.createdAt || new Date().toISOString()),
        vehicle: {
          title: car.title,
          year: car.year,
          transmission: car.transmission,
          fuel: car.fuel,
          commune: car.commune || car.city,
        },
        ownerName: car.sellerName || null,
        clientName: user?.name || signer,
        clientCity: user?.city || car.city,
        period: { start: rental.startDate, end: rental.endDate, days: rental.days },
        pricing: { daily: rental.dailyPrice, total: rental.totalAmount, deposit: rental.deposit },
        signatureName: signer,
        signatureImage: null,
        generatedAt: new Date(),
      });
      toast.success("Contrat PDF telecharge.");
    } catch {
      toast.error("Generation du PDF impossible. Reessayez.");
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <>
      <Drawer open={open} onOpenChange={(v) => !v && onClose()}>
        <DrawerContent>
          <div className="mx-auto w-full max-w-md overflow-y-auto styled-scroll px-5 pb-8 safe-bottom max-h-[92dvh]">
            <DrawerHeader className="px-0 pt-2">
              <DrawerTitle className="text-lg font-bold">{car.title}</DrawerTitle>
              <DrawerDescription>
                {formatCDF(daily)}/jour · {car.commune || car.city} · {car.year}
              </DrawerDescription>
            </DrawerHeader>

            {/* Calendrier de plage */}
            <div className="rounded-2xl border border-border bg-card p-2 flex justify-center">
              <Calendar
                mode="range"
                selected={range}
                onSelect={setRange}
                numberOfMonths={1}
                disabled={[{ before: disabledBefore ?? today }, { after: addDays(today, 60) }]}
                className="w-full"
                aria-label="Calendrier de reservation"
              />
            </div>

            {/* Resume prix */}
            <dl className="mt-4 rounded-xl bg-muted/60 border border-border p-3.5 space-y-1.5 text-sm" aria-label="Resume du prix">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Duree</dt>
                <dd className="font-semibold">{days} jour{days > 1 ? "s" : ""}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Prix journalier</dt>
                <dd className="font-semibold">{formatCDF(daily)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Total location</dt>
                <dd className="font-semibold">{formatCDF(total)}</dd>
              </div>
              <div className="flex justify-between border-t border-border pt-1.5">
                <dt className="text-muted-foreground flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#f5b301]" aria-hidden /> Caution (20%)
                </dt>
                <dd className="font-bold">{formatCDF(deposit)}</dd>
              </div>
            </dl>

            {/* Signature electronique */}
            <div className="mt-4 rounded-2xl border border-border p-4">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <PenLine className="w-4 h-4 text-[#2d7ff0]" aria-hidden /> Signature electronique du contrat
              </p>
              <div className="mt-2.5 rounded-xl border-2 border-dashed border-muted-foreground/30 bg-background px-4 py-6 text-center">
                {signature ? (
                  <p
                    className="text-3xl text-[#182136] dark:text-[#dfe6ff] leading-none"
                    style={{ fontFamily: "var(--font-script), 'Segoe Script', cursive" }}
                    aria-label={`Signature manuscrite : ${signature}`}
                  >
                    {signature}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">Saisissez votre nom legal ci-dessous pour signer</p>
                )}
              </div>
              <input
                value={signature}
                onChange={(e) => setSignature(e.target.value)}
                placeholder="Nom et prenom"
                className="mt-2.5 w-full h-11 rounded-xl border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                aria-label="Nom pour la signature du contrat"
              />
              <label className="mt-3 flex items-start gap-2.5 text-xs text-muted-foreground cursor-pointer">
                <Checkbox checked={acceptTerms} onCheckedChange={(v) => setAcceptTerms(v === true)} className="mt-0.5" />
                <span>
                  J&apos;accepte les conditions de location et la politique d&apos;annulation (gratuite jusqu&apos;a 24 h avant le depart).{" "}
                  <button type="button" onClick={() => setContractOpen(true)} className="text-[#2d7ff0] underline underline-offset-2">
                    Lire le contrat
                  </button>
                </span>
              </label>
            </div>

            <Button onClick={book} disabled={loading || days < 1} className="mt-4 w-full h-12 rounded-xl bg-[#f5b301] hover:bg-[#ffbe1d] text-[#0a1330] font-bold touch-target">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <CalendarRange className="w-4 h-4" aria-hidden />}
              {days > 0 ? `Reserver ${days} j — ${formatCDF(total)}` : "Reserver"}
            </Button>
            <p className="mt-2 text-center text-[10px] text-muted-foreground">
              Caution et solde regles a la remise des cles. © HenoBuild Entreprise — Tous droits reserves.
            </p>
          </div>
        </DrawerContent>
      </Drawer>

      {/* Contrat */}
      <Dialog open={contractOpen} onOpenChange={setContractOpen}>
        <DialogContent className="max-w-md rounded-2xl max-h-[80dvh] overflow-y-auto styled-scroll">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#2d7ff0]" aria-hidden /> Contrat de location — Kosalisa
            </DialogTitle>
            <DialogDescription>Conditions principales (extrait)</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs leading-relaxed text-muted-foreground">
            <p>
              <strong className="text-foreground">Article 1 — Objet.</strong> Le loueur met a disposition du locataire le vehicule {car.title} en etat de circuler, avec ses documents obligatoires.
            </p>
            <p>
              <strong className="text-foreground">Article 2 — Duree.</strong> La duree de location correspond a la periode selectionnee. Toute prolongation doit etre validee dans l&apos;application.
            </p>
            <p>
              <strong className="text-foreground">Article 3 — Caution.</strong> Une caution de {formatCDF(deposit)} est bloquee a la remise des cles et restituee sous 72 h apres verification de l&apos;etat du vehicule.
            </p>
            <p>
              <strong className="text-foreground">Article 4 — Annulation.</strong> Annulation gratuite jusqu&apos;a 24 heures avant le depart. Au-dela, le premier jour de location est du.
            </p>
            <p>
              <strong className="text-foreground">Article 5 — Responsabilite.</strong> Le locataire s&apos;engage a respecter le code de la route congolais. Les amendes pendant la periode restent a sa charge.
            </p>
            <p>
              <strong className="text-foreground">Article 6 — Donnees.</strong> Le suivi GPS est desactive par defaut ; toute activation requiert votre consentement explicite, revoquable a tout moment. (RGPD — HenoBuild Entreprise)
            </p>
            <p className="border-t border-border pt-3 text-[10px]">
              © HenoBuild Entreprise — Tous droits reserves. Kosalisa™ est une marque deposee de HenoBuild Entreprise.
            </p>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirmation */}
      <Dialog open={!!done} onOpenChange={(v) => !v && closeConfirmation()}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#1a9e5c]">
              <BadgeCheck className="w-5 h-5" aria-hidden /> Reservation enregistree
            </DialogTitle>
            <DialogDescription>
              Le loueur doit confirmer votre demande. Vous recevrez une notification des validation.
            </DialogDescription>
          </DialogHeader>
          {done && (
            <div className="space-y-3">
              <div className="rounded-xl bg-muted p-3.5 text-sm space-y-1">
                <p className="flex justify-between"><span className="text-muted-foreground">Periode</span><span className="font-semibold">{new Date(done.startDate).toLocaleDateString("fr-FR")} → {new Date(done.endDate).toLocaleDateString("fr-FR")}</span></p>
                <p className="flex justify-between"><span className="text-muted-foreground">Total</span><span className="font-semibold">{formatCDF(done.totalAmount)}</span></p>
                <p className="flex justify-between"><span className="text-muted-foreground">Caution</span><span className="font-semibold">{formatCDF(done.deposit)}</span></p>
                <p className="flex justify-between"><span className="text-muted-foreground">Contrat</span><span className="font-semibold">Signe par {done.signatureName}</span></p>
                <p className="flex justify-between border-t border-border pt-1.5"><span className="text-muted-foreground">Reference</span><span className="font-mono text-xs font-semibold">{contractReference(done.id, done.createdAt)}</span></p>
              </div>
              <Button
                onClick={() => downloadContract(done)}
                disabled={pdfBusy}
                className="w-full h-12 rounded-xl bg-[#f5b301] hover:bg-[#ffbe1d] text-[#0a1330] font-bold touch-target"
              >
                {pdfBusy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Download className="w-4 h-4" aria-hidden />}
                Telecharger le contrat PDF (logo + signature)
              </Button>
            </div>
          )}
          <Button onClick={closeConfirmation} className="w-full h-11 touch-target">Compris</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
