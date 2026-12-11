"use client";

// Kosalisa - Composants partages (signature HenoBuild, etats vides, badges)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { Star, WifiOff, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Signature obligatoire HenoBuild Entreprise (bandeau marine, maquette Kosalisa) */
export function FooterSignature({ className = "" }: { className?: string }) {
  return (
    <footer className={`mt-auto pt-8 pb-4 px-4 text-center ${className}`} role="contentinfo">
      <div className="mx-auto max-w-md">
        <div className="rounded-2xl brand-gradient px-5 py-4 shadow-card" aria-hidden={false}>
          <p className="text-[11px] text-white/85 leading-relaxed">
            © HenoBuild Entreprise — Tous droits réservés.
            <br />
            Kosalisa™ est une marque déposée de HenoBuild Entreprise.
          </p>
          <p className="text-[10px] text-white/55 mt-1.5">Version 1.0.0 · Fierement Congolais</p>
        </div>
      </div>
    </footer>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
  onAction,
}: {
  icon: typeof WifiOff;
  title: string;
  text: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-8">
      <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
        <Icon className="w-7 h-7" aria-hidden />
      </div>
      <h3 className="mt-4 font-semibold">{title}</h3>
      <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed max-w-xs">{text}</p>
      {action && onAction && (
        <Button onClick={onAction} className="mt-5 touch-target">
          <RotateCcw className="w-4 h-4" aria-hidden /> {action}
        </Button>
      )}
    </div>
  );
}

export function RatingStars({ value, size = "sm" }: { value: number; size?: "sm" | "md" }) {
  const cls = size === "md" ? "w-4.5 h-4.5" : "w-3.5 h-3.5";
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Note : ${value.toFixed(1)} sur 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={`${cls} ${i <= Math.round(value) ? "fill-[#f5b301] text-[#f5b301]" : "fill-muted text-muted-foreground/40"}`}
          aria-hidden
        />
      ))}
      <span className="ml-1 text-xs font-medium text-muted-foreground">{value.toFixed(1)}</span>
    </span>
  );
}

const STATUS_MAP: Record<string, { label: string; cls: string }> = {
  SEARCHING: { label: "Recherche de chauffeur", cls: "bg-[#f5b301]/15 text-[#7a5800] border-[#f5b301]/30" },
  ACCEPTED: { label: "Chauffeur en route", cls: "bg-[#2d7ff0]/12 text-[#2d7ff0] border-[#2d7ff0]/30" },
  ARRIVED: { label: "Chauffeur arrive", cls: "bg-[#2d7ff0]/12 text-[#2d7ff0] border-[#2d7ff0]/30" },
  IN_PROGRESS: { label: "Course en cours", cls: "bg-[#1a9e5c]/12 text-[#1a9e5c] border-[#1a9e5c]/30" },
  COMPLETED: { label: "Terminee", cls: "bg-muted text-muted-foreground border-border" },
  CANCELLED: { label: "Annulee", cls: "bg-[#e5352b]/10 text-[#e5352b] border-[#e5352b]/25" },
  PENDING: { label: "En attente", cls: "bg-[#f5b301]/15 text-[#7a5800] border-[#f5b301]/30" },
  CONFIRMED: { label: "Confirmee", cls: "bg-[#2d7ff0]/12 text-[#2d7ff0] border-[#2d7ff0]/30" },
  ACTIVE: { label: "En cours", cls: "bg-[#1a9e5c]/12 text-[#1a9e5c] border-[#1a9e5c]/30" },
  PENDING_PAYMENT: { label: "Paiement requis", cls: "bg-[#f5b301]/15 text-[#7a5800] border-[#f5b301]/30" },
  PAID: { label: "Payee", cls: "bg-[#2d7ff0]/12 text-[#2d7ff0] border-[#2d7ff0]/30" },
  IN_TRANSIT: { label: "En livraison", cls: "bg-[#2d7ff0]/12 text-[#2d7ff0] border-[#2d7ff0]/30" },
  DELIVERED: { label: "Livree", cls: "bg-[#1a9e5c]/12 text-[#1a9e5c] border-[#1a9e5c]/30" },
  SOLD: { label: "Vendue", cls: "bg-muted text-muted-foreground border-border" },
  PAUSED: { label: "En pause", cls: "bg-[#f5b301]/15 text-[#7a5800] dark:text-[#ffd44d] border-[#f5b301]/30" },
  RENTED: { label: "Louée", cls: "bg-[#2d7ff0]/12 text-[#2d7ff0] border-[#2d7ff0]/30" },
  EXPIRED: { label: "Expirée", cls: "bg-muted text-muted-foreground border-border" },
  AVAILABLE: { label: "Disponible", cls: "bg-[#1a9e5c]/12 text-[#1a9e5c] border-[#1a9e5c]/30" },
  HIDDEN: { label: "Masquee", cls: "bg-muted text-muted-foreground border-border" },
  PENDING_KYC: { label: "En verification", cls: "bg-[#f5b301]/15 text-[#7a5800] border-[#f5b301]/30" },
  APPROVED: { label: "Approuvee", cls: "bg-[#1a9e5c]/12 text-[#1a9e5c] border-[#1a9e5c]/30" },
  REJECTED: { label: "Rejetee", cls: "bg-[#e5352b]/10 text-[#e5352b] border-[#e5352b]/25" },
};

export function StatusBadge({ status, className = "" }: { status: string; className?: string }) {
  const s = STATUS_MAP[status] || { label: status, cls: "bg-muted text-muted-foreground border-border" };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${s.cls} ${className}`}>
      {s.label}
    </span>
  );
}

const MODERATION_MAP: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "En validation", cls: "bg-[#f5b301]/15 text-[#7a5800] border-[#f5b301]/30 dark:text-[#ffd44d]" },
  APPROVED: { label: "Publiee", cls: "bg-[#1a9e5c]/12 text-[#1a9e5c] border-[#1a9e5c]/30" },
  REJECTED: { label: "Refusee", cls: "bg-[#e5352b]/10 text-[#e5352b] border-[#e5352b]/25" },
};

/** Etat de moderation d'une annonce (visible par le vendeur et l'admin). */
export function ModerationBadge({ status, className = "" }: { status: string; className?: string }) {
  const m = MODERATION_MAP[status] || { label: status, cls: "bg-muted text-muted-foreground border-border" };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${m.cls} ${className}`}>
      {m.label}
    </span>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <div className="flex items-center justify-between mb-3 mt-6">
      <h2 className="font-bold text-[15px] tracking-tight">{title}</h2>
      {action && (
        <button onClick={onAction} className="text-xs font-medium text-[#2d7ff0] hover:underline" aria-label={action}>
          {action}
        </button>
      )}
    </div>
  );
}
