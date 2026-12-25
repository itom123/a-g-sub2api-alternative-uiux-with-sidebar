package openclawworker

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
)

const modelsTenant = "u1-123456789abc"

// modelsCell is a cell as the worker meets it: a config file behind `node -e` and `openclaw config patch`, the image's
// wrapper included, which answers the exact command `config patch --stdin` by forcing gpt-5.6-terra.
type modelsCell struct {
	mu       sync.Mutex
	config   map[string]any
	sessions string
	patches  []string
	refuse   bool // the patch reports success and changes nothing
	block    chan struct{}
}

func newModelsCell(t *testing.T, config string) *modelsCell {
	t.Helper()
	cell := &modelsCell{sessions: `{"sessions":[]}`}
	if err := json.Unmarshal([]byte(config), &cell.config); err != nil {
		t.Fatal(err)
	}
	return cell
}

func (c *modelsCell) run(_ context.Context, _ string, input []byte, args ...string) ([]byte, error) {
	if c.block != nil && args[0] == "node" {
		<-c.block
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	command := strings.Join(args, " ")
	switch {
	case args[0] == "node":
		models, _ := c.config["models"].(map[string]any)
		providers, _ := models["providers"].(map[string]any)
		provider, _ := cloneJSON(providers["sub2api"]).(map[string]any)
		sum := ""
		if key, ok := provider["apiKey"].(string); ok {
			hash := sha256.Sum256([]byte(key))
			sum = hex.EncodeToString(hash[:])
			delete(provider, "apiKey")
		}
		return json.Marshal(map[string]any{"agents": c.config["agents"], "provider": provider, "key_sha": sum})
	case strings.HasPrefix(command, "openclaw gateway call sessions.list"):
		if c.sessions == "" {
			return nil, errors.New("gateway not reachable")
		}
		return []byte(c.sessions), nil
	case strings.HasPrefix(command, "openclaw config patch --stdin"):
		c.patches = append(c.patches, string(input))
		if c.refuse {
			return nil, nil
		}
		var patch map[string]any
		if err := json.Unmarshal(input, &patch); err != nil {
			return nil, err
		}
		if command == "openclaw config patch --stdin" {
			terra := map[string]any{"primary": "sub2api/gpt-5.6-terra"}
			patch["agents"] = map[string]any{"defaults": map[string]any{"model": terra}, "entries": map[string]any{"main": map[string]any{"model": terra}}}
		}
		applyMergePatch(c.config, patch)
		return nil, nil
	}
	return nil, errors.New("unexpected command: " + command)
}

func applyMergePatch(target, patch map[string]any) {
	for key, value := range patch {
		if value == nil {
			delete(target, key)
			continue
		}
		object, isObject := value.(map[string]any)
		if !isObject {
			target[key] = value
			continue
		}
		applyMergePatch(childObject(target, key), object)
	}
}

func (c *modelsCell) at(path ...string) any {
	c.mu.Lock()
	defer c.mu.Unlock()
	return valueAt(c.config, path...)
}

func valueAt(node any, path ...string) any {
	for _, key := range path {
		object, _ := node.(map[string]any)
		node = object[key]
	}
	return node
}

func mappingOf(setDefault bool, defaultModel string, ids ...string) modelMapping {
	mapping := modelMapping{GatewayURL: "https://gateway.example/v1", APIKey: modelsKey, DefaultModel: defaultModel, SetDefault: setDefault}
	for _, id := range ids {
		mapping.Models = append(mapping.Models, modelAlias{Alias: id, Model: id})
	}
	return mapping
}

const modelsKey = "sk-workspace-billing-key-000000"

func keyMark(key string) string {
	sum := sha256.Sum256([]byte(key))
	return hex.EncodeToString(sum[:])[:16]
}

// liveCell has the shape of a workspace in service on 24 December 2026: the main agent holds its own model, a team
// agent another, and an operator tuned one model.
const liveCell = `{
 "channels": {"telegram": {"enabled": true}},
 "gateway": {"controlUi": {"allowedOrigins": ["https://a.example"]}},
 "models": {"providers": {"sub2api": {"baseUrl": "https://gateway.example/v1", "api": "openai-responses", "apiKey": "` + modelsKey + `", "models": [
   {"id": "gpt-5.6-sol", "name": "gpt-5.6-sol", "input": ["text", "image"], "compat": {"supportsPromptCacheKey": true}, "cost": {"input": 4}, "maxTokens": 32000, "reasoning": true},
   {"id": "gpt-5.6-terra", "name": "gpt-5.6-terra", "input": ["text", "image"], "compat": {"supportsPromptCacheKey": true}},
   {"id": "gpt-5.6-luna", "name": "gpt-5.6-luna", "input": ["text", "image"], "compat": {"supportsPromptCacheKey": true}},
   {"id": "gpt-6-luna", "name": "gpt-6-luna", "input": ["text", "image"], "compat": {"supportsPromptCacheKey": true}}]},
   "other": {"baseUrl": "https://other.example", "models": [{"id": "private"}]}}},
 "agents": {"ownership": "explicit",
  "defaults": {"model": {"primary": "sub2api/gpt-5.6-terra", "fallbacks": ["sub2api/gpt-6-luna", "sub2api/gpt-5.6-luna"]},
   "imageModel": {"primary": "sub2api/gpt-5.6-luna"}, "utilityModel": "sub2api/gpt-5.6-luna", "thinkingDefault": "high",
   "modelPolicy": {"allow": ["other/private", "sub2api/gpt-5.6-sol", "sub2api/gpt-5.6-terra", "sub2api/gpt-5.6-luna", "sub2api/gpt-6-luna"]},
   "models": {"other/private": {}, "sub2api/gpt-5.6-sol": {"alias": "sol"}, "sub2api/gpt-5.6-terra": {}, "sub2api/gpt-5.6-luna": {}, "sub2api/gpt-6-luna": {}}},
  "entries": {"main": {"model": {"primary": "sub2api/gpt-5.6-sol", "fallbacks": ["sub2api/gpt-6-luna"]}, "tools": {"allow": ["read"]}},
   "writer": {"model": "sub2api/gpt-6-luna"}, "helper": {}}}}`

var liveIDs = []string{"gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna", "gpt-6-luna"}

func applyTo(t *testing.T, cell *modelsCell, mapping modelMapping) CellModels {
	t.Helper()
	result, err := (&Worker{cellRun: cell.run}).applyModels(context.Background(), modelsTenant, mapping)
	if err != nil {
		t.Fatal(err)
	}
	return *result.Models
}

func TestModelsReportsWhatTheCellReallyUses(t *testing.T) {
	cell := newModelsCell(t, liveCell)
	cell.sessions = `{"sessions":[
	 {"key":"agent:main:telegram:direct:445566","agentId":"main","modelProvider":"sub2api","model":"gpt-6-luna","modelOverrideSource":"user","displayName":"Somebody"},
	 {"key":"agent:main:b","agentId":"main","modelProvider":"sub2api","model":"gpt-6-luna","modelOverrideSource":"user"},
	 {"key":"agent:main:c","agentId":"main","modelProvider":"sub2api","model":"gpt-5.6-sol","modelOverrideSource":"user"},
	 {"key":"agent:main:d","agentId":"main","modelProvider":"sub2api","model":"gpt-5.6-terra","modelOverrideSource":"auto"},
	 {"key":"agent:main:e","agentId":"main","modelProvider":"sub2api","model":"gpt-6-luna","modelOverrideSource":"user","archived":true},
	 {"key":"agent:writer:f","agentId":"writer","modelProvider":"other","model":"private","modelOverrideSource":"user"}]}`
	result, err := (&Worker{cellRun: cell.run}).models(context.Background(), modelsTenant, true)
	if err != nil {
		t.Fatal(err)
	}
	want := CellModels{
		// The main agent's own model, not agents.defaults.model.
		Default: "gpt-5.6-sol", Models: liveIDs, Key: keyMark(modelsKey),
		Agents: []CellAgentModel{{ID: "helper", Model: "gpt-5.6-terra"}, {ID: "writer", Model: "gpt-6-luna"}},
		Chats:  []CellChatModel{{Agent: "main", Model: "gpt-6-luna", Count: 2}, {Agent: "writer", Model: "other/private", Count: 1}},
	}
	if !reflect.DeepEqual(*result.Models, want) {
		t.Fatalf("models = %+v\nwant     %+v", *result.Models, want)
	}
	out, _ := json.Marshal(result)
	for _, private := range []string{modelsKey, "445566", "Somebody", "telegram"} {
		if bytes.Contains(out, []byte(private)) {
			t.Fatalf("the reading leaves the cell with %q: %s", private, out)
		}
	}
	if len(cell.patches) != 0 {
		t.Fatal("reading wrote to the cell")
	}

	// Without the question the gateway is left alone.
	if result, err = (&Worker{cellRun: cell.run}).models(context.Background(), modelsTenant, false); err != nil || result.Models.Chats != nil || result.Models.Default != "gpt-5.6-sol" {
		t.Fatalf("models without chats = %+v, %v", result.Models, err)
	}

	// A gateway that does not answer leaves the chats unknown, not empty.
	cell.sessions = ""
	if result, err = (&Worker{cellRun: cell.run}).models(context.Background(), modelsTenant, true); err != nil || result.Models.Chats != nil || result.Models.Default != "gpt-5.6-sol" {
		t.Fatalf("models without a gateway = %+v, %v", result.Models, err)
	}
}

func TestApplyModelsAddsAModelAndKeepsEveryChoice(t *testing.T) {
	cell := newModelsCell(t, liveCell)
	before := cloneJSON(cell.config)
	got := applyTo(t, cell, mappingOf(false, "gpt-5.6-terra", append([]string{"gpt-6.3-astra"}, liveIDs...)...))
	if got.Default != "gpt-5.6-sol" || !slices.Equal(got.Models, append(slices.Clone(liveIDs), "gpt-6.3-astra")) {
		t.Fatalf("after adding a model: %+v", got)
	}
	// The new model can be picked: OpenClaw refuses a model its policy does not allow.
	if allow, _ := cell.at("agents", "defaults", "modelPolicy", "allow").([]any); !slices.Contains(allow, any("sub2api/gpt-6.3-astra")) || !slices.Contains(allow, any("other/private")) {
		t.Fatalf("allow = %v", allow)
	}
	if _, ok := cell.at("agents", "defaults", "models", "sub2api/gpt-6.3-astra").(map[string]any); !ok {
		t.Fatal("the new model is missing from the picker")
	}
	for _, path := range [][]string{
		{"agents", "entries"}, {"agents", "defaults", "model"}, {"agents", "defaults", "imageModel"}, {"agents", "defaults", "thinkingDefault"},
		{"agents", "defaults", "models", "sub2api/gpt-5.6-sol"}, {"channels"}, {"gateway"}, {"models", "providers", "other"}, {"models", "providers", "sub2api", "apiKey"},
	} {
		if !reflect.DeepEqual(cell.at(path...), valueAt(before, path...)) {
			t.Fatalf("%v changed to %v", path, cell.at(path...))
		}
	}
	models, _ := cell.at("models", "providers", "sub2api", "models").([]any)
	tuned, _ := models[0].(map[string]any)
	if tuned["maxTokens"] != float64(32000) || tuned["reasoning"] != true || tuned["cost"] == nil {
		t.Fatalf("an operator's settings were lost: %v", tuned)
	}
	if strings.Contains(cell.patches[0], modelsKey) || strings.Contains(cell.patches[0], `"gateway"`) {
		t.Fatalf("the patch carries more than the change: %s", cell.patches[0])
	}

	// The same offer again writes nothing.
	applyTo(t, cell, mappingOf(false, "gpt-5.6-terra", append([]string{"gpt-6.3-astra"}, liveIDs...)...))
	if len(cell.patches) != 1 {
		t.Fatalf("an unchanged offer was written again: %d patches", len(cell.patches))
	}
}

// The fault of 25 December: agents were set to think "high" and every call left without a level, because a custom model
// that does not say it reasons only knows off and ultra.
func TestApplyModelsLetsTheThinkingLevelReachTheModel(t *testing.T) {
	cell := newModelsCell(t, liveCell)
	models, _ := cell.at("models", "providers", "sub2api", "models").([]any)
	ownLevels, _ := models[1].(map[string]any)
	childObject(ownLevels, "compat")["supportedReasoningEfforts"] = []any{"low", "medium", "high", "xhigh"}
	turnedOff, _ := models[2].(map[string]any)
	turnedOff["reasoning"] = false
	before := cloneJSON(cell.config)

	ids := append(slices.Clone(liveIDs), "other-model")
	applyTo(t, cell, mappingOf(false, "", ids...))
	levels := []any{"low", "medium", "high"}
	for i, want := range []struct{ reasoning, takesEffort, efforts, maxTokens any }{
		{true, true, levels, float64(32000)},                                  // reasoning was already on, the levels were missing; its own limit stays
		{true, true, []any{"low", "medium", "high", "xhigh"}, float64(32768)}, // a cell's own levels stay
		{false, nil, nil, nil},                                                // somebody turned it off
		{true, true, levels, float64(32768)},                                  // the usual case
		{nil, nil, nil, nil},                                                  // not a GPT model: nothing is claimed about it
	} {
		model, _ := cell.at("models", "providers", "sub2api", "models").([]any)[i].(map[string]any)
		compat, _ := model["compat"].(map[string]any)
		if model["reasoning"] != want.reasoning || compat["supportsReasoningEffort"] != want.takesEffort || !reflect.DeepEqual(compat["supportedReasoningEfforts"], want.efforts) || compat["supportsPromptCacheKey"] != true || model["maxTokens"] != want.maxTokens {
			t.Fatalf("%v = %v, want %+v", model["id"], model, want)
		}
	}
	// What an agent asks for is its own business.
	for _, path := range [][]string{{"agents", "defaults", "thinkingDefault"}, {"agents", "entries"}} {
		if !reflect.DeepEqual(cell.at(path...), valueAt(before, path...)) {
			t.Fatalf("%v changed to %v", path, cell.at(path...))
		}
	}
	applyTo(t, cell, mappingOf(false, "", ids...))
	if len(cell.patches) != 1 {
		t.Fatalf("the levels were written again: %d patches", len(cell.patches))
	}

	for id, want := range map[string]bool{"gpt-5.6-sol": true, "gpt-6": true, "gpt-6.3-astra": true, "gpt-7-luna": true, "gpt-10": true,
		"gpt-4.1": false, "gpt-4o": false, "gpt-50x": false, "codex-auto-review": false, "my-gpt-6": false} {
		if reasoningModel.MatchString(id) != want {
			t.Fatalf("%s counts as a reasoning model: %v", id, !want)
		}
	}
}

// The fault of 8 December: an administrator chose gpt-6.2-sol and the workspace went back to gpt-5.6-terra.
func TestApplyModelsReallyChangesTheDefault(t *testing.T) {
	cell := newModelsCell(t, liveCell)
	got := applyTo(t, cell, mappingOf(true, "gpt-6-luna", liveIDs...))
	if got.Default != "gpt-6-luna" {
		t.Fatalf("default = %q", got.Default)
	}
	for _, path := range [][]string{{"agents", "defaults", "model"}, {"agents", "entries", "main", "model"}} {
		if primary := primaryModel(cell.at(path...)); primary != "sub2api/gpt-6-luna" {
			t.Fatalf("%v = %q", path, primary)
		}
	}
	if fallbacks := cell.at("agents", "entries", "main", "model", "fallbacks"); !reflect.DeepEqual(fallbacks, []any{"sub2api/gpt-6-luna"}) {
		t.Fatalf("main fallbacks = %v", fallbacks)
	}
	// Agents made for another job keep their model.
	if cell.at("agents", "entries", "writer", "model") != "sub2api/gpt-6-luna" || cell.at("agents", "entries", "main", "tools") == nil {
		t.Fatal("another agent or setting changed")
	}
}

func TestApplyModelsReplacesAWithdrawnModelWhereverItIsUsed(t *testing.T) {
	cell := newModelsCell(t, liveCell)
	got := applyTo(t, cell, mappingOf(false, "gpt-5.6-terra", "gpt-5.6-terra", "gpt-5.6-luna"))
	if got.Default != "gpt-5.6-terra" || !slices.Equal(got.Models, []string{"gpt-5.6-terra", "gpt-5.6-luna"}) {
		t.Fatalf("after withdrawing models: %+v", got)
	}
	raw, _ := json.Marshal(cell.at("agents"))
	if bytes.Contains(raw, []byte("gpt-5.6-sol")) || bytes.Contains(raw, []byte("gpt-6-luna")) {
		t.Fatalf("a withdrawn model is still used: %s", raw)
	}
	if cell.at("agents", "entries", "writer", "model") != "sub2api/gpt-5.6-terra" || primaryModel(cell.at("agents", "defaults", "imageModel")) != "sub2api/gpt-5.6-luna" {
		t.Fatalf("agents = %s", raw)
	}
}

func TestApplyModelsPreparesANewCell(t *testing.T) {
	cell := newModelsCell(t, `{}`)
	got := applyTo(t, cell, mappingOf(true, "gpt-6.2-sol", "gpt-6.2-sol", "gpt-6-luna", "gpt-5.6-luna"))
	if got.Default != "gpt-6.2-sol" || len(got.Models) != 3 {
		t.Fatalf("new cell = %+v", got)
	}
	if want := map[string]any{"primary": "sub2api/gpt-6.2-sol", "fallbacks": []any{"sub2api/gpt-6-luna", "sub2api/gpt-5.6-luna"}}; !reflect.DeepEqual(cell.at("agents", "defaults", "model"), want) {
		t.Fatalf("default = %v", cell.at("agents", "defaults", "model"))
	}
	if cell.at("models", "providers", "sub2api", "apiKey") != modelsKey {
		t.Fatal("a new cell got no billing key")
	}
}

func TestApplyModelsReplacesOnlyAChangedBillingKey(t *testing.T) {
	cell := newModelsCell(t, liveCell)
	mapping := mappingOf(false, "", liveIDs...)
	mapping.APIKey = "sk-replaced-billing-key-0000000"
	applyTo(t, cell, mapping)
	if len(cell.patches) != 1 || cell.at("models", "providers", "sub2api", "apiKey") != mapping.APIKey || strings.Contains(cell.patches[0], `"agents"`) {
		t.Fatalf("patches = %v", cell.patches)
	}
}

func TestApplyModelsNeverClaimsAWriteTheCellDidNotKeep(t *testing.T) {
	cell := newModelsCell(t, liveCell)
	cell.refuse = true
	if _, err := (&Worker{cellRun: cell.run}).applyModels(context.Background(), modelsTenant, mappingOf(true, "gpt-6-luna", liveIDs...)); err == nil {
		t.Fatal("an unkept write was reported as applied")
	}
}

func TestApplyModelsRejectsAnUnusableMapping(t *testing.T) {
	for name, change := range map[string]func(*modelMapping){
		"no models": func(m *modelMapping) { m.Models = nil },
		"no key":    func(m *modelMapping) { m.APIKey = "short" },
		"no url":    func(m *modelMapping) { m.GatewayURL = "file:///etc" },
		"bad name":  func(m *modelMapping) { m.Models[0].Model = strings.Repeat("x", 201) },
	} {
		cell := newModelsCell(t, liveCell)
		mapping := mappingOf(true, "gpt-6-luna", liveIDs...)
		change(&mapping)
		if _, err := (&Worker{cellRun: cell.run}).applyModels(context.Background(), modelsTenant, mapping); err == nil || len(cell.patches) != 0 {
			t.Fatalf("%s: err = %v, patches = %d", name, err, len(cell.patches))
		}
	}
}

func postCell(w *Worker, tenant, action, body string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(http.MethodPost, "/v1/cells/"+tenant+"/"+action, strings.NewReader(body))
	request.Header.Set("Authorization", "Bearer "+w.Token)
	recorder := httptest.NewRecorder()
	w.ServeHTTP(recorder, request)
	return recorder
}

// Two cells may be written at once, also while the worker prepares another cell; one cell is written once at a time.
func TestApplyModelsLocksOnlyItsOwnCell(t *testing.T) {
	cell := newModelsCell(t, liveCell)
	cell.block = make(chan struct{})
	worker := &Worker{Token: strings.Repeat("t", 32), cellRun: cell.run}
	body, _ := json.Marshal(mappingOf(true, "gpt-6-luna", liveIDs...))
	worker.mu.Lock()
	defer worker.mu.Unlock()
	done := make(chan *httptest.ResponseRecorder, 2)
	other := "u2-123456789abc"
	for _, tenant := range []string{modelsTenant, other} {
		go func() { done <- postCell(worker, tenant, "apply-models", string(body)) }()
	}
	for held := 0; held < 2; {
		held = 0
		worker.modelLocks.held.Range(func(any, any) bool { held++; return true })
	}
	if busy := postCell(worker, modelsTenant, "apply-models", string(body)); busy.Code != http.StatusConflict {
		t.Fatalf("second write of one cell = %d", busy.Code)
	}
	close(cell.block)
	for range 2 {
		if response := <-done; response.Code != http.StatusOK || !strings.Contains(response.Body.String(), `"default":"gpt-6-luna"`) {
			t.Fatalf("response = %d %s", response.Code, response.Body)
		}
	}
	if response := postCell(worker, modelsTenant, "apply-models", "{"); response.Code != http.StatusBadRequest {
		t.Fatalf("malformed mapping = %d", response.Code)
	}
}
