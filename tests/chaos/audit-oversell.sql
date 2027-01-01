-- Returns 0 rows iff the zero-overselling invariant holds.
SELECT seat_id, COUNT(*) AS active_owners
FROM reservation_items
WHERE active = true
GROUP BY seat_id
HAVING COUNT(*) > 1;
