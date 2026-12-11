import "server-only";
import nodemailer from "nodemailer";
import { normalizeGmail } from "@/lib/otp";
import type { EmailOtpPurpose } from "@/lib/otp";

const APP_NAME = "Kosalisa";
const OTP_MINUTES = 5;
const OTP_COPY: Record<EmailOtpPurpose, { subject: string; heading: string; instruction: string }> = {
  REGISTER_EMAIL: { subject: "Vérifiez votre Gmail pour Kosalisa", heading: "Confirmez votre adresse Gmail", instruction: "Saisissez ce code dans Kosalisa pour terminer la création de votre compte." },
  VERIFY_EMAIL: { subject: "Vérifiez votre Gmail pour Kosalisa", heading: "Confirmez votre adresse Gmail", instruction: "Saisissez ce code dans Kosalisa pour vérifier l'adresse de votre compte." },
  ADMIN_2FA: { subject: "Code de connexion administrateur Kosalisa", heading: "Confirmez votre connexion", instruction: "Saisissez ce code dans Kosalisa pour terminer votre connexion administrateur." },
  RESET_PASSWORD: { subject: "Réinitialisation du mot de passe Kosalisa", heading: "Réinitialisez votre mot de passe", instruction: "Saisissez ce code dans Kosalisa pour choisir un nouveau mot de passe." },
  ENABLE_2FA: { subject: "Activation de la double authentification Kosalisa", heading: "Activez la double authentification", instruction: "Saisissez ce code dans Kosalisa pour activer les codes de sécurité Gmail à chaque connexion." },
  DISABLE_2FA: { subject: "Désactivation de la double authentification Kosalisa", heading: "Confirmez la désactivation", instruction: "Saisissez ce code dans Kosalisa pour désactiver la double authentification." },
  USER_2FA: { subject: "Code de connexion Kosalisa", heading: "Confirmez votre connexion", instruction: "Saisissez ce code dans Kosalisa pour terminer votre connexion." },
  PASSKEY_2FA: { subject: "Code de connexion biométrique Kosalisa", heading: "Confirmez votre connexion biométrique", instruction: "Saisissez ce code dans Kosalisa après Face ID ou votre empreinte." },
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const escaped: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return escaped[character];
  });
}

function createTransport() {
  const user = normalizeGmail(process.env.GMAIL_USER);
  const password = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (!user || !password) return null;

  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass: password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    pool: true,
    maxConnections: 2,
    maxMessages: 20,
  });
}

let transport: ReturnType<typeof createTransport> | undefined;

/** Envoie un message transactionnel Gmail. Le code n'est jamais journalisé. */
export async function sendOtpEmail(to: string, code: string, purpose: EmailOtpPurpose = "REGISTER_EMAIL"): Promise<{ ok: boolean }> {
  const recipient = normalizeGmail(to);
  const sender = normalizeGmail(process.env.GMAIL_USER);
  if (!recipient || !sender || !/^\d{4}$/.test(code)) {
    return { ok: false };
  }

  transport ??= createTransport();
  if (!transport) return { ok: false };
  const copy = OTP_COPY[purpose];

  try {
    await transport.sendMail({
      from: { name: APP_NAME, address: sender },
      to: recipient,
      replyTo: { name: APP_NAME, address: sender },
      subject: copy.subject,
      text: `${copy.instruction}\n\nVotre code Kosalisa est ${code}. Il expire dans ${OTP_MINUTES} minutes et ne peut être utilisé qu'une seule fois. Si vous ne voyez pas ce message dans votre boîte de réception, vérifiez les dossiers Spam/Indésirables et Promotions. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.`,
      html: `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f9fc;font-family:Arial,Helvetica,sans-serif;color:#15213b"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 12px;background:#f7f9fc"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#fff;border:1px solid #e7ebf2;border-radius:20px;overflow:hidden"><tr><td align="center" style="padding:26px 24px 12px"><img src="cid:kosalisa-logo" alt="Kosalisa" width="160" style="display:block;width:160px;height:auto;border:0"></td></tr><tr><td style="padding:8px 28px 28px"><p style="margin:8px 0;color:#5d687b;font-size:14px;line-height:1.6">Bonjour,</p><h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#111a2d">${escapeHtml(copy.heading)}</h1><p style="margin:0 0 20px;color:#5d687b;font-size:14px;line-height:1.6">${escapeHtml(copy.instruction)}</p><div style="padding:18px 12px;border:1px solid #e3eaf5;border-radius:14px;background:#f8faff;text-align:center"><span style="font-size:34px;font-weight:700;letter-spacing:12px;color:#174ec7">${escapeHtml(code)}</span></div><p style="margin:18px 0 0;color:#647086;font-size:13px;line-height:1.6">Ce code expire dans ${OTP_MINUTES} minutes, ne peut servir qu'une fois et ne doit jamais être partagé.</p><p style="margin:16px 0 0;padding:12px;border-radius:10px;background:#fff8e6;color:#735800;font-size:13px;line-height:1.6"><strong>Vous ne trouvez pas ce message ?</strong> Vérifiez les dossiers Spam/Indésirables et Promotions de Gmail.</p><p style="margin:22px 0 0;color:#8a93a3;font-size:12px;line-height:1.6">Si vous n'avez pas demandé ce code, ignorez ce message.</p></td></tr><tr><td style="padding:16px 24px;background:#f8faff;text-align:center;color:#7a8495;font-size:11px">Kosalisa · Bougez, achetez, vendez</td></tr></table></td></tr></table></body></html>`,
      attachments: [
        {
          filename: "kosalisa-logo.png",
          path: `${process.cwd()}/public/logo.png`,
          cid: "kosalisa-logo",
          contentDisposition: "inline",
        },
      ],
      headers: {
        "X-Auto-Response-Suppress": "All",
      },
    });
    return { ok: true };
  } catch {
    // Le détail de transport peut contenir des identifiants SMTP : ne pas logger ni renvoyer au navigateur.
    return { ok: false };
  }
}

export async function sendSupportEmail(input: { name: string; email: string; context: string; message: string }): Promise<boolean> {
  const recipient = normalizeGmail(process.env.SUPPORT_EMAIL);
  const sender = normalizeGmail(process.env.GMAIL_USER);
  if (!recipient || !sender) return false;
  transport ??= createTransport();
  if (!transport) return false;
  const safeName = input.name.slice(0, 100);
  const safeEmail = normalizeGmail(input.email) || sender;
  const safeContext = input.context.slice(0, 60);
  const safeMessage = input.message.slice(0, 3000);
  try {
    await transport.sendMail({
      from: { name: "Kosalisa — Assistance", address: sender },
      to: recipient,
      replyTo: { name: safeName || "Client Kosalisa", address: safeEmail },
      subject: `Support Kosalisa · ${safeContext}`,
      text: `Nouveau message au support Kosalisa\n\nNom : ${safeName || "Non renseigné"}\nAdresse de réponse : ${safeEmail}\nContexte : ${safeContext}\n\n${safeMessage}`,
    });
    return true;
  } catch {
    return false;
  }
}

/** Vérifie l'accès SMTP avant d'activer le flux d'OTP. */
export async function verifyEmailTransport(): Promise<boolean> {
  transport ??= createTransport();
  if (!transport) return false;
  try {
    await transport.verify();
    return true;
  } catch {
    return false;
  }
}
