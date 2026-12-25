package handler

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type channelMonitorV2GroupAuthorizerStub struct {
	groups []service.Group
	err    error
	calls  []int64
}

func (s *channelMonitorV2GroupAuthorizerStub) GetAvailableGroups(_ context.Context, userID int64) ([]service.Group, error) {
	s.calls = append(s.calls, userID)
	return s.groups, s.err
}

func TestChannelMonitorV2QueryListSupportsRepeatedAndCommaValues(t *testing.T) {
	c, _ := gin.CreateTestContext(nil)
	c.Request = httptest.NewRequest("GET", "/?platform=openai,grok&platform=anthropic", nil)
	require.Equal(t, []string{"openai", "grok", "anthropic"}, queryList(c, "platform"))
}

func TestChannelMonitorV2GroupByQueryDefaultsAndRejectsInvalid(t *testing.T) {
	groupBy, err := service.ParseChannelMonitorV2GroupBy("")
	require.NoError(t, err)
	require.Equal(t, service.ChannelMonitorV2GroupByPlatformGroup, groupBy)
	_, err = service.ParseChannelMonitorV2GroupBy("invalid")
	require.Error(t, err)
}

func TestChannelMonitorV2MatrixHandlerRejectsInvalidGroupBy(t *testing.T) {
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodGet, "/channel-monitor-v2/matrix?group_by=invalid", nil)
	h := NewChannelMonitorV2Handler(service.NewChannelMonitorV2Service(nil), nil, nil)
	h.Matrix(c)
	require.Equal(t, http.StatusBadRequest, recorder.Code)
}

func TestChannelMonitorV2ScopeFilterUsesAvailableGroupsForOrdinaryUser(t *testing.T) {
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodGet, "/channel-monitor-v2/snapshot", nil)
	c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 42})
	authorizer := &channelMonitorV2GroupAuthorizerStub{groups: []service.Group{{ID: 3}, {ID: 7}}}
	h := &ChannelMonitorV2Handler{apiKeyService: authorizer}
	filter := service.ChannelMonitorV2Filter{GroupIDs: []int64{7, 9}}

	require.True(t, h.scopeFilter(c, &filter, false))
	require.True(t, filter.RestrictGroups)
	require.Equal(t, []int64{3, 7}, filter.AllowedGroupIDs)
	require.Equal(t, []int64{42}, authorizer.calls)
}

func TestChannelMonitorV2ScopeFilterPreservesEmptyOrdinaryUserScope(t *testing.T) {
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodGet, "/channel-monitor-v2/snapshot", nil)
	c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 42})
	h := &ChannelMonitorV2Handler{apiKeyService: &channelMonitorV2GroupAuthorizerStub{}}
	filter := service.ChannelMonitorV2Filter{}

	require.True(t, h.scopeFilter(c, &filter, false))
	require.True(t, filter.RestrictGroups)
	require.Empty(t, filter.AllowedGroupIDs)
}

func TestChannelMonitorV2ScopeFilterLeavesAdminUnrestricted(t *testing.T) {
	authorizer := &channelMonitorV2GroupAuthorizerStub{}
	h := &ChannelMonitorV2Handler{apiKeyService: authorizer}
	filter := service.ChannelMonitorV2Filter{GroupIDs: []int64{9}}

	require.True(t, h.scopeFilter(nil, &filter, true))
	require.False(t, filter.RestrictGroups)
	require.Nil(t, filter.AllowedGroupIDs)
	require.Empty(t, authorizer.calls)
}

type channelMonitorV2CatalogStub struct {
	offered map[service.ChannelMonitorV2ModelKey]bool
	err     error
	asked   [][]int64
}

func (s *channelMonitorV2CatalogStub) OfferedModels(_ context.Context, groupIDs []int64) (map[service.ChannelMonitorV2ModelKey]bool, error) {
	s.asked = append(s.asked, groupIDs)
	return s.offered, s.err
}

type channelMonitorV2MatrixRepoStub struct {
	service.ChannelMonitorV2Repository
	filters []service.ChannelMonitorV2Filter
}

func (s *channelMonitorV2MatrixRepoStub) GetConfig(context.Context) (*service.ChannelMonitorV2Config, error) {
	return &service.ChannelMonitorV2Config{Enabled: true}, nil
}

func (s *channelMonitorV2MatrixRepoStub) GetMatrix(_ context.Context, filter service.ChannelMonitorV2Filter, _ service.ChannelMonitorV2Config, _ service.ChannelMonitorV2GroupBy, _ bool) (*service.ChannelMonitorV2Matrix, error) {
	s.filters = append(s.filters, filter)
	return &service.ChannelMonitorV2Matrix{}, nil
}

func TestChannelMonitorV2MatrixAsksWhatTheViewersGroupsOffer(t *testing.T) {
	gin.SetMode(gin.TestMode)
	offered := map[service.ChannelMonitorV2ModelKey]bool{{Platform: "openai", Model: "gpt"}: true}
	for _, tc := range []struct {
		name, query string
		admin       bool
		catalogErr  error
		asked       [][]int64
		status      int
	}{
		{name: "every group of the viewer", query: "group_by=platform_model", asked: [][]int64{{3, 7}}, status: http.StatusOK},
		{name: "a chosen group, never one of others", query: "group_by=platform_model&group_id=7&group_id=9", asked: [][]int64{{7}}, status: http.StatusOK},
		{name: "another table stays with the own groups", query: "group_by=platform_group", status: http.StatusOK},
		{name: "administrators see everything as it is", query: "group_by=platform_model", admin: true, status: http.StatusOK},
		{name: "no answer rather than a wrong one", query: "group_by=platform_model", catalogErr: errors.New("down"), asked: [][]int64{{3, 7}}, status: http.StatusInternalServerError},
	} {
		t.Run(tc.name, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodGet, "/channel-monitor-v2/matrix?"+tc.query, nil)
			c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 42})
			catalog, repo := &channelMonitorV2CatalogStub{offered: offered, err: tc.catalogErr}, &channelMonitorV2MatrixRepoStub{}
			h := &ChannelMonitorV2Handler{service: service.NewChannelMonitorV2Service(repo), apiKeyService: &channelMonitorV2GroupAuthorizerStub{groups: []service.Group{{ID: 3}, {ID: 7}}}, catalog: catalog}
			h.matrix(c, tc.admin)
			require.Equal(t, tc.status, recorder.Code)
			require.Equal(t, tc.asked, catalog.asked)
			if tc.status != http.StatusOK {
				require.Empty(t, repo.filters)
				return
			}
			require.Equal(t, tc.asked != nil, repo.filters[0].Offered != nil)
		})
	}
}
