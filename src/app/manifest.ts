import type { MetadataRoute } from "next";

// Manifest PWA Kosalisa - Identifiant : cd.henobuild.kosalisa
// (c) HenoBuild Entreprise - Tous droits reserves.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "cd.henobuild.kosalisa",
    name: "Kosalisa — Bougez, Achetez, Vendez",
    short_name: "Kosalisa",
    description:
      "Super-application de mobilite et de commerce automobile : vente de voitures, location avec calendrier et courses VTC a la demande. Une solution de HenoBuild Entreprise.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    lang: "fr",
    dir: "ltr",
    categories: ["travel", "shopping", "navigation"],
    prefer_related_applications: false,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "Commander une course",
        short_name: "Course",
        url: "/?tab=ride",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Catalogue de voitures",
        short_name: "Vente",
        url: "/?tab=market",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
    ],
  };
}
