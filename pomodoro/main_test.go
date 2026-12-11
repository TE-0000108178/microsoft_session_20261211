package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestWebFiles(t *testing.T) {
	handler, err := newHandler()
	if err != nil {
		t.Fatal(err)
	}

	tests := []struct {
		method      string
		path        string
		status      int
		contentType string
		content     string
	}{
		{http.MethodGet, "/", http.StatusOK, "text/html", "ポモドーロタイマー"},
		{http.MethodGet, "/?source=test", http.StatusOK, "text/html", "ポモドーロタイマー"},
		{http.MethodGet, "/style.css", http.StatusOK, "text/css", ".timer"},
		{http.MethodGet, "/app.js", http.StatusOK, "text/javascript", "mountApp"},
		{http.MethodGet, "/timer.mjs", http.StatusOK, "text/javascript", "transition"},
		{http.MethodHead, "/", http.StatusOK, "text/html", ""},
		{http.MethodHead, "/style.css", http.StatusOK, "text/css", ""},
		{http.MethodGet, "/missing", http.StatusNotFound, "text/plain", "404"},
		{http.MethodGet, "/main.go", http.StatusNotFound, "text/plain", "404"},
		{http.MethodGet, "/README.md", http.StatusNotFound, "text/plain", "404"},
		{http.MethodGet, "/index.test.mjs", http.StatusNotFound, "text/plain", "404"},
		{http.MethodGet, "/package.json", http.StatusNotFound, "text/plain", "404"},
		{http.MethodGet, "/../main.go", http.StatusNotFound, "text/plain", "404"},
	}

	for _, tt := range tests {
		t.Run(tt.method+" "+tt.path, func(t *testing.T) {
			request := httptest.NewRequest(tt.method, tt.path, nil)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)

			if response.Code != tt.status {
				t.Errorf("status = %d, want %d", response.Code, tt.status)
			}
			if contentType := response.Header().Get("Content-Type"); !strings.HasPrefix(contentType, tt.contentType) {
				t.Errorf("Content-Type = %q, want prefix %q", contentType, tt.contentType)
			}
			if !strings.Contains(response.Body.String(), tt.content) {
				t.Errorf("response does not contain %q", tt.content)
			}
			if tt.method == http.MethodHead && response.Body.Len() != 0 {
				t.Errorf("HEAD response body is not empty: %q", response.Body.String())
			}
		})
	}
}
