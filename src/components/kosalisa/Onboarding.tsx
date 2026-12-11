"use client";

// Kosalisa - Onboarding (3 ecrans) au style clair de la maquette officielle
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useState } from "react";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import { CarFront, KeyRound, Navigation, ChevronLeft, ArrowRight, ShieldCheck, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApp } from "@/stores/app-store";

const SLIDES = [
  {
    icon: CarFront,
    title: "Achetez et vendez votre voiture",
    text: "Un catalogue verifie : photos HD, historique, documents controlés. Discutez directement avec le vendeur en toute sécurité.",
    chip: "bg-[#2d7ff0]/15",
    ring: "text-[#1b53db] dark:text-[#5e9bff]",
  },
  {
    icon: KeyRound,
    title: "Louez en quelques secondes",
    text: "Calendrier de disponibilité, caution claire et contrat numérique signé électroniquement. La location, sans paperasse.",
    chip: "bg-[#f5b301]/18",
    ring: "text-[#a87400]",
  },
  {
    icon: Navigation,
    title: "Un chauffeur à la demande",
    text: "Prix affiché avant de monter, suivi en direct sur la carte et paiement flexible : cash, Mobile Money ou carte.",
    chip: "bg-[#f97316]/15",
    ring: "text-[#f97316]",
  },
];

export default function Onboarding() {
  const setOnboarded = useApp((s) => s.setOnboarded);
  const [index, setIndex] = useState(0);
  const slide = SLIDES[index];

  const next = () => (index < SLIDES.length - 1 ? setIndex(index + 1) : setOnboarded(true));

  return (
    <div className="fixed inset-0 z-[90] bg-background flex flex-col safe-top safe-bottom" role="dialog" aria-label="Présentation de Kosalisa">
      {/* Halo bleu decoratif */}
      <div
        className="absolute -top-28 left-1/2 -translate-x-1/2 w-[440px] h-[300px] rounded-full bg-[#2d7ff0]/12 blur-3xl pointer-events-none"
        aria-hidden
      />

      <div className="relative flex items-center justify-between px-5 pt-4">
        <span className="flex items-center gap-2.5">
          <Image src="/logo.png" alt="Logo Kosalisa" width={64} height={43} className="h-9 w-auto rounded-lg" priority />
          <span className="text-foreground font-extrabold tracking-tight text-lg sr-only">Kosalisa</span>
        </span>
        <button
          onClick={() => setOnboarded(true)}
          className="text-muted-foreground hover:text-foreground text-sm px-3 py-2 rounded-full transition-colors"
        >
          Passer
        </button>
      </div>

      <div className="relative flex-1 flex items-center px-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={index}
            initial={{ opacity: 0, x: 28 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -28 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="w-full"
          >
            <div className="mx-auto w-full max-w-md rounded-3xl bg-card border border-border shadow-card p-8">
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center ${slide.chip} ${slide.ring}`}>
                <slide.icon className="w-8 h-8" aria-hidden />
              </div>
              <h2 className="mt-6 text-2xl font-extrabold text-foreground leading-snug tracking-tight">{slide.title}</h2>
              <p className="mt-3 text-muted-foreground leading-relaxed text-[15px]">{slide.text}</p>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="relative px-6 pb-8">
        <div className="mx-auto max-w-md">
          <div className="flex items-center gap-2 mb-6" aria-label="Progression">
            {SLIDES.map((_, i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all duration-300 ${i === index ? "w-8 bg-[#1b53db]" : "w-3 bg-muted-foreground/25"}`}
              />
            ))}
          </div>
          <div className="flex gap-3">
            {index > 0 && (
              <Button variant="outline" onClick={() => setIndex(index - 1)} className="bg-card touch-target px-5">
                <ChevronLeft className="w-4 h-4" aria-hidden /> Retour
              </Button>
            )}
            <Button onClick={next} className="flex-1 font-semibold touch-target">
              {index === SLIDES.length - 1 ? "Commencer" : "Suivant"} <ArrowRight className="w-4 h-4" aria-hidden />
            </Button>
          </div>
          <div className="mt-6 flex items-center justify-center gap-5 text-muted-foreground text-xs">
            <span className="inline-flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-[#1a9e5c]" aria-hidden /> Chiffrement de bout en bout</span>
            <span className="inline-flex items-center gap-1.5"><WifiOff className="w-3.5 h-3.5 text-[#f97316]" aria-hidden /> Fonctionne hors ligne</span>
          </div>
        </div>
      </div>
    </div>
  );
}
