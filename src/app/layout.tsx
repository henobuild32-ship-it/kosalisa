import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

// Police manuscrite : pile locale (aucune dependance reseau au rendu)
const SCRIPT_FONT_STACK = "'Dancing Script', 'Segoe Script', 'Brush Script MT', cursive";

export const metadata: Metadata = {
  title: {
    default: "Kosalisa — Bougez, Achetez, Vendez",
    template: "%s | Kosalisa",
  },
  description:
    "Kosalisa : super-application de mobilite et de commerce automobile en RDC. Vente de voitures, location avec calendrier et courses VTC a la demande. Une solution de HenoBuild Entreprise.",
  applicationName: "Kosalisa",
  keywords: [
    "Kosalisa",
    "HenoBuild",
    "VTC Kinshasa",
    "location de voitures RDC",
    "vente de voitures Congo",
    "chauffeur a la demande",
    "PWA mobilite",
  ],
  authors: [{ name: "HenoBuild Entreprise" }],
  creator: "HenoBuild Entreprise",
  publisher: "HenoBuild Entreprise",
  manifest: "/manifest.webmanifest",
  formatDetection: { telephone: false },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Kosalisa",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "Kosalisa — Bougez, Achetez, Vendez",
    description:
      "Super-application de mobilite : vente de voitures, location et courses VTC. Fierement Congolaise.",
    siteName: "Kosalisa",
    type: "website",
    locale: "fr_CD",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: "cover",
};

/**
 * Garde anti-corruption du DOM.
 * Certains navigateurs (extensions) injectent des attributs (bis_size,
 * __processed_*) dans le HTML rendu par le serveur avant l'hydratation React,
 * ce qui declenche des erreurs "hydrated but some attributes didn't match".
 * Ce script s'execute avant le chargement de React : il supprime ces
 * attributs et surveille le document pour les retirer en continu.
 */
const DOM_GUARD = `(function(){try{var re=/^(bis_|__processed_)/;function clean(el){if(!el||!el.removeAttribute)return;var a=el.attributes;for(var i=a.length-1;i>=0;i--){if(re.test(a[i].name))el.removeAttribute(a[i].name)}}function scan(n){if(!n||n.nodeType!==1)return;clean(n);if(n.querySelectorAll){var t=n.querySelectorAll("*");for(var i=0;i<t.length;i++)clean(t[i])}}var o=new MutationObserver(function(m){for(var i=0;i<m.length;i++){var u=m[i];if(u.type==="attributes")clean(u.target);else if(u.type==="childList"){var n=u.addedNodes;for(var j=0;j<n.length;j++)scan(n[j])}}});if(document.documentElement){scan(document.documentElement);o.observe(document.documentElement,{childList:true,subtree:true,attributes:true})}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="antialiased bg-background text-foreground"
        style={{ "--font-script": SCRIPT_FONT_STACK } as React.CSSProperties}
      >
        <script dangerouslySetInnerHTML={{ __html: DOM_GUARD }} />
        {children}
        <Toaster />
      </body>
    </html>
  );
}
