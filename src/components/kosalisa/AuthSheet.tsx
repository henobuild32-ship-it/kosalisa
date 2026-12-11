"use client";

// Kosalisa - Authentification : connexion, inscription multi-etapes, flux admin 2FA (OTP)
// (c) HenoBuild Entreprise - Tous droits reserves.
//
// Aucun identifiant administrateur n'apparait dans le code : le flux admin est
// declenche uniquement par la saisie d'identifiants valides dans ce formulaire.
// L'inscription suit un parcours unifie en 6 etapes (identite, contact et
// securite, verification Gmail, roles, consentements, recapitulatif) identique
// pour tous les profils.
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import Image from "next/image";
import {
  AlertCircle,
  BadgeCheck,
  CalendarDays,
  CarFront,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Smartphone,
  Store,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { api, ApiError } from "@/lib/client/api";
import { useApp } from "@/stores/app-store";
import type { SafeUser } from "@/types";

const CITIES = ["Kinshasa", "Lubumbashi", "Goma", "Bukavu", "Kisangani", "Matadi", "Mbuji-Mayi", "Kananga"];

const TOTAL_STEPS = 6;
const AGE_18_MESSAGE = "Les services de transport et de vente exigent d'avoir 18 ans révolus.";
const AGE_16_MESSAGE = "La création de compte est possible à partir de 16 ans.";

const STEP_TITLES: Record<number, string> = {
  1: "Votre identité",
  2: "Contact et sécurité",
  3: "Vérification Gmail",
  4: "Choix des rôles",
  5: "Consentements",
  6: "Récapitulatif",
};

const ROLE_OPTIONS = [
  { id: "SELLER", title: "Vendeur", desc: "Publiez des annonces de véhicules, vendez et louez.", Icon: Store },
  { id: "DRIVER", title: "Chauffeur", desc: "Proposez des courses et transportez des clients.", Icon: CarFront },
] as const;

function strength(pw: string): { score: number; label: string; color: string } {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  const map = [
    { label: "Trop faible", color: "bg-[#e5352b]" },
    { label: "Faible", color: "bg-[#e5352b]" },
    { label: "Moyen", color: "bg-[#f5b301]" },
    { label: "Bon", color: "bg-[#7bb012]" },
    { label: "Fort", color: "bg-[#1a9e5c]" },
    { label: "Excellent", color: "bg-[#1a9e5c]" },
  ];
  return { score: s, label: map[s].label, color: map[s].color };
}

/** Normalise un numero RDC en +243XXXXXXXXX (miroir de la logique serveur). */
function normalizePhoneClient(input: string): string | null {
  const digits = input.replace(/[\s.\-()]/g, "").trim();
  if (!digits) return null;
  let national: string;
  if (digits.startsWith("+243")) national = digits.slice(4);
  else if (digits.startsWith("00243")) national = digits.slice(5);
  else if (digits.startsWith("243") && digits.length === 12) national = digits.slice(3);
  else if (digits.startsWith("0")) national = digits.slice(1);
  else national = digits;
  national = national.replace(/\D/g, "");
  if (!/^[1-9][0-9]{8}$/.test(national)) return null;
  return `+243${national}`;
}

/** Age en annees calendariaires a partir d'une date ISO courte (YYYY-MM-DD). */
function ageFrom(iso: string): number | null {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
  return age;
}

/** Reprend l'intention suspendue (ex : publier une annonce) apres une authentification reussie. */
function resumePendingIntent(): void {
  const s = useApp.getState();
  if (s.pendingIntent === "sell-car") {
    s.setPendingIntent(null);
    s.setSellOpen(true);
    toast.success("Votre compte est pret. Publiez votre annonce !");
  }
}

export default function AuthSheet() {
  const authOpen = useApp((s) => s.authOpen);
  const authMode = useApp((s) => s.authMode);
  const closeAuth = useApp((s) => s.closeAuth);
  const setAuthMode = useApp((s) => s.setAuthMode);
  const setUser = useApp((s) => s.setUser);
  const setAdminActive = useApp((s) => s.setAdminActive);
  const openLegal = useApp((s) => s.openLegal);

  // --- Connexion ---
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);

  // --- Flux 2FA administrateur ---
  const [adminStep, setAdminStep] = useState<"credentials" | "otp">("credentials");
  const [challenge, setChallenge] = useState("");
  const [otp, setOtp] = useState("");
  const [otpDestination, setOtpDestination] = useState("");
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpMode, setOtpMode] = useState<"admin" | "user" | "passkey">("admin");
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryStep, setRecoveryStep] = useState<"email" | "code" | "password">("email");
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [recoveryChallenge, setRecoveryChallenge] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoveryToken, setRecoveryToken] = useState("");
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [recoveryConfirm, setRecoveryConfirm] = useState("");
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  // --- Inscription : etat partage ---
  const [regStep, setRegStep] = useState(1);
  const [stepError, setStepError] = useState<string | null>(null);
  // Etape 1 - Identite
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  // Etape 2 - Contact et securite
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("Kinshasa");
  const [regPassword, setRegPassword] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  // Etape 3 - Verification de l'adresse Gmail
  const [otpPhase, setOtpPhase] = useState<"idle" | "sent" | "verified">("idle");
  const [otpChallenge, setOtpChallenge] = useState("");
  const [otpResendIn, setOtpResendIn] = useState(0);
  const [otpInput, setOtpInput] = useState("");
  const [emailOtpToken, setEmailOtpToken] = useState("");
  const [phoneOtpLoading, setPhoneOtpLoading] = useState(false);
  // Etape 4 - Roles cumulables (Client toujours inclus)
  const [extraRoles, setExtraRoles] = useState<string[]>([]);
  // Etape 5 - Consentements explicites
  const [consentCgu, setConsentCgu] = useState(false);
  const [consentCgv, setConsentCgv] = useState(false);
  const [consentPrivacy, setConsentPrivacy] = useState(false);

  // Donnees derivees
  const normalizedPhone = useMemo(() => normalizePhoneClient(phone), [phone]);
  const normalizedEmail = useMemo(() => email.trim().toLowerCase(), [email]);
  const age = useMemo(() => ageFrom(birthDate), [birthDate]);

  // Compte a rebours du renvoi de code (coherence avec la regle serveur : 60 s par numero)
  useEffect(() => {
    if (otpResendIn <= 0) return;
    const t = setTimeout(() => setOtpResendIn((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [otpResendIn]);
  const needsAdult = extraRoles.includes("DRIVER") || extraRoles.includes("SELLER");
  const st = strength(regPassword);
  const rolesLabel = ["Client", ...extraRoles.map((r) => (r === "SELLER" ? "Vendeur" : "Chauffeur"))].join(" + ");

  const reset = () => {
    setAdminStep("credentials");
    setChallenge("");
    setOtp("");
    setOtpDestination("");
    setOtpMode("admin");
    setPassword("");
    setLoading(false);
    setOtpLoading(false);
    // Reinitialisation complete du parcours d'inscription
    setRegStep(1);
    setStepError(null);
    setName("");
    setBirthDate("");
    setPhone("");
    setEmail("");
    setCity("Kinshasa");
    setRegPassword("");
    setConfirmPw("");
    setOtpPhase("idle");
    setOtpChallenge("");
    setOtpResendIn(0);
    setOtpInput("");
    setEmailOtpToken("");
    setPhoneOtpLoading(false);
    setExtraRoles([]);
    setConsentCgu(false);
    setConsentCgv(false);
    setConsentPrivacy(false);
  };

  const handleLogin = async (overrideIdentifier?: string, overridePassword?: string) => {
    const id = (overrideIdentifier ?? identifier).trim().toLowerCase();
    const pw = overridePassword ?? password;
    if (!id || !pw) {
      toast.error("Veuillez saisir votre téléphone ou email et votre mot de passe.");
      return;
    }
    setLoading(true);
    try {
      const data = await api<{ user?: SafeUser; mode?: string; challenge?: string; sentTo?: string }>(
        "/api/auth/login",
        { method: "POST", body: { identifier: id, password: pw } }
      );
      if (data.mode === "admin-otp" && data.challenge) {
        setOtpMode("admin");
        setChallenge(data.challenge);
        setOtpDestination(data.sentTo ?? "votre Gmail");
        setAdminStep("otp");
        toast.info("Verification en deux etapes requise.");
      } else if (data.mode === "user-otp" && data.challenge) {
        setOtpMode("user");
        setChallenge(data.challenge);
        setOtpDestination(data.sentTo ?? "votre Gmail");
        setOtp("");
        setAdminStep("otp");
        toast.info("Un code de sécurité a été envoyé dans votre Gmail.");
      } else if (data.mode === "admin") {
        setAdminActive(true);
        closeAuth();
        reset();
        toast.success("Espace administrateur deverrouille.");
      } else if (data.user) {
        setUser(data.user);
        closeAuth();
        reset();
        toast.success(`Bienvenue${data.user.name ? `, ${data.user.name}` : ""} !`);
        resumePendingIntent();
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Connexion impossible.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otp.length !== 4) return;
    setOtpLoading(true);
    try {
      const data = otpMode === "passkey"
        ? await api<{ mode: string; user?: SafeUser }>("/api/auth/passkeys/login/verify", { method: "POST", body: { challengeId: challenge, code: otp } })
        : await api<{ mode: string; user?: SafeUser }>("/api/auth/login", { method: "POST", body: { identifier: identifier.trim().toLowerCase(), password, challenge, code: otp } });
      if (data.mode === "admin") {
        setAdminActive(true);
        closeAuth();
        reset();
        toast.success("Espace administrateur deverrouille.");
      } else if (data.mode === "user" && data.user) {
        setUser(data.user);
        closeAuth();
        reset();
        toast.success(`Bienvenue${data.user.name ? `, ${data.user.name}` : ""} !`);
        resumePendingIntent();
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Verification impossible.");
      setOtp("");
    } finally {
      setOtpLoading(false);
    }
  };

  const handlePasskeyLogin = async () => {
    const emailForLogin = identifier.trim().toLowerCase();
    if (!/^[a-z0-9.]+(?:\+[a-z0-9.]+)?@(?:gmail\.com|googlemail\.com)$/.test(emailForLogin)) {
      toast.info("Saisissez votre Gmail avant de vous connecter avec Face ID ou l'empreinte.");
      return;
    }
    setPasskeyBusy(true);
    try {
      const { startAuthentication } = await import("@simplewebauthn/browser");
      const options = await api<{ options: Parameters<typeof startAuthentication>[0]["optionsJSON"]; challengeId: string }>("/api/auth/passkeys/login/options", { method: "POST", body: { identifier: emailForLogin } });
      const response = await startAuthentication({ optionsJSON: options.options });
      const data = await api<{ mode: string; challenge?: string; sentTo?: string; user?: SafeUser }>("/api/auth/passkeys/login/verify", { method: "POST", body: { challengeId: options.challengeId, response } });
      if (data.mode === "user-otp" && data.challenge) {
        setOtpMode("passkey");
        setChallenge(data.challenge);
        setOtpDestination(data.sentTo ?? "votre Gmail");
        setOtp("");
        setAdminStep("otp");
        toast.info("Saisissez aussi le code envoyé dans votre Gmail.");
      } else if (data.mode === "user" && data.user) {
        setUser(data.user);
        closeAuth();
        reset();
        toast.success(`Bienvenue${data.user.name ? `, ${data.user.name}` : ""} !`);
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Connexion biométrique annulée ou indisponible.");
    } finally {
      setPasskeyBusy(false);
    }
  };

  const sendRecoveryCode = async () => {
    setRecoveryBusy(true);
    try {
      const data = await api<{ challenge: string }>("/api/auth/otp", { method: "POST", body: { action: "send", purpose: "RESET_PASSWORD", email: recoveryEmail.trim().toLowerCase() } });
      setRecoveryChallenge(data.challenge);
      setRecoveryStep("code");
      setRecoveryCode("");
      toast.info("Si un compte correspond à cette adresse, un code y a été envoyé.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Demande impossible.");
    } finally {
      setRecoveryBusy(false);
    }
  };

  const verifyRecoveryCode = async () => {
    setRecoveryBusy(true);
    try {
      const data = await api<{ token: string }>("/api/auth/otp", { method: "POST", body: { action: "verify", purpose: "RESET_PASSWORD", challenge: recoveryChallenge, code: recoveryCode, email: recoveryEmail.trim().toLowerCase() } });
      setRecoveryToken(data.token);
      setRecoveryStep("password");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Code invalide ou expiré.");
      setRecoveryCode("");
    } finally {
      setRecoveryBusy(false);
    }
  };

  const resetPassword = async () => {
    if (recoveryPassword !== recoveryConfirm) return toast.error("Les mots de passe ne correspondent pas.");
    setRecoveryBusy(true);
    try {
      await api("/api/auth/password/reset", { method: "POST", body: { email: recoveryEmail.trim().toLowerCase(), token: recoveryToken, password: recoveryPassword } });
      setIdentifier(recoveryEmail.trim().toLowerCase());
      setRecoveryOpen(false);
      setRecoveryStep("email");
      setRecoveryChallenge("");
      setRecoveryToken("");
      setRecoveryPassword("");
      setRecoveryConfirm("");
      toast.success("Mot de passe modifié. Vous pouvez vous connecter.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Réinitialisation impossible.");
    } finally {
      setRecoveryBusy(false);
    }
  };

  // --- Inscription : navigation entre les etapes ---

  const goBack = () => {
    setStepError(null);
    setRegStep((s) => Math.max(1, s - 1));
  };

  const goNext = () => {
    if (regStep === 1) {
      if (name.trim().length < 2) {
        setStepError("Veuillez saisir votre nom complet (2 caractères minimum).");
        return;
      }
      if (age === null) {
        setStepError("Veuillez saisir votre date de naissance.");
        return;
      }
      if (age < 16) {
        setStepError(AGE_16_MESSAGE);
        return;
      }
    }
    if (regStep === 2) {
      if (!normalizedPhone) {
        setStepError("Numéro de téléphone invalide. Format attendu : +243 8xx xxx xxx.");
        return;
      }
      if (!/^[a-z0-9.]+(?:\+[a-z0-9.]+)?@(?:gmail\.com|googlemail\.com)$/.test(normalizedEmail)) {
        setStepError("Saisissez une adresse Gmail valide. Le code de sécurité sera envoyé à cette boîte.");
        return;
      }
      if (st.score < 3) {
        setStepError("Mot de passe trop faible : 8 caractères minimum, avec au moins une lettre et un chiffre.");
        return;
      }
      if (regPassword !== confirmPw) {
        setStepError("Les mots de passe ne correspondent pas.");
        return;
      }
    }
    if (regStep === 4 && needsAdult && age !== null && age < 18) {
      setStepError(AGE_18_MESSAGE);
      return;
    }
    if (regStep === 5 && !(consentCgu && consentCgv && consentPrivacy)) {
      setStepError("Vous devez accepter les trois documents pour continuer.");
      return;
    }
    setStepError(null);
    setRegStep((s) => Math.min(TOTAL_STEPS, s + 1));
  };

  const handleStepSubmit = () => {
    if (regStep === TOTAL_STEPS) return handleRegister();
    if (regStep === 3) return handleOtpStepPrimary();
    goNext();
  };

  // --- Etape 3 : verification Gmail ---

  const handlePhoneChange = (v: string) => {
    setPhone(v);
  };

  const handleEmailChange = (v: string) => {
    setEmail(v);
    // Toute modification de l'adresse invalide le code et son jeton.
    setOtpPhase("idle");
    setOtpChallenge("");
    setOtpResendIn(0);
    setOtpInput("");
    setEmailOtpToken("");
  };

  const handleSendEmailOtp = async () => {
    if (!/^[a-z0-9.]+(?:\+[a-z0-9.]+)?@(?:gmail\.com|googlemail\.com)$/.test(normalizedEmail)) {
      toast.error("Saisissez une adresse Gmail valide.");
      return;
    }
    setPhoneOtpLoading(true);
    try {
      const data = await api<{ challenge: string; expiresIn: number }>(
        "/api/auth/otp",
        { method: "POST", body: { action: "send", email: normalizedEmail } }
      );
      setOtpChallenge(data.challenge);
      setOtpInput("");
      setOtpPhase("sent");
      setOtpResendIn(60);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Envoi du code impossible.");
    } finally {
      setPhoneOtpLoading(false);
    }
  };

  const handleVerifyEmailOtp = async () => {
    if (otpInput.length !== 4 || !otpChallenge || !normalizedEmail) return;
    setPhoneOtpLoading(true);
    try {
      const data = await api<{ token: string }>("/api/auth/otp", {
        method: "POST",
        body: { action: "verify", challenge: otpChallenge, code: otpInput, email: normalizedEmail },
      });
      setEmailOtpToken(data.token);
      setOtpPhase("verified");
      setStepError(null);
      toast.success("Adresse Gmail vérifiée. Merci !");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Vérification impossible.");
      setOtpInput("");
    } finally {
      setPhoneOtpLoading(false);
    }
  };

  // Action primaire de l'etape 3, selon l'avancement de la verification
  const handleOtpStepPrimary = () => {
    if (otpPhase === "idle") return handleSendEmailOtp();
    if (otpPhase === "sent") return handleVerifyEmailOtp();
    setStepError(null);
    setRegStep(4);
  };

  // --- Etape 4 : choix des roles ---

  const toggleRole = (role: string) => {
    const isAdultRole = role === "DRIVER" || role === "SELLER";
    if (!extraRoles.includes(role) && isAdultRole && age !== null && age < 18) {
      setStepError(AGE_18_MESSAGE);
      toast.error(AGE_18_MESSAGE);
      return;
    }
    setStepError(null);
    setExtraRoles((prev) => (prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]));
  };

  // --- Etape 6 : creation du compte ---

  const handleRegister = async () => {
    // Controle final (les etapes ont deja valide chaque champ)
    if (
      name.trim().length < 2 ||
      age === null ||
      age < 16 ||
      (needsAdult && age < 18) ||
      !normalizedPhone ||
      !normalizedEmail ||
      otpPhase !== "verified" ||
      !emailOtpToken ||
      st.score < 3 ||
      regPassword !== confirmPw ||
      !(consentCgu && consentCgv && consentPrivacy)
    ) {
      setStepError("Certaines informations sont incomplètes. Veuillez revenir aux étapes précédentes.");
      return;
    }
    setLoading(true);
    try {
      const data = await api<{ user: SafeUser }>("/api/auth/register", {
        method: "POST",
        body: {
          name: name.trim(),
          birthDate,
          phone: normalizedPhone,
          email: normalizedEmail,
          password: regPassword,
          city,
          roles: ["CLIENT", ...extraRoles],
          emailOtpToken,
          consents: true,
        },
      });
      setUser(data.user);
      closeAuth();
      reset();
      toast.success("Compte créé. Bienvenue sur Kosalisa !");
      resumePendingIntent();
      if (data.user.roles?.includes("DRIVER")) {
        toast.info("Prochaine étape : déposez vos documents dans l'espace chauffeur.");
      }
      if (data.user.roles?.includes("SELLER")) {
        toast.info("Prochaine étape : publiez une annonce puis demandez la vérification vendeur.");
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Inscription impossible.");
    } finally {
      setLoading(false);
    }
  };

  // Ligne de recapitulatif (etape 6)
  const summaryRow = (label: string, value: ReactNode) => (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5 min-w-0">
      <dt className="text-xs text-muted-foreground shrink-0">{label}</dt>
      <dd className="text-sm font-medium text-right min-w-0 flex items-center justify-end gap-1.5 flex-wrap">{value}</dd>
    </div>
  );

  const consentItems = [
    { id: "consent-cgu", label: "J'accepte les Conditions Générales d'Utilisation", linkLabel: "Lire les CGU", legal: "cgu", checked: consentCgu, set: setConsentCgu },
    { id: "consent-cgv", label: "J'accepte les Conditions Générales de Vente", linkLabel: "Lire les CGV", legal: "cgv", checked: consentCgv, set: setConsentCgv },
    { id: "consent-privacy", label: "J'ai lu la Politique de confidentialité", linkLabel: "Lire la politique de confidentialité", legal: "privacy", checked: consentPrivacy, set: setConsentPrivacy },
  ];

  return (
    <Drawer open={authOpen} onOpenChange={(v) => { if (!v) { closeAuth(); reset(); } }}>
      <DrawerContent className="max-h-[92dvh]">
        <div className="mx-auto w-full max-w-md overflow-y-auto styled-scroll px-5 pb-8 safe-bottom">
          <DrawerHeader className="px-0 pt-4 pb-0">
            <div className="flex flex-col items-center" aria-hidden>
              <div className="rounded-2xl border border-border bg-card p-2.5 shadow-card">
                <Image
                  src="/logo.png"
                  alt="Logo Kosalisa — Bougez, Achetez, Vendez. Une solution de HenoBuild Entreprise"
                  width={64}
                  height={43}
                  priority
                  className="h-11 w-auto rounded-xl mx-auto"
                />
              </div>
              <p className="mt-2.5 text-[11px] font-semibold tracking-[0.18em] uppercase text-muted-foreground">Bougez · Achetez · Vendez</p>
            </div>
            <DrawerTitle className="text-center text-xl font-extrabold tracking-tight mt-4">
              {adminStep === "otp" ? "Verification en deux etapes" : authMode === "login" ? "Bienvenue sur Kosalisa" : "Creer un compte"}
            </DrawerTitle>
            <DrawerDescription className="text-center text-[13px] text-muted-foreground mt-1">
              {adminStep === "otp"
                ? `Saisissez le code à 4 chiffres envoyé à ${otpDestination}. Vérifiez aussi Spam / Indésirables et Promotions.`
                : authMode === "login"
                  ? "Connexion protegee. Vos donnees restent la propriete de HenoBuild Entreprise et de vous seul."
                  : "Rejoignez la mobilite congolaise — en toute securite."}
            </DrawerDescription>
          </DrawerHeader>

          {adminStep === "otp" ? (
            <div className="mt-6 space-y-5">
              <div className="flex justify-center">
                <InputOTP maxLength={4} value={otp} onChange={setOtp} onComplete={handleVerifyOtp} disabled={otpLoading}>
                  <InputOTPGroup>
                    <InputOTPSlot index={0} />
                    <InputOTPSlot index={1} />
                  </InputOTPGroup>
                  <InputOTPSeparator />
                  <InputOTPGroup>
                    <InputOTPSlot index={2} />
                    <InputOTPSlot index={3} />
                  </InputOTPGroup>
                </InputOTP>
              </div>
              <Button onClick={handleVerifyOtp} disabled={otp.length !== 4 || otpLoading} className="w-full h-11 touch-target bg-primary font-semibold">
                {otpLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Confirmer le code
              </Button>
              <p className="text-center text-xs text-muted-foreground">Pas de message ? Regardez dans Spam / Indésirables ou Promotions de Gmail.</p>
              <Button variant="ghost" className="w-full" onClick={() => { setAdminStep("credentials"); setOtp(""); }}>
                Retour
              </Button>
            </div>
          ) : (
            <>
              <Tabs value={authMode} onValueChange={(v) => setAuthMode(v as "login" | "register")} className="mt-4">
                <TabsList className="grid grid-cols-2 w-full">
                  <TabsTrigger value="login">Connexion</TabsTrigger>
                  <TabsTrigger value="register">Inscription</TabsTrigger>
                </TabsList>
              </Tabs>

              {authMode === "login" ? (
                <form
                  className="mt-5 space-y-4"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleLogin();
                  }}
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-id">Téléphone ou email</Label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden />
                      <Input
                        id="auth-id"
                        type="text"
                        inputMode="email"
                        autoComplete="username"
                        placeholder="+243 8xx xxx xxx ou vous@exemple.cd"
                        className="pl-10 h-11"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-pw">Mot de passe</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden />
                      <Input
                        id="auth-pw"
                        type={showPw ? "text" : "password"}
                        autoComplete="current-password"
                        placeholder="Votre mot de passe"
                        className="pl-10 pr-10 h-11"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw(!showPw)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-muted-foreground hover:text-foreground"
                        aria-label={showPw ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                      >
                        {showPw ? <EyeOff className="w-4 h-4" aria-hidden /> : <Eye className="w-4 h-4" aria-hidden />}
                      </button>
                    </div>
                  </div>
                  <Button type="submit" disabled={loading} className="w-full h-11 font-semibold">
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <KeyRound className="w-4 h-4" aria-hidden />}
                    Se connecter
                  </Button>
                  <Button type="button" variant="outline" onClick={handlePasskeyLogin} disabled={passkeyBusy || loading} className="w-full h-11 font-semibold">
                    {passkeyBusy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <ShieldCheck className="w-4 h-4" aria-hidden />}
                    Se connecter avec Face ID / empreinte
                  </Button>
                  <button type="button" className="w-full text-center text-[13px] font-semibold text-[#1b53db] dark:text-[#5e9bff] hover:underline" onClick={() => { setRecoveryEmail(identifier.includes("@") ? identifier.trim().toLowerCase() : ""); setRecoveryStep("email"); setRecoveryOpen(true); }}>
                    Mot de passe oublie ?
                  </button>
                </form>
              ) : (
                <div className="mt-5">
                  {/* Indicateur de progression permanent du parcours d'inscription */}
                  <div className="mb-4">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">
                        Étape {regStep}/{TOTAL_STEPS} — {STEP_TITLES[regStep]}
                      </p>
                      <span className="text-[11px] text-muted-foreground shrink-0">{Math.round((regStep / TOTAL_STEPS) * 100)} %</span>
                    </div>
                    <Progress
                      value={(regStep / TOTAL_STEPS) * 100}
                      className="h-1.5 mt-2"
                      aria-label={`Progression de l'inscription : étape ${regStep} sur ${TOTAL_STEPS}`}
                    />
                  </div>

                  <form
                    noValidate
                    aria-label={STEP_TITLES[regStep]}
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleStepSubmit();
                    }}
                  >
                    {stepError && (
                      <div role="alert" className="mb-3 flex items-start gap-2 rounded-xl border border-[#e5352b]/40 bg-[#e5352b]/10 p-3 text-xs text-[#e5352b]">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                        <span>{stepError}</span>
                      </div>
                    )}

                    {/* Etape 1 : Identite */}
                    {regStep === 1 && (
                      <div className="space-y-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="reg-name">Nom complet</Label>
                          <div className="relative">
                            <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden />
                            <Input id="reg-name" className="pl-10 h-11" placeholder="Jean Kabila" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="reg-birth">Date de naissance</Label>
                          <div className="relative">
                            <CalendarDays className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden />
                            <Input
                              id="reg-birth"
                              type="date"
                              className="pl-10 h-11"
                              value={birthDate}
                              onChange={(e) => setBirthDate(e.target.value)}
                              max={new Date().toISOString().slice(0, 10)}
                              required
                            />
                          </div>
                          {birthDate && age !== null && age < 16 && (
                            <p className="text-xs text-[#e5352b]">{AGE_16_MESSAGE}</p>
                          )}
                          {age !== null && age >= 16 && (
                            <p className="text-xs text-muted-foreground">{age} ans</p>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Etape 2 : Contact et securite */}
                    {regStep === 2 && (
                      <div className="space-y-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="reg-phone">Téléphone (identifiant principal)</Label>
                          <div className="relative">
                            <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden />
                            <Input
                              id="reg-phone"
                              type="tel"
                              inputMode="tel"
                              autoComplete="tel"
                              className={`pl-10 h-11 ${normalizedPhone ? "pr-10" : ""}`}
                              placeholder="+243 8xx xxx xxx"
                              value={phone}
                              onChange={(e) => handlePhoneChange(e.target.value)}
                              required
                            />
                            {/* Pastille verte de validite du numero (purement decoratif) */}
                            {normalizedPhone && (
                              <span className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[#1a9e5c] flex items-center justify-center" aria-hidden>
                                <Check className="w-3 h-3 text-white" />
                              </span>
                            )}
                          </div>
                          {phone.length > 0 && (normalizedPhone ? (
                            <p className="text-xs text-[#1a9e5c]">Format retenu : {normalizedPhone}</p>
                          ) : (
                            <p className="text-xs text-[#e5352b]">Numéro invalide — utilisez le format +243 8xx xxx xxx.</p>
                          ))}
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="reg-email">Adresse Gmail (obligatoire)</Label>
                          <div className="relative">
                            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden />
                            <Input
                              id="reg-email"
                              type="email"
                              autoComplete="email"
                              className="pl-10 h-11"
                              placeholder="vous@gmail.com"
                              value={email}
                              onChange={(e) => handleEmailChange(e.target.value)}
                              required
                            />
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="reg-city">Ville</Label>
                          <div className="relative">
                            <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden />
                            <select
                              id="reg-city"
                              value={city}
                              onChange={(e) => setCity(e.target.value)}
                              className="h-11 w-full rounded-md border border-input bg-transparent pl-10 pr-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                            >
                              {CITIES.map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="reg-pw">Mot de passe</Label>
                          <div className="relative">
                            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden />
                            <Input
                              id="reg-pw"
                              type={showPw ? "text" : "password"}
                              autoComplete="new-password"
                              className="pl-10 pr-10 h-11"
                              placeholder="8 caractères min., une lettre et un chiffre"
                              value={regPassword}
                              onChange={(e) => setRegPassword(e.target.value)}
                              required
                            />
                            <button
                              type="button"
                              onClick={() => setShowPw(!showPw)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-muted-foreground hover:text-foreground"
                              aria-label={showPw ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                            >
                              {showPw ? <EyeOff className="w-4 h-4" aria-hidden /> : <Eye className="w-4 h-4" aria-hidden />}
                            </button>
                          </div>
                          {regPassword.length > 0 && (
                            <div className="flex items-center gap-2 pt-1" aria-live="polite">
                              <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                                <div className={`h-full rounded-full transition-all ${st.color}`} style={{ width: `${(st.score / 5) * 100}%` }} />
                              </div>
                              <span className="text-[11px] text-muted-foreground w-20">{st.label}</span>
                            </div>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="reg-pw2">Confirmer le mot de passe</Label>
                          <div className="relative">
                            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden />
                            <Input id="reg-pw2" type="password" autoComplete="new-password" className="pl-10 h-11" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} required />
                          </div>
                          {confirmPw.length > 0 && confirmPw !== regPassword && (
                            <p className="text-xs text-[#e5352b]">Les mots de passe ne correspondent pas.</p>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Etape 3 : Verification de l'adresse Gmail */}
                    {regStep === 3 && (
                      <div className="space-y-4">
                        <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 p-3 text-xs text-foreground/80">
                          <Mail className="w-4 h-4 shrink-0 mt-0.5 text-[#2d7ff0]" aria-hidden />
                          <p>
                            Nous enverrons un code à 4 chiffres à{" "}
                            <span className="font-semibold">{normalizedEmail}</span>. Il expire dans 5 minutes et confirme que vous contrôlez cette boîte Gmail.
                          </p>
                        </div>

                        {otpPhase === "sent" && (
                          <div className="flex items-start gap-2 rounded-xl border border-[#1a9e5c]/40 bg-[#1a9e5c]/10 p-3 text-xs text-foreground/80">
                            <Mail className="w-4 h-4 text-[#1a9e5c] shrink-0 mt-0.5" aria-hidden />
                            <p>
                              Code envoyé par Gmail à <span className="font-semibold">{normalizedEmail}</span>. Vérifiez aussi le dossier Courrier indésirable si vous ne le voyez pas.
                            </p>
                          </div>
                        )}

                        {otpPhase !== "idle" && (
                          <div className="flex justify-center">
                            <InputOTP
                              maxLength={4}
                              value={otpInput}
                              onChange={setOtpInput}
                              disabled={phoneOtpLoading || otpPhase === "verified"}
                            >
                              <InputOTPGroup>
                                <InputOTPSlot index={0} />
                                <InputOTPSlot index={1} />
                              </InputOTPGroup>
                              <InputOTPSeparator />
                              <InputOTPGroup>
                                <InputOTPSlot index={2} />
                                <InputOTPSlot index={3} />
                              </InputOTPGroup>
                            </InputOTP>
                          </div>
                        )}

                        {otpPhase === "verified" && (
                          <div className="flex items-start gap-2 rounded-xl border border-[#1a9e5c]/40 bg-[#1a9e5c]/10 p-3 text-xs text-foreground/80">
                            <BadgeCheck className="w-4 h-4 text-[#1a9e5c] shrink-0 mt-0.5" aria-hidden />
                            <p>Adresse Gmail vérifiée. Votre compte Kosalisa est mieux protégé.</p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Etape 4 : Choix des roles */}
                    {regStep === 4 && (
                      <div className="space-y-3">
                        {/* Client : toujours inclus de base, non modifiable */}
                        <div className="w-full flex items-center gap-3.5 rounded-2xl border border-[#1b53db] ring-2 ring-[#1b53db]/25 bg-[#1b53db]/[0.04] p-4 min-w-0">
                          <span className="w-11 h-11 rounded-xl bg-[#2d7ff0]/15 flex items-center justify-center shrink-0" aria-hidden>
                            <User className="w-5 h-5 text-[#1b53db] dark:text-[#5e9bff]" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2 min-w-0">
                              <span className="text-[15px] font-bold truncate">Client</span>
                              <Badge className="bg-[#2d7ff0]/10 text-[#1b53db] dark:text-[#5e9bff] border-transparent text-[10px] shrink-0">Inclus de base</Badge>
                            </span>
                            <span className="block text-[11.5px] text-muted-foreground mt-0.5 leading-snug">Commander des courses, acheter, louer et suivre vos commandes.</span>
                          </span>
                          <span aria-hidden className="w-6 h-6 rounded-full bg-[#1b53db] flex items-center justify-center shrink-0">
                            <Check className="w-4 h-4 text-white" />
                          </span>
                        </div>

                        {ROLE_OPTIONS.map(({ id, title, desc, Icon }) => {
                          const selected = extraRoles.includes(id);
                          return (
                            <button
                              key={id}
                              type="button"
                              role="checkbox"
                              aria-checked={selected}
                              aria-label={title}
                              onClick={() => toggleRole(id)}
                              className={`w-full touch-target flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-colors min-w-0 ${selected ? "border-[#1b53db] ring-2 ring-[#1b53db]/25 bg-[#1b53db]/[0.04]" : "border-border bg-card hover:border-[#1b53db]/50"}`}
                            >
                              <span className="w-11 h-11 rounded-xl bg-[#f97316]/15 flex items-center justify-center shrink-0" aria-hidden>
                                <Icon className="w-5 h-5 text-[#f97316]" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-[15px] font-bold truncate">{title}</span>
                                <span className="block text-[11.5px] text-muted-foreground mt-0.5 leading-snug">{desc}</span>
                              </span>
                              <span aria-hidden className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${selected ? "bg-[#1b53db]" : "border-2 border-border bg-transparent"}`}>
                                {selected && <Check className="w-4 h-4 text-white" />}
                              </span>
                            </button>
                          );
                        })}

                        <p className="text-center text-[11px] text-muted-foreground leading-relaxed">
                          <ShieldCheck className="mr-1.5 inline-block h-4 w-4 align-[-3px] text-[#1a9e5c]" aria-hidden />
                          Chaque rôle supplémentaire (Vendeur, Chauffeur) déclenche sa propre vérification KYC : vos documents sont contrôlés par l'équipe Kosalisa.
                        </p>
                      </div>
                    )}

                    {/* Etape 5 : Consentements explicites */}
                    {regStep === 5 && (
                      <div className="space-y-3">
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          Aucun compte n'est créé sans votre accord explicite sur les trois documents ci-dessous.
                        </p>
                        {consentItems.map((c) => (
                          <div key={c.id} className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4">
                            <Checkbox
                              id={c.id}
                              checked={c.checked}
                              onCheckedChange={(v) => c.set(v === true)}
                              className="mt-0.5 size-5"
                            />
                            <div className="min-w-0 flex-1">
                              <Label htmlFor={c.id} className="text-sm font-normal leading-snug cursor-pointer">
                                {c.label}
                              </Label>
                              <button type="button" onClick={() => openLegal(c.legal)} className="mt-0.5 block text-[13px] font-semibold text-[#1b53db] dark:text-[#5e9bff] hover:underline">
                                {c.linkLabel}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Etape 6 : Recapitulatif avant creation */}
                    {regStep === 6 && (
                      <div className="space-y-4">
                        <dl className="rounded-2xl border border-border bg-card divide-y divide-border overflow-hidden">
                          {summaryRow("Nom", <span className="truncate">{name.trim()}</span>)}
                          {summaryRow(
                            "Date de naissance",
                            <span className="truncate">
                              {new Date(`${birthDate}T00:00:00`).toLocaleDateString("fr-FR")} ({age} ans)
                            </span>
                          )}
                          {summaryRow("Téléphone", <span className="truncate">{normalizedPhone}</span>)}
                          {summaryRow(
                            "Gmail",
                            <>
                              <span className="truncate">{normalizedEmail}</span>
                              <Badge className="bg-[#1a9e5c]/10 text-[#1a9e5c] border-transparent text-[10px]">Vérifié</Badge>
                            </>
                          )}
                          {summaryRow("Ville", <span className="truncate">{city}</span>)}
                          {summaryRow("Rôles choisis", <span className="truncate">{rolesLabel}</span>)}
                        </dl>
                        <p className="text-center text-[11px] text-muted-foreground leading-relaxed">
                          <ShieldCheck className="mr-1.5 inline-block h-4 w-4 align-[-3px] text-[#1a9e5c]" aria-hidden />
                          Vérifiez chaque information : la création du compte acte votre consentement et l'exactitude des données déclarées.
                        </p>
                      </div>
                    )}

                    {/* Actions : Retour + unique action primaire de l'etape */}
                    <div className="flex items-center gap-3 pt-4">
                      {regStep > 1 && (
                        <Button type="button" variant="outline" onClick={goBack} className="h-11 px-4 shrink-0 touch-target">
                          Retour
                        </Button>
                      )}
                      <Button type="submit" disabled={loading || phoneOtpLoading || (regStep === 3 && otpPhase === "sent" && otpInput.length !== 4)} className="h-11 flex-1 min-w-0 font-semibold">
                        {(loading || phoneOtpLoading) && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
                        <span className="truncate">
                          {regStep === TOTAL_STEPS
                            ? "Créer mon compte"
                            : regStep === 3 && otpPhase === "idle"
                              ? "Recevoir le code Gmail"
                              : regStep === 3 && otpPhase === "sent"
                                ? "Vérifier"
                                : "Continuer"}
                        </span>
                      </Button>
                    </div>

                    {/* Liens secondaires de l'etape Gmail */}
                    {regStep === 3 && (
                      <div className="flex flex-col items-center gap-1 pt-2">
                        {otpPhase === "sent" && (
                          <button
                            type="button"
                            className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 disabled:opacity-50 disabled:no-underline"
                            onClick={handleSendEmailOtp}
                            disabled={phoneOtpLoading || otpResendIn > 0}
                          >
                            {otpResendIn > 0
                              ? `Nouveau code possible dans ${otpResendIn} s`
                              : "Renvoyer le code"}
                          </button>
                        )}
                        {otpPhase !== "verified" && (
                          <button
                            type="button"
                            className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
                            onClick={() => { setStepError(null); setRegStep(2); }}
                          >
                            Modifier mon adresse Gmail
                          </button>
                        )}
                      </div>
                    )}
                  </form>
                </div>
              )}

              {authMode === "login" && (
                <div className="mt-5 pt-4 border-t border-border">
                  <p className="text-[11px] text-muted-foreground text-center mb-3">Comptes de demonstration</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-10 text-xs"
                      onClick={() => { setIdentifier("client@demo.cd"); setPassword("Demo1234!"); handleLogin("client@demo.cd", "Demo1234!"); }}
                    >
                      Client (demo)
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-10 text-xs"
                      onClick={() => { setIdentifier("driver@demo.cd"); setPassword("Demo1234!"); handleLogin("driver@demo.cd", "Demo1234!"); }}
                    >
                      Chauffeur (demo)
                    </Button>
                  </div>
                </div>
              )}

              <p className="mt-5 text-center text-[10px] text-muted-foreground leading-relaxed">
                Vos donnees sont protegees : connexion surveillee, sessions revoquables a tout moment.
                <br />© HenoBuild Entreprise — Tous droits réservés.
              </p>
            </>
          )}
        </div>
      </DrawerContent>
      <Dialog open={recoveryOpen} onOpenChange={(open) => { setRecoveryOpen(open); if (!open) { setRecoveryStep("email"); setRecoveryChallenge(""); setRecoveryCode(""); setRecoveryToken(""); } }}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle>Récupérer mon mot de passe</DialogTitle>
            <DialogDescription>Un code à 4 chiffres sera envoyé sur le Gmail du compte. Il expire en 5 minutes.</DialogDescription>
          </DialogHeader>
          {recoveryStep === "email" && <div className="space-y-3">
            <Label htmlFor="recover-email">Adresse Gmail du compte</Label>
            <Input id="recover-email" type="email" autoComplete="email" value={recoveryEmail} onChange={(e) => setRecoveryEmail(e.target.value)} placeholder="vous@gmail.com" className="h-11" />
            <Button onClick={sendRecoveryCode} disabled={recoveryBusy || !recoveryEmail.includes("@")} className="w-full h-11">{recoveryBusy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Envoyer le code</Button>
          </div>}
          {recoveryStep === "code" && <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Vérifiez la boîte de réception, Spam / Indésirables et Promotions de Gmail.</p>
            <div className="flex justify-center"><InputOTP maxLength={4} value={recoveryCode} onChange={setRecoveryCode} disabled={recoveryBusy}><InputOTPGroup><InputOTPSlot index={0}/><InputOTPSlot index={1}/><InputOTPSlot index={2}/><InputOTPSlot index={3}/></InputOTPGroup></InputOTP></div>
            <Button onClick={verifyRecoveryCode} disabled={recoveryBusy || recoveryCode.length !== 4} className="w-full h-11">{recoveryBusy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Vérifier le code</Button>
            <Button variant="ghost" onClick={() => setRecoveryStep("email")} className="w-full">Modifier le Gmail</Button>
          </div>}
          {recoveryStep === "password" && <div className="space-y-3">
            <Label htmlFor="recover-password">Nouveau mot de passe</Label><Input id="recover-password" type="password" autoComplete="new-password" value={recoveryPassword} onChange={(e) => setRecoveryPassword(e.target.value)} className="h-11" />
            <Label htmlFor="recover-confirm">Confirmer le nouveau mot de passe</Label><Input id="recover-confirm" type="password" autoComplete="new-password" value={recoveryConfirm} onChange={(e) => setRecoveryConfirm(e.target.value)} className="h-11" />
            <Button onClick={resetPassword} disabled={recoveryBusy || recoveryPassword.length < 8 || !/\d/.test(recoveryPassword)} className="w-full h-11">{recoveryBusy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Enregistrer le mot de passe</Button>
          </div>}
        </DialogContent>
      </Dialog>
    </Drawer>
  );
}
