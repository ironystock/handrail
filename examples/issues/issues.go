package main

import (
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/ironystock/handrail/hx"
)

// Every answer to a person's or an agent's action carries a sentence for the
// page's role="status" element, and failures have a 4xx status (spec §18).

type rowView struct {
	issue
	Editing bool
	Draft   string // the title in the rename form
	Problem string
	Status  string
}

type listView struct {
	Issues []issue
	Query  string
	Status string
}

// formView is the new-issue form, as sent when Problem or BodyProblem is set.
type formView struct {
	issue
	Problem, BodyProblem string
}

type createdView struct {
	Form formView
	List listView
}

// activityChanged makes the activity list reload. The list listens on document,
// because htmx fires the event there when the swap removed the element that made
// the request, as Delete does.
const activityChanged = "activity-changed"

func (s *server) home(w http.ResponseWriter, _ *http.Request) {
	st := s.store.snapshot()
	render(w, http.StatusOK, "home", map[string]any{
		"Title":    st.settings.Name,
		"Handrail": s.hasScript(),
		"List":     listView{Issues: st.issues},
		"New":      formView{issue: issue{Label: st.settings.DefaultLabel}},
		"Settings": settingsView{settings: st.settings},
		"Transfer": transferView{Owner: st.owner},
		"Activity": st.activity,
	})
}

func (s *server) detail(w http.ResponseWriter, r *http.Request) {
	i, ok := s.store.get(pathID(r))
	if !ok {
		http.NotFound(w, r)
		return
	}
	render(w, http.StatusOK, "detail", map[string]any{"Title": i.Title, "Handrail": s.hasScript(), "Issue": i})
}

func (s *server) search(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.Form.Get("q"))
	found := s.store.search(q)
	status := fmt.Sprintf("Showing %d issues.", len(found))
	if len(found) == 1 {
		status = "Showing 1 issue."
	}
	render(w, http.StatusOK, "results", listView{Issues: found, Query: q, Status: status})
}

func (s *server) create(w http.ResponseWriter, r *http.Request) {
	form := formView{issue: issue{
		Title: field(r, "title"), Body: r.PostForm.Get("body"), Label: field(r, "label"),
	}}
	if utf8.RuneCountInString(form.Body) > maxBody {
		form.BodyProblem = fmt.Sprintf("Use at most %d characters.", maxBody)
	}
	if !slices.Contains(labels, form.Label) {
		form.Label = s.store.snapshot().settings.DefaultLabel
	}
	if form.BodyProblem == "" {
		form.issue, form.Problem = s.store.create(form.issue, hx.ClaimsAgent(r))
	}
	if form.Problem != "" || form.BodyProblem != "" {
		render(w, http.StatusUnprocessableEntity, "new-form", form)
		return
	}
	st := s.store.snapshot()
	w.Header().Set("HX-Trigger", activityChanged+", issue-created")
	render(w, http.StatusOK, "created", createdView{
		Form: formView{issue: issue{Label: st.settings.DefaultLabel}},
		List: listView{Issues: st.issues, Status: fmt.Sprintf("Created %s: %s", ref(form.ID), form.Title)},
	})
}

// row answers with one row, with the rename form in it for /edit.
func (s *server) row(w http.ResponseWriter, r *http.Request) {
	i, ok := s.store.get(pathID(r))
	if !ok {
		gone(w, r)
		return
	}
	render(w, http.StatusOK, "row", rowView{issue: i, Draft: i.Title, Editing: strings.HasSuffix(r.URL.Path, "/edit")})
}

func (s *server) rename(w http.ResponseWriter, r *http.Request) {
	id, title := pathID(r), field(r, "title")
	problem, found := s.store.rename(id, title, hx.ClaimsAgent(r))
	i, ok := s.store.get(id)
	switch {
	case !found || !ok:
		gone(w, r)
	case problem != "":
		render(w, http.StatusUnprocessableEntity, "row", rowView{issue: i, Editing: true, Draft: title, Problem: problem})
	default:
		changed(w, i, "Renamed "+ref(id)+".")
	}
}

func (s *server) label(w http.ResponseWriter, r *http.Request) {
	s.choose(w, r, "label", labels, func(i *issue, v string) string {
		i.Label = v
		return "Labelled " + ref(i.ID) + " " + v
	})
}

func (s *server) assign(w http.ResponseWriter, r *http.Request) {
	s.choose(w, r, "assignee", append([]string{""}, people...), func(i *issue, v string) string {
		i.Assignee = v
		if v == "" {
			return "Unassigned " + ref(i.ID)
		}
		return "Assigned " + ref(i.ID) + " to " + v
	})
}

// choose sets a field that must be one of allowed. set returns what it did.
func (s *server) choose(w http.ResponseWriter, r *http.Request, name string, allowed []string, set func(*issue, string) string) {
	i, ok := s.store.get(pathID(r))
	if !ok {
		gone(w, r)
		return
	}
	v := field(r, name)
	if !r.PostForm.Has(name) || !slices.Contains(allowed, v) {
		render(w, http.StatusUnprocessableEntity, "row", rowView{issue: i, Status: "Not changed: choose one of the listed options."})
		return
	}
	done := set(&i, v) // on the copy, for the sentence
	if i, ok = s.store.change(i.ID, hx.ClaimsAgent(r), done, func(i *issue) { set(i, v) }); !ok {
		gone(w, r)
		return
	}
	changed(w, i, done+".")
}

func (s *server) setClosed(closed bool) http.HandlerFunc {
	verb := map[bool]string{true: "Closed ", false: "Reopened "}[closed]
	return func(w http.ResponseWriter, r *http.Request) {
		id := pathID(r)
		i, ok := s.store.change(id, hx.ClaimsAgent(r), verb+ref(id), func(i *issue) { i.Closed = closed })
		if !ok {
			gone(w, r)
			return
		}
		changed(w, i, verb+ref(id)+".")
	}
}

func (s *server) remove(w http.ResponseWriter, r *http.Request) {
	i, ok := s.store.remove(pathID(r), hx.ClaimsAgent(r))
	if !ok {
		gone(w, r)
		return
	}
	w.Header().Set("HX-Trigger", activityChanged)
	render(w, http.StatusOK, "status", "Deleted "+ref(i.ID)+": "+i.Title)
}

func changed(w http.ResponseWriter, i issue, status string) {
	w.Header().Set("HX-Trigger", activityChanged)
	render(w, http.StatusOK, "row", rowView{issue: i, Status: status})
}

// gone answers for an issue someone else has deleted. Every control that names
// an issue targets its row, so deleting the target takes the stale row away.
func gone(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("HX-Reswap", "delete")
	render(w, http.StatusNotFound, "status", "Issue #"+r.PathValue("id")+" no longer exists.")
}

// pathID returns the issue number in the path, or 0, which no issue has.
func pathID(r *http.Request) int {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		return 0
	}
	return id
}
