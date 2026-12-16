package main

import (
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// reply is a response with its body read.
type reply struct {
	*http.Response
	body string
}

// send makes a same-origin request, as the page's own htmx would. headers are
// name, value pairs. A nil form sends no body.
func send(t *testing.T, h http.Handler, method, target string, form url.Values, headers ...string) reply {
	t.Helper()
	r := httptest.NewRequest(method, target, strings.NewReader(form.Encode()))
	if form != nil {
		r.Header.Set("Content-Type", "application/x-www-form-urlencoded;charset=UTF-8")
	}
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	for i := 0; i+1 < len(headers); i += 2 {
		r.Header.Set(headers[i], headers[i+1])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	res := w.Result()
	body, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	return reply{res, string(body)}
}

// check fails unless the reply has the status and its body has each string. A
// string that starts with "!" must be absent.
func (r reply) check(t *testing.T, status int, want ...string) {
	t.Helper()
	if r.StatusCode != status {
		t.Errorf("status = %d, want %d\n%s", r.StatusCode, status, r.body)
	}
	for _, w := range want {
		if rest, not := strings.CutPrefix(w, "!"); not == strings.Contains(r.body, rest) {
			t.Errorf("body check %q failed:\n%s", w, r.body)
		}
	}
}

func newTest(t *testing.T) http.Handler {
	return newServer(filepath.Join(t.TempDir(), "absent.js"), "", false)
}

func TestHome(t *testing.T) {
	h := newTest(t)
	home := send(t, h, "GET", "/", nil)
	home.check(t, 200, `<tr id="issue-1">`, `<tr id="issue-5">`, `id="status" role="status"`,
		`hx-handrail:confirm="Deletes #1, `, `<dialog id="confirm" hx-handrail:hidden`, `hx-trigger="every 5s,`,
		`src="/js/htmx.min.js"`, `src="/js/app.js"`, "!hx-handrail.js", "!polyfill", "!demo-agent",
		`hx-handrail:tool="create_issue" hx-handrail:description="File a new issue`, `href="/demo"`)

	csp := home.Header.Get("Content-Security-Policy")
	if !strings.Contains(csp, "script-src 'self';") || strings.Contains(csp, "unsafe") {
		t.Errorf("CSP = %q", csp)
	}
	if again := send(t, newTest(t), "GET", "/", nil); again.body != home.body {
		t.Error("two fresh servers render different pages")
	}
	send(t, h, "GET", "/nothing", nil).check(t, 404)
}

// The CSP would block these, so they would be broken as well as forbidden.
func TestNoInlineCode(t *testing.T) {
	h := newTest(t)
	inline := regexp.MustCompile(`(?i)<script>|<script [^>]*>[^<]|<style|\sstyle=|\son[a-z]+=|hx-on|javascript:|js:`)
	decimal := regexp.MustCompile(`every \d*\.\d`)
	for _, path := range []string{"/", "/demo", "/issues/1", "/issues/1/edit", "/issues", "/activity"} {
		body := send(t, h, "GET", path, nil).body
		if m := inline.FindString(body); m != "" {
			t.Errorf("%s has inline code: %q", path, m)
		}
		if decimal.MatchString(body) {
			t.Errorf("%s polls at a decimal interval", path)
		}
	}
}

func TestAssets(t *testing.T) {
	script := filepath.Join(t.TempDir(), "hx-handrail.js")
	h := newServer(script, "", false)
	for path, contentType := range map[string]string{
		"/js/htmx.min.js": "text/javascript", "/js/app.js": "text/javascript", "/app.css": "text/css",
	} {
		res := send(t, h, "GET", path, nil)
		res.check(t, 200)
		if got := res.Header.Get("Content-Type"); !strings.HasPrefix(got, contentType) {
			t.Errorf("%s Content-Type = %q", path, got)
		}
	}
	sum := sha256.Sum256([]byte(send(t, h, "GET", "/js/htmx.min.js", nil).body))
	got := hex.EncodeToString(sum[:])
	readme, err := os.ReadFile("static/vendor/README.md")
	if err != nil {
		t.Fatal(err)
	}
	if got != "fd25ba3fe5e44768756f23862a6daa4f928192199a121e825e882e719bc8aabd" || !strings.Contains(string(readme), got) {
		t.Errorf("htmx.min.js has sha256 %s, not the recorded one", got)
	}
	send(t, h, "GET", "/favicon.ico", nil).check(t, 204)

	// The client is picked up as soon as it has been built.
	send(t, h, "GET", "/js/hx-handrail.js", nil).check(t, 404)
	if err := os.WriteFile(script, []byte("// built"), 0o600); err != nil {
		t.Fatal(err)
	}
	send(t, h, "GET", "/js/hx-handrail.js", nil).check(t, 200, "// built")
	body := send(t, h, "GET", "/", nil).body
	htmx, handrail, app := strings.Index(body, "htmx.min.js"), strings.Index(body, "hx-handrail.js"), strings.Index(body, "app.js")
	if htmx < 0 || handrail < htmx || app < handrail {
		t.Errorf("scripts load in the wrong order: htmx %d, handrail %d, app %d", htmx, handrail, app)
	}
}

func TestCrossOriginWritesAreRefused(t *testing.T) {
	tests := []struct {
		name         string
		site, origin string
		want         int
	}{
		{"same origin", "same-origin", "http://example.com", 200},
		{"typed by the person", "none", "", 200},
		{"cross-site", "cross-site", "http://evil.example", 403},
		{"same-site", "same-site", "http://sub.example.com", 403},
		{"unknown value", "other", "", 403},
		{"old browser, same origin", "", "http://example.com", 200},
		{"old browser, other origin", "", "http://evil.example", 403},
		{"old browser, other port", "", "http://example.com:81", 403},
		{"opaque origin", "", "null", 403},
		{"not a browser", "", "", 200},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := newTest(t)
			headers := []string{"Sec-Fetch-Site", tt.site}
			if tt.origin != "" {
				headers = append(headers, "Origin", tt.origin)
			}
			send(t, h, "POST", "/issues/1/close", url.Values{}, headers...).check(t, tt.want)
			send(t, h, "GET", "/issues/1", nil, headers...).check(t, 200, map[bool]string{true: "Closed.", false: "Open."}[tt.want == 200])
		})
	}
}

func TestOversizedForm(t *testing.T) {
	form := url.Values{"title": {strings.Repeat("a", maxForm)}}
	send(t, newTest(t), "POST", "/issues", form).check(t, 400)
}

func TestReset(t *testing.T) {
	send(t, newTest(t), "POST", "/test/reset", url.Values{}).check(t, 404)

	h := newServer("", "", true)
	before := send(t, h, "GET", "/", nil).body
	send(t, h, "DELETE", "/issues/1", nil).check(t, 200)
	send(t, h, "POST", "/settings", url.Values{"name": {"Other"}}).check(t, 200)
	send(t, h, "POST", "/test/reset", url.Values{}).check(t, 204)
	if send(t, h, "GET", "/", nil).body != before {
		t.Error("the page after a reset differs from a fresh one")
	}
}
