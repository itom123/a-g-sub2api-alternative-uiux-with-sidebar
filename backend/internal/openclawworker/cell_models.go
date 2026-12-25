package openclawworker

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/url"
	"reflect"
	"regexp"
	"sort"
	"strings"
	"sync"
)

// The cell is the truth for which model it uses; the control plane is the truth for which models it may offer
// (owner, 24 December 2026: "i want it real change"). Two actions carry that:
//   - models reads what a cell really runs: the default of its main agent, its other agents' models, and the chats
//     where somebody picked another model. It is read-only.
//   - apply-models brings a cell's offer in line with the control plane and, only when asked, sets its default. It
//     writes nothing that already holds, keeps every per-model setting and every choice made inside the cell, never
//     touches the gateway section, and reads the cell back before it reports success.
//
// Until then the default was fixed: an agent's own model (agents.entries.main.model) wins over agents.defaults.model,
// which was all the bridge wrote, and the image's /opt/clawhub/model-patch.mjs answers the exact command
// `openclaw config patch --stdin` by forcing gpt-5.6-terra into both. Naming the replaced path makes this another
// command, which the image passes to OpenClaw untouched.

const cellModelProvider = "sub2api"

const cellModelsPath = "models.providers." + cellModelProvider + ".models"

// cellFallbackModels are given to a cell that has no fallbacks of its own, cheapest last, as the image does.
var cellFallbackModels = []string{"gpt-6-luna", "gpt-5.6-luna"}

// cellModelsScript prints the agents and the managed provider of a cell's config. The billing key leaves the cell only
// as a hash, which is enough to see whether it has to be replaced. A cell without a config file yet prints {}.
const cellModelsScript = `const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const dir=process.env.OPENCLAW_STATE_DIR||path.join(os.homedir(),".openclaw");
const file=process.env.OPENCLAW_CONFIG_PATH||path.join(dir,"openclaw.json");
if(!fs.existsSync(file)){console.log("{}")}else{
const config=JSON.parse(fs.readFileSync(file,"utf8"));
const {apiKey,...provider}=config.models?.providers?.sub2api??{};
const key_sha=typeof apiKey==="string"?require("node:crypto").createHash("sha256").update(apiKey).digest("hex"):"";
console.log(JSON.stringify({agents:config.agents??{},provider,key_sha}))}`

var errCellModels = errors.New("OpenClaw models unavailable")

// CellModels is what a cell really offers and uses. Models outside the managed provider keep their full reference.
type CellModels struct {
	Default string           `json:"default"`
	Models  []string         `json:"models"`
	Agents  []CellAgentModel `json:"agents"`
	// Chats counts the chats where somebody picked another model than their agent's. Nil: not asked, or the gateway did not answer.
	Chats []CellChatModel `json:"chats"`
	// Key marks the billing key the cell holds (the start of its hash), so a replaced key is noticed.
	Key string `json:"key,omitempty"`
}

type CellAgentModel struct {
	ID    string `json:"id"`
	Model string `json:"model"`
}

type CellChatModel struct {
	Agent string `json:"agent"`
	Model string `json:"model"`
	Count int    `json:"count"`
}

type cellModelConfig struct {
	Agents   map[string]any `json:"agents"`
	Provider map[string]any `json:"provider"`
	KeySHA   string         `json:"key_sha"`
}

// cellModelLocks lets different cells be written at once and the same cell only once.
type cellModelLocks struct{ held sync.Map }

func (l *cellModelLocks) tryLock(tenant string) (func(), bool) {
	if _, busy := l.held.LoadOrStore(tenant, struct{}{}); busy {
		return nil, false
	}
	return func() { l.held.Delete(tenant) }, true
}

func (w *Worker) readCellModelConfig(ctx context.Context, tenant string) (cellModelConfig, error) {
	out, err := w.runCell(ctx, tenant, nil, "node", "-e", cellModelsScript)
	if err != nil {
		return cellModelConfig{}, errCellModels
	}
	var config cellModelConfig
	// Numbers keep their written form, so a setting that is not touched is never rewritten.
	decoder := json.NewDecoder(bytes.NewReader(out))
	decoder.UseNumber()
	if decoder.Decode(&config) != nil {
		return cellModelConfig{}, errCellModels
	}
	return config, nil
}

// models answers the read-only models action. The config is read in an instant; the chats need the cell's gateway and
// a few seconds of its CPU, so they are read only when asked for.
func (w *Worker) models(ctx context.Context, tenant string, withChats bool) (Result, error) {
	var chats []byte
	var chatsErr error
	var wait sync.WaitGroup
	if withChats {
		wait.Go(func() {
			chats, chatsErr = w.runCell(ctx, tenant, nil, "openclaw", "gateway", "call", "sessions.list", "--params", `{"limit":500}`, "--json", "--timeout", "15000")
		})
	}
	config, err := w.readCellModelConfig(ctx, tenant)
	wait.Wait()
	if err != nil {
		return Result{}, err
	}
	summary := summarizeCellModels(config)
	if withChats && chatsErr == nil {
		summary.Chats = summarizeCellChats(config, chats)
	}
	return Result{State: "ready", Models: &summary}, nil
}

// applyModels answers the apply-models action: read, change only what differs, read back.
func (w *Worker) applyModels(ctx context.Context, tenant string, mapping modelMapping) (Result, error) {
	config, err := w.readCellModelConfig(ctx, tenant)
	if err != nil {
		return Result{}, err
	}
	patch, changed, err := planCellModels(config, mapping)
	if err != nil {
		return Result{}, err
	}
	if changed {
		if err := w.patchCellConfig(ctx, tenant, patch); err != nil {
			return Result{}, err
		}
		if config, err = w.readCellModelConfig(ctx, tenant); err != nil {
			return Result{}, err
		}
		if _, pending, err := planCellModels(config, mapping); err != nil || pending {
			return Result{}, errors.New("the cell did not keep its models")
		}
	}
	summary := summarizeCellModels(config)
	return Result{State: "configured", Models: &summary}, nil
}

// patchCellConfig is the only place that writes models into a cell. The patch always carries the provider's whole model
// list, because the command names that path as replaced.
func (w *Worker) patchCellConfig(ctx context.Context, tenant string, patch map[string]any) error {
	input, err := json.Marshal(patch)
	if err != nil {
		return err
	}
	if _, err := w.runCell(ctx, tenant, input, "openclaw", "config", "patch", "--stdin", "--replace-path", cellModelsPath); err != nil {
		return errors.New("OpenClaw model mapping failed")
	}
	return nil
}

// planCellModels works out the config patch that makes a cell offer the mapping's models, and whether it changes
// anything. Models inside the cell keep their order and settings. A default is written only when the mapping says so
// or the cell has none; a model that is no longer offered is replaced by the default wherever an agent used it.
func planCellModels(config cellModelConfig, mapping modelMapping) (map[string]any, bool, error) {
	parsed, err := url.Parse(strings.TrimSpace(mapping.GatewayURL))
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return nil, false, errors.New("invalid model gateway URL")
	}
	if len(strings.TrimSpace(mapping.APIKey)) < 20 || len(mapping.Models) == 0 {
		return nil, false, errors.New("invalid model mapping")
	}
	names := make(map[string]string, len(mapping.Models))
	order := make([]string, 0, len(mapping.Models))
	defaultID := ""
	for _, model := range mapping.Models {
		alias, id := strings.TrimSpace(model.Alias), strings.TrimSpace(model.Model)
		if alias == "" || id == "" || len([]rune(alias)) > 100 || len([]rune(id)) > 200 {
			return nil, false, errors.New("invalid model alias")
		}
		if _, repeated := names[id]; repeated {
			continue
		}
		names[id] = alias
		order = append(order, id)
		if wanted := strings.TrimSpace(mapping.DefaultModel); defaultID == "" && (wanted == alias || wanted == id) {
			defaultID = id
		}
	}
	if defaultID == "" {
		defaultID = order[0]
	}

	models := make([]any, 0, len(order))
	placed := make(map[string]bool, len(order))
	existing, _ := config.Provider["models"].([]any)
	for _, item := range existing {
		model, _ := item.(map[string]any)
		id, _ := model["id"].(string)
		if name, offered := names[id]; offered && !placed[id] {
			placed[id] = true
			models = append(models, completeCellModel(model, id, name))
		}
	}
	for _, id := range order {
		if !placed[id] {
			models = append(models, completeCellModel(nil, id, names[id]))
		}
	}

	agents, _ := cloneJSON(config.Agents).(map[string]any)
	if agents == nil {
		agents = map[string]any{}
	}
	offered := func(ref string) bool {
		id, managed := strings.CutPrefix(ref, cellModelProvider+"/")
		id, _, _ = strings.Cut(id, "@")
		_, ok := names[id]
		return !managed || ok
	}
	duplicate := func(ref string) bool {
		id, openai := strings.CutPrefix(ref, "openai/")
		_, ok := names[id]
		return openai && ok
	}
	defaults := childObject(agents, "defaults")
	picker := childObject(defaults, "models")
	for ref := range picker {
		if !offered(ref) || duplicate(ref) {
			delete(picker, ref)
		}
	}
	policy := childObject(defaults, "modelPolicy")
	allow := []any{}
	allowed := map[string]bool{}
	before, _ := policy["allow"].([]any)
	for _, item := range before {
		if ref, ok := item.(string); ok && offered(ref) && !duplicate(ref) && !allowed[ref] {
			allowed[ref] = true
			allow = append(allow, ref)
		}
	}
	for _, id := range order {
		ref := cellModelRef(id)
		if _, ok := picker[ref]; !ok {
			picker[ref] = map[string]any{}
		}
		if !allowed[ref] {
			allow = append(allow, ref)
		}
	}
	policy["allow"] = allow

	entries, _ := agents["entries"].(map[string]any)
	mainAgent, _ := entries["main"].(map[string]any)
	if mapping.SetDefault || primaryModel(defaults["model"]) == "" {
		setPrimaryModel(defaults, cellModelRef(defaultID))
		if mapping.SetDefault && primaryModel(mainAgent["model"]) != "" {
			setPrimaryModel(mainAgent, cellModelRef(defaultID))
		}
	}
	replacement := primaryModel(defaults["model"])
	if !offered(replacement) {
		replacement = cellModelRef(defaultID)
	}
	replaceWithdrawnModels(agents, offered, replacement)
	if selection, ok := defaults["model"].(map[string]any); ok && selection["fallbacks"] == nil {
		fallbacks := []any{}
		for _, id := range cellFallbackModels {
			if _, ok := names[id]; ok && cellModelRef(id) != replacement {
				fallbacks = append(fallbacks, cellModelRef(id))
			}
		}
		if len(fallbacks) > 0 {
			selection["fallbacks"] = fallbacks
		}
	}

	provider := map[string]any{"baseUrl": parsed.String(), "api": "openai-responses", "models": models}
	changed := false
	for key, value := range provider {
		changed = changed || !reflect.DeepEqual(config.Provider[key], value)
	}
	if sum := sha256.Sum256([]byte(mapping.APIKey)); hex.EncodeToString(sum[:]) != config.KeySHA {
		provider["apiKey"] = mapping.APIKey
		changed = true
	}
	patch := map[string]any{"models": map[string]any{"providers": map[string]any{cellModelProvider: provider}}}
	if difference := mergePatch(config.Agents, agents); len(difference) > 0 {
		patch["agents"] = difference
		changed = true
	}
	return patch, changed, nil
}

// completeCellModel keeps everything a cell already says about a model and adds only what is missing.
func completeCellModel(existing map[string]any, id, name string) map[string]any {
	model, _ := cloneJSON(existing).(map[string]any)
	if model == nil {
		model = map[string]any{}
	}
	model["id"], model["name"] = id, name
	// ClawHub basics: every cell model accepts text and images. Without "input", OpenClaw treats the model as
	// text-only and rejects photos.
	if model["input"] == nil {
		model["input"] = []any{"text", "image"}
	}
	// OpenClaw only sends prompt_cache_key to api.openai.com by default. Without it, OAuth upstreams behind sub2api
	// get no cache affinity and each turn re-reads the whole context.
	if compat := childObject(model, "compat"); compat["supportsPromptCacheKey"] == nil {
		compat["supportsPromptCacheKey"] = true
	}
	// A custom model without "reasoning" only knows the levels off and ultra: OpenClaw then drops the level an agent
	// or a chat asks for, and the model answers at its own default (medium). The list ends at high, so that ultra,
	// until now the only choice beside off, does not become the most expensive level by itself. A cell that names its
	// own levels keeps them.
	if reasoningModel.MatchString(id) {
		if model["reasoning"] == nil {
			model["reasoning"] = true
		}
		if compat := childObject(model, "compat"); model["reasoning"] == true {
			if compat["supportsReasoningEffort"] == nil {
				compat["supportsReasoningEffort"] = true
			}
			if compat["supportsReasoningEffort"] == true && compat["supportedReasoningEfforts"] == nil {
				compat["supportedReasoningEfforts"] = []any{"low", "medium", "high"}
			}
			// Thinking counts towards the answer limit. OpenClaw 2026.10 sends 8192 when the model names none, too little
			// for a long answer at high; 32768 is what 2026.11 sends by itself.
			if model["maxTokens"] == nil {
				model["maxTokens"] = 32768
			}
		}
	}
	return model
}

// reasoningModel names the GPT models that take a reasoning effort: GPT-5 and later.
var reasoningModel = regexp.MustCompile(`^gpt-([5-9]|[1-9][0-9])([.-]|$)`)

// summarizeCellModels reads the models a cell offers and the one each agent starts with.
func summarizeCellModels(config cellModelConfig) CellModels {
	summary := CellModels{Models: []string{}, Agents: []CellAgentModel{}}
	if len(config.KeySHA) >= 16 {
		summary.Key = config.KeySHA[:16]
	}
	existing, _ := config.Provider["models"].([]any)
	for _, item := range existing {
		if model, ok := item.(map[string]any); ok {
			if id, ok := model["id"].(string); ok && id != "" {
				summary.Models = append(summary.Models, id)
			}
		}
	}
	agentModel := cellAgentModels(config)
	summary.Default = agentModel("main")
	entries, _ := config.Agents["entries"].(map[string]any)
	for id := range entries {
		if id != "main" {
			summary.Agents = append(summary.Agents, CellAgentModel{ID: id, Model: agentModel(id)})
		}
	}
	sort.Slice(summary.Agents, func(i, j int) bool { return summary.Agents[i].ID < summary.Agents[j].ID })
	return summary
}

// cellAgentModels answers which model an agent starts with: its own, else the cell's default.
func cellAgentModels(config cellModelConfig) func(string) string {
	defaults, _ := config.Agents["defaults"].(map[string]any)
	entries, _ := config.Agents["entries"].(map[string]any)
	return func(id string) string {
		agent, _ := entries[id].(map[string]any)
		ref := primaryModel(agent["model"])
		if ref == "" {
			ref = primaryModel(defaults["model"])
		}
		return strings.TrimPrefix(ref, cellModelProvider+"/")
	}
}

// summarizeCellChats counts chats per agent and picked model. Nothing that names a chat or a person is kept.
func summarizeCellChats(config cellModelConfig, out []byte) []CellChatModel {
	var listed struct {
		Sessions []struct {
			AgentID  string `json:"agentId"`
			Provider string `json:"modelProvider"`
			Model    string `json:"model"`
			Source   string `json:"modelOverrideSource"`
			Archived bool   `json:"archived"`
		} `json:"sessions"`
	}
	if json.Unmarshal(out, &listed) != nil {
		return nil
	}
	agentModel := cellAgentModels(config)
	counts := map[CellChatModel]int{}
	for _, chat := range listed.Sessions {
		model := chat.Model
		if chat.Provider != "" && chat.Provider != cellModelProvider {
			model = chat.Provider + "/" + chat.Model
		}
		if chat.Source != "user" || chat.Archived || model == "" || model == agentModel(chat.AgentID) {
			continue
		}
		counts[CellChatModel{Agent: chat.AgentID, Model: model}]++
	}
	chats := make([]CellChatModel, 0, len(counts))
	for chat, count := range counts {
		chat.Count = count
		chats = append(chats, chat)
	}
	sort.Slice(chats, func(i, j int) bool {
		if chats[i].Agent != chats[j].Agent {
			return chats[i].Agent < chats[j].Agent
		}
		return chats[i].Model < chats[j].Model
	})
	return chats
}

func cellModelRef(id string) string { return cellModelProvider + "/" + id }

// primaryModel reads a model selection in either of its forms: "provider/model" or {"primary": "provider/model"}.
func primaryModel(selection any) string {
	switch value := selection.(type) {
	case string:
		return strings.TrimSpace(value)
	case map[string]any:
		primary, _ := value["primary"].(string)
		return strings.TrimSpace(primary)
	}
	return ""
}

// setPrimaryModel changes the primary model and keeps the fallbacks beside it.
func setPrimaryModel(owner map[string]any, ref string) {
	if selection, ok := owner["model"].(map[string]any); ok {
		selection["primary"] = ref
		return
	}
	owner["model"] = map[string]any{"primary": ref}
}

// replaceWithdrawnModels walks the agents' settings: a value that names a model no longer offered becomes the
// replacement, and lists and tables of models lose it.
func replaceWithdrawnModels(node any, offered func(string) bool, replacement string) {
	object, ok := node.(map[string]any)
	if !ok {
		return
	}
	for key, value := range object {
		if !offered(key) {
			delete(object, key)
			continue
		}
		switch value := value.(type) {
		case string:
			if !offered(value) {
				object[key] = replacement
			}
		case []any:
			kept := make([]any, 0, len(value))
			for _, item := range value {
				if ref, ok := item.(string); ok && !offered(ref) {
					continue
				}
				replaceWithdrawnModels(item, offered, replacement)
				kept = append(kept, item)
			}
			object[key] = kept
		default:
			replaceWithdrawnModels(value, offered, replacement)
		}
	}
}

func childObject(owner map[string]any, key string) map[string]any {
	child, ok := owner[key].(map[string]any)
	if !ok {
		child = map[string]any{}
		owner[key] = child
	}
	return child
}

func cloneJSON(value any) any {
	switch value := value.(type) {
	case map[string]any:
		if value == nil {
			return nil
		}
		out := make(map[string]any, len(value))
		for key, item := range value {
			out[key] = cloneJSON(item)
		}
		return out
	case []any:
		out := make([]any, len(value))
		for i, item := range value {
			out[i] = cloneJSON(item)
		}
		return out
	}
	return value
}

// mergePatch returns the difference as `openclaw config patch` reads it: objects merge, lists and values replace,
// null deletes.
func mergePatch(before, after map[string]any) map[string]any {
	patch := map[string]any{}
	for key := range before {
		if _, kept := after[key]; !kept {
			patch[key] = nil
		}
	}
	for key, value := range after {
		old, existed := before[key]
		if existed && reflect.DeepEqual(old, value) {
			continue
		}
		oldObject, wasObject := old.(map[string]any)
		object, isObject := value.(map[string]any)
		if wasObject && isObject {
			patch[key] = mergePatch(oldObject, object)
			continue
		}
		patch[key] = value
	}
	return patch
}
