package main

import (
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"testing"
)

const testBase = "/demo/handrail"

// paths is in any attribute that holds a path: href, src, action and the hx-*
// URLs. data-base holds the base itself.
var paths = regexp.MustCompile(`\s([a-z:-]+)="(/[^"]*)"`)

// baseRequest is a request the example's pages make, and what it changes.
type baseRequest struct {
	method, path string
	form         url.Values
}

// everything makes each kind of request a page can make, with a page or a
// fragment for each, including failures.
var everything = []baseRequest{
	{"GET", "/", nil}, {"GET", "/demo", nil}, {"GET", "/issues/1", nil}, {"GET", "/issues/1/edit", nil},
	{"GET", "/issues/1/row", nil}, {"GET", "/issues?q=docs", nil}, {"GET", "/activity", nil},
	{"POST", "/issues", url.Values{"title": {"Based"}, "body": {""}, "label": {"docs"}}},
	{"POST", "/issues", url.Values{"title": {""}}},
	{"POST", "/issues/2/title", url.Values{"title": {""}}},
	{"POST", "/issues/2/label", url.Values{"label": {"nonsense"}}},
	{"POST", "/issues/3/close", url.Values{}}, {"POST", "/issues/3/reopen", url.Values{}},
	{"POST", "/settings", url.Values{"name": {"Renamed"}, "default_label": {"bug"}, "visibility": {"public"}}},
	{"POST", "/transfer", url.Values{"owner": {"Sam Example"}}},
	{"POST", "/transfer", url.Values{"owner": {"Nobody"}}},
	{"DELETE", "/issues/6", nil}, {"DELETE", "/issues/6", nil}, {"GET", "/activity", nil},
}

func TestBase(t *testing.T) {
	plain, h := newServer("", "", false), newServer("", testBase, true)
	for _, r := range everything {
		want := send(t, plain, r.method, r.path, r.form)
		got := send(t, h, r.method, testBase+r.path, r.form)
		if got.StatusCode != want.StatusCode {
			t.Errorf("%s %s: status %d, want %d", r.method, r.path, got.StatusCode, want.StatusCode)
		}
		for _, m := range paths.FindAllStringSubmatch(got.body, -1) {
			if m[1] != "data-base" && !strings.HasPrefix(m[2], testBase+"/") {
				t.Errorf("%s %s links outside the base: %s=%q", r.method, r.path, m[1], m[2])
			}
		}
		// Apart from the base, the answer is the same as without one.
		body := strings.ReplaceAll(strings.Replace(got.body, ` data-base="`+testBase+`"`, "", 1), testBase+"/", "/")
		if body != want.body {
			t.Errorf("%s %s differs from the answer without a base:\n%s", r.method, r.path, got.body)
		}
		for _, name := range []string{"Content-Type", "HX-Trigger", "HX-Reswap", "HX-Handrail-Result"} {
			if got.Header.Get(name) != want.Header.Get(name) {
				t.Errorf("%s %s: %s = %q, want %q", r.method, r.path, name, got.Header.Get(name), want.Header.Get(name))
			}
		}
	}
	if demo := send(t, h, "GET", testBase+"/demo", nil).body; !strings.Contains(demo, `<html lang="en" data-base="/demo/handrail">`) {
		t.Errorf("the page doesn't give its scripts the base:\n%s", demo)
	}

	for _, path := range []string{"/app.css", "/js/app.js", "/js/htmx.min.js", "/js/webmcp-polyfill.js", "/js/demo-agent.js"} {
		send(t, h, "GET", testBase+path, nil).check(t, 200)
		send(t, h, "GET", path, nil).check(t, 404)
	}
	send(t, h, "GET", testBase+"/favicon.ico", nil).check(t, 204)
	for _, path := range []string{"/", "/demo", "/activity", "/issues", "/favicon.ico", testBase + "x/demo"} {
		send(t, h, "GET", path, nil).check(t, 404)
	}
	if res := send(t, h, "GET", testBase, nil); res.StatusCode/100 != 3 || res.Header.Get("Location") != testBase+"/" {
		t.Errorf("GET %s: %d to %q, want a redirect into the base", testBase, res.StatusCode, res.Header.Get("Location"))
	}
	reset := send(t, h, "POST", testBase+"/demo/reset", url.Values{})
	if reset.StatusCode != http.StatusSeeOther || reset.Header.Get("Location") != testBase+"/demo" {
		t.Errorf("reset: %d to %q", reset.StatusCode, reset.Header.Get("Location"))
	}
	send(t, h, "POST", "/test/reset", url.Values{}).check(t, 204) // a test hook, at the root
}

// Without -base, nothing changes: every path starts at the root, and the page
// has no data-base.
func TestNoBase(t *testing.T) {
	h := newServer("", "", false)
	for _, r := range everything {
		got := send(t, h, r.method, r.path, r.form)
		if strings.Contains(got.body, testBase) || strings.Contains(got.body, "data-base") {
			t.Errorf("%s %s has a base:\n%s", r.method, r.path, got.body)
		}
	}
	home := send(t, newServer("", "", false), "GET", "/", nil)
	home.check(t, 200, `<html lang="en">`, `href="/app.css"`, `hx-get="/activity"`, `href="/demo"`, `hx-delete="/issues/1"`)
	if got := send(t, h, "POST", "/demo/reset", url.Values{}).Header.Get("Location"); got != "/demo" {
		t.Errorf("Location = %q", got)
	}
}

func TestCheckBase(t *testing.T) {
	for _, ok := range []string{"", "/demo/handrail", "/a", "/a.b/c-d_e~"} {
		if err := checkBase(ok); err != nil {
			t.Errorf("checkBase(%q) = %v", ok, err)
		}
	}
	for _, bad := range []string{"/", "demo", "/demo/", "//demo", "/demo/../x", "/demo/./x", "/de mo", "/{id}", "/a?b", "/a#b"} {
		if checkBase(bad) == nil {
			t.Errorf("checkBase(%q) accepted it", bad)
		}
	}
}
