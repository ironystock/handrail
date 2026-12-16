package main

import (
	"log"
	"net/http"
	"slices"
	"unicode/utf8"

	"github.com/ironystock/handrail/hx"
)

type settingsView struct {
	settings
	Problem string // with Name
	Status  string
}

type transferView struct {
	Owner   string
	Problem string
	Status  string
}

func (s *server) saveSettings(w http.ResponseWriter, r *http.Request) {
	view := settingsView{settings: settings{
		Name:         field(r, "name"),
		DefaultLabel: field(r, "default_label"),
		Visibility:   field(r, "visibility"),
		Weekly:       r.PostForm.Get("weekly") == "on",
	}}
	// A browser can only send listed options, so a bad one keeps the old value.
	old := s.store.snapshot().settings
	if !slices.Contains(labels, view.DefaultLabel) {
		view.DefaultLabel = old.DefaultLabel
	}
	if !slices.Contains(visibilities, view.Visibility) {
		view.Visibility = old.Visibility
	}
	switch {
	case view.Name == "":
		view.Problem = "Enter a project name."
	case utf8.RuneCountInString(view.Name) > maxName:
		view.Problem = "Use at most 60 characters."
	}
	if view.Problem != "" {
		s.render(w, http.StatusUnprocessableEntity, "settings-form", view)
		return
	}
	s.store.edit(hx.ClaimsAgent(r), "Saved the settings", func(st *state) { st.settings = view.settings })

	// Everyone gets the result, so this answer needs no Vary.
	if err := hx.SetResult(w.Header(), hx.Result{
		Message: "Saved. The project is now " + view.Name + ".", Code: "saved",
	}); err != nil {
		log.Printf("settings: %v", err)
	}
	view.Status = "Settings saved."
	w.Header().Set("HX-Trigger", activityChanged)
	s.render(w, http.StatusOK, "settings-saved", view)
}

// transfer is the action the server refuses to agents. The control carries no
// hx-handrail:confirm, because a person would then approve a request that is
// refused anyway.
//
// The refusal is a policy for agents that say what they are. It isn't what
// protects the action: an app with logins would check here, first and for
// everyone, that the user is the owner.
func (s *server) transfer(w http.ResponseWriter, r *http.Request) {
	refused, err := hx.RefuseAgent(w, r, hx.Result{
		Message: "Ownership can only be transferred by a person.", Code: "person-only",
	})
	if err != nil {
		log.Printf("transfer: %v", err)
	}
	if refused {
		return
	}
	owner := field(r, "owner")
	if !slices.Contains(people, owner) {
		s.render(w, http.StatusUnprocessableEntity, "transfer-form", transferView{
			Owner: s.store.snapshot().owner, Problem: "Choose a person.",
		})
		return
	}
	s.store.edit(false, "Transferred ownership to "+owner, func(st *state) { st.owner = owner })
	w.Header().Set("HX-Trigger", activityChanged)
	s.render(w, http.StatusOK, "transfer-form", transferView{Owner: owner, Status: "The owner is now " + owner + "."})
}

func (s *server) activity(w http.ResponseWriter, _ *http.Request) {
	s.render(w, http.StatusOK, "activity", s.store.snapshot().activity)
}
