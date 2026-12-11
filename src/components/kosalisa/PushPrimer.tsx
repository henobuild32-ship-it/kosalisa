"use client";

// Kosalisa - Ecran de pre-permission push (canal 1/4 : push systeme)
// (c) HenoBuild Entreprise - Tous droits reserves.
//
// Conformite Apple/Google (non negociable) :
//  - la permission systeme n'est JAMAIS demandee au 1er lancement ;
//  - elle l'est apres la premiere action a valeur (course commandee, annonce
//    publiee, chauffeur en ligne) via askPushPrimer() ;
//  - l'ecran explique le benefice en 1 phrase avant la demande systeme ;
//  - en cas de refus : les alertes restent accessibles dans le centre de l'app.
// Reference design : Airbnb (benefice clair avant permission) + Revolut
// (activation binaire, sans piege sombre).
import { useState } from "react";
import { BellRing, MessageSquareText, CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useApp } from "@/stores/app-store";
import { markPushPrimerDone, requestPushPermission, subscribePushDevice } from "@/lib/client/notifications";

export default function PushPrimer() {
  const open = useApp((s) => s.pushPrimerOpen);
  const setOpen = useApp((s) => s.setPushPrimerOpen);
  const [busy, setBusy] = useState(false);

  const activate = async () => {
    setBusy(true);
    const result = await requestPushPermission();
    const subscribed = result === "granted" ? await subscribePushDevice() : false;
    setBusy(false);
    markPushPrimerDone();
    if (result === "granted" && subscribed) {
      toast.success("Notifications activées", {
        description: "Vous serez alerté en temps réel : courses, messages et paiements.",
      });
    } else if (result === "granted") {
      toast.error("Abonnement push impossible", {
        description: "Vérifiez la connexion et la configuration des notifications Kosalisa, puis réessayez dans Profil → Notifications.",
      });
    } else if (result === "denied") {
      toast.warning("Notifications bloquées", {
        description: "Vos alertes restent dans le centre Kosalisa. Autorisez les notifications dans les réglages du navigateur pour les recevoir en arrière-plan.",
      });
    } else {
      toast.info("Vous pouvez activer les notifications plus tard dans Profil → Notifications.");
    }
  };

  const later = () => {
    markPushPrimerDone();
    toast.info("Très bien — les notifications restent désactivées. Profil → Notifications pour les activer.");
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) setOpen(false); }}>
      <DialogContent className="max-w-sm rounded-2xl" showCloseButton={false}>
        <DialogHeader>
          <span className="w-12 h-12 rounded-2xl bg-[#2d7ff0]/12 flex items-center justify-center mb-1" aria-hidden>
            <BellRing className="w-6 h-6 text-[#2d7ff0]" />
          </span>
          <DialogTitle className="text-lg text-left">Rester informé, minute par minute</DialogTitle>
          <DialogDescription className="text-left leading-relaxed">
            Recevez une alerte dès que votre chauffeur arrive, qu&apos;un acheteur vous écrit ou qu&apos;un paiement arrive sur votre portefeuille. Rien d&apos;autre — vous gardez le contrôle par catégorie.
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-1.5 my-1" aria-label="Avantages des notifications">
          {["Demandes de course et arrivée du chauffeur", "Nouveaux messages acheteurs et réponses vendeur", "Paiements, retraits et alertes de sécurité"].map((li) => (
            <li key={li} className="flex items-start gap-2 text-[13px] text-muted-foreground">
              <CheckCircle2 className="w-4 h-4 text-[#1a9e5c] shrink-0 mt-0.5" aria-hidden />
              {li}
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2 mt-2">
          <button
            onClick={() => void activate()}
            disabled={busy}
            className="h-12 min-h-12 rounded-xl bg-[#2d7ff0] text-white text-sm font-bold hover:bg-[#266fd4] active:scale-[0.98] transition-all disabled:opacity-60 touch-target flex items-center justify-center gap-2"
          >
            <BellRing className="w-4.5 h-4.5" aria-hidden />
            {busy ? "Activation…" : "Activer les notifications"}
          </button>
          <button
            onClick={later}
            className="h-11 min-h-11 rounded-xl text-muted-foreground text-sm font-semibold hover:bg-accent transition-colors touch-target flex items-center justify-center gap-2"
          >
            <MessageSquareText className="w-4 h-4" aria-hidden />
            Plus tard (alertes dans l'application)
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
