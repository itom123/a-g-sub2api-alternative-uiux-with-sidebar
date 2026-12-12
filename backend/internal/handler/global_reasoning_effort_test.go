package handler

import (
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestGlobalReasoningEffortInheritedByGroupHandlers(t *testing.T) {
	for _, platform := range []string{service.PlatformOpenAI, service.PlatformAnthropic} {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest("POST", "/v1/messages", nil)
		c.Request = c.Request.WithContext(service.WithGlobalReasoningEffortSettings(c.Request.Context(), &service.GlobalReasoningEffortSettings{Enabled: true, Mappings: []service.ReasoningEffortMapping{{From: "none", To: "low", Model: "gpt-6", MatchType: "prefix"}}}))
		key := &service.APIKey{Group: &service.Group{Platform: platform}}
		body := []byte(`{"model":"gpt-6.2-sol","reasoning":{"effort":"none"}}`)
		result, changed, err := applyOpenAIReasoningEffortPolicyForRequest(c, key, body)
		require.NoError(t, err)
		require.True(t, changed)
		require.Equal(t, "low", gjson.GetBytes(result, "reasoning.effort").String())
		require.Empty(t, key.Group.ReasoningEffortMappings, "inheritance never writes the group")
	}
}
