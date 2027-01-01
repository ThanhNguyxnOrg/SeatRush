package gateway

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

var (
	ErrMissingToken  = errors.New("missing admission token")
	ErrInvalidToken  = errors.New("invalid admission token")
	ErrExpiredToken  = errors.New("admission token expired")
	ErrTokenMismatch = errors.New("admission token does not match user or event")
)

type AdmissionClaims struct {
	UserID  string `json:"uid"`
	EventID string `json:"eid"`
	Exp     int64  `json:"exp"`
}

// TokenSigner signs and verifies short-lived HMAC-SHA256 Admission Tokens.
type TokenSigner struct {
	secret []byte
	now    func() time.Time
}

func NewTokenSigner(secret string) *TokenSigner {
	return &TokenSigner{
		secret: []byte(secret),
		now:    time.Now,
	}
}

func (s *TokenSigner) Sign(userID, eventID string, ttl time.Duration) (string, error) {
	claims := AdmissionClaims{
		UserID:  userID,
		EventID: eventID,
		Exp:     s.now().UTC().Add(ttl).Unix(),
	}
	payload, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}
	encoded := base64.RawURLEncoding.EncodeToString(payload)
	sig := s.computeMAC(encoded)
	return encoded + "." + base64.RawURLEncoding.EncodeToString(sig), nil
}

func (s *TokenSigner) Verify(token, expectedUserID, expectedEventID string) (AdmissionClaims, error) {
	if token == "" {
		return AdmissionClaims{}, ErrMissingToken
	}
	parts := strings.Split(token, ".")
	if len(parts) != 2 {
		return AdmissionClaims{}, ErrInvalidToken
	}

	gotSig, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return AdmissionClaims{}, ErrInvalidToken
	}
	if !hmac.Equal(gotSig, s.computeMAC(parts[0])) {
		return AdmissionClaims{}, ErrInvalidToken
	}

	payload, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return AdmissionClaims{}, ErrInvalidToken
	}

	var claims AdmissionClaims
	if err := json.Unmarshal(payload, &claims); err != nil {
		return AdmissionClaims{}, ErrInvalidToken
	}
	if s.now().UTC().Unix() > claims.Exp {
		return AdmissionClaims{}, ErrExpiredToken
	}
	if claims.UserID != expectedUserID || (expectedEventID != "" && claims.EventID != expectedEventID) {
		return AdmissionClaims{}, ErrTokenMismatch
	}
	return claims, nil
}

func (s *TokenSigner) computeMAC(data string) []byte {
	h := hmac.New(sha256.New, s.secret)
	h.Write([]byte(data))
	return h.Sum(nil)
}
