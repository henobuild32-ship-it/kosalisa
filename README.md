# Kosalisa — Super-application de mobilité (PWA)

**© HenoBuild Entreprise — Tous droits réservés. Kosalisa™ est une marque déposée de HenoBuild Entreprise.**

**Dernière mise à jour : 11 décembre 2026**

Kosalisa est une Progressive Web App mobile-first et offline-first regroupant trois modules :
1. **Vente de voitures** — catalogue vérifié, filtres avancés, favoris, messagerie acheteur ↔ vendeur, commande avec paiement (Mobile Money / carte / à la livraison) et suivi de livraison.
2. **Location de voitures** — calendrier de disponibilité, devis automatique, caution configurable, contrat numérique signé électroniquement, annulation gratuite avant le délai légal.
3. **Courses VTC** — devis ferme avant départ (Standard / Confort / Van), réservation planifiée, suivi animé sur carte stylisée, chat chauffeur, bouton SOS, notation vérifiée, espace chauffeur complet (validation KYC par l'administration, en ligne/hors ligne, courses temps réel, portefeuille, retrait Mobile Money).

Les comptes utilisent une vérification Gmail à code unique, une récupération de mot de passe, un 2FA Gmail facultatif et des passkeys WebAuthn pour Face ID ou empreinte lorsque l'appareil et le navigateur les prennent en charge.

Signature présente dans le splash, l'onboarding, le profil, les documents légaux, la console admin et les métadonnées PWA.

---

## 1. Démarrage

```bash
npm install
npm run db:deploy    # applique les migrations PostgreSQL en attente
npm run dev          # aperçu local sur http://localhost:3000
```

Avant le premier démarrage, copier `.env.example` vers `.env` et renseigner les connexions Supabase. L'application utilise PostgreSQL hébergé sur Supabase; les migrations sont versionnées dans `prisma/migrations`.

## 2. Variables d'environnement

Copier `.env.example` vers `.env` puis renseigner :

| Variable | Rôle |
|---|---|
| `DATABASE_URL` | Pooler transactionnel Supabase (port 6543) pour l'application sur Vercel |
| `DIRECT_URL` | Connexion PostgreSQL directe Supabase pour Prisma Migrate |
| `SUPABASE_URL` | URL du projet Supabase, utilisée par le stockage des images |
| `SUPABASE_STORAGE_BUCKET` | Bucket public des images d'annonces |
| `SUPABASE_S3_ENDPOINT` | Endpoint S3 du projet Supabase Storage |
| `SUPABASE_S3_REGION` | Région indiquée dans la configuration S3 du projet |
| `SUPABASE_S3_ACCESS_KEY_ID` | Identifiant S3 Supabase, côté serveur uniquement |
| `SUPABASE_S3_SECRET_ACCESS_KEY` | Clé secrète S3 Supabase, côté serveur uniquement |
| `SESSION_SECRET` | Secret HMAC-SHA256 des jetons de session (48 octets hex) |
| `AUTH_SECRET` | Secret HMAC des défis et jetons OTP |
| `MESSAGE_ENC_KEY` | Clé AES-256-GCM du chiffrement des messages au repos (32 octets hex) |
| `ADMIN_USERNAME` | Identifiant administrateur (aucun bouton public n'y mène) |
| `ADMIN_PASSWORD_HASH` | **Hachage scrypt** du mot de passe admin — jamais le mot de passe en clair |
| `ADMIN_EMAIL` | Gmail qui reçoit le code de connexion administrateur |
| `GMAIL_USER` | Compte Gmail qui envoie les messages Kosalisa |
| `GMAIL_APP_PASSWORD` | Mot de passe d'application Gmail, gardé uniquement dans `.env` |
| `SUPPORT_EMAIL` | Boîte Gmail qui reçoit les demandes envoyées depuis Kosalisa |
| `WEBAUTHN_RP_ID` / `WEBAUTHN_ORIGIN` | Domaine HTTPS requis pour enregistrer les passkeys (localhost en développement) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Clé publique VAPID utilisée par le navigateur pour s'abonner au push |
| `VAPID_PRIVATE_KEY` | Clé VAPID privée, conservée uniquement côté serveur |
| `VAPID_SUBJECT` | Contact technique VAPID, au format `mailto:` |

Les OTP de compte et d'administration sont envoyés par Gmail à l'adresse Gmail du compte. Le code comporte 4 chiffres, expire après 5 minutes, est à usage unique, et n'est jamais renvoyé au navigateur ni écrit dans les journaux. L'envoi est limité par adresse et par adresse IP. Pour Gmail, utilisez un **mot de passe d'application** avec la validation en deux étapes activée; un mot de passe de connexion classique ne fonctionne généralement pas avec SMTP.

Pour Vercel, définir toutes les variables de ce tableau dans **Settings → Environment Variables**, en particulier les secrets DB/Supabase, `SESSION_SECRET`, `AUTH_SECRET`, `MESSAGE_ENC_KEY`, l'accès Gmail, les valeurs admin, les clés VAPID et le domaine de passkey. Dans Supabase, activer le protocole S3 dans **Storage → Configuration → S3**, puis créer une paire Access Key ID / Secret Access Key. Copier ces deux valeurs dans les variables S3. Elles autorisent l'accès complet au stockage et restent uniquement côté serveur; ne jamais les préfixer avec `NEXT_PUBLIC_`. Vérifier `SUPABASE_S3_REGION` et l'endpoint affichés par Supabase. Remplacer `WEBAUTHN_RP_ID`/`WEBAUTHN_ORIGIN` de localhost par le domaine HTTPS Vercel. Les changements de variables demandent un nouveau déploiement. Lancer `npm run db:deploy` avant de servir une version qui dépend d'une migration.

Pour remplacer le mot de passe admin sans changer le nom d'utilisateur (`kosalisa.cd`), lancer `npm run admin:hash` dans un terminal interactif. Saisir le nouveau mot de passe à l'aveugle, puis copier uniquement la ligne `ADMIN_PASSWORD_HASH=...` dans `.env` et dans Vercel. Ne jamais ajouter le mot de passe en clair au dépôt.

Les notifications push demandent un abonnement par appareil et une paire de clés VAPID. Générez-la avec `npx web-push generate-vapid-keys` puis placez la clé publique et la clé privée dans les variables ci-dessus. Le navigateur doit autoriser Kosalisa et prendre en charge les notifications push; sur iPhone, l'app doit être ajoutée à l'écran d'accueil.

Génération d'un hachage administrateur (à exécuter hors dépôt) :

```bash
node -e "const c=require('crypto');const s=c.randomBytes(16).toString('hex');const h=c.scryptSync(process.argv[1],s,64,{N:16384,r:8,p:1}).toString('hex');console.log('scrypt.'+s+'.'+h)" 'VOTRE_MOT_DE_PASSE'
```

Le format utilise `.` comme séparateur (aucun `$`) afin d'éviter toute interpolation par les gestionnaires d'environnement (dotenv-expand). `.env` est exclu du dépôt via `.gitignore` ; `.env.example` documente les clés sans valeurs.

## 3. Accès administrateur (sans entrée visible)

L'espace admin n'a **aucun bouton** dans l'interface publique. Il s'ouvre uniquement depuis l'écran de connexion standard : saisir l'`ADMIN_USERNAME` et le mot de passe correspondant au `ADMIN_PASSWORD_HASH`, puis valider le **code OTP à 4 chiffres envoyé par Gmail** (2FA obligatoire). La session admin expire après **15 minutes** d'inactivité ; chaque étape est journalisée dans l'audit.

Console : tableau de bord analytique (KPIs + séries 7 jours), gestion des utilisateurs (suspension/bannissement), validation KYC, modération des annonces et de la messagerie, litiges & remboursements, grille tarifaire et commissions, diffusion de notifications, journal d'audit immuable. Le code 2FA de l'administrateur est envoyé au Gmail configuré.

## 4. Architecture

- **Next.js 16 App Router + TypeScript strict** — une seule page utilisateur (`/`), navigation par état (Zustand) ; toutes les mutations passent par des routes `app/api/**` (aucune Server Action).
- **Prisma + PostgreSQL (Supabase)** — modèles : User, Car, Favorite, Order, Rental, Ride, Message, Review, Notification, AuditLog, Setting.
- **Sécurité** : mots de passe hachés (scrypt, salt unique, comparaison à temps constant), jetons signés HMAC-SHA256 avec audiences séparées (utilisateur / admin), cookies httpOnly, rate limiting + verrouillage progressif anti-bruteforce, messages chiffrés AES-256-GCM au repos, journal d'audit immuable, RGPD (export JSON, suppression de compte dans l'app), validation et sanitisation systématiques côté serveur.
- **PWA offline-first** : manifest (`cd.henobuild.kosalisa`), service worker (cache statique, réseau-d'abord pour l'API, fallback coquille), file de synchronisation locale rejouée au retour du réseau, indicateur de statut réseau, splash + icônes toutes tailles générées depuis le logo officiel.
- **Design** : fond blanc et mode clair par défaut, accents marine/bleu/or/rouge dérivés du logo, mode sombre facultatif, animations Framer Motion, composants shadcn/ui, zones tactiles ≥ 44 px, safe areas iOS, contraste WCAG AA, lecteur d'écran (`aria-live`, rôles, libellés).

## 5. Comptes de démonstration

| Rôle | Identifiant | Mot de passe |
|---|---|---|
| Passager | `client@demo.cd` | `Demo1234!` |
| Chauffeur (KYC approuvé, en ligne) | `driver@demo.cd` | `Demo1234!` |

Ces identifiants sont destinés à la démonstration uniquement ; remplacer les données via `scripts/seed.ts` en production.

## 6. Publication (conteneur natif App Store / Play Store)

- Conformité intégrée : politique de confidentialité, CGU/CGV, mentions légales et à-propos accessibles dans l'app (Profil → Légal) ; suppression de compte et export RGPD dans l'app ; bouton SOS ; permissions justifiées (aucune permission native demanding background location).
- Assets à fournir au wrapper : `public/icons/*` (192, 512, maskable), `apple-touch-icon.png`, splash `public/logo.png`, thème `#ffffff`, display standalone, orientation portrait.
- Checklists Apple/Google : politique de confidentialité hébergée, formulaire Data Safety (aucune donnée vendue), justification des permissions, capture d'écran par module, compte de suppression testable par la review team.

## 7. Scripts utiles

```bash
npm run lint          # ESLint
npx tsc --noEmit      # vérification TypeScript
bun scripts/make-icons.mjs  # régénère icônes PWA depuis upload/logo officiel
bun scripts/seed.ts   # réinitialise les données de démonstration
```

---

*© HenoBuild Entreprise — Tous droits réservés. Kosalisa™ est une marque déposée de HenoBuild Entreprise.*
