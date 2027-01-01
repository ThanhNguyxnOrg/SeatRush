import type { EventItem, SeatMapResponse, SeatView, SectionItem } from "./types";

export const DEMO_EVENT: EventItem = {
  id: "seatrush-launch-concert",
  slug: "seatrush-launch-concert",
  name: "SeatRush Launch Concert",
  venue_name: "Grand Arena",
  starts_at: "2027-02-14T20:00:00Z",
  sale_starts_at: "2027-01-01T10:00:00Z",
  status: "on_sale",
};

export const DEMO_SECTIONS: SectionItem[] = [
  { id: "sec-vip", name: "VIP", price_cents: 18000, currency: "USD", sort_order: 1 },
  { id: "sec-floor", name: "Floor", price_cents: 11000, currency: "USD", sort_order: 2 },
  { id: "sec-balcony", name: "Balcony", price_cents: 6500, currency: "USD", sort_order: 3 },
];

export function buildDemoSeatMap(): SeatMapResponse {
  const seats: SeatView[] = [];
  const layouts = [
    { sec: "sec-vip", rows: 3, perRow: 12 },
    { sec: "sec-floor", rows: 5, perRow: 14 },
    { sec: "sec-balcony", rows: 4, perRow: 16 },
  ];

  // Deterministic pseudo-random pattern so SSR & client match without hydration warnings.
  let idx = 0;
  for (const layout of layouts) {
    for (let r = 0; r < layout.rows; r++) {
      const rowLabel = String.fromCharCode(65 + r);
      for (let n = 1; n <= layout.perRow; n++) {
        idx++;
        let status: SeatView["status"] = "available";
        if (idx % 9 === 0 || idx % 13 === 0) status = "sold";
        else if (idx % 11 === 0) status = "held";
        seats.push({
          id: `${layout.sec}-${rowLabel}-${n}`,
          section_id: layout.sec,
          row_label: rowLabel,
          seat_number: n,
          label: `${rowLabel}-${n}`,
          status,
        });
      }
    }
  }

  return { event: DEMO_EVENT, sections: DEMO_SECTIONS, seats };
}
