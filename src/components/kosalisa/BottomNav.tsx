"use client";

// Kosalisa - Barre de navigation inferieure (style natif mobile)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { motion } from "framer-motion";
import { House, Search, ClipboardList, MessageCircle, CircleUser } from "lucide-react";
import { useApp, type Tab } from "@/stores/app-store";

// 5 onglets principaux. Les vues ride/rent/market sont ouvertes depuis le
// hub d'accueil : aucun onglet n'est alors marque actif.
const TABS: { key: Tab; label: string; icon: typeof House }[] = [
  { key: "home", label: "Accueil", icon: House },
  { key: "search", label: "Recherche", icon: Search },
  { key: "activities", label: "Activités", icon: ClipboardList },
  { key: "messages", label: "Messages", icon: MessageCircle },
  { key: "profile", label: "Profil", icon: CircleUser },
];

export default function BottomNav() {
  const tab = useApp((s) => s.tab);
  const setTab = useApp((s) => s.setTab);
  const badges = useApp((s) => s.tabBadges);

  return (
    <nav
      className="fixed bottom-0 inset-x-0 z-40 glass border-t border-border/70 safe-bottom"
      aria-label="Navigation principale"
    >
      <ul className="grid grid-cols-5 max-w-xl mx-auto">
        {TABS.map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          // Badge par onglet : chaque notification pointe l'onglet concerne
          // (deep link garanti). Message -> Messages, course/annonce -> Activités,
          // paiement/securite/KYC -> Profil.
          const count = key === "messages" ? badges.messages : key === "activities" ? badges.activities : key === "profile" ? badges.profile : 0;
          return (
            <li key={key}>
              <button
                onClick={() => setTab(key)}
                aria-current={active ? "page" : undefined}
                aria-label={`${label}${count > 0 ? ` (${count} notification${count > 1 ? "s" : ""})` : ""}`}
                className="relative w-full flex flex-col items-center justify-center pt-2.5 pb-2 min-h-[60px] touch-target"
              >
                {active && (
                  <motion.span
                    layoutId="nav-pill"
                    className="absolute top-1 w-9 h-1 rounded-full bg-[#1b53db] dark:bg-[#4c8df6]"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  />
                )}
                <span className="relative">
                  <Icon
                    className={`w-[22px] h-[22px] transition-colors duration-200 ${active ? "text-[#1b53db] dark:text-[#4c8df6]" : "text-muted-foreground"}`}
                    strokeWidth={active ? 2.2 : 1.8}
                    aria-hidden
                  />
                  {count > 0 && (
                    <span className="absolute -top-1 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#e5352b] text-white text-[10px] font-bold flex items-center justify-center">
                      {count > 9 ? "9+" : count}
                    </span>
                  )}
                </span>
                <span className={`mt-1 text-[10.5px] font-medium transition-colors ${active ? "text-[#1b53db] dark:text-[#4c8df6] font-semibold" : "text-muted-foreground"}`}>
                  {label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
