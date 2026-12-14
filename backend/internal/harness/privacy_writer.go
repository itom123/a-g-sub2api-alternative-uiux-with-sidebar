package harness

import (
	"bytes"
	"encoding/json"
	"errors"
	"strings"

	"github.com/gin-gonic/gin"
)

// privacyWriter removes server/provider error details before they can reach an
// employee. Successful model content is not interpreted as an owner account.
// SSE is framed before forwarding, so fragmented error JSON cannot bypass it.
type privacyWriter struct {
	gin.ResponseWriter
	pending   []byte
	sentError bool
	written   bool
}

func privateError() []byte {
	return []byte(`{"error":{"code":"MANAGED_ACCESS_UNAVAILABLE","type":"permission_error","message":"MANAGED_ACCESS_UNAVAILABLE"}}`)
}

func isErrorJSON(raw []byte) bool {
	var v map[string]json.RawMessage
	if json.Unmarshal(raw, &v) != nil || v == nil {
		return true
	}
	for _, name := range []string{"balance", "account_balance", "owner_balance", "owner", "user", "subscription", "subscriptions", "other_employees", "total_account_usage", "raw_key", "api_key"} {
		if _, exists := v[name]; exists {
			return true
		}
	}
	if _, message := v["message"]; message && v["choices"] == nil && v["data"] == nil {
		return true
	}
	if e, ok := v["error"]; ok && !bytes.Equal(bytes.TrimSpace(e), []byte("null")) {
		return true
	}
	var kind string
	_ = json.Unmarshal(v["type"], &kind)
	return kind == "error" || strings.HasSuffix(kind, ".failed")
}

func safeEvent(frame []byte) []byte {
	var payload []byte
	errorEvent := false
	for _, line := range bytes.Split(frame, []byte("\n")) {
		line = bytes.TrimSuffix(line, []byte("\r"))
		if bytes.HasPrefix(line, []byte("event:")) {
			kind := strings.TrimSpace(string(line[6:]))
			errorEvent = kind == "error" || strings.HasSuffix(kind, ".failed")
		}
		if bytes.HasPrefix(line, []byte("data:")) {
			if len(payload) > 0 {
				payload = append(payload, '\n')
			}
			payload = append(payload, bytes.TrimSpace(line[5:])...)
		}
	}
	if bytes.Equal(bytes.TrimSpace(payload), []byte("[DONE]")) {
		return []byte("data: [DONE]\n\n")
	}
	if len(payload) == 0 && !errorEvent {
		return []byte("\n\n")
	}
	if errorEvent || isErrorJSON(payload) {
		return append(append([]byte("event: error\ndata: "), privateError()...), []byte("\n\n")...)
	}
	var compact bytes.Buffer
	if json.Compact(&compact, payload) != nil {
		return append(append([]byte("event: error\ndata: "), privateError()...), []byte("\n\n")...)
	}
	return append(append([]byte("data: "), compact.Bytes()...), []byte("\n\n")...)
}

func (w *privacyWriter) Write(raw []byte) (int, error) {
	n := len(raw)
	w.written = true
	w.cleanHeaders()
	if w.Status() >= 400 {
		if !w.sentError {
			w.Header().Set("Content-Type", "application/json")
			w.sentError = true
			_, err := w.ResponseWriter.Write(privateError())
			return n, err
		}
		return n, nil
	}
	w.pending = append(w.pending, raw...)
	if strings.HasPrefix(w.Header().Get("Content-Type"), "text/event-stream") {
		for {
			i, length := bytes.Index(w.pending, []byte("\n\n")), 2
			if crlf := bytes.Index(w.pending, []byte("\r\n\r\n")); crlf >= 0 && (i < 0 || crlf < i) {
				i, length = crlf, 4
			}
			if i < 0 {
				break
			}
			frame := safeEvent(w.pending[:i+length])
			if _, err := w.ResponseWriter.Write(frame); err != nil {
				return 0, err
			}
			w.pending = w.pending[i+length:]
		}
		if len(w.pending) > 1<<20 {
			return 0, errors.New("managed stream frame too large")
		}
	} else if len(w.pending) > 32<<20 {
		return 0, errors.New("managed response too large")
	}
	return n, nil
}

func (w *privacyWriter) WriteString(raw string) (int, error) { return w.Write([]byte(raw)) }

// Buffering is a privacy boundary, not permission to retry a response that the
// handler has already written. Preserve Gin's logical replay/commit fence.
func (w *privacyWriter) Written() bool { return w.written || w.ResponseWriter.Written() }
func (w *privacyWriter) Size() int {
	if len(w.pending) > 0 {
		return max(0, w.ResponseWriter.Size()) + len(w.pending)
	}
	return w.ResponseWriter.Size()
}

func (w *privacyWriter) cleanHeaders() {
	// Provider diagnostics and billing headers are not an employee DTO. Length
	// and encoding cannot survive buffering/replacing a response body either.
	for key := range w.Header() {
		low := strings.ToLower(key)
		if low != "content-type" && low != "cache-control" && low != "vary" && low != "x-request-id" && !strings.HasPrefix(low, "access-control-") {
			w.Header().Del(key)
		}
	}
	w.Header().Set("Cache-Control", "private, no-store")
}

func (w *privacyWriter) WriteHeaderNow() { w.cleanHeaders(); w.ResponseWriter.WriteHeaderNow() }
func (w *privacyWriter) Flush()          { w.cleanHeaders(); w.ResponseWriter.Flush() }

func (w *privacyWriter) finish() {
	w.cleanHeaders()
	if len(w.pending) == 0 {
		return
	}
	if isErrorJSON(w.pending) {
		_, _ = w.ResponseWriter.Write(privateError())
	} else if !strings.HasPrefix(w.Header().Get("Content-Type"), "text/event-stream") {
		_, _ = w.ResponseWriter.Write(w.pending)
	}
	w.pending = nil
}
