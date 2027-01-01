# SeatRush

High-concurrency event ticketing and reservation engine built to survive flash sales without overselling.

## Language

### Event & Inventory

**Event**:
A scheduled live gathering with a fixed sale window and a single venue layout.
_Avoid_: Show, concert, listing

**Venue**:
The physical or logical layout containing all Sections and Seats for an Event.
_Avoid_: Location, stadium, arena

**Section**:
A named seating area or price tier within a Venue (for example, VIP, Floor, Balcony).
_Avoid_: Zone, tier, category

**Seat**:
The smallest individually purchasable unit in an Event, with a unique label inside its Section and exactly one lifecycle state (`available`, `held`, `sold`).
_Avoid_: Ticket slot, spot, inventory item

### Waiting Room & Admission

**Queue Entry**:
A buyer's ordered place in an Event's Virtual Waiting Room before they are permitted to browse or hold Seats.
_Avoid_: Ticket number, waiting slot

**Admission Token**:
A short-lived, single-buyer cryptographic pass issued when a Queue Entry reaches the front, required to call hold and checkout endpoints.
_Avoid_: Queue cookie, bypass key, access code

### Reservation & Fulfillment

**Hold**:
A time-bounded claim on one or more Seats granted exclusively to one buyer while they complete payment.
_Avoid_: Lock, cart item, soft booking

**Reservation**:
The stateful booking record linking a buyer, a set of Held Seats, an expiration deadline, and a payment outcome.
_Avoid_: Order, booking, cart

**Expiration**:
The automatic release of an unpaid Reservation and its Seats back to `available` once its deadline passes.
_Avoid_: Timeout cleanup, TTL drop

**Ticket**:
The immutable proof of ownership issued to a buyer after a Reservation's payment succeeds.
_Avoid_: Receipt, confirmation, pass

### Payment & Recovery

**Idempotency Key**:
A client- or provider-supplied unique token that guarantees a repeated write or webhook produces the same outcome at most once.
_Avoid_: Dedup token, request hash

**Reconciliation**:
The background verification process that resolves mismatches between SeatRush's Reservation state and the payment provider's settled charge state.
_Avoid_: Sync job, audit retry
