package booking

import "testing"

func TestCanTransition(t *testing.T) {
	cases := []struct {
		name string
		from Status
		to   Status
		want bool
	}{
		{"pending to processing", StatusPendingPayment, StatusPaymentProcessing, true},
		{"pending to expired", StatusPendingPayment, StatusExpired, true},
		{"processing to confirmed", StatusPaymentProcessing, StatusConfirmed, true},
		{"expired to refund_required", StatusExpired, StatusRefundRequired, true},
		{"expired to confirmed rejected", StatusExpired, StatusConfirmed, false},
		{"confirmed to expired rejected", StatusConfirmed, StatusExpired, false},
		{"confirmed to cancelled rejected", StatusConfirmed, StatusCancelled, false},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := CanTransition(tc.from, tc.to); got != tc.want {
				t.Fatalf("CanTransition(%s, %s) = %v, want %v", tc.from, tc.to, got, tc.want)
			}
		})
	}
}
