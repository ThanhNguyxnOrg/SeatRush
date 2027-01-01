package gateway

import (
	"errors"
	"testing"
	"time"
)

func TestAdmissionTokenSignAndVerify(t *testing.T) {
	signer := NewTokenSigner("super-secret-test-key")
	base := time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)
	signer.now = func() time.Time { return base }

	tok, err := signer.Sign("user-1", "event-1", 5*time.Minute)
	if err != nil {
		t.Fatalf("Sign error: %v", err)
	}

	if _, err := signer.Verify(tok, "user-1", "event-1"); err != nil {
		t.Fatalf("expected valid token, got %v", err)
	}
	if _, err := signer.Verify(tok, "user-2", "event-1"); !errors.Is(err, ErrTokenMismatch) {
		t.Fatalf("expected ErrTokenMismatch for wrong user, got %v", err)
	}
	if _, err := signer.Verify(tok, "user-1", "event-2"); !errors.Is(err, ErrTokenMismatch) {
		t.Fatalf("expected ErrTokenMismatch for wrong event, got %v", err)
	}
	if _, err := signer.Verify(tok+"tamper", "user-1", "event-1"); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("expected ErrInvalidToken for tampered token, got %v", err)
	}

	signer.now = func() time.Time { return base.Add(6 * time.Minute) }
	if _, err := signer.Verify(tok, "user-1", "event-1"); !errors.Is(err, ErrExpiredToken) {
		t.Fatalf("expected ErrExpiredToken, got %v", err)
	}
}
