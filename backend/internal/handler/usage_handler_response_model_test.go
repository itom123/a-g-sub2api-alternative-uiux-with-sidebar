package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type responseModelUsageRepo struct {
	userUsageRepoCapture
	byID map[int64]service.UsageLog
}

func (r *responseModelUsageRepo) GetByID(_ context.Context, id int64) (*service.UsageLog, error) {
	log := r.byID[id]
	return &log, nil
}

type responseModelChannelRepo struct {
	service.ChannelRepository
	channels []service.Channel
}

func (r *responseModelChannelRepo) ListAll(context.Context) ([]service.Channel, error) {
	return r.channels, nil
}

func TestUserUsageResponseModelRequiresChannelOptIn(t *testing.T) {
	gin.SetMode(gin.TestMode)
	withExposure, withoutExposure := int64(1), int64(2)
	finalModel, intermediateModel := "model-final", "model-intermediate"
	logs := []service.UsageLog{
		{ID: 11, UserID: 42, ChannelID: &withExposure},
		{ID: 12, UserID: 42, ChannelID: &withoutExposure},
		{ID: 13, UserID: 42},
		{ID: 14, UserID: 77, ChannelID: &withExposure},
	}
	byID := make(map[int64]service.UsageLog, len(logs))
	for i := range logs {
		logs[i].Model = intermediateModel
		logs[i].RequestedModel = "model-requested"
		logs[i].UpstreamModel = &intermediateModel
		logs[i].UpstreamResponseModel = &finalModel
		logs[i].ModelMappingChain = &intermediateModel
		byID[logs[i].ID] = logs[i]
	}
	usageRepo := &responseModelUsageRepo{userUsageRepoCapture: userUsageRepoCapture{listRows: logs[:3]}, byID: byID}
	channelRepo := &responseModelChannelRepo{channels: []service.Channel{
		{ID: withExposure, Status: service.StatusActive, FeaturesConfig: map[string]any{"expose_response_model": true}},
		{ID: withoutExposure, Status: service.StatusActive, FeaturesConfig: map[string]any{"expose_response_model": false}},
	}}
	channels := service.NewChannelService(channelRepo, nil, nil, nil, nil)
	h := NewUsageHandler(service.NewUsageService(usageRepo, nil, nil, nil), nil, nil, nil, channels)
	router := gin.New()
	router.Use(func(c *gin.Context) {
		c.Set(string(middleware2.ContextKeyUser), middleware2.AuthSubject{UserID: 42})
	})
	router.GET("/usage", h.List)
	router.GET("/usage/:id", h.GetByID)
	get := func(path string, status int) *httptest.ResponseRecorder {
		t.Helper()
		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, path, nil))
		require.Equal(t, status, response.Code, response.Body.String())
		require.NotContains(t, response.Body.String(), intermediateModel)
		require.NotContains(t, response.Body.String(), `"upstream_response_model"`)
		require.NotContains(t, response.Body.String(), `"model_mapping_chain"`)
		return response
	}

	response := get("/usage?model=model-requested", http.StatusOK)
	var list struct {
		Data struct {
			Items []map[string]any `json:"items"`
		} `json:"data"`
	}
	require.NoError(t, json.Unmarshal(response.Body.Bytes(), &list))
	require.Len(t, list.Data.Items, 3)
	for _, row := range list.Data.Items {
		require.Equal(t, "model-requested", row["model"])
	}
	require.Equal(t, finalModel, list.Data.Items[0]["response_model"])
	require.NotContains(t, list.Data.Items[1], "response_model")
	require.NotContains(t, list.Data.Items[2], "response_model")
	require.Equal(t, int64(42), usageRepo.listFilters.UserID)
	require.Equal(t, "model-requested", usageRepo.listFilters.Model)
	require.Equal(t, usagestats.ModelSourceRequested, usageRepo.listFilters.ModelFilterSource)

	require.Contains(t, get("/usage/11", http.StatusOK).Body.String(), `"response_model":"model-final"`)
	require.NotContains(t, get("/usage/12", http.StatusOK).Body.String(), `"response_model"`)
	require.NotContains(t, get("/usage/14", http.StatusForbidden).Body.String(), finalModel)
}
