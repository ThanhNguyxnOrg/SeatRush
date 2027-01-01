export interface EventItem {
  id: string;
  slug: string;
  name: string;
  venue_name: string;
  starts_at: string;
  sale_starts_at: string;
  status: string;
}

export interface SectionItem {
  id: string;
  name: string;
  price_cents: number;
  currency: string;
  sort_order: number;
}

export interface SeatView {
  id: string;
  section_id: string;
  row_label: string;
  seat_number: number;
  label: string;
  status: "available" | "held" | "sold";
}

export interface SeatMapResponse {
  event: EventItem;
  sections: SectionItem[];
  seats: SeatView[];
}

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

export function formatMoney(cents: number, currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(cents / 100);
}
