package main

import (
	"fmt"
	"net/url"
	"strings"
	"sync"
	"testing"
)

func TestSearch(t *testing.T) {
	h := newTest(t)
	send(t, h, "GET", "/issues", nil).check(t, 200, "issue-1", "issue-5", "Showing 5 issues.")
	send(t, h, "GET", "/issues?q=REPORT+TOTALS", nil).check(t, 200, "issue-5", "!issue-1", "Showing 1 issue.")
	send(t, h, "GET", "/issues?q=zzz", nil).check(t, 200, "No issues match.", "Showing 0 issues.")
}

func TestDetail(t *testing.T) {
	h := newTest(t)
	send(t, h, "GET", "/issues/2", nil).check(t, 200, "<h1>#2 ", "Labelled docs.")
	for _, path := range []string{"/issues/99", "/issues/x", "/issues/-1"} {
		send(t, h, "GET", path, nil).check(t, 404)
	}
}

func TestCreate(t *testing.T) {
	h := newTest(t)
	res := send(t, h, "POST", "/issues", url.Values{"title": {"  <b>New</b>  one "}, "body": {"Text"}, "label": {"docs"}})
	res.check(t, 200, `<tr id="issue-6">`, "&lt;b&gt;New&lt;/b&gt; one", "!<b>New", "Created #6", `hx-target="#search"`)
	if got := res.Header.Get("HX-Trigger"); got != "activity-changed, issue-created" {
		t.Errorf("HX-Trigger = %q", got)
	}

	tests := []struct {
		name string
		form url.Values
		want []string
	}{
		{"blank", url.Values{"title": {"   "}}, []string{"Enter a title."}},
		{"taken, in any case", url.Values{"title": {"<B>new</B> one"}, "body": {"kept"}, "label": {"question"}},
			[]string{"Another issue already has this title.", `value="&lt;B&gt;new&lt;/B&gt; one"`, "kept", "<option selected>question"}},
		{"long", url.Values{"title": {strings.Repeat("é", 81)}}, []string{"Use at most 80 characters."}},
		{"long body", url.Values{"title": {"Fine"}, "body": {strings.Repeat("a", 2001)}},
			[]string{"Use at most 2000 characters.", `aria-describedby="new-body-problem"`, `id="new-body-problem"`}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			res := send(t, h, "POST", "/issues", tt.form)
			res.check(t, 422, append(tt.want, `aria-invalid="true"`, `id="new-form"`, "!issue-rows")...)
			if tt.form.Get("body") != strings.Repeat("a", 2001) {
				res.check(t, 422, `aria-describedby="new-title-problem"`, `id="new-title-problem"`)
			}
		})
	}
	send(t, h, "GET", "/issues", nil).check(t, 200, "Showing 6 issues.")
}

func TestRename(t *testing.T) {
	h := newTest(t)
	send(t, h, "GET", "/issues/1/edit", nil).check(t, 200, `aria-label="Rename"`, `name="title"`, "!hx-delete")
	send(t, h, "GET", "/issues/1/row", nil).check(t, 200, "hx-delete", `!aria-label="Rename"`)
	send(t, h, "POST", "/issues/1/title", url.Values{"title": {""}}).
		check(t, 422, "Enter a title.", `aria-describedby="issue-1-problem"`, `id="issue-1-problem"`, `<tr id="issue-1">`)
	send(t, h, "POST", "/issues/1/title", url.Values{"title": {"Example: which time zone do reports use?"}}).
		check(t, 422, "Another issue already has this title.")
	send(t, h, "POST", "/issues/1/title", url.Values{"title": {"Example: renamed"}}).
		check(t, 200, `<tr id="issue-1">`, "Example: renamed</a>", "Renamed #1.", `!aria-label="Rename"`)
	send(t, h, "POST", "/issues/1/title", url.Values{"title": {"EXAMPLE: renamed"}}).check(t, 200)
}

// A rename answers with the title it gave, even while someone else renames the
// same issue.
func TestRenameAnswersWithItsOwnTitle(t *testing.T) {
	h := newTest(t)
	var wg sync.WaitGroup
	for who := range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for n := range 1000 {
				title := fmt.Sprintf("Example: %d by %d", n, who)
				send(t, h, "POST", "/issues/1/title", url.Values{"title": {title}}).check(t, 200, ">"+title+"</a>")
			}
		}()
	}
	wg.Wait()
}

func TestLabel(t *testing.T) {
	h := newTest(t)
	send(t, h, "POST", "/issues/1/label", url.Values{"label": {"docs"}}).
		check(t, 200, "<option selected>docs", "Labelled #1 docs.")
	send(t, h, "POST", "/issues/1/label", url.Values{"label": {"other"}}).
		check(t, 422, "<option selected>docs", "Not changed")
	send(t, h, "POST", "/issues/1/label", url.Values{}).check(t, 422, "<option selected>docs")
}

func TestCloseReopenDelete(t *testing.T) {
	h := newTest(t)
	send(t, h, "POST", "/issues/1/close", url.Values{}).check(t, 200, "<td>Closed</td>", "/reopen", "Closed #1.")
	send(t, h, "POST", "/issues/1/reopen", url.Values{}).check(t, 200, "<td>Open</td>", "/close", "Reopened #1.")
	res := send(t, h, "DELETE", "/issues/1", nil)
	res.check(t, 200, "Deleted #1", "!<tr")
	if got := res.Header.Get("HX-Trigger"); got != "activity-changed" {
		t.Errorf("HX-Trigger = %q", got)
	}
	send(t, h, "GET", "/issues", nil).check(t, 200, "!issue-1", "Showing 4 issues.")
}

// Every row action on an issue that is gone takes the stale row away.
func TestRowActionsOnAMissingIssue(t *testing.T) {
	h := newTest(t)
	for _, a := range [][2]string{
		{"GET", "/row"}, {"GET", "/edit"}, {"POST", "/title"}, {"POST", "/label"},
		{"POST", "/close"}, {"POST", "/reopen"}, {"DELETE", ""},
	} {
		res := send(t, h, a[0], "/issues/99"+a[1], url.Values{})
		res.check(t, 404, "Issue #99 no longer exists.")
		if got := res.Header.Get("HX-Reswap"); got != "delete" {
			t.Errorf("%s %s: HX-Reswap = %q", a[0], a[1], got)
		}
	}
}

func TestSettings(t *testing.T) {
	h := newTest(t)
	form := url.Values{"name": {"Café <demo>"}, "default_label": {"docs"}, "visibility": {"public"}, "weekly": {"on"}}
	res := send(t, h, "POST", "/settings", form)
	res.check(t, 200, `value="Café &lt;demo&gt;"`, "<option selected>docs", `value="public" checked`, `name="weekly" checked`, "Settings saved.")
	if got := res.Header.Get("HX-Handrail-Result"); !strings.Contains(got, `Caf\u00e9 \u003cdemo\u003e`) {
		t.Errorf("result = %s", got)
	}
	for name, want := range map[string]string{" ": "Enter a project name.", strings.Repeat("a", 61): "Use at most 60 characters."} {
		bad := send(t, h, "POST", "/settings", url.Values{"name": {name}, "default_label": {"nope"}})
		bad.check(t, 422, want, `aria-describedby="settings-name-problem"`, `id="settings-name-problem"`, "<option selected>docs", "!Settings saved.")
		if bad.Header.Get("HX-Handrail-Result") != "" {
			t.Error("a failed save says it saved")
		}
	}
	send(t, h, "GET", "/", nil).check(t, 200, `<h1 id="project-name">Café &lt;demo&gt;</h1>`)
}

func TestTransferRefusesAgents(t *testing.T) {
	h := newTest(t)
	form := url.Values{"owner": {"Sam Example"}}

	agent := send(t, h, "POST", "/transfer", form, "HX-Handrail", "agent")
	agent.check(t, 403)
	if agent.body != "" || agent.Header.Get("HX-Reswap") != "none" ||
		agent.Header.Get("HX-Handrail-Result") != `{"message":"Ownership can only be transferred by a person.","code":"person-only"}` {
		t.Errorf("refusal = %v %q", agent.Header, agent.body)
	}
	send(t, h, "GET", "/", nil).check(t, 200, "Owner: <strong>Alex Example</strong>")

	person := send(t, h, "POST", "/transfer", form)
	person.check(t, 200, "Owner: <strong>Sam Example</strong>", "The owner is now Sam Example.")
	invalid := send(t, h, "POST", "/transfer", url.Values{"owner": {"Nobody"}})
	invalid.check(t, 422, "Choose a person.", `aria-describedby="transfer-problem"`, `id="transfer-problem"`)
	for _, r := range []reply{agent, person, invalid} {
		if got := r.Header.Get("Vary"); got != "HX-Handrail" {
			t.Errorf("%d: Vary = %q", r.StatusCode, got)
		}
	}
}

func TestActivityRecordsTheClaim(t *testing.T) {
	h := newTest(t)
	send(t, h, "GET", "/activity", nil).check(t, 200, "Nothing yet.")
	send(t, h, "POST", "/issues/1/close", url.Values{}, "HX-Handrail", "agent")
	send(t, h, "GET", "/activity", nil).check(t, 200, "Closed #1 <span", "request says: agent")
	for range maxActivity {
		send(t, h, "POST", "/issues/2/close", url.Values{})
	}
	send(t, h, "GET", "/activity", nil).check(t, 200, "<li>Closed #2</li>", "!Closed #1", "!request says")
}
