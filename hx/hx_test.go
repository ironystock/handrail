package hx

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

func TestClaimsAgent(t *testing.T) {
	tests := []struct {
		name  string
		lines []string
		want  bool
	}{
		{"absent", nil, false},
		{"agent", []string{"agent"}, true},
		{"spaces and tabs", []string{" \tagent\t "}, true},
		{"reserved part ignored", []string{"agent; approved=yes"}, true},
		{"space before semicolon", []string{"agent ;x"}, true},
		{"comma in reserved part", []string{"agent;a, b"}, true},
		{"empty", []string{""}, false},
		{"only a reserved part", []string{";agent"}, false},
		{"other value", []string{"page"}, false},
		{"other case", []string{"Agent"}, false},
		{"prefix", []string{"agents"}, false},
		{"quoted", []string{`"agent"`}, false},
		{"merged by fetch", []string{"page, agent"}, false},
		{"merged, agent first", []string{"agent, page"}, false},
		{"two lines", []string{"page", "agent"}, false},
		{"two lines, agent first", []string{"agent", "page"}, false},
		{"no-break space", []string{"\u00a0agent"}, false},
		{"NUL", []string{"agent\x00"}, false},
		{"line break", []string{"agent\r\nX-Evil: 1"}, false},
		{"long", []string{strings.Repeat("agent", 10000)}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodPost, "/", nil)
			for _, line := range tt.lines {
				r.Header.Add("hx-handrail", line)
			}
			if got := ClaimsAgent(r); got != tt.want {
				t.Errorf("ClaimsAgent(%q) = %v, want %v", tt.lines, got, tt.want)
			}
		})
	}
}

func TestAddVary(t *testing.T) {
	tests := []struct {
		name     string
		in, want []string
	}{
		{"none", nil, []string{"HX-Handrail"}},
		{"keeps others", []string{"Accept-Encoding"}, []string{"Accept-Encoding", "HX-Handrail"}},
		{"no duplicate", []string{"HX-Handrail"}, []string{"HX-Handrail"}},
		{"any case, in a list", []string{"Accept, hx-handrail"}, []string{"Accept, hx-handrail"}},
		{"on a later line", []string{"Accept", "HX-HANDRAIL"}, []string{"Accept", "HX-HANDRAIL"}},
		{"star", []string{"*"}, []string{"*"}},
		{"similar name", []string{"HX-Handrail-Result"}, []string{"HX-Handrail-Result", "HX-Handrail"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := http.Header{}
			for _, v := range tt.in {
				h.Add("Vary", v)
			}
			AddVary(h)
			AddVary(h)
			if got := h.Values("Vary"); !slices.Equal(got, tt.want) {
				t.Errorf("Vary = %q, want %q", got, tt.want)
			}
		})
	}
}

func TestSetResult(t *testing.T) {
	tests := []struct {
		name string
		res  Result
		want string // the exact header value; "" to check only the round trip
	}{
		{"spec example", Result{"Saved. The project is now Atlas demo.", "saved"},
			`{"message":"Saved. The project is now Atlas demo.","code":"saved"}`},
		{"no code", Result{Message: "Done."}, `{"message":"Done."}`},
		{"accent", Result{Message: "Caf\u00e9"}, `{"message":"Caf\u00e9"}`},
		{"emoji is a surrogate pair", Result{Message: "ok \U0001F44D"}, `{"message":"ok \ud83d\udc4d"}`},
		{"header injection", Result{Message: "a\r\nSet-Cookie: x=1"}, `{"message":"a\r\nSet-Cookie: x=1"}`},
		{"DEL", Result{Message: "a\x7fb"}, `{"message":"a\u007fb"}`},
		{"line separator", Result{Message: "a\u2028b"}, `{"message":"a\u2028b"}`},
		{"quotes and backslash", Result{Message: `"\"`}, `{"message":"\"\\\""}`},
		{"CJK code", Result{Message: "x", Code: "\u4fdd\u5b58"}, `{"message":"x","code":"\u4fdd\u5b58"}`},
		{"markup", Result{Message: "<b>&"}, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := http.Header{}
			if err := SetResult(h, tt.res); err != nil {
				t.Fatal(err)
			}
			got := h.Get("HX-Handrail-Result")
			if tt.want != "" && got != tt.want {
				t.Errorf("value = %s\nwant    %s", got, tt.want)
			}
			for i := range len(got) {
				if got[i] < 0x20 || got[i] > 0x7e {
					t.Errorf("byte %d is %#x, not printable ASCII", i, got[i])
				}
			}
			var back Result
			if err := json.Unmarshal([]byte(got), &back); err != nil || back != tt.res {
				t.Errorf("round trip = %+v, %v; want %+v", back, err, tt.res)
			}
		})
	}
}

func TestSetResultInvalidUTF8(t *testing.T) {
	h := http.Header{}
	if err := SetResult(h, Result{Message: "a\xffb"}); err != nil {
		t.Fatal(err)
	}
	if got, want := h.Get(ResultHeader), `{"message":"a\ufffdb"}`; got != want {
		t.Errorf("value = %s, want %s", got, want)
	}
}

func TestSetResultErrors(t *testing.T) {
	room := MaxResultBytes - len(`{"message":""}`)
	tests := []struct {
		name string
		res  Result
		want error
	}{
		{"exactly the limit", Result{Message: strings.Repeat("a", room)}, nil},
		{"one byte over", Result{Message: strings.Repeat("a", room+1)}, ErrResultTooLong},
		{"over only once escaped", Result{Message: strings.Repeat("\u4fdd", 400)}, ErrResultTooLong},
		{"long code", Result{Message: "x", Code: strings.Repeat("a", MaxResultBytes)}, ErrResultTooLong},
		{"no message", Result{Code: "saved"}, ErrNoMessage},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := http.Header{resultKey: {"before"}}
			if err := SetResult(h, tt.res); !errors.Is(err, tt.want) {
				t.Fatalf("err = %v, want %v", err, tt.want)
			}
			if tt.want != nil && h.Get(ResultHeader) != "before" {
				t.Errorf("header changed on error: %q", h.Get(ResultHeader))
			}
			if n := len(h.Get(ResultHeader)); tt.want == nil && n != MaxResultBytes {
				t.Errorf("length = %d, want %d", n, MaxResultBytes)
			}
		})
	}
}

// resultKey is ResultHeader as http.Header stores it.
var resultKey = http.CanonicalHeaderKey(ResultHeader)
