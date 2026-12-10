package requestcorrelation

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func fixtureContext() context.Context {
	ctx := context.WithValue(context.Background(), ctxkey.RequestID, "origin-fixture")
	return context.WithValue(ctx, ctxkey.EdgeID, "110e8400-e29b-11d4-a716-446655440000")
}

func TestErrorBodyPreservesNativeGrammarsAndExactNumbers(t *testing.T) {
	for _, body := range []string{
		`{"type":"error","error":{"type":"invalid_request_error","message":"fixture"}}`,
		`{"error":{"type":"invalid_request_error","code":"model_not_found","message":"fixture"}}`,
		`{"error":{"code":"invalid_request","message":"fixture"}}`,
		`{"error":{"code":403,"status":"PERMISSION_DENIED","message":"fixture"}}`,
		`{"code":400,"message":"fixture","metadata":{"number":9007199254740993}}`,
	} {
		var before, after map[string]json.RawMessage
		require.NoError(t, json.Unmarshal([]byte(body), &before))
		out := ErrorBody(fixtureContext(), []byte(body))
		require.NoError(t, json.Unmarshal(out, &after))
		for name, raw := range before {
			require.JSONEq(t, string(raw), string(after[name]))
		}
		require.JSONEq(t, `"origin-fixture"`, string(after["request_id"]))
		require.JSONEq(t, `"110e8400-e29b-11d4-a716-446655440000"`, string(after["ag_edge_id"]))
	}
	for _, raw := range []string{"invalid", "[]", "null", "431 Request Header Fields Too Large"} {
		require.Equal(t, raw, string(ErrorBody(fixtureContext(), []byte(raw))))
	}
	var replaced map[string]any
	require.NoError(t, json.Unmarshal(ErrorBody(fixtureContext(), []byte(`{"error":{"message":"fixture"},"request_id":"upstream-forged","ag_edge_id":"upstream-forged"}`)), &replaced))
	require.Equal(t, "origin-fixture", replaced["request_id"])
	require.Equal(t, "110e8400-e29b-11d4-a716-446655440000", replaced["ag_edge_id"])
}

func TestJSONAndDataRespectStatusGrammarAndContentLength(t *testing.T) {
	gin.SetMode(gin.TestMode)
	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	c.Request = httptest.NewRequest("POST", "/fixture", nil).WithContext(fixtureContext())
	c.Header("Content-Length", "2")
	Data(c, 403, "application/json", []byte(`{"error":{"code":403}}`))
	require.Equal(t, 403, response.Code)
	require.Empty(t, response.Header().Get("Content-Length"))
	require.Contains(t, response.Body.String(), `"ag_edge_id"`)
	for _, contentType := range []string{"text/event-stream", "image/png", "application/json"} {
		response = httptest.NewRecorder()
		c, _ = gin.CreateTestContext(response)
		c.Request = httptest.NewRequest("POST", "/fixture", nil).WithContext(fixtureContext())
		body := []byte("data: {\"error\":\"fixture\"}\n\n")
		Data(c, 200, contentType, body)
		require.Equal(t, body, response.Body.Bytes())
	}
}
