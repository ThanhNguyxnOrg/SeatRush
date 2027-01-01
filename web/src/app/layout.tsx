import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SeatRush — Live Event Ticketing Engine",
  description:
    "High-concurrency event ticketing built in Go with PostgreSQL atomic reservations, a Redis FIFO waiting room, and NATS JetStream recovery workers.",
  openGraph: {
    title: "SeatRush — Live Event Ticketing Engine",
    description:
      "Survive flash sales without overselling. Go, PostgreSQL, Redis, NATS JetStream.",
    images: [{ url: "/social-preview.png", width: 1280, height: 640, alt: "SeatRush" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "SeatRush — Live Event Ticketing Engine",
    images: ["/social-preview.png"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Anybody:wdth,wght@100..150,900&family=Archivo:wght@400;600&family=Archivo+Narrow:wght@600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
