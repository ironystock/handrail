// Command issues is a small issue tracker that shows handrail on an ordinary
// htmx 4 page, and the server that handrail's browser tests drive.
//
// All its people, issues and settings are made up. State is in memory, starts
// from the same seed every time and never tells the time, so the same requests
// always get the same answers.
//
//	go run ./examples/issues [-addr 127.0.0.1:4930] [-client client] [-test-reset]
//
// Run it from the root of the repository, or say where client/ is with -client.
// Without client/hx-handrail.js the page leaves the script out and still works.
//
// It has no login. Don't serve it to a network you don't trust.
package main

import (
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"path/filepath"
	"time"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:4930", "address to listen on")
	client := flag.String("client", "client", "directory that holds hx-handrail.js, read on every request")
	testReset := flag.Bool("test-reset", false, "for tests: add POST /test/reset, which restores the seed data")
	flag.Parse()

	ln, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("issues example: http://%s\n", ln.Addr())
	srv := &http.Server{
		Handler:           newServer(filepath.Join(*client, "hx-handrail.js"), *testReset),
		ReadHeaderTimeout: 5 * time.Second,
	}
	log.Fatal(srv.Serve(ln))
}
