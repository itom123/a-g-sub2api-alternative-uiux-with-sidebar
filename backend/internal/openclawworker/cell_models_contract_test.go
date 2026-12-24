package openclawworker

import (
	"context"
	"errors"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

// The control plane's own client against the worker: both sides name the actions and fields for themselves.
func TestControlPlaneReadsAndChangesACellThroughTheWorker(t *testing.T) {
	cell := newModelsCell(t, liveCell)
	cell.sessions = `{"sessions":[{"agentId":"main","modelProvider":"sub2api","model":"gpt-6-luna","modelOverrideSource":"user"}]}`
	worker := &Worker{Token: strings.Repeat("t", 32), cellRun: cell.run}
	server := httptest.NewServer(worker)
	defer server.Close()
	client := service.NewHTTPOpenClawFleetClient(server.URL, worker.Token)
	ctx := context.Background()

	read, err := client.Models(ctx, modelsTenant, true)
	if err != nil || read.Default != "gpt-5.6-sol" || !slices.Equal(read.Models, liveIDs) || len(read.Agents) != 2 || read.Key != keyMark(modelsKey) ||
		!slices.Equal(read.Chats, []service.OpenClawChatModel{{Agent: "main", Model: "gpt-6-luna", Count: 1}}) {
		t.Fatalf("read = %+v, %v", read, err)
	}
	if read, err = client.Models(ctx, modelsTenant, false); err != nil || read.Chats != nil {
		t.Fatalf("read without chats = %+v, %v", read, err)
	}

	mapping := service.OpenClawModelMapping{GatewayURL: "https://gateway.example/v1", APIKey: modelsKey, DefaultModel: "gpt-6.3-astra", SetDefault: true}
	for _, id := range append([]string{"gpt-6.3-astra"}, liveIDs...) {
		mapping.Models = append(mapping.Models, service.OpenClawModelAlias{Alias: id, Model: id})
	}
	changed, err := client.ApplyModels(ctx, modelsTenant, mapping)
	if err != nil || changed.Default != "gpt-6.3-astra" || !slices.Contains(changed.Models, "gpt-6.3-astra") {
		t.Fatalf("changed = %+v, %v", changed, err)
	}

	unlock, _ := worker.modelLocks.tryLock(modelsTenant)
	if _, err = client.ApplyModels(ctx, modelsTenant, mapping); !errors.Is(err, service.ErrOpenClawCellBusy) {
		t.Fatalf("a cell being written = %v", err)
	}
	unlock()
}
