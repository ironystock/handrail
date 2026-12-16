package main

import "net/http"

// demo is the home page with a scripted agent beside it, which calls the tools
// that handrail registers with WebMCP. The page loads the W3C WebMCP polyfill,
// which gives it document.modelContext only where the browser has none.
func (s *server) demo(w http.ResponseWriter, _ *http.Request) {
	data := s.page()
	data["Demo"] = true
	s.render(w, http.StatusOK, "demo", data)
}

// demoReset puts back the seed issues, settings and owner, so the demo can run
// again. Like a restart, it changes nothing but this server's memory, for every
// page that uses it.
func (s *server) demoReset(w http.ResponseWriter, r *http.Request) {
	s.store.reset()
	http.Redirect(w, r, s.base+"/demo", http.StatusSeeOther)
}
