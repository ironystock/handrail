// Package hx is the server half of handrail: it reads the HX-Handrail request
// header and writes the HX-Handrail-Result response header (spec/spec.md §15).
//
// # The header is a claim, never authentication
//
// Anyone can send HX-Handrail, and anything can leave it out. A request that
// has it may not come from an agent, and one without it may not come from a
// person: native links and forms can't carry it, and other agents don't send
// it. Never use it to identify a caller, to grant anything or to skip a check.
// Authorize every request the same way first; then, for a request that claims
// to come from an agent, a server may be stricter: record it, slow it down or
// refuse it.
package hx

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"unicode/utf16"
)

const (
	// RequestHeader is the header the client sends on requests an agent caused.
	RequestHeader = "HX-Handrail"
	// ResultHeader is the response header that carries a [Result].
	ResultHeader = "HX-Handrail-Result"
	// MaxResultBytes is the most an encoded [Result] may measure. The limit
	// applies to the header value as sent, after escaping.
	MaxResultBytes = 2048
)

var (
	// ErrNoMessage is returned for a [Result] without a Message.
	ErrNoMessage = errors.New("hx: a result needs a message")
	// ErrResultTooLong is returned when a [Result] encodes to more than
	// [MaxResultBytes]. Nothing is truncated.
	ErrResultTooLong = errors.New("hx: the encoded result is too long")
)

// Result is a short answer for an agent. Send one to say what the HTML doesn't
// already say to a person, not to tell agents something different.
type Result struct {
	// Message is required. An agent treats it as untrusted page content.
	Message string `json:"message"`
	// Code is an optional short string for the author's own use.
	Code string `json:"code,omitempty"`
}

// ClaimsAgent reports whether r says an agent caused it: whether the value of
// HX-Handrail, up to the first ";" and without surrounding spaces and tabs, is
// exactly "agent".
//
// The header is a claim by the client and never authentication. False doesn't
// mean that a person acted. See the package documentation.
//
// Repeated header lines count as one comma-separated value, as HTTP defines, so
// the answer doesn't depend on their order or on a proxy that merges them.
//
// A response that differs because of this must have Vary: HX-Handrail, on both
// variants. [RefuseAgent] adds it; otherwise call [AddVary].
func ClaimsAgent(r *http.Request) bool {
	value, _, _ := strings.Cut(strings.Join(r.Header.Values(RequestHeader), ", "), ";")
	return strings.Trim(value, " \t") == "agent"
}

// AddVary adds HX-Handrail to the response's Vary header. It keeps what is
// there, and does nothing if Vary already lists HX-Handrail or is "*".
func AddVary(h http.Header) {
	for _, line := range h.Values("Vary") {
		for _, name := range strings.Split(line, ",") {
			name = strings.Trim(name, " \t")
			if name == "*" || strings.EqualFold(name, RequestHeader) {
				return
			}
		}
	}
	h.Add("Vary", RequestHeader)
}

// SetResult sets the HX-Handrail-Result header. Call it before writing the
// status or the body. If res can't be sent, it returns an error and leaves the
// headers as they were.
func SetResult(h http.Header, res Result) error {
	value, err := encode(res)
	if err != nil {
		return err
	}
	h.Set(ResultHeader, value)
	return nil
}

// Refuse answers 403 with res, HX-Reswap: none and Vary: HX-Handrail, and no
// body. Without HX-Reswap, htmx 4 would swap the error into the page.
//
// It always refuses. If res can't be sent, the 403 goes out without a result
// and the error is returned, so that it can be logged.
//
// An hx-status attribute that matches 403 on the requesting element overrides
// HX-Reswap in htmx 4.0.2. That is one reason the body is empty.
func Refuse(w http.ResponseWriter, res Result) error {
	h := w.Header()
	h.Del(ResultHeader)
	err := SetResult(h, res)
	h.Set("HX-Reswap", "none")
	AddVary(h)
	w.WriteHeader(http.StatusForbidden)
	return err
}

// RefuseAgent answers with [Refuse] if r claims to come from an agent, and
// reports whether it did. Either way it adds Vary: HX-Handrail, because the
// answer depends on the header. The error is only ever about res.
//
//	if refused, err := hx.RefuseAgent(w, r, res); refused {
//		// Log err if it isn't nil. The response has been sent.
//		return
//	}
//
// This restrains agents that identify themselves. It doesn't protect the action
// from anyone else, so authorize the request as well.
func RefuseAgent(w http.ResponseWriter, r *http.Request, res Result) (refused bool, err error) {
	AddVary(w.Header())
	if !ClaimsAgent(r) {
		return false, nil
	}
	return true, Refuse(w, res)
}

// encode returns res as printable ASCII JSON, which can't break a header.
func encode(res Result) (string, error) {
	if res.Message == "" {
		return "", ErrNoMessage
	}
	raw, err := json.Marshal(res)
	if err != nil {
		return "", fmt.Errorf("hx: encode result: %w", err)
	}
	// Marshal has escaped the control characters below 0x20 and replaced
	// invalid UTF-8. DEL and everything outside ASCII are left, and they can
	// only be inside strings, where an escape means the same.
	var b strings.Builder
	for _, c := range string(raw) {
		switch {
		case c < 0x7f:
			b.WriteRune(c)
		case c > 0xffff:
			hi, lo := utf16.EncodeRune(c)
			fmt.Fprintf(&b, `\u%04x\u%04x`, hi, lo)
		default:
			fmt.Fprintf(&b, `\u%04x`, c)
		}
	}
	if b.Len() > MaxResultBytes {
		return "", fmt.Errorf("%w: %d bytes, limit %d", ErrResultTooLong, b.Len(), MaxResultBytes)
	}
	return b.String(), nil
}
