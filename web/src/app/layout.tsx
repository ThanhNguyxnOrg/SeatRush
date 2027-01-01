import type { Metadata } from "next";
import { Chivo_Mono } from "next/font/google";
import "./globals.css";

const chivoMono = Chivo_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "800"],
  variable: "--font-chivo-mono",
});

export const metadata: Metadata = {
  title: "SeatRush — High-Concurrency Event Ticketing Engine",
  description:
    "Open-source ticketing engine in Go using PostgreSQL atomic reservations, a Redis FIFO waiting room, and NATS JetStream recovery workers.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={chivoMono.variable}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
