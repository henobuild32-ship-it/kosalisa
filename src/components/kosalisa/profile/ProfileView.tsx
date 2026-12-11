"use client";

// Kosalisa - Profil utilisateur : compte multi-roles, securite, RGPD, legal, support
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useCallback, useEffect, useState } from "react";
import {
  CircleUser,
  Pencil,
  Bike,
  CarTaxiFront,
  Store,
  ShieldCheck,
  Sun,
  Moon,
  MonitorSmartphone,
  Download,
  Trash2,
  FileText,
  Scale,
  Lock,
  Building2,
  Info,
  Cookie,
  LogOut,
  LifeBuoy,
  Fingerprint,
  Loader2,
  BadgeCheck,
  Clock3,
  Mail,
  Smartphone,
  SignalLow,
  BellRing,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { useApp } from "@/stores/app-store";
import { useTheme } from "next-themes";
import { api, ApiError } from "@/lib/client/api";
import { FooterSignature, StatusBadge } from "@/components/kosalisa/shared";
import type { SafeUser } from "@/types";

const CITIES = ["Kinshasa", "Lubumbashi", "Goma", "Bukavu", "Kisangani", "Matadi", "Mbuji-Mayi", "Kananga"];

/** Libelles partagees des roles (glossaire commun aux quatre interfaces). */
const ROLE_LABELS: Record<string, string> = {
  CLIENT: "Client",
  SELLER: "Vendeur",
  DRIVER: "Chauffeur",
  ADMIN: "Administrateur",
};

function MenuRow({
  icon: Icon,
  label,
  hint,
  onClick,
  danger,
}: {
  icon: typeof Info;
  label: string;
  hint?: string;
  onClick?: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3.5 min-h-[52px] text-left hover:bg-accent/60 transition-colors ${
        danger ? "text-[#e5352b]" : ""
      }`}
      aria-label={label}
    >
      <Icon className={`w-[18px] h-[18px] shrink-0 ${danger ? "text-[#e5352b]" : "text-muted-foreground"}`} aria-hidden />
      <span className="flex-1 min-w-0">
        <span className="text-sm font-medium block">{label}</span>
        {hint && <span className="text-[11px] text-muted-foreground block mt-0.5">{hint}</span>}
      </span>
      <span className="text-muted-foreground text-xs" aria-hidden>›</span>
    </button>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4 rounded-2xl border border-border bg-card overflow-hidden shadow-card" aria-label={title}>
      <h2 className="text-[11px] font-bold tracking-wider uppercase text-muted-foreground px-4 pt-3">{title}</h2>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}

export default function ProfileView() {
  const user = useApp((s) => s.user);
  const setUser = useApp((s) => s.setUser);
  const openAuth = useApp((s) => s.openAuth);
  const setDriverView = useApp((s) => s.setDriverView);
  const openLegal = useApp((s) => s.openLegal);
  const openChat = useApp((s) => s.openChat);
  const resetOverlays = useApp((s) => s.resetOverlays);
  const setTab = useApp((s) => s.setTab);
  const dataSaver = useApp((s) => s.dataSaver);
  const setDataSaver = useApp((s) => s.setDataSaver);
  const setNotifSettingsOpen = useApp((s) => s.setNotifSettingsOpen);
  const { theme, setTheme } = useTheme();

  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("Kinshasa");
  const [saving, setSaving] = useState(false);
  const [bioAvailable, setBioAvailable] = useState<boolean | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [passkeys, setPasskeys] = useState<{ credentialId: string; label: string | null }[]>([]);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [twoFactorOpen, setTwoFactorOpen] = useState(false);
  const [twoFactorTarget, setTwoFactorTarget] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name || "");
      setEmail(user.email || "");
      setPhone(user.phone || "");
      setCity(user.city || "Kinshasa");
    }
  }, [user]);

  useEffect(() => {
    const check = async () => {
      try {
        setBioAvailable(typeof window !== "undefined" && !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
      } catch { setBioAvailable(false); }
      try {
        const data = await api<{ credentials: { credentialId: string; label: string | null }[] }>("/api/auth/passkeys");
        setPasskeys(data.credentials);
      } catch { setPasskeys([]); }
    };
    void check();
  }, [user?.id]);

  const registerPasskey = async () => {
    setPasskeyBusy(true);
    try {
      const { startRegistration } = await import("@simplewebauthn/browser");
      const data = await api<{ options: Parameters<typeof startRegistration>[0]["optionsJSON"]; challengeId: string }>("/api/auth/passkeys/register/options", { method: "POST" });
      const response = await startRegistration({ optionsJSON: data.options });
      await api("/api/auth/passkeys/register/verify", { method: "POST", body: { challengeId: data.challengeId, response } });
      const dataNow = await api<{ credentials: { credentialId: string; label: string | null }[] }>("/api/auth/passkeys");
      setPasskeys(dataNow.credentials);
      toast.success("Clé biométrique enregistrée. Face ID / empreinte est maintenant lié à votre compte Kosalisa.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Enregistrement biométrique annulé ou impossible.");
    } finally { setPasskeyBusy(false); }
  };

  const removePasskey = async (credentialId: string) => {
    setPasskeyBusy(true);
    try {
      await api("/api/auth/passkeys", { method: "DELETE", body: { credentialId } });
      setPasskeys((items) => items.filter((item) => item.credentialId !== credentialId));
      toast.success("Clé biométrique supprimée de votre compte.");
    } catch (e) { toast.error(e instanceof ApiError ? e.message : "Suppression impossible."); }
    finally { setPasskeyBusy(false); }
  };

  const saveProfile = async () => {
    setSaving(true);
    try {
      const body: Record<string, unknown> = { name: name.trim(), phone: phone.trim(), city };
      if (user && email.trim().toLowerCase() !== user.email.toLowerCase()) {
        body.email = email.trim().toLowerCase();
      }
      const d = await api<{ user: typeof user }>("/api/auth/me", {
        method: "PATCH",
        body,
      });
      setUser(d.user);
      setEditOpen(false);
      toast.success("Profil mis a jour.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Mise a jour impossible.");
    } finally {
      setSaving(false);
    }
  };

  const exportData = useCallback(async () => {
    try {
      const data = await api<Record<string, unknown>>("/api/auth/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kosalisa-donnees-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Export RGPD telecharge.");
    } catch {
      toast.error("Export impossible.");
    }
  }, []);

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      await api("/api/auth/me", { method: "DELETE" });
      setUser(null);
      resetOverlays();
      setTab("home");
      toast.success("Compte supprime (droit a l'oubli RGPD).");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Suppression impossible.");
    } finally {
      setDeleting(false);
    }
  };

  const logout = async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      /* ignore */
    }
    setUser(null);
    resetOverlays();
    setTab("home");
    toast.info("Vous etes deconnecte.");
  };

  const contactWhatsApp = () => {
    try {
      window.open("https://wa.me/243862719972?text=" + encodeURIComponent("Bonjour Kosalisa, j'ai besoin d'assistance."), "_blank", "noopener");
    } catch {
      toast.error("Ouverture de WhatsApp impossible.");
    }
  };

  // ---- Non connecte ----
  if (!user) {
    return (
      <div className="flex flex-col px-4 pt-6 flex-1">
        <div className="max-w-xl w-full mx-auto">
          <div className="rounded-3xl brand-gradient p-6 text-center shadow-card">
            <CircleUser className="w-12 h-12 text-white/80 mx-auto" aria-hidden />
            <h1 className="mt-3 text-xl font-bold text-white">Votre espace Kosalisa</h1>
            <p className="mt-1.5 text-sm text-white/70">
              Connectez-vous pour retrouver vos commandes, locations, courses et favoris.
            </p>
            <div className="mt-5 flex gap-2 justify-center">
              <Button onClick={() => openAuth("login")} className="bg-[#f5b301] hover:bg-[#ffbe1d] text-[#0a1330] font-semibold touch-target px-6">
                Se connecter
              </Button>
              <Button onClick={() => openAuth("register")} variant="outline" className="border-white/40 bg-white/10 text-white hover:bg-white/20 hover:text-white touch-target px-6">
                Creer un compte
              </Button>
            </div>
          </div>

          <Card title="Informations">
            <MenuRow icon={Lock} label="Securite et confidentialite" hint="Vos donnees protegees, conformite RGPD" onClick={() => openLegal("privacy")} />
            <MenuRow icon={FileText} label="Conditions Generales d'Utilisation" onClick={() => openLegal("cgu")} />
            <MenuRow icon={LifeBuoy} label="Contacter le support" hint="Réponse par email sous 24 h" onClick={() => setSupportOpen(true)} />
            <MenuRow icon={Info} label="A propos de Kosalisa" hint="Une solution de HenoBuild Entreprise" onClick={() => openLegal("about")} />
          </Card>

          <FooterSignature className="max-w-xl" />
        </div>
        <SupportContactDialog open={supportOpen} onOpenChange={setSupportOpen} />
      </div>
    );
  }

  const roles = Array.isArray(user.roles) && user.roles.length > 0 ? user.roles : [user.role || "CLIENT"];
  const isDriver = roles.includes("DRIVER");
  const isSeller = roles.includes("SELLER");

  return (
    <div className="flex flex-col px-4 pt-4">
      <div className="max-w-xl w-full mx-auto">
        {/* Carte utilisateur */}
        <div className="rounded-2xl border border-border bg-card p-4 shadow-card flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-full brand-gradient text-white font-bold text-xl flex items-center justify-center shrink-0">
            {(user.name || user.email).charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-bold truncate">{user.name || "Utilisateur Kosalisa"}</p>
            <p className="text-xs text-muted-foreground truncate">{user.phone || user.email}</p>
            <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
              {roles.map((r) => (
                <span
                  key={r}
                  className="px-2 py-0.5 rounded-full bg-[#2d7ff0]/12 text-[#2d7ff0] text-[10px] font-bold border border-[#2d7ff0]/25"
                >
                  {ROLE_LABELS[r] || r}
                </span>
              ))}
              {user.emailVerified ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1a9e5c]/12 text-[#1a9e5c] text-[10px] font-bold border border-[#1a9e5c]/25">
                  <BadgeCheck className="w-3 h-3" aria-hidden /> Gmail vérifié
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#f5b301]/15 text-[#7a5800] dark:text-[#ffd44d] text-[10px] font-bold border border-[#f5b301]/30">
                  <Clock3 className="w-3 h-3" aria-hidden /> Gmail à vérifier
                </span>
              )}
              {user.kycStatus && <StatusBadge status={user.kycStatus} />}
            </div>
          </div>
          <Button variant="outline" size="icon" className="touch-target shrink-0" onClick={() => setEditOpen(true)} aria-label="Modifier le profil">
            <Pencil className="w-4 h-4" aria-hidden />
          </Button>
        </div>

        {/* Espaces par role : chaque role cumule ouvre son propre espace */}
        <div className="mt-4 grid grid-cols-1 gap-2">
          {isDriver && (
            <Button onClick={() => setDriverView(true)} className="w-full h-12 rounded-xl bg-[#1a9e5c] hover:bg-[#22b46c] text-white font-semibold touch-target">
              <CarTaxiFront className="w-5 h-5" aria-hidden /> Ouvrir l&apos;espace chauffeur
            </Button>
          )}
          {isSeller && (
            <Button onClick={() => setTab("market")} variant="outline" className="w-full h-12 rounded-xl font-semibold touch-target">
              <Store className="w-5 h-5" aria-hidden /> Ouvrir l&apos;espace vendeur
            </Button>
          )}
          {!isDriver && (
            <Button onClick={() => setDriverView(true)} variant="outline" className="w-full h-12 rounded-xl font-semibold touch-target">
              <Bike className="w-5 h-5" aria-hidden /> Devenir chauffeur Kosalisa
            </Button>
          )}
          {!isSeller && (
            <Button onClick={() => setTab("market")} variant="outline" className="w-full h-12 rounded-xl font-semibold touch-target">
              <Store className="w-5 h-5" aria-hidden /> Vendre mon vehicule
            </Button>
          )}
        </div>

        <Card title="Compte">
          <MenuRow icon={Pencil} label="Modifier mes informations" hint="Nom, Gmail, téléphone, ville" onClick={() => setEditOpen(true)} />
          {!user.emailVerified && (
            <MenuRow
              icon={Mail}
              label="Vérifier mon Gmail"
              hint="Un code Kosalisa à 4 chiffres sera envoyé à votre boîte"
              onClick={() => setEmailOpen(true)}
            />
          )}
          <MenuRow icon={LifeBuoy} label="Contacter le support" hint="Votre message est transmis à l'équipe Kosalisa" onClick={() => setSupportOpen(true)} />
          <MenuRow icon={Smartphone} label="Assistance WhatsApp" hint="Le canal le plus rapide, en francais" onClick={contactWhatsApp} />
        </Card>

        <Card title="Securite">
          <div className="px-4 py-3.5 flex items-center gap-3">
            <Fingerprint className="w-[18px] h-[18px] text-muted-foreground shrink-0" aria-hidden />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">Biometrie (Face ID / empreinte)</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {bioAvailable === null
                  ? "Detection en cours..."
                  : bioAvailable
                    ? passkeys.length > 0 ? `${passkeys.length} clé(s) biométrique(s) réellement enregistrée(s).` : "Appareil compatible. Enregistrez une clé Face ID / empreinte pour l'activer."
                    : "Face ID / empreinte n'est pas disponible sur cet appareil ou ce navigateur."}
              </p>
            </div>
            {bioAvailable && <div className="flex flex-col gap-1 shrink-0"><Button size="sm" variant="outline" disabled={passkeyBusy || !user.emailVerified} onClick={registerPasskey}>{passkeyBusy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : passkeys.length ? "Ajouter" : "Configurer"}</Button>{passkeys.map((key) => <Button key={key.credentialId} size="sm" variant="ghost" disabled={passkeyBusy} onClick={() => void removePasskey(key.credentialId)} className="h-7 text-[10px] text-[#e5352b]">Retirer</Button>)}</div>}
          </div>
          <div className="px-4 py-3.5 flex items-center gap-3">
            <ShieldCheck className="w-[18px] h-[18px] text-muted-foreground shrink-0" aria-hidden />
            <div className="flex-1">
              <p className="text-sm font-medium">Double authentification</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {user.twoFactorEnabled ? "Activée — un code Gmail à 4 chiffres est demandé à chaque connexion." : "Désactivée — sécurisez chaque connexion avec un code Gmail à 4 chiffres."}
              </p>
            </div>
            <Button size="sm" variant={user.twoFactorEnabled ? "outline" : "default"} disabled={!user.emailVerified} onClick={() => { setTwoFactorTarget(!user.twoFactorEnabled); setTwoFactorOpen(true); }} className="shrink-0">{user.twoFactorEnabled ? "Désactiver" : "Activer"}</Button>
          </div>
        </Card>

        <Card title="Preferences">
          <MenuRow
            icon={BellRing}
            label="Notifications"
            hint="Courses, messages, paiements — par categorie, heures calmes"
            onClick={() => setNotifSettingsOpen(true)}
          />
          <div className="px-4 py-3.5 flex items-center gap-2">
            <Sun className="w-[18px] h-[18px] text-muted-foreground shrink-0" aria-hidden />
            <p className="text-sm font-medium flex-1">Theme</p>
            <div className="flex gap-1.5" role="radiogroup" aria-label="Choisir le theme">
              {([
                ["light", "Clair", Sun],
                ["dark", "Sombre", Moon],
                ["system", "Auto", MonitorSmartphone],
              ] as const).map(([key, label, Icon]) => (
                <button
                  key={key}
                  onClick={() => setTheme(key)}
                  aria-checked={theme === key}
                  role="radio"
                  className={`h-9 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 ${
                    theme === key ? "border-[#2d7ff0] text-[#2d7ff0] bg-[#2d7ff0]/8" : "border-border text-muted-foreground"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden /> {label}
                </button>
              ))}
            </div>
          </div>
          <div className="px-4 py-3.5 flex items-center gap-3">
            <SignalLow className="w-[18px] h-[18px] text-muted-foreground shrink-0" aria-hidden />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">Donnees reduites</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Images legeres et animations limitees — recommande sur les forfaits data limites.
              </p>
            </div>
            <Switch checked={dataSaver} onCheckedChange={setDataSaver} aria-label="Activer le mode donnees reduites" />
          </div>
        </Card>

        <Card title="Donnees et confidentialite (RGPD)">
          <MenuRow icon={Download} label="Exporter mes donnees" hint="Portabilite : un fichier complet" onClick={exportData} />
          <MenuRow icon={Lock} label="Politique de confidentialite" onClick={() => openLegal("privacy")} />
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button className="w-full flex items-center gap-3 px-4 py-3.5 min-h-[52px] text-left hover:bg-accent/60 transition-colors text-[#e5352b]" aria-label="Supprimer mon compte">
                <Trash2 className="w-[18px] h-[18px] shrink-0" aria-hidden />
                <span className="text-sm font-medium flex-1">Supprimer mon compte</span>
                <span className="text-muted-foreground text-xs" aria-hidden>›</span>
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent className="max-w-sm rounded-2xl">
              <AlertDialogHeader>
                <AlertDialogTitle>Supprimer definitivement votre compte ?</AlertDialogTitle>
                <AlertDialogDescription>
                  Toutes vos donnees (commandes, locations, courses, messages) seront effacees conformement au droit a l&apos;oubli RGPD. Cette action est irreversible.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Annuler</AlertDialogCancel>
                <AlertDialogAction
                  onClick={(e) => {
                    e.preventDefault();
                    deleteAccount();
                  }}
                  className="bg-[#e5352b] hover:bg-[#c42c23] text-white"
                  disabled={deleting}
                >
                  {deleting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Supprimer
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </Card>

        <Card title="Legal">
          <MenuRow icon={FileText} label="Conditions Generales d'Utilisation" onClick={() => openLegal("cgu")} />
          <MenuRow icon={Scale} label="Conditions Generales de Vente" onClick={() => openLegal("cgv")} />
          <MenuRow icon={Lock} label="Politique de confidentialite" onClick={() => openLegal("privacy")} />
          <MenuRow icon={Cookie} label="Politique de cookies" onClick={() => openLegal("cookies")} />
          <MenuRow icon={Building2} label="Mentions legales" onClick={() => openLegal("mentions")} />
          <MenuRow icon={Info} label="A propos de Kosalisa" hint="HenoBuild Entreprise — Fierement Congolais" onClick={() => openLegal("about")} />
        </Card>

        <Card title="Session">
          <MenuRow icon={LogOut} label="Deconnexion" onClick={logout} />
        </Card>

        <FooterSignature className="max-w-xl" />
      </div>

      {/* Edition du profil */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle>Modifier mes informations</DialogTitle>
            <DialogDescription>Ces donnees sont protegees et ne sont jamais vendues (RGPD).</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-name">Nom complet</Label>
              <Input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-email">Adresse Gmail</Label>
              <Input id="edit-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" placeholder="vous@gmail.com" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-phone">Telephone</Label>
              <Input id="edit-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-11" placeholder="+243 8xx xxx xxx" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-city">Ville</Label>
              <select
                id="edit-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="h-11 w-full rounded-md border border-input bg-transparent px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <Button onClick={saveProfile} disabled={saving} className="w-full h-11 font-semibold touch-target">
              {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Enregistrer
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <EmailVerifyDialog key={user.email} open={emailOpen} onOpenChange={setEmailOpen} email={user.email} />
      <SupportContactDialog key={user.email} open={supportOpen} onOpenChange={setSupportOpen} email={user.email} name={user.name || ""} />
      <SecurityCodeDialog open={twoFactorOpen} onOpenChange={setTwoFactorOpen} email={user.email} enabled={twoFactorTarget} onSuccess={(nextUser) => { setUser(nextUser); toast.success(twoFactorTarget ? "Double authentification Gmail activée." : "Double authentification désactivée."); }} />
    </div>
  );
}

function SupportContactDialog({ open, onOpenChange, email: initialEmail = "", name: initialName = "" }: { open: boolean; onOpenChange: (v: boolean) => void; email?: string; name?: string }) {
  const user = useApp((s) => s.user);
  const [context, setContext] = useState("Compte et sécurité");
  const [email, setEmail] = useState(initialEmail || user?.email || "");
  const [name, setName] = useState(initialName || user?.name || "");
  const [busy, setBusy] = useState(false);
  const presets: Record<string, string> = {
      "Compte et sécurité": "Bonjour, j'ai besoin d'aide concernant mon compte Kosalisa. Voici le problème : ",
      "Course et réservation": "Bonjour, j'ai besoin d'aide concernant une course ou une réservation. Référence et détails : ",
      "Vente ou achat": "Bonjour, j'ai besoin d'aide concernant une vente ou un achat de véhicule. Détails : ",
      Location: "Bonjour, j'ai besoin d'aide concernant une location de véhicule. Détails : ",
      Paiement: "Bonjour, j'ai besoin d'aide concernant un paiement. Référence et détails : ",
      "Application et notifications": "Bonjour, j'ai besoin d'aide avec l'application ou les notifications Kosalisa. Détails : ",
      Autre: "Bonjour, j'ai besoin d'aide avec Kosalisa. Voici ma demande : ",
  };
  const [message, setMessage] = useState(presets[context]);
  const submit = async () => {
    setBusy(true);
    try {
      await api<{ sent: boolean }>("/api/support", { method: "POST", body: { context, message, name, email } });
      toast.success("Votre demande a été transmise au support Kosalisa par email.");
      onOpenChange(false);
    } catch (e) { toast.error(e instanceof ApiError ? e.message : "Envoi au support impossible."); }
    finally { setBusy(false); }
  };
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-sm rounded-2xl"><DialogHeader><DialogTitle>Contacter le support Kosalisa</DialogTitle><DialogDescription>Votre message est envoyé à l'équipe support. Elle pourra répondre à votre Gmail.</DialogDescription></DialogHeader><div className="space-y-3">{!user && <><Label htmlFor="support-name">Votre nom</Label><Input id="support-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom complet" className="h-11" /><Label htmlFor="support-email">Votre Gmail</Label><Input id="support-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="vous@gmail.com" className="h-11" /> </>}<Label htmlFor="support-context">Sujet</Label><select id="support-context" value={context} onChange={(e) => { const next = e.target.value; setContext(next); setMessage(presets[next]); }} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"><option>Compte et sécurité</option><option>Course et réservation</option><option>Vente ou achat</option><option>Location</option><option>Paiement</option><option>Application et notifications</option><option>Autre</option></select><Label htmlFor="support-message">Message</Label><textarea id="support-message" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={3000} rows={5} className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm" /><Button onClick={submit} disabled={busy || message.trim().length < 10} className="w-full h-11">{busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Envoyer au support</Button></div></DialogContent></Dialog>;
}

function SecurityCodeDialog({ open, onOpenChange, email, enabled, onSuccess }: { open: boolean; onOpenChange: (v: boolean) => void; email: string; enabled: boolean; onSuccess: (user: SafeUser) => void }) {
  const [challenge, setChallenge] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const purpose = enabled ? "ENABLE_2FA" : "DISABLE_2FA";
  const send = async () => { setBusy(true); try { const d = await api<{ challenge: string }>("/api/auth/otp", { method: "POST", body: { action: "send", purpose, email } }); setChallenge(d.challenge); setCode(""); } catch (e) { toast.error(e instanceof ApiError ? e.message : "Envoi impossible."); } finally { setBusy(false); } };
  const verify = async () => { setBusy(true); try { const proof = await api<{ token: string }>("/api/auth/otp", { method: "POST", body: { action: "verify", purpose, challenge, code, email } }); const result = await api<{ user: SafeUser }>("/api/auth/me", { method: "PATCH", body: { twoFactorEnabled: enabled, twoFactorOtpToken: proof.token } }); onSuccess(result.user); onOpenChange(false); setChallenge(""); setCode(""); } catch (e) { toast.error(e instanceof ApiError ? e.message : "Vérification impossible."); } finally { setBusy(false); } };
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-sm rounded-2xl"><DialogHeader><DialogTitle>{enabled ? "Activer la double authentification" : "Désactiver la double authentification"}</DialogTitle><DialogDescription>Un code à 4 chiffres sera envoyé au Gmail vérifié {email}. L'envoi et la modification nécessitent sa validation.</DialogDescription></DialogHeader>{!challenge ? <Button onClick={send} disabled={busy} className="w-full h-11">{busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Envoyer le code Gmail</Button> : <div className="space-y-3"><p className="text-center text-xs text-muted-foreground">Vérifiez aussi Spam / Indésirables et Promotions.</p><div className="flex justify-center"><InputOTP maxLength={4} value={code} onChange={setCode} disabled={busy}><InputOTPGroup><InputOTPSlot index={0}/><InputOTPSlot index={1}/><InputOTPSlot index={2}/><InputOTPSlot index={3}/></InputOTPGroup></InputOTP></div><Button onClick={verify} disabled={busy || code.length !== 4} className="w-full h-11">{busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Confirmer</Button></div>}</DialogContent></Dialog>;
}

/* ---------------- Verification OTP Gmail ---------------- */
function EmailVerifyDialog({ open, onOpenChange, email }: { open: boolean; onOpenChange: (v: boolean) => void; email: string }) {
  const setUser = useApp((s) => s.setUser);
  const [step, setStep] = useState<"idle" | "sent">("idle");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState("");

  const send = async () => {
    setBusy(true);
    try {
      const d = await api<{ challenge: string; expiresIn: number }>("/api/auth/otp", {
        method: "POST",
        body: { action: "send", purpose: "VERIFY_EMAIL", email },
      });
      setChallenge(d.challenge);
      setStep("sent");
      setCode("");
      toast.info(`Code envoyé par Gmail à ${email}.`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Envoi impossible.");
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    try {
      const d = await api<{ token: string }>("/api/auth/otp", {
        method: "POST",
        body: { action: "verify", purpose: "VERIFY_EMAIL", challenge, code, email },
      });
      const me = await api<{ user: SafeUser }>("/api/auth/me", {
        method: "PATCH",
        body: { emailVerified: true, emailOtpToken: d.token, email },
      });
      setUser(me.user);
      toast.success("Adresse Gmail vérifiée. Votre compte est sécurisé.");
      onOpenChange(false);
      setStep("idle");
      setCode("");
      setChallenge("");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Verification impossible.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="w-5 h-5 text-[#1a9e5c]" aria-hidden /> Vérifier mon Gmail
          </DialogTitle>
          <DialogDescription>
            Un code à 4 chiffres sera envoyé à {email}. Il expire après 5 minutes et ne peut être utilisé qu'une fois.
          </DialogDescription>
        </DialogHeader>
        {step !== "sent" ? (
          <Button onClick={send} disabled={busy} className="w-full h-11 font-semibold touch-target">
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Recevoir le code Gmail
          </Button>
        ) : (
          <div className="space-y-4">
            <div className="flex justify-center">
              <InputOTP maxLength={4} value={code} onChange={setCode} disabled={busy}>
                <InputOTPGroup>
                  <InputOTPSlot index={0} />
                  <InputOTPSlot index={1} />
                  <InputOTPSlot index={2} />
                  <InputOTPSlot index={3} />
                </InputOTPGroup>
              </InputOTP>
            </div>
            <Button onClick={verify} disabled={code.length !== 4 || busy} className="w-full h-11 font-semibold touch-target">
              {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Confirmer le code
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => { setStep("idle"); setCode(""); }}>
              Renvoyer le code
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
