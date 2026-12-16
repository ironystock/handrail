package main

import (
	"fmt"
	"html/template"
	"net/http"
	"path"
	"regexp"
	"strings"
)

// The base path (-base) puts the whole example under one path, such as
// /demo/handrail, where a site that has no server answers it from a recording
// (examples/issues/recording). Every route is served under it, and every URL
// the server writes starts with it: links, scripts, form actions, hx-*
// attributes and redirects. The page's own scripts read it from
// <html data-base>, which is left out when the base is "".

var basePattern = regexp.MustCompile(`^(/[A-Za-z0-9._~-]+)+$`)

// checkBase accepts "" and a clean path that starts with a slash and doesn't
// end with one, made of letters, digits and "-._~".
func checkBase(base string) error {
	if base == "" || basePattern.MatchString(base) && path.Clean(base) == base {
		return nil
	}
	return fmt.Errorf("-base %q: give a path such as /demo/handrail, with no slash at the end", base)
}

// templatesAt is a copy of the templates in which {{at "/path"}} gives the path
// under base, and {{base}} gives base.
func templatesAt(base string) *template.Template {
	return template.Must(templates.Clone()).Funcs(template.FuncMap{
		"at":   func(path string) string { return base + path },
		"base": func() string { return base },
	})
}

// based registers each "METHOD /path" pattern under the base path.
type based struct {
	mux  *http.ServeMux
	base string
}

func (b based) HandleFunc(pattern string, h http.HandlerFunc) {
	method, path, _ := strings.Cut(pattern, " ")
	b.mux.HandleFunc(method+" "+b.base+path, h)
}
