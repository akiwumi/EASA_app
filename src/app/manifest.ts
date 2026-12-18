import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Flight Lyceum",
    short_name: "Flight Lyceum",
    description:
      "EASA compliance and training platform for Approved Training Organisations.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#1f3434",
    theme_color: "#1f3434",
    categories: ["business", "education", "productivity"],
    lang: "en-GB",
    icons: [
      {
        src: "/images/flight-lyceum-logo.png",
        sizes: "968x514",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/images/flight-lyceum-logo.png",
        sizes: "968x514",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Home",
        short_name: "Home",
        description: "See what is new and what needs a decision",
        url: "/dashboard",
      },
      {
        name: "Inbox",
        short_name: "Inbox",
        description: "Review suggested changes to your manuals",
        url: "/inbox",
      },
      {
        name: "Manuals",
        short_name: "Manuals",
        description: "Open and download your manuals",
        url: "/manuals",
      },
      {
        name: "Training",
        short_name: "Training",
        description: "Programmes, reading and sign-offs",
        url: "/training/programmes",
      },
    ],
    screenshots: [
      {
        src: "/images/dashboard-overview.jpg",
        sizes: "1280x800",
        type: "image/jpeg",
        form_factor: "wide",
        label: "Compliance dashboard",
      },
      {
        src: "/images/mobile-student-view.jpg",
        sizes: "390x844",
        type: "image/jpeg",
        form_factor: "narrow",
        label: "Student reading view on mobile",
      },
    ],
  };
}
