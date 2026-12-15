package hx

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRefuseAgent(t *testing.T) {
	ok := Result{"Ownership can only be transferred by a person.", "person-only"}
	tests := []struct {
		name       string
		header     string
		res        Result
		refused    bool
		wantErr    error
		wantStatus int
		wantResult string
	}{
		{"person", "", ok, false, nil, 200, ""},
		{"other value", "page", ok, false, nil, 200, ""},
		{"agent", "agent", ok, true, nil, 403,
			`{"message":"Ownership can only be transferred by a person.","code":"person-only"}`},
		{"result too long still refuses", "agent", Result{Message: strings.Repeat("a", 4000)}, true, ErrResultTooLong, 403, ""},
		{"no message still refuses", "agent", Result{}, true, ErrNoMessage, 403, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodPost, "/", nil)
			if tt.header != "" {
				r.Header.Set(RequestHeader, tt.header)
			}
			w := httptest.NewRecorder()
			w.Header().Set("Vary", "Accept-Encoding")
			refused, err := RefuseAgent(w, r, tt.res)
			if refused != tt.refused || !errors.Is(err, tt.wantErr) {
				t.Fatalf("RefuseAgent = %v, %v; want %v, %v", refused, err, tt.refused, tt.wantErr)
			}
			res := w.Result()
			if res.StatusCode != tt.wantStatus {
				t.Errorf("status = %d, want %d", res.StatusCode, tt.wantStatus)
			}
			if got := res.Header.Get(ResultHeader); got != tt.wantResult {
				t.Errorf("result = %s, want %s", got, tt.wantResult)
			}
			if got := strings.Join(res.Header.Values("Vary"), ", "); got != "Accept-Encoding, HX-Handrail" {
				t.Errorf("Vary = %q on a response that depends on the header", got)
			}
			if got := res.Header.Get("HX-Reswap"); (got == "none") != tt.refused {
				t.Errorf("HX-Reswap = %q", got)
			}
			if w.Body.Len() != 0 {
				t.Errorf("body = %q, want none", w.Body)
			}
		})
	}
}

func TestRefuseDropsAnEarlierResult(t *testing.T) {
	w := httptest.NewRecorder()
	w.Header().Set(ResultHeader, `{"message":"Saved."}`)
	if err := Refuse(w, Result{}); !errors.Is(err, ErrNoMessage) {
		t.Fatalf("err = %v", err)
	}
	if got := w.Header().Get(ResultHeader); got != "" {
		t.Errorf("a refusal carries an earlier result: %s", got)
	}
}

func ExampleRefuseAgent() {
	transfer := func(w http.ResponseWriter, r *http.Request) {
		// Authorize the request here first, whoever sent it.
		refused, err := RefuseAgent(w, r, Result{Message: "Only a person can do this.", Code: "person-only"})
		if err != nil {
			fmt.Println("result not sent:", err)
		}
		if refused {
			return
		}
		fmt.Fprint(w, "Transferred.")
	}

	r := httptest.NewRequest(http.MethodPost, "/transfer", nil)
	r.Header.Set(RequestHeader, "agent")
	w := httptest.NewRecorder()
	transfer(w, r)
	fmt.Println(w.Code, w.Header().Get(ResultHeader))
	// Output: 403 {"message":"Only a person can do this.","code":"person-only"}
}
