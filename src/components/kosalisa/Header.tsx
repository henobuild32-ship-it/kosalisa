"use client";

// Kosalisa - En-tete applicatif : logo, statut reseau, notifications, theme
// (c) HenoBuild Entreprise - Tous droits reserves.
import Image from "next/image";
import { useTheme } from "next-themes";
import { Wifi, WifiOff, Bell, Moon, Sun, RefreshCw, ShieldCheck, SignalLow } from "lucide-react";
import { useApp } from "@/stores/app-store";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default function Header() {
  const user = useApp((s) => s.user);
  const online = useApp((s) => s.online);
  const connectionQuality = useApp((s) => s.connectionQuality);
  const queued = useApp((s) => s.queued);
  const unread = useApp((s) => s.unreadNotifs);
  const setNotificationsOpen = useApp((s) => s.setNotificationsOpen);
  const { setTheme } = useTheme();

  const initial = (user?.name || user?.email || "K").trim().charAt(0).toUpperCase();

  return (
    <header className="sticky top-0 z-30 glass safe-top border-b border-border/60" role="banner">
      <div className="flex items-center gap-2 px-4 h-14 max-w-xl mx-auto">
        <Image
          src="/logo.png"
          alt="Kosalisa par HenoBuild Entreprise"
          width={64}
          height={43}
          className="h-8 w-auto rounded-md"
          priority
        />
        <div className="leading-tight mr-auto min-w-0">
          <p className="font-extrabold text-[16px] tracking-tight text-[#1b53db] dark:text-[#5e9bff] whitespace-nowrap">Kosalisa</p>
          <p className="text-[10px] text-muted-foreground whitespace-nowrap">HenoBuild Entreprise</p>
        </div>

        {/* Statut reseau + synchronisation */}
        <span
          aria-live="polite"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-semibold border whitespace-nowrap ${
            connectionQuality === "good"
              ? "text-[#1a9e5c] border-[#1a9e5c]/30 bg-[#1a9e5c]/10"
              : connectionQuality === "weak"
                ? "text-[#7a5800] border-[#f5b301]/40 bg-[#f5b301]/15"
                : "text-[#e5352b] border-[#e5352b]/30 bg-[#e5352b]/10"
          }`}
        >
          {connectionQuality === "good" ? (
            <Wifi className="w-3 h-3" aria-hidden />
          ) : connectionQuality === "weak" ? (
            <SignalLow className="w-3 h-3" aria-hidden />
          ) : (
            <WifiOff className="w-3 h-3" aria-hidden />
          )}
          {connectionQuality === "good" ? "En ligne" : connectionQuality === "weak" ? "Connexion faible" : "Hors ligne"}
          {online && queued > 0 && (
            <span className="inline-flex items-center gap-1 text-[#7a5800] bg-[#f5b301]/15 border border-[#f5b301]/30 px-1.5 py-0.5 rounded-full">
              <RefreshCw className="w-2.5 h-2.5 animate-spin" aria-hidden /> {queued}
            </span>
          )}
        </span>

        <Button
          variant="ghost"
          size="icon"
          className="touch-target relative"
          aria-label={`Notifications${unread > 0 ? ` (${unread} non lues)` : ""}`}
          onClick={() => setNotificationsOpen(true)}
        >
          <Bell className="w-5 h-5" aria-hidden />
          {unread > 0 && (
            <span className="absolute top-1.5 right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#e5352b] text-white text-[9px] font-bold flex items-center justify-center">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="touch-target" aria-label="Changer le theme">
              <Sun className="w-5 h-5 hidden dark:block" aria-hidden />
              <Moon className="w-5 h-5 dark:hidden" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden /> Connexion securisee
            </DropdownMenuLabel>
            <DropdownMenuItem onClick={() => setTheme("light")}>Mode clair</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setTheme("dark")}>Mode sombre</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setTheme("system")}>Automatique (système)</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
