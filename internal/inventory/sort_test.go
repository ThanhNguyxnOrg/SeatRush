package inventory

import (
	"testing"

	"github.com/google/uuid"
)

func TestSortAndDedupeSeatIDs(t *testing.T) {
	a := uuid.MustParse("00000000-0000-0000-0000-000000000001")
	b := uuid.MustParse("00000000-0000-0000-0000-000000000002")
	c := uuid.MustParse("00000000-0000-0000-0000-000000000003")

	got := SortAndDedupeSeatIDs([]uuid.UUID{c, a, b, a, c})
	if len(got) != 3 {
		t.Fatalf("expected 3 unique seats, got %d", len(got))
	}
	if got[0] != a || got[1] != b || got[2] != c {
		t.Fatalf("unexpected order: %v", got)
	}
}
