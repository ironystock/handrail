package main

import (
	"crypto/sha256"
	"encoding/hex"
	"net/url"
	"os"
	"regexp"
	"strings"
	"testing"
)

func TestDemo(t *testing.T) {
	h := newServer("", "", false)
	demo := send(t, h, "GET", "/demo", nil)
	demo.check(t, 200, `<aside id="demo" hx-handrail:hidden`, `id="demo-run" disabled`, "a scripted agent, not a model",
		"It is not browser support", `<tr id="issue-1">`, `<dialog id="confirm" hx-handrail:hidden`)
	// The polyfill comes first, so that it is there when app.js publishes, and the agent last.
	at := func(s string) int { return strings.Index(demo.body, s) }
	if order := []int{at("webmcp-polyfill.js"), at("htmx.min.js"), at("/app.js"), at("demo-agent.js")}; !(order[0] >= 0 &&
		order[0] < order[1] && order[1] < order[2] && order[2] < order[3]) {
		t.Errorf("scripts load in the wrong order: %v", order)
	}

	// close_issue is on the Close buttons only: #5 is closed, so its button is Reopen.
	tools := regexp.MustCompile(`id="issue-(\d)-state"[^>]*hx-handrail:tool="close_issue"`).FindAllStringSubmatch(demo.body, -1)
	if len(tools) != 4 || tools[3][1] != "4" {
		t.Errorf("close_issue is on %v, want the buttons of #1 to #4", tools)
	}

	// Reset puts the seed back, and only for a same-origin request, like any other write.
	send(t, h, "POST", "/issues/1/close", url.Values{}).check(t, 200)
	send(t, h, "POST", "/demo/reset", url.Values{}, "Sec-Fetch-Site", "cross-site").check(t, 403)
	send(t, h, "GET", "/issues/1", nil).check(t, 200, "Closed.")
	reset := send(t, h, "POST", "/demo/reset", url.Values{})
	reset.check(t, 303)
	if got := reset.Header.Get("Location"); got != "/demo" {
		t.Errorf("Location = %q", got)
	}
	send(t, h, "GET", "/issues/1", nil).check(t, 200, "Open.")
}

func TestDemoScripts(t *testing.T) {
	h := newTest(t)
	for _, path := range []string{"/js/webmcp-polyfill.js", "/js/demo-agent.js"} {
		res := send(t, h, "GET", path, nil)
		res.check(t, 200)
		if got := res.Header.Get("Content-Type"); !strings.HasPrefix(got, "text/javascript") {
			t.Errorf("%s Content-Type = %q", path, got)
		}
	}
	sum := sha256.Sum256([]byte(send(t, h, "GET", "/js/webmcp-polyfill.js", nil).body))
	got := hex.EncodeToString(sum[:])
	readme, err := os.ReadFile("static/vendor/README.md")
	if err != nil {
		t.Fatal(err)
	}
	if got != "cf44219f1a657e20ae2b6d765b95679293c56936c2ab46976963a106c62bbab7" || !strings.Contains(string(readme), got) {
		t.Errorf("webmcp-polyfill.js has sha256 %s, not the recorded one", got)
	}
	if licence, err := os.ReadFile("static/vendor/webmcp-polyfill.LICENSE"); err != nil || !strings.Contains(string(licence), "Apache License") {
		t.Errorf("the polyfill's licence is missing: %v", err)
	}
}
