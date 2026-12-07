import type { Metadata, Viewport } from "next";

// Root layout for the staff-only operations pages (/dispatch). Kept apart from the public site's
// layout so the homepage design kit doesn't load here. Styles: public/ops/ops.css.
export const metadata: Metadata = {
  title: "Dispatch board",
  robots: { index: false, follow: false },
  icons: { icon: { url: "/favicon.svg", type: "image/svg+xml" } },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f6f2",
};

export default function OpsLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Red+Hat+Display:wght@500;700&family=Red+Hat+Text:wght@400;500;600&display=swap"
        />
        <link rel="stylesheet" href="/ops/leaflet.css" />
        <link rel="stylesheet" href="/ops/ops.css" />
      </head>
      <body className="ops">{children}</body>
    </html>
  );
}
