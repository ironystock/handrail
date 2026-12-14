package main

import (
	"slices"
	"strings"
	"sync"
	"unicode/utf8"
)

const (
	maxTitle    = 80
	maxName     = 60
	maxBody     = 2000
	maxActivity = 5
)

var (
	labels       = []string{"bug", "docs", "feature", "question"}
	people       = []string{"Alex Example", "Kim Example", "Sam Example"}
	visibilities = []string{"private", "public"}
)

type issue struct {
	ID     int
	Title  string
	Body   string
	Label  string
	Closed bool
}

type settings struct {
	Name         string
	DefaultLabel string
	Visibility   string
	Weekly       bool
}

// entry is a line of the activity list. Agent is what the request's
// HX-Handrail header claimed, which is fit for a log and nothing more.
type entry struct {
	Text  string
	Agent bool
}

type state struct {
	issues   []issue
	nextID   int
	settings settings
	owner    string
	activity []entry // newest first
}

func seed() state {
	return state{
		issues: []issue{
			{ID: 1, Title: "Example: sign-in page shows a blank error", Body: "Steps: enter a wrong password.", Label: "bug"},
			{ID: 2, Title: "Example: explain how to export a report", Body: "The guide stops at the second step.", Label: "docs"},
			{ID: 3, Title: "Example: keyboard shortcut for search", Body: "Press / to search.", Label: "feature"},
			{ID: 4, Title: "Example: which time zone do reports use?", Body: "Asked twice this week.", Label: "question"},
			{ID: 5, Title: "Example: report totals are off by one", Body: "Fixed in the example release.", Label: "bug", Closed: true},
		},
		nextID:   6,
		settings: settings{Name: "Example project", DefaultLabel: "bug", Visibility: "private"},
		owner:    "Alex Example",
	}
}

// store guards the state. Its methods return copies.
type store struct {
	mu sync.Mutex
	st state
}

func newStore() *store { return &store{st: seed()} }

func (s *store) reset() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.st = seed()
}

func (s *store) snapshot() state {
	s.mu.Lock()
	defer s.mu.Unlock()
	st := s.st
	st.issues = slices.Clone(st.issues)
	st.activity = slices.Clone(st.activity)
	return st
}

// log records an action. The caller holds the lock.
func (s *store) log(agent bool, text string) {
	s.st.activity = append([]entry{{text, agent}}, s.st.activity...)
	s.st.activity = s.st.activity[:min(len(s.st.activity), maxActivity)]
}

func (s *store) index(id int) int {
	return slices.IndexFunc(s.st.issues, func(i issue) bool { return i.ID == id })
}

// search returns the issues whose title contains q, in any case.
func (s *store) search(q string) []issue {
	q = strings.ToLower(q)
	return slices.DeleteFunc(s.snapshot().issues, func(i issue) bool {
		return !strings.Contains(strings.ToLower(i.Title), q)
	})
}

func (s *store) get(id int) (issue, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if i := s.index(id); i >= 0 {
		return s.st.issues[i], true
	}
	return issue{}, false
}

// titleProblem says what is wrong with a title for the issue id, or "". The
// browser can't know that a title is taken, so the form needs the 422.
func (s *store) titleProblem(id int, title string) string {
	switch {
	case title == "":
		return "Enter a title."
	case utf8.RuneCountInString(title) > maxTitle:
		return "Use at most 80 characters."
	case slices.ContainsFunc(s.st.issues, func(i issue) bool { return i.ID != id && strings.EqualFold(i.Title, title) }):
		return "Another issue already has this title."
	}
	return ""
}

func (s *store) create(in issue, agent bool) (issue, string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if p := s.titleProblem(0, in.Title); p != "" {
		return in, p
	}
	in.ID = s.st.nextID
	s.st.nextID++
	s.st.issues = append(s.st.issues, in)
	s.log(agent, "Created "+ref(in.ID))
	return in, ""
}

// rename returns the issue as it is afterwards, which is unchanged if there is a
// problem with the title.
func (s *store) rename(id int, title string, agent bool) (after issue, problem string, found bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.index(id)
	if i < 0 {
		return issue{}, "", false
	}
	if problem = s.titleProblem(id, title); problem == "" {
		s.st.issues[i].Title = title
		s.log(agent, "Renamed "+ref(id))
	}
	return s.st.issues[i], problem, true
}

// change applies edit to an issue and logs what was done.
func (s *store) change(id int, agent bool, done string, edit func(*issue)) (issue, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.index(id)
	if i < 0 {
		return issue{}, false
	}
	edit(&s.st.issues[i])
	s.log(agent, done)
	return s.st.issues[i], true
}

func (s *store) remove(id int, agent bool) (issue, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.index(id)
	if i < 0 {
		return issue{}, false
	}
	gone := s.st.issues[i]
	s.st.issues = slices.Delete(s.st.issues, i, i+1)
	s.log(agent, "Deleted "+ref(id))
	return gone, true
}

func (s *store) edit(agent bool, done string, f func(*state)) {
	s.mu.Lock()
	defer s.mu.Unlock()
	f(&s.st)
	s.log(agent, done)
}
