package main

import (
	"bytes"
	"embed"
	"html/template"
	"log"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
)

//go:embed templates/*.html static/app.js static/app.css static/demo-agent.js static/vendor/htmx.min.js
//go:embed static/vendor/webmcp-polyfill.js
var files embed.FS

// maxForm is far more than any form here sends.
const maxForm = 64 << 10

// csp allows scripts and styles from this server only, and nothing inline.
const csp = "default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; " +
	"base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

// templates is never run itself. Each server runs a copy that knows its base
// path (base.go).
var templates = template.Must(template.New("").Funcs(template.FuncMap{
	"at":     func(path string) string { return path },
	"base":   func() string { return "" },
	"labels": func() []string { return labels },
	"people": func() []string { return people },
	"ref":    ref,
	"rowOf":  func(i issue) rowView { return rowView{issue: i} },
}).ParseFS(files, "templates/*.html"))

type server struct {
	store     *store
	script    string // path of hx-handrail.js, which may not exist
	base      string // "" or a path such as /demo/handrail, which checkBase accepts
	templates *template.Template
}

// newServer serves every route under base, and writes every URL with it.
// /test/reset, a hook for tests only, stays at the root.
func newServer(script, base string, testReset bool) http.Handler {
	s := &server{store: newStore(), script: script, base: base, templates: templatesAt(base)}
	root := http.NewServeMux()
	mux := based{root, base}
	mux.HandleFunc("GET /{$}", s.home)
	mux.HandleFunc("GET /issues", s.search)
	mux.HandleFunc("POST /issues", s.create)
	mux.HandleFunc("GET /issues/{id}", s.detail)
	mux.HandleFunc("DELETE /issues/{id}", s.remove)
	mux.HandleFunc("GET /issues/{id}/row", s.row)
	mux.HandleFunc("GET /issues/{id}/edit", s.row)
	mux.HandleFunc("POST /issues/{id}/title", s.rename)
	mux.HandleFunc("POST /issues/{id}/label", s.label)
	mux.HandleFunc("POST /issues/{id}/close", s.setClosed(true))
	mux.HandleFunc("POST /issues/{id}/reopen", s.setClosed(false))
	mux.HandleFunc("POST /settings", s.saveSettings)
	mux.HandleFunc("POST /transfer", s.transfer)
	mux.HandleFunc("GET /activity", s.activity)
	mux.HandleFunc("GET /demo", s.demo)
	mux.HandleFunc("POST /demo/reset", s.demoReset)

	mux.HandleFunc("GET /app.css", asset("static/app.css", "text/css"))
	mux.HandleFunc("GET /js/app.js", asset("static/app.js", "text/javascript"))
	mux.HandleFunc("GET /js/htmx.min.js", asset("static/vendor/htmx.min.js", "text/javascript"))
	mux.HandleFunc("GET /js/webmcp-polyfill.js", asset("static/vendor/webmcp-polyfill.js", "text/javascript"))
	mux.HandleFunc("GET /js/demo-agent.js", asset("static/demo-agent.js", "text/javascript"))
	mux.HandleFunc("GET /js/hx-handrail.js", s.handrail)
	mux.HandleFunc("GET /favicon.ico", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})
	if testReset {
		root.HandleFunc("POST /test/reset", func(w http.ResponseWriter, _ *http.Request) {
			s.store.reset()
			w.WriteHeader(http.StatusNoContent)
		})
	}
	return guard(root)
}

// guard sets the security headers, refuses cross-origin writes and limits the
// size of forms.
func guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "same-origin")
		h.Set("Cache-Control", "no-cache")
		if crossOrigin(r) {
			http.Error(w, "Cross-origin request refused.", http.StatusForbidden)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, maxForm)
		if err := r.ParseForm(); err != nil {
			http.Error(w, "The form could not be read.", http.StatusBadRequest)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// crossOrigin is the CSRF check: it reports whether another site caused a
// request that changes something. Browsers say where a request came from in
// Sec-Fetch-Site, and older ones in Origin. A request with neither didn't come
// from a current browser, so it carries nobody's session, and it is let through
// for curl and the tests.
//
// This suits a demo that only its own pages write to and that has no login. An
// app with sessions needs more, such as SameSite cookies, and an app behind a
// proxy must compare Origin with its public address. From Go 1.25,
// http.CrossOriginProtection does this job; this module supports Go 1.24.
func crossOrigin(r *http.Request) bool {
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		return false
	}
	switch r.Header.Get("Sec-Fetch-Site") {
	case "same-origin", "none":
		return false
	case "":
		origin := r.Header.Get("Origin")
		if origin == "" {
			return false
		}
		u, err := url.Parse(origin)
		return err != nil || u.Host != r.Host
	}
	return true
}

// render writes a template. It runs the template first, so that a failure is a
// clean 500 and not half a page.
func (s *server) render(w http.ResponseWriter, status int, name string, data any) {
	var buf bytes.Buffer
	if err := s.templates.ExecuteTemplate(&buf, name, data); err != nil {
		log.Printf("render %s: %v", name, err)
		http.Error(w, "Something went wrong.", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	w.Write(buf.Bytes())
}

func asset(path, contentType string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", contentType+"; charset=utf-8")
		http.ServeFileFS(w, r, files, path)
	}
}

// hasScript reports whether the client has been built.
func (s *server) hasScript() bool {
	info, err := os.Stat(s.script)
	return err == nil && info.Mode().IsRegular()
}

func (s *server) handrail(w http.ResponseWriter, r *http.Request) {
	if !s.hasScript() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
	http.ServeFile(w, r, s.script)
}

// field returns a form value on one line, without surrounding space.
func field(r *http.Request, name string) string {
	return strings.Join(strings.Fields(r.PostForm.Get(name)), " ")
}

func ref(id int) string { return "#" + strconv.Itoa(id) }
