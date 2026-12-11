"use client";

// Kosalisa - Bandeau d'etat reseau et de synchronisation (non bloquant)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { WifiOff, RefreshCw } from "lucide-react";
import { useApp } from "@/stores/app-store";

/**
 * Bandeau compact affiche juste sous l'en-tete :
 * - Hors ligne : les actions critique continuent d'etre enregistrees localement
 *   puis synchronisees automatiquement au retour du reseau.
 * - En ligne avec actions en attente : synchronisation en cours.
 */
export default function OfflineBanner() {
  const online = useApp((s) => s.online);
  const queued = useApp((s) => s.queued);

  if (online && queued === 0) return null;

  const offline = !online;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`w-full flex items-center justify-center gap-1.5 px-4 py-1.5 text-[11px] font-medium border-b ${
        offline
          ? "bg-[#f5b301]/12 text-[#7a5800] dark:text-[#ffd44d] border-[#f5b301]/25"
          : "bg-[#f5b301]/8 text-[#7a5800] dark:text-[#ffd44d] border-[#f5b301]/20"
      }`}
    >
      {offline ? (
        <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden />
      ) : (
        <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden />
      )}
      <span className="min-w-0 truncate">
        {offline
          ? "Hors ligne — vos actions sont enregistrées et synchronisées automatiquement"
          : `Synchronisation de ${queued} action(s) en attente…`}
        {offline && queued > 0 ? ` · ${queued} en attente` : ""}
      </span>
    </div>
  );
}
