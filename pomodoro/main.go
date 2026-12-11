package main

import (
	"embed"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
)

//go:embed web/index.html web/style.css web/app.js web/timer.mjs
var webFiles embed.FS

func newHandler() (http.Handler, error) {
	files, err := fs.Sub(webFiles, "web")
	if err != nil {
		return nil, fmt.Errorf("prepare web files: %w", err)
	}

	return http.FileServer(http.FS(files)), nil
}

func main() {
	addr := flag.String("addr", ":8080", "HTTP listen address")
	flag.Parse()

	handler, err := newHandler()
	if err != nil {
		log.Fatal(err)
	}

	listener, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("Listening on %s", listener.Addr())
	if err := http.Serve(listener, handler); err != nil {
		log.Fatal(err)
	}
}
