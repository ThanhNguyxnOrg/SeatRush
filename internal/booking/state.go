package booking

type Status string

const (
	StatusPendingPayment    Status = "pending_payment"
	StatusPaymentProcessing Status = "payment_processing"
	StatusConfirmed         Status = "confirmed"
	StatusExpired           Status = "expired"
	StatusCancelled         Status = "cancelled"
	StatusFailed            Status = "failed"
	StatusRefundRequired    Status = "refund_required"
)

var allowedTransitions = map[Status]map[Status]bool{
	StatusPendingPayment: {
		StatusPaymentProcessing: true,
		StatusConfirmed:         true,
		StatusExpired:           true,
		StatusCancelled:         true,
		StatusFailed:            true,
	},
	StatusPaymentProcessing: {
		StatusConfirmed:      true,
		StatusExpired:        true,
		StatusFailed:         true,
		StatusRefundRequired: true,
	},
	StatusExpired: {
		StatusRefundRequired: true,
	},
	StatusConfirmed:      {},
	StatusCancelled:      {},
	StatusFailed:         {},
	StatusRefundRequired: {},
}

// CanTransition returns true iff moving a Reservation from `from` to `to` is valid.
func CanTransition(from, to Status) bool {
	next, ok := allowedTransitions[from]
	if !ok {
		return false
	}
	return next[to]
}
