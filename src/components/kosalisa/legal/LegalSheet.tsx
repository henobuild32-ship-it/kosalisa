"use client";

// Kosalisa - Documents legaux : CGU, CGV, Confidentialite, Mentions, Cookies, A propos
// (c) HenoBuild Entreprise - Tous droits reserves.
import { ShieldCheck, Building2, Scale, FileText, Lock, Info, Cookie, ChevronRight } from "lucide-react";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { useApp } from "@/stores/app-store";

interface LegalSection {
  h: string;
  p: string;
}
interface LegalDoc {
  title: string;
  desc: string;
  updated: string;
  icon: typeof Info;
  intro?: string;
  sections: LegalSection[];
}

const DOCS: Record<string, LegalDoc> = {
  cgu: {
    title: "Conditions Générales d'Utilisation",
    desc: "CGU — Kosalisa, une solution de HenoBuild Entreprise",
    updated: "11 décembre 2026",
    icon: FileText,
    intro:
      "Les présentes Conditions Générales d'Utilisation (« CGU ») encadrent l'accès et l'usage de la plateforme Kosalisa, super-application de mobilité éditée par HenoBuild Entreprise. En créant un compte ou en utilisant l'application, vous acceptez sans réserve ces CGU.",
    sections: [
      {
        h: "Article 1 — Objet et champ d'application",
        p: "Les CGU régissent l'utilisation de la plateforme Kosalisa sur l'ensemble de son périmètre : (1) marketplace de vente de véhicules entre particuliers et vendeurs professionnels ; (2) service de location de véhicules avec contrat électronique signé ; (3) service de mise en relation avec des chauffeurs VTC (véhicules de tourisme avec chauffeur) en République Démocratique du Congo.",
      },
      {
        h: "Article 2 — Définitions",
        p: "« Plateforme » : l'application Kosalisa et son service d'accompagnement. « Utilisateur » : toute personne accédant au service. « Client » : utilisateur commandant une course, un achat ou une location. « Chauffeur-partenaire » : conducteur indépendant agréé par Kosalisa après vérification KYC. « Loueur » : propriétaire d'un véhicule proposé à la location. « Vendeur » : personne offrant un véhicule à la vente.",
      },
      {
        h: "Article 3 — Éditeur",
        p: "La plateforme est éditée par HenoBuild Entreprise, société congolaise de technologies. Le directeur de la publication est le représentant légal de HenoBuild Entreprise. Les coordonnées complètes figurent dans les Mentions légales accessibles depuis l'application.",
      },
      {
        h: "Article 4 — Accès au service et création de compte",
        p: "L'inscription requiert : un nom, une adresse e-mail valide, un numéro de téléphone actif et un mot de passe conforme à la politique de sécurité (au minimum 8 caractères dont une majuscule et un chiffre). Un compte par personne. Les informations fournies doivent être exactes et tenues à jour ; toute information mensongère autorise la suspension immédiate du compte.",
      },
      {
        h: "Article 5 — Sécurité du compte",
        p: "L'utilisateur est seul responsable de la confidentialité de ses identifiants et de l'activité réalisée via son compte. La double authentification (code à usage unique) est obligatoire pour les chauffeurs, vendeurs et administrateurs, et disponible pour tous les utilisateurs. Toute connexion suspecte peut entraîner un verrouillage protecteur du compte et une notification à l'utilisateur.",
      },
      {
        h: "Article 6 — Services proposés",
        p: "(1) VENTE : catalogue de véhicules, réservation, paiement sécurisé (Mobile Money ou carte bancaire via un prestataire agréé), suivi de commande et messagerie entre acheteur et vendeur. (2) LOCATION : calendrier de disponibilité, devis, contrat de location généré en format PDF avec signature électronique, caution et gestion des retours. (3) VTC : devis ferme avant course, choix du type de véhicule, suivi cartographique en temps réel, bouton d'urgence SOS et paiement multicanal.",
      },
      {
        h: "Article 7 — Engagements des utilisateurs",
        p: "Sont strictement interdits : la fraude et la tentative de fraude, l'usurpation d'identité, la revente non autorisée de comptes, la contournement des paiements de la plateforme, la publication de contenus illicites ou diffamatoires, le harcèlement via la messagerie intégrée, et l'utilisation de robots ou d'outils automatisés non autorisés.",
      },
      {
        h: "Article 8 — Chauffeurs-partnenaires",
        p: "L'activation du statut chauffeur exige la validation complète du dossier KYC : permis de conduire en cours de validité, carte grise, assurance du véhicule et attestation de casier judiciaire. Le chauffeur reste un professionnel indépendant, responsable du respect du code de la route, de l'entretien de son véhicule et de ses obligations fiscales et sociales.",
      },
      {
        h: "Article 9 — Paiements et commission",
        p: "Les transactions transitent par les canaux sécurisés de la plateforme. Une commission de service, affichée avant validation de chaque transaction, est prélevée par Kosalisa pour l'intermédiation, la sécurité et le support. Les paiements Mobile Money et par carte sont traités par des prestataires agréés ; Kosalisa ne stocke jamais les données complètes de cartes bancaires (conformité PCI-DSS).",
      },
      {
        h: "Article 10 — Responsabilité de la plateforme",
        p: "Kosalisa met en œuvre des moyens raisonnables pour assurer la disponibilité et la sécurité du service (journal d'audit, chiffrement des données, sauvegardes). Kosalisa n'est pas transporteur ni vendeur : elle assure l'intermédiation. La responsabilité de Kosalisa ne saurait être engagée en cas de force majeure, de mauvaise utilisation du service ou de faute d'un utilisateur tiers.",
      },
      {
        h: "Article 11 — Propriété intellectuelle",
        p: "© HenoBuild Entreprise — Tous droits réservés. Kosalisa™ est une marque déposée de HenoBuild Entreprise. Le logo, l'interface, la charte graphique, les contenus et le code source sont protégés. Toute reproduction totale ou partielle sans autorisation écrite préalable est interdite et constitue une contrefaçon.",
      },
      {
        h: "Article 12 — Suspension et résiliation",
        p: "L'utilisateur peut fermer son compte à tout moment depuis Profil > Données. En cas de manquement aux CGU, Kosalisa peut suspendre ou bannir un compte après notification. Les transactions en cours et les obligations légales de conservation subsistent après la fermeture du compte.",
      },
      {
        h: "Article 13 — Modifications des CGU",
        p: "Les CGU peuvent être modifiées pour refléter l'évolution du service ou de la réglementation. Les utilisateurs sont informés par notification ; la poursuite de l'utilisation vaut acceptation de la nouvelle version.",
      },
      {
        h: "Article 14 — Droit applicable",
        p: "Les présentes CGU sont soumises au droit congolais. En cas de litige, les parties recherchent une solution amiable via le support intégré ; à défaut d'accord, les tribunaux compétents du ressort de Kinshasa sont saisis.",
      },
    ],
  },
  cgv: {
    title: "Conditions Générales de Vente",
    desc: "CGV — Ventes, locations et services de transport",
    updated: "11 décembre 2026",
    icon: Scale,
    intro:
      "Les présentes CGV précisent les conditions tarifaires et commerciales applicables aux transactions conclues via Kosalisa. Elles complètent les CGU.",
    sections: [
      {
        h: "1 — Prix et devise",
        p: "Les prix sont affichés en francs congolais (CDF), toutes taxes comprises. La commission de service applicable à chaque transaction est détaillée avant confirmation. Le prix affiché pour une course VTC est ferme : il ne varie pas après validation, sauf changement de trajet demandé par le client.",
      },
      {
        h: "2 — Vente de véhicules",
        p: "La commande d'un véhicule donne lieu à : (1) un paiement sécurisé (Mobile Money, carte bancaire via un prestataire agréé, ou paiement à la livraison selon l'offre du vendeur) ; (2) une fenêtre de validation du vendeur ; (3) la livraison ou remise du véhicule avec ses documents. En cas d'annulation avant livraison, le remboursement est intégral via le canal de paiement d'origine sous 72 heures.",
      },
      {
        h: "3 — Location de véhicules",
        p: "La réservation s'effectue sur le calendrier de disponibilité. Une caution (20 % par défaut) est bloquée à la remise des clés et restituée sous 72 heures après vérification de l'état du véhicule. Le contrat de location est généré en PDF, signé électroniquement par le locataire, et dispose d'une référence unique. Annulation gratuite jusqu'à 24 heures avant le départ ; au-delà, le premier jour de location est dû.",
      },
      {
        h: "4 — Courses VTC",
        p: "Le prix ferme est affiché avant confirmation et inclut la prise en charge, la distance estimée et la commission de service. Annulation gratuite tant que le chauffeur n'est pas arrivé au point de prise en charge ; au-delà, des frais d'annulation peuvent s'appliquer pour compenser le déplacement du chauffeur.",
      },
      {
        h: "5 — Moyens de paiement",
        p: "Mobile Money (Vodacom, Airtel, Orange) et cartes bancaires via un prestataire conforme PCI-DSS. Les données de carte ne sont jamais stockées par Kosalisa. Un reçu numérique est disponible pour chaque transaction depuis l'historique du compte.",
      },
      {
        h: "6 — Retards et indisponibilité",
        p: "En cas d'indisponibilité d'un véhicule loué ou d'annulation par le loueur, le client est intégralement remboursé et bénéficie d'un geste commercial. En cas de retard du chauffeur de plus de 15 minutes sans contact, la course peut être annulée sans frais.",
      },
      {
        h: "7 — Réclamations",
        p: "Toute réclamation doit être formulée dans les 48 heures suivant la transaction via le support intégré (Profil > Aide). Les journaux d'audit de la plateforme font foi pour établir les faits. Le support Kosalisa intervient comme médiateur entre les parties.",
      },
      {
        h: "8 — Garanties",
        p: "Les véhicules vendus bénéficient des garanties légales applicables en RDC. Les véhicules « Vérifiés » ont fait l'objet d'un contrôle documentaire par Kosalisa (carte grise, contrôle technique, historique) ; la vérification documentaire ne constitue pas une garantie mécanique supplémentaire.",
      },
    ],
  },
  privacy: {
    title: "Politique de Confidentialité",
    desc: "Protection des données personnelles — conformité RGPD",
    updated: "11 décembre 2026",
    icon: Lock,
    intro:
      "HenoBuild Entreprise, éditeur de Kosalisa, traite vos données personnelles avec rigueur et transparence. Cette politique décrit précisément ce que nous collectons, pourquoi, combien de temps, et comment exercer vos droits.",
    sections: [
      {
        h: "1. Responsable du traitement",
        p: "HenoBuild Entreprise, éditeur de la plateforme Kosalisa. Un référent protection des données peut être contacté via le support intégré (Profil > Aide > Confidentialité) pour toute question relative à vos données.",
      },
      {
        h: "2. Données collectées",
        p: "Compte : nom, e-mail, téléphone, ville. KYC chauffeurs et vendeurs : permis de conduire, carte grise, assurance, attestation de casier judiciaire, selfie de vérification. Transactions : historique d'achats, locations et courses, montants, moyens de paiement (jamais le numéro complet de carte). Localisation : position pendant une course, avec votre consentement explicite, pour le suivi cartographique et la sécurité. Messagerie : contenus des échanges entre utilisateurs. Technique : journaux de connexion, type d'appareil, diagnostics d'erreur.",
      },
      {
        h: "3. Bases légales",
        p: "Exécution du contrat (fourniture des services commandés), intérêt légitime (sécurité, prévention de la fraude, journal d'audit), obligation légale (conservation comptable, identification des transporteurs), consentement (localisation en course, notifications, cookies optionnels).",
      },
      {
        h: "4. Finalités",
        p: "Fourniture des services (courses, ventes, locations, messagerie), sécurité des transactions et prévention de la fraude, réponse aux urgences (SOS partage la position avec le support), amélioration du service via statistiques agrégées et anonymisées, respect des obligations légales congolaises.",
      },
      {
        h: "5. Durées de conservation",
        p: "Compte actif : pendant toute la vie du compte. Documents KYC : durée légale applicable aux transporteurs. Transactions et factures : 10 ans (obligations comptables). Journaux d'audit : 12 mois. Messages supprimés : purgés de manière sécurisée. Localisation d'une course : purge automatique après clôture de la course, hors durée légale de conservation simplifiée.",
      },
      {
        h: "6. Sécurité",
        p: "Connexions chiffrées de bout en bout entre votre appareil et nos serveurs ; mots de passe protégés par un hachage fort (Argon2id), jamais conservés en clair ; secrets de fichiers sensibles chiffrés (AES-256) ; journal d'audit immuable ; sessions revoquables ; double authentification obligatoire pour les rôles sensibles ; tests de sécurité réguliers.",
      },
      {
        h: "7. Destinataires et transferts",
        p: "Vos données ne sont jamais vendues. Elles sont accessibles : aux prestataires de paiement agréés (pour traiter les transactions), aux chauffeurs et contreparties (dans la stricte mesure nécessaire à la prestation), aux autorités compétentes sur réquisition légale. Les hébergements sont situés dans des centres sécurisés surveillés en continu ; tout transfert hors du pays est encadré par des garanties contractuelles.",
      },
      {
        h: "8. Vos droits (RGPD)",
        p: "Accès, rectification, effacement (« droit à l'oubli »), portabilité (export intégré depuis Profil > Données), limitation et opposition. Vous pouvez exercer ces droits directement dans l'application ou via le support. Une réponse vous est apportée sous 30 jours maximum. Vous pouvez également saisir l'autorité de contrôle compétente.",
      },
      {
        h: "9. Cookies et stockage local",
        p: "L'application utilise uniquement le stockage local strictement nécessaire : préférences d'affichage, cache hors ligne du catalogue et état de session. Aucun cookie publicitaire ni traceur tiers de profilage n'est déposé.",
      },
      {
        h: "10. Mineurs",
        p: "Kosalisa n'est pas destinée aux moins de 18 ans. Si des données d'un mineur nous parvenaient, elles seraient supprimées dès signalement au support.",
      },
      {
        h: "11. Mise à jour de cette politique",
        p: "Cette politique peut évoluer ; la date de dernière mise à jour est affichée en tête du document. Les modifications substantielles font l'objet d'une notification dans l'application.",
      },
    ],
  },
  cookies: {
    title: "Politique de Cookies",
    desc: "Stockage local strictement nécessaire — aucun traceur publicitaire",
    updated: "11 décembre 2026",
    icon: Cookie,
    intro:
      "Kosalisa privilégie une approche minimale : seuls les stockages techniques indispensables au fonctionnement sont utilisés. Aucun cookie publicitaire, aucun traceur tiers de profilage.",
    sections: [
      {
        h: "1. Stockages strictement nécessaires",
        p: "Session sécurisée (identification de votre connexion), file de synchronisation hors ligne (vos actions critiques en attente de réseau), préférences (thème clair/sombre, onglet actif). Ces éléments sont indispensables au service et exemptés de consentement.",
      },
      {
        h: "2. Cache hors ligne",
        p: "Catalogue de véhicules et points d'intérêt mis en cache localement pour permettre la consultation sans réseau et accélérer l'affichage. Supprimables à tout moment depuis Profil > Données.",
      },
      {
        h: "3. Traceurs tiers",
        p: "Aucun. La carte est chargée depuis des fournisseurs de tuiles publics ; la recherche d'itinéraire utilise un service de calcul d'itinéraire public. Aucun identifiant publicitaire ne vous est associé.",
      },
      {
        h: "4. Gestion",
        p: "Vous pouvez purger le stockage local depuis les réglages de votre navigateur ou via Profil > Données > Effacer le cache. La suppression de la session vous déconnecte simplement de l'application.",
      },
    ],
  },
  mentions: {
    title: "Mentions Légales",
    desc: "Éditeur, hébergement et propriété intellectuelle",
    updated: "11 décembre 2026",
    icon: Building2,
    sections: [
      {
        h: "Éditeur de la plateforme",
        p: "HenoBuild Entreprise, société de technologies immatriculée en République Démocratique du Congo. Siège : Kinshasa. Direction de la publication : la Direction Générale de HenoBuild Entreprise. Contact : via le support intégré dans l'application.",
      },
      {
        h: "Produit",
        p: "Kosalisa — super-application de mobilité et de commerce automobile : vente de véhicules, location avec contrat électronique, courses VTC à la demande. Installable sur l'écran d'accueil de votre appareil (fonctionne hors ligne pour les fonctions critiques).",
      },
      {
        h: "Propriété intellectuelle",
        p: "© HenoBuild Entreprise — Tous droits réservés. Kosalisa™ est une marque déposée de HenoBuild Entreprise. Le logo, la charte graphique, l'interface, les contenus et le code source sont protégés par le droit d'auteur. Toute reproduction, totale ou partielle, sans autorisation écrite préalable est interdite.",
      },
      {
        h: "Hébergement",
        p: "Infrastructure cloud sécurisée et surveillée en continu : journalisation des accès, sauvegardes chiffrées, protection contre les attaques par déni de service. Les accès administrateurs sont protégés par double authentification et journal d'audit immuable.",
      },
      {
        h: "Signalement",
        p: "Tout contenu illicite ou comportement frauduleux peut être signalé via le support intégré. Un accusé de signalement est envoyé et le contenu signalé est examiné sous 72 heures.",
      },
    ],
  },
  about: {
    title: "À propos de Kosalisa",
    desc: "Fièrement congolais — Bougez, Achetez, Vendez",
    updated: "11 décembre 2026",
    icon: Info,
    sections: [
      {
        h: "Notre mission",
        p: "Connecter acheteurs, vendeurs, loueurs et chauffeurs de la RDC autour d'une expérience simple, sécurisée et transparente. Kosalisa digitalise la mobilité urbaine congolaise avec des prix clairs, des contrats signés et un support présent.",
      },
      {
        h: "HenoBuild Entreprise",
        p: "Kosalisa est développée et exploitée par HenoBuild Entreprise, société congolaise de technologie. © HenoBuild Entreprise — Tous droits réservés. Kosalisa™ est une marque déposée de HenoBuild Entreprise.",
      },
      {
        h: "L'application",
        p: "Version 1.0.0 — installable sur l'écran d'accueil de votre appareil. Fonctionnement hors ligne pour les fonctions critiques (catalogue, file d'actions), synchronisation automatique au retour du réseau.",
      },
      {
        h: "Support et urgences",
        p: "Support intégré via la messagerie Kosalisa 7j/7. Bouton SOS disponible pendant chaque course : appel d'urgence en un geste et alerte immédiate du support HenoBuild.",
      },
    ],
  },
};

export default function LegalSheet() {
  const legalKey = useApp((s) => s.legalKey);
  const closeLegal = useApp((s) => s.closeLegal);
  const doc = legalKey ? DOCS[legalKey] : null;

  return (
    <Drawer open={!!legalKey} onOpenChange={(v) => !v && closeLegal()}>
      <DrawerContent>
        {/* Titre et description accessibles toujours presents (exigence Radix /
            lecteurs d'ecran), meme pendant le chargement du document. */}
        <DrawerTitle className="sr-only">Document legal Kosalisa</DrawerTitle>
        <DrawerDescription className="sr-only">
          Conditions generales, politique de confidentialite et mentions legales de Kosalisa.
        </DrawerDescription>
        <div className="mx-auto w-full max-w-md px-5 pb-8 safe-bottom max-h-[90dvh] overflow-y-auto styled-scroll">
          {doc && (
            <>
              <DrawerHeader className="px-0 pt-3">
                <div className="flex items-center gap-3">
                  <span className="w-11 h-11 rounded-2xl brand-gradient flex items-center justify-center shrink-0">
                    <doc.icon className="w-5.5 h-5.5 text-[#f5b301]" aria-hidden />
                  </span>
                  <div>
                    <DrawerTitle className="text-lg font-bold leading-tight">{doc.title}</DrawerTitle>
                    <DrawerDescription>{doc.desc}</DrawerDescription>
                  </div>
                </div>
              </DrawerHeader>

              <p className="text-[10.5px] text-muted-foreground mt-1">Dernière mise à jour : {doc.updated}</p>

              {doc.intro && (
                <p className="mt-3 rounded-xl border border-border bg-muted/50 p-3.5 text-xs leading-relaxed text-foreground/85">
                  {doc.intro}
                </p>
              )}

              <div className="mt-3 space-y-2.5">
                {doc.sections.map((s, i) => (
                  <section key={s.h} className="rounded-xl border border-border bg-card p-3.5" aria-label={s.h}>
                    <h3 className="text-sm font-semibold flex items-baseline gap-1.5">
                      <span className="text-[10px] font-mono text-[#f5b301] shrink-0">{String(i + 1).padStart(2, "0")}</span>
                      {s.h}
                    </h3>
                    <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed">{s.p}</p>
                  </section>
                ))}

                <p className="text-center text-[10px] text-muted-foreground pt-2 pb-4 flex items-center justify-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden />
                  © HenoBuild Entreprise — Tous droits réservés. Kosalisa™ est une marque déposée de HenoBuild Entreprise.
                </p>
              </div>
            </>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

/** Sommaire des documents (utilisable dans le profil) */
export function LegalIndex({ compact = false }: { compact?: boolean }) {
  const openLegal = useApp((s) => s.openLegal);
  const entries = [
    { key: "cgu", label: "Conditions Générales d'Utilisation" },
    { key: "cgv", label: "Conditions Générales de Vente" },
    { key: "privacy", label: "Politique de Confidentialité" },
    { key: "cookies", label: "Politique de Cookies" },
    { key: "mentions", label: "Mentions Légales" },
    { key: "about", label: "À propos de Kosalisa" },
  ];
  return (
    <div className={compact ? "space-y-1" : "space-y-2"}>
      {entries.map((e) => (
        <button
          key={e.key}
          onClick={() => openLegal(e.key)}
          className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl hover:bg-accent text-left min-h-[44px]"
        >
          <span className="text-sm">{e.label}</span>
          <ChevronRight className="w-4 h-4 text-muted-foreground" aria-hidden />
        </button>
      ))}
    </div>
  );
}
