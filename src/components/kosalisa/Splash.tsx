"use client";

// Kosalisa - Splash screen aux couleurs de la maquette officielle (fond clair)
// (c) HenoBuild Entreprise - Tous droits reserves.
import Image from "next/image";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";

export default function Splash({ onDone }: { onDone: () => void }) {
  const [progress, setProgress] = useState(8);

  useEffect(() => {
    const t1 = setTimeout(() => setProgress(46), 250);
    const t2 = setTimeout(() => setProgress(78), 700);
    const t3 = setTimeout(() => setProgress(100), 1150);
    const done = setTimeout(onDone, 1550);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(done);
    };
  }, [onDone]);

  return (
    <div
      className="fixed inset-0 z-[100] bg-background flex flex-col items-center justify-center px-8 overflow-hidden"
      role="status"
      aria-label="Chargement de Kosalisa"
    >
      {/* Halo bleu decoratif */}
      <div
        className="absolute -top-28 left-1/2 -translate-x-1/2 w-[440px] h-[300px] rounded-full bg-[#2d7ff0]/15 blur-3xl"
        aria-hidden
      />

      {/* Logo : tuile arrondie style icone d'application */}
      <motion.div
        initial={{ scale: 0.82, opacity: 0, y: 14 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="relative"
      >
        <div className="relative w-[128px] h-[128px] rounded-[30px] overflow-hidden border border-border shadow-card">
          <Image
            src="/logo.png"
            alt="Logo Kosalisa — Bougez, Achetez, Vendez. Une solution de HenoBuild Entreprise"
            fill
            sizes="128px"
            priority
            className="object-cover"
          />
        </div>
      </motion.div>

      {/* Baseline maquette */}
      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4, duration: 0.5 }}
        className="mt-5 text-[17px] font-extrabold tracking-tight text-[#1b53db] dark:text-[#5e9bff]"
      >
        Achetez · Louez · Roulez
      </motion.p>
      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.55, duration: 0.5 }}
        className="mt-1 text-[13px] italic font-semibold text-[#f97316]"
      >
        Votre mobilité, notre priorité !
      </motion.p>

      {/* Visuel : SUV bleu sur boulevard de Kinshasa */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.65, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="mt-6 w-full max-w-[300px]"
      >
        <div className="relative aspect-[16/9] rounded-3xl overflow-hidden border border-border shadow-card bg-muted">
          <Image
            src="/places/hero_car.jpg"
            alt="SUV bleu roulant sur le boulevard, immeubles et palmiers de Kinshasa en arrière-plan"
            fill
            sizes="(max-width: 640px) 90vw, 300px"
            priority
            className="object-cover"
          />
        </div>
      </motion.div>

      {/* Progression du chargement */}
      <div className="mt-7 w-56 h-1 rounded-full bg-[#1b53db]/12 overflow-hidden" aria-hidden>
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-[#1b53db] to-[#f5b301]"
          animate={{ width: `${progress}%` }}
          transition={{ ease: "easeOut", duration: 0.4 }}
        />
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.9 }}
        className="absolute bottom-8 text-center px-6"
      >
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          Une solution de <span className="font-semibold text-[#1b53db] dark:text-[#5e9bff]">HenoBuild Entreprise</span>
          <br />
          © HenoBuild Entreprise — Tous droits réservés. Kosalisa™ est une marque déposée de HenoBuild Entreprise.
        </p>
      </motion.div>
    </div>
  );
}
