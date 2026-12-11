"use client";

// Kosalisa - Reglages granulaires des notifications (canal 4/4 : preferences)
// (c) HenoBuild Entreprise - Tous droits reserves.
//
// Reference design : Revolut (granularite par categorie, toggles nets) +
// Wave (notifications système et préférences explicites).
//
// Regles non negociables du brief :
//  - l'utilisateur peut couper les relances marketing SANS couper les alertes
//    course/paiement (categories independantes) ;
//  - aucune relance marketing sans consentement explicite (desactive par defaut) ;
//  - heures calmes configurables ; les urgences course/SOS passent toujours ;
//  - l'état réel des notifications système est affiché explicitement.
import { useCallback, useState } from "react";
import {
  BellRing,
  CarTaxiFront,
  MessageCircle,
  Store,
  Wallet,
  ShieldCheck,
  Megaphone,
  MoonStar,
  Volume2,
  MessageSquareText,
  Info,
} from "lucide-react";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { Switch } from "@/components/ui/switch";
import { useApp } from "@/stores/app-store";
import {
  loadPrefs,
  savePrefs,
  pushPermission,
  requestPushPermission,
  subscribePushDevice,
  CATEGORY_LABELS,
  type NotifPrefs,
  type NotifCategory,
} from "@/lib/client/notifications";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const CATEGORY_ICONS: Record<NotifCategory, typeof BellRing> = {
  rides: CarTaxiFront,
  messages: MessageCircle,
  market: Store,
  payments: Wallet,
  security: ShieldCheck,
  marketing: Megaphone,
};

const CATEGORY_HINTS: Record<NotifCategory, string> = {
  rides: "Chauffeur trouvé, arrivée, course terminée, annulation, SOS",
  messages: "Nouveaux messages de vos acheteurs, vendeurs ou support",
  market: "Annonces validées ou refusées, commandes, locations",
  payments: "Paiements reçus, retraits Mobile Money, remboursements",
  security: "Connexions, KYC, alertes de sécurité",
  marketing: "Relances d'annonces et promotions (jamais d'urgence)",
};

const CATEGORY_ORDER: NotifCategory[] = ["rides", "messages", "market", "payments", "security", "marketing"];

export default function NotifSettingsSheet() {
  const open = useApp((s) => s.notifSettingsOpen);
  const setOpen = useApp((s) => s.setNotifSettingsOpen);
  const [prefs, setPrefs] = useState<NotifPrefs>(loadPrefs);
  const [permission, setPermission] = useState<string>("default");
  const [pushBusy, setPushBusy] = useState(false);

  // Charge au moment de l'ouverture : localStorage est un systeme externe,
  // on lit l'etat dans le handler (jamais de setState synchrone dans un effet).
  const refreshOnOpen = useCallback((v: boolean) => {
    setOpen(v);
    if (v) {
      setPrefs(loadPrefs());
      setPermission(pushPermission());
    }
  }, [setOpen]);

  const update = (next: NotifPrefs) => {
    setPrefs(next);
    savePrefs(next);
  };

  const toggleCategory = (key: NotifCategory, v: boolean) => {
    // Marketing : double garde — consentement explicite requis.
    if (key === "marketing" && v && !prefs.marketingConsent) {
      update({ ...prefs, marketingConsent: true, channels: { ...prefs.channels, marketing: { inApp: true } } });
      return;
    }
    if (key === "marketing" && !v) {
      update({ ...prefs, marketingConsent: false, channels: { ...prefs.channels, marketing: { inApp: false } } });
      return;
    }
    update({ ...prefs, channels: { ...prefs.channels, [key]: { inApp: v } } });
  };

  const permissionLabel =
    permission === "granted"
      ? "Push système activé sur cet appareil"
      : permission === "denied"
        ? "Push bloqué par le navigateur — alertes visibles dans le centre Kosalisa"
        : permission === "unsupported"
          ? "Push non pris en charge par ce navigateur — alertes dans l'application"
          : "Push système non demandé — il sera proposé après votre prochaine action clé";

  const enablePush = async () => {
    setPushBusy(true);
    const result = await requestPushPermission();
    setPermission(result);
    const subscribed = result === "granted" ? await subscribePushDevice() : false;
    setPushBusy(false);
    if (result === "granted" && subscribed) toast.success("Notifications push activées sur cet appareil.");
    else if (result === "granted") toast.error("Abonnement push impossible. Vérifiez la connexion et réessayez.");
    else if (result === "denied") toast.error("Autorisez Kosalisa dans les réglages de notifications du navigateur.");
  };

  return (
    <Drawer open={open} onOpenChange={refreshOnOpen}>
      <DrawerContent>
        <div className="mx-auto w-full max-w-md px-5 pb-8 safe-bottom max-h-[85dvh] overflow-y-auto styled-scroll">
          <DrawerHeader className="px-0 pt-3">
            <DrawerTitle className="text-lg font-bold">Notifications</DrawerTitle>
            <DrawerDescription className="leading-relaxed">
              Vous choisissez ce qui vous alerte, catégorie par catégorie. Les urgences course et SOS passent toujours, même la nuit.
            </DrawerDescription>
          </DrawerHeader>

          {/* Categories : chaque interrupteur est independant */}
          <section className="space-y-2" aria-label="Catégories de notifications">
            {CATEGORY_ORDER.map((key) => {
              const Icon = CATEGORY_ICONS[key];
              const enabled = key === "marketing" ? prefs.marketingConsent : prefs.channels[key].inApp;
              return (
                <div
                  key={key}
                  className={`rounded-xl border border-border bg-card p-3.5 flex items-start gap-3 ${key === "marketing" && !prefs.marketingConsent ? "opacity-70" : ""}`}
                >
                  <span className="w-9 h-9 rounded-lg bg-[#2d7ff0]/10 text-[#2d7ff0] flex items-center justify-center shrink-0" aria-hidden>
                    <Icon className="w-4.5 h-4.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-tight">{CATEGORY_LABELS[key]}</p>
                    <p className="text-[11.5px] text-muted-foreground mt-0.5 leading-snug">{CATEGORY_HINTS[key]}</p>
                  </div>
                  <Switch
                    checked={enabled}
                    onCheckedChange={(v) => toggleCategory(key, v)}
                    aria-label={`Notifications ${key}`}
                  />
                </div>
              );
            })}
          </section>

          {/* Consentement marketing explicite (conformite stores) */}
          <div className="mt-3 rounded-xl border border-[#f5b301]/40 bg-[#f5b301]/8 p-3.5 flex gap-3">
            <Info className="w-4.5 h-4.5 text-[#f5b301] shrink-0 mt-0.5" aria-hidden />
            <p className="text-[11.5px] text-muted-foreground leading-relaxed">
              Conformément à notre politique de confidentialité, aucune relance commerciale ne vous est envoyée sans votre accord explicite. Désactiver les relances n&apos;affecte jamais les alertes de course, de paiement ou de sécurité.
            </p>
          </div>

          {/* Heures calmes */}
          <section className="mt-4 rounded-xl border border-border bg-card p-4" aria-label="Heures silencieuses">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-lg bg-[#7a5800]/12 text-[#7a5800] dark:text-[#f5b301] flex items-center justify-center shrink-0" aria-hidden>
                <MoonStar className="w-4.5 h-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-tight">Heures silencieuses</p>
                <p className="text-[11.5px] text-muted-foreground mt-0.5">La nuit, seules les urgences course et SOS vous réveillent.</p>
              </div>
              <Switch
                checked={prefs.quietHours.enabled}
                onCheckedChange={(v) => update({ ...prefs, quietHours: { ...prefs.quietHours, enabled: v } })}
                aria-label="Heures silencieuses"
              />
            </div>
            {prefs.quietHours.enabled && (
              <div className="flex items-center gap-3 mt-3.5">
                <label className="text-xs text-muted-foreground flex-1">
                  Début
                  <input
                    type="time"
                    value={prefs.quietHours.start}
                    onChange={(e) => update({ ...prefs, quietHours: { ...prefs.quietHours, start: e.target.value } })}
                    className="mt-1 w-full h-11 rounded-lg border border-border bg-background px-3 text-sm font-semibold"
                  />
                </label>
                <label className="text-xs text-muted-foreground flex-1">
                  Fin
                  <input
                    type="time"
                    value={prefs.quietHours.end}
                    onChange={(e) => update({ ...prefs, quietHours: { ...prefs.quietHours, end: e.target.value } })}
                    className="mt-1 w-full h-11 rounded-lg border border-border bg-background px-3 text-sm font-semibold"
                  />
                </label>
              </div>
            )}
          </section>

          {/* Sonnerie */}
          <section className="mt-3 rounded-xl border border-border bg-card p-3.5 flex items-center gap-3" aria-label="Sonnerie">
            <span className="w-9 h-9 rounded-lg bg-[#1a9e5c]/12 text-[#1a9e5c] flex items-center justify-center shrink-0" aria-hidden>
              <Volume2 className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight">Sonnerie des demandes de course</p>
              <p className="text-[11.5px] text-muted-foreground mt-0.5">Son distinct, reconnaissable sans regarder l&apos;écran.</p>
            </div>
            <Switch
              checked={prefs.sound}
              onCheckedChange={(v) => update({ ...prefs, sound: v })}
              aria-label="Sonnerie"
            />
          </section>

          {/* État réel de livraison push et consultation in-app */}
          <section className="mt-3 rounded-xl border border-[#1a9e5c]/30 bg-[#1a9e5c]/8 p-3.5 flex gap-3" aria-label="État des notifications push">
            <MessageSquareText className="w-4.5 h-4.5 text-[#1a9e5c] shrink-0 mt-0.5" aria-hidden />
            <div className="min-w-0">
              <p className="text-[12.5px] font-semibold text-[#1a9e5c]">Réseau instable ? Vous ne ratez rien.</p>
              <p className="text-[11.5px] text-muted-foreground mt-0.5 leading-relaxed">{permissionLabel}. Les alertes restent consultables dans l&apos;application; les nouvelles notifications push arrivent même lorsque Kosalisa est fermé.</p>
            </div>
          </section>

          {permission !== "unsupported" && (
            <Button onClick={() => void enablePush()} disabled={pushBusy || permission === "denied"} variant="outline" className="mt-3 w-full h-11 touch-target">
              <BellRing className="w-4 h-4" aria-hidden />
              {pushBusy ? "Activation…" : permission === "granted" ? "Réactiver les notifications push" : "Activer les notifications push"}
            </Button>
          )}

          <p className="mt-3 text-[10.5px] text-muted-foreground/70 leading-relaxed">
            Préférences conservées sur cet appareil uniquement — aucune donnée de suivi n&apos;est associée aux notifications.
          </p>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
