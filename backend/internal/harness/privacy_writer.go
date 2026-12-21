package harness

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const managedFrameLimit = 1 << 20
const managedResponseLimit = 32 << 20

// privacyWriter is the server-to-employee boundary. Model text and tool
// arguments remain content; surrounding objects are reconstructed explicitly.
type privacyWriter struct {
	gin.ResponseWriter
	catalog        *service.DesktopCatalogScope
	pending        []byte
	trustedHeaders http.Header
	path, model    string
	id             string
	created        int64
	sentError      bool
	terminated     bool
	written        bool
}

func newPrivacyWriter(c *gin.Context) *privacyWriter {
	w := &privacyWriter{ResponseWriter: c.Writer, path: c.FullPath(), created: time.Now().Unix(), trustedHeaders: http.Header{}}
	// Snapshot CORS already decided by server middleware, before downstream
	// account auth or handlers can add/replace provider header values.
	for name, values := range c.Writer.Header() {
		if strings.HasPrefix(strings.ToLower(name), "access-control-") || strings.EqualFold(name, "vary") {
			w.trustedHeaders[name] = append([]string(nil), values...)
		}
	}
	return w
}

func (w *privacyWriter) responseID() string {
	if w.id == "" {
		w.id = "chatcmpl-managed-" + uuid.NewString()
	}
	return w.id
}

func privateError() []byte {
	return []byte(`{"error":{"code":"MANAGED_ACCESS_UNAVAILABLE","type":"permission_error","message":"MANAGED_ACCESS_UNAVAILABLE"}}`)
}

func (w *privacyWriter) stream() bool {
	return strings.HasPrefix(w.Header().Get("Content-Type"), "text/event-stream")
}

func (w *privacyWriter) failStream() error {
	w.pending = nil
	w.terminated = true
	if w.sentError {
		return nil
	}
	w.sentError = true
	w.cleanHeaders()
	_, err := w.ResponseWriter.Write(append(append([]byte("event: error\ndata: "), privateError()...), []byte("\n\n")...))
	return err
}

func (w *privacyWriter) failJSON() error {
	w.pending = nil
	w.terminated = true
	if w.sentError {
		return nil
	}
	w.sentError = true
	w.ResponseWriter.WriteHeader(http.StatusServiceUnavailable)
	w.Header().Set("Content-Type", "application/json")
	w.cleanHeaders()
	_, err := w.ResponseWriter.Write(privateError())
	return err
}

func (w *privacyWriter) event(frame []byte) error {
	var payload []byte
	for _, line := range bytes.Split(frame, []byte("\n")) {
		line = bytes.TrimSuffix(line, []byte("\r"))
		if bytes.HasPrefix(line, []byte("event:")) {
			kind := strings.TrimSpace(string(line[6:]))
			if kind != "" && kind != "message" && kind != "chat.completion.chunk" {
				return w.failStream()
			}
		}
		if bytes.HasPrefix(line, []byte("data:")) {
			if len(payload) > 0 {
				payload = append(payload, '\n')
			}
			payload = append(payload, bytes.TrimSpace(line[5:])...)
		}
	}
	if bytes.Equal(bytes.TrimSpace(payload), []byte("[DONE]")) {
		w.terminated = true
		_, err := w.ResponseWriter.Write([]byte("data: [DONE]\n\n"))
		return err
	}
	if len(payload) == 0 {
		_, err := w.ResponseWriter.Write([]byte(":\n\n"))
		return err
	}
	// Only the exact legacy concurrency ping is a heartbeat. Similar types
	// with diagnostic extensions must still go through success projection.
	var ping map[string]json.RawMessage
	if json.Unmarshal(payload, &ping) == nil && len(ping) == 1 && bytes.Equal(bytes.TrimSpace(ping["type"]), []byte(`"ping"`)) {
		_, err := w.ResponseWriter.Write([]byte(":\n\n"))
		return err
	}
	projected, err := w.projectResponse(payload)
	if err != nil {
		return w.failStream()
	}
	_, err = w.ResponseWriter.Write(append(append([]byte("data: "), projected...), []byte("\n\n")...))
	return err
}

func (w *privacyWriter) Write(raw []byte) (int, error) {
	n := len(raw)
	w.written = true
	if w.terminated {
		return n, nil
	}
	w.cleanHeaders()
	if w.Status() >= 400 {
		return n, w.failJSON()
	}
	if !w.stream() {
		if len(raw) > managedResponseLimit-len(w.pending) {
			_ = w.failJSON()
			return 0, errors.New("managed response too large")
		}
		w.pending = append(w.pending, raw...)
		return n, nil
	}
	// Copy at most one incomplete frame, not a whole upstream chunk. A large
	// write containing many valid frames remains valid. Ignored write errors
	// cannot grow a terminal buffer. Scan only the newly appended tail.
	for len(raw) > 0 && !w.terminated {
		previous := len(w.pending)
		take := min(len(raw), managedFrameLimit+4-previous)
		w.pending = append(w.pending, raw[:take]...)
		raw = raw[take:]
		scan := max(0, previous-3)
		for {
			tail := w.pending[scan:]
			i, length := bytes.Index(tail, []byte("\n\n")), 2
			if crlf := bytes.Index(tail, []byte("\r\n\r\n")); crlf >= 0 && (i < 0 || crlf < i) {
				i, length = crlf, 4
			}
			if i < 0 {
				break
			}
			i += scan
			if i > managedFrameLimit {
				_ = w.failStream()
				return 0, errors.New("managed stream frame too large")
			}
			if err := w.event(w.pending[:i]); err != nil {
				w.pending = nil
				w.terminated = true
				return 0, err
			}
			if w.terminated {
				w.pending = nil
				break
			}
			w.pending = w.pending[i+length:]
			scan = 0
		}
		if len(w.pending) > managedFrameLimit {
			_ = w.failStream()
			return 0, errors.New("managed stream frame too large")
		}
		if len(w.pending) == 0 {
			w.pending = nil
		}
	}
	return n, nil
}

func (w *privacyWriter) WriteString(raw string) (int, error) { return w.Write([]byte(raw)) }

// Buffering never reopens the gateway's dispatch/billing retry fence.
func (w *privacyWriter) Written() bool { return w.written || w.ResponseWriter.Written() }
func (w *privacyWriter) Size() int {
	if len(w.pending) > 0 {
		return max(0, w.ResponseWriter.Size()) + len(w.pending)
	}
	return w.ResponseWriter.Size()
}

func (w *privacyWriter) cleanHeaders() {
	contentType := "application/json"
	if w.stream() {
		contentType = "text/event-stream"
	}
	for name := range w.Header() {
		delete(w.Header(), name) // Also remove noncanonical provider map keys.
	}
	for name, values := range w.trustedHeaders {
		w.Header()[name] = append([]string(nil), values...)
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "private, no-store")
}

func (w *privacyWriter) WriteHeader(code int) {
	if code >= 400 {
		code = http.StatusServiceUnavailable // Only downstream errors are wrapped.
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *privacyWriter) WriteHeaderNow() {
	if w.Status() >= 400 {
		w.ResponseWriter.WriteHeader(http.StatusServiceUnavailable)
	}
	w.cleanHeaders()
	w.ResponseWriter.WriteHeaderNow()
}

func (w *privacyWriter) Flush() {
	w.written = true
	w.WriteHeaderNow()
	w.ResponseWriter.Flush()
}

func (w *privacyWriter) finish() {
	w.cleanHeaders()
	if w.terminated {
		w.pending = nil
		return
	}
	if w.Status() >= 400 {
		_ = w.failJSON()
		return
	}
	if len(w.pending) == 0 {
		return
	}
	if w.stream() {
		// EOF inside a frame is a framed, terminal failure, never bare JSON.
		_ = w.failStream()
		return
	}
	projected, err := w.projectResponse(w.pending)
	w.pending = nil
	if err != nil {
		_ = w.failJSON()
		return
	}
	_, _ = w.ResponseWriter.Write(projected)
}
