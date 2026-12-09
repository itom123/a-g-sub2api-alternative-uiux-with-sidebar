package town

import (
	"bytes"
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// The engine, bundled from town/ by `pnpm build:engine`: one Node module, no dependencies.
//
//go:embed engine/engine.mjs
var engineScript []byte

const (
	maxEngineOutput = 32 << 20
	maxEngineErrors = 64 << 10
	// engineHeapMB caps the engine's JavaScript heap. A village's call peaks at about 225 MB of
	// memory in all; past the cap Node stops with an error rather than growing on a busy host.
	engineHeapMB = 384
)

// AdvanceInput is what the engine needs to move one town forward (town/src/engine.ts).
type AdvanceInput struct {
	Seed           int64          `json:"seed"`
	Stem           string         `json:"stem,omitempty"`
	SaveGzB64      *string        `json:"saveGzB64"`
	Points         float64        `json:"points"`
	Commitment     int            `json:"commitment"`
	GrowthMinutes  float64        `json:"growthMinutes"`
	RebuildMinutes float64        `json:"rebuildMinutes"`
	KeptHomes      float64        `json:"keptHomes"`
	Vitality       float64        `json:"vitality"`
	Hungry         bool           `json:"hungry"`
	Relief         bool           `json:"relief"`
	Purse          float64        `json:"purse"`
	Council        bool           `json:"council"`
	Goods          map[string]int `json:"goods,omitempty"`
	Deliveries     []Delivery     `json:"deliveries,omitempty"`
	BudgetMinutes  float64        `json:"budgetMinutes,omitempty"`
	SavedAt        int64          `json:"savedAt"`
	// Day is today's calendar day (Asia/Shanghai): the weather and the official in office. Area is
	// the town's weather area; WeatherFrom the last day whose disaster it has had.
	Day           *int64  `json:"day,omitempty"`
	Area          *[2]int `json:"area,omitempty"`
	WeatherFrom   *int64  `json:"weatherFrom,omitempty"`
	RepairMinutes float64 `json:"repairMinutes"`
	// Geography is what lies around the town in the world (ag-town-19 on); nil draws a land from the seed.
	Geography *GeographyFacts `json:"geography,omitempty"`
	// Commands are the player's queued orders, oldest first, each with its id (ag-town-20 on, commands.go).
	Commands []json.RawMessage `json:"commands,omitempty"`
	// Influence and Raids are 事件 between towns (ag-town-21 on, ideology.go): the pull of the town's linked towns,
	// and 武斗 reaching it today from hostile ones.
	Influence *Influence `json:"influence,omitempty"`
	Raids     []Raid     `json:"raids,omitempty"`
}

// Summary is the part of the engine's summary the service reads; the rest is kept as sent.
type Summary struct {
	Development          *Development    `json:"development"`
	Operations           *OperationState `json:"operations"`
	Kinds                map[string]int  `json:"kinds"`
	ProductiveWorkplaces *int            `json:"productiveWorkplaces"`
	Homes                int             `json:"homes"`
	Residents            int             `json:"residents"`
	Citizens             int             `json:"citizens"`
	Burghers             int             `json:"burghers"`
	Buildings            int             `json:"buildings"`
	Ruins                int             `json:"ruins"`
	Hall                 int             `json:"hall"`
	Stock                map[string]int  `json:"stock"`
	// Problems are standing buildings with a "!" over them; Wish the building whose upgrade the
	// official wishes for next (its arrow).
	Problems int     `json:"problems"`
	Wish     *string `json:"wish"`
	// Damaged are homes and buildings worn below the mending line, for the official to repair.
	Damaged int `json:"damaged"`
	// Quota is the town's 编制 from engine ag-town-17 on: used and cap for every facility kind, each
	// sector and each rating. The engine keeps every cap; absent in older summaries.
	Quota *QuotaView `json:"quota,omitempty"`
	// Metro is the households the town keeps, core and districts (片区), from engine ag-town-18 on.
	Metro *MetroView `json:"metro,omitempty"`
	// Geography is the land the town stands on and what it does to the town, from engine ag-town-19 on.
	Geography *GeographySummary `json:"geography,omitempty"`
	// Livelihood is how the town lives: shares of its lived-in homes fed, fully supplied and sick (ag-town-19 on).
	Livelihood *Livelihood `json:"livelihood,omitempty"`
	// Land is the land drawn into the town (its land plan) in brief: what blocks building, its river, bridges and
	// terminals for water and air (ag-town-19 on, town/src/landplan.ts).
	Land *LandPlanSummary `json:"land,omitempty"`
	// Ideology is the campaign over the town (ag-town-21 on, town/src/events.ts): its 热度 and 派性, the 牛棚 and its
	// losses; the region reads it for influence, 断交 and raids (ideology.go). The page reads the whole of it.
	Ideology *IdeologyView `json:"ideology,omitempty"`
}

// LandWaterTerminal is a town's quay: a landing, wharf or port on a river or the sea, the berths it has, and
// the vessel it takes (its length, in cells).
type LandWaterTerminal struct {
	Kind      string  `json:"kind"`
	On        string  `json:"on"`
	Berths    int     `json:"berths"`
	Quay      int     `json:"quay"`
	Outer     bool    `json:"outer"`
	Narrowest float64 `json:"narrowest"`
	Vessel    float64 `json:"vessel"`
}

// LandAirTerminal is a town's airstrip (in or by its core) or airfield (past it), and its runway's length in cells.
type LandAirTerminal struct {
	Kind   string `json:"kind"`
	Length int    `json:"length"`
	Outer  bool   `json:"outer"`
}

// LandPlanSummary is the engine's land plan in brief.
type LandPlanSummary struct {
	Kind    string         `json:"kind"`
	Blocked float64        `json:"blocked"`
	Cells   map[string]int `json:"cells,omitempty"`
	River   *struct {
		Width     int  `json:"width"`
		Navigable bool `json:"navigable"`
	} `json:"river,omitempty"`
	Coast    bool               `json:"coast"`
	Bridges  int                `json:"bridges"`
	Water    *LandWaterTerminal `json:"water,omitempty"`
	Air      *LandAirTerminal   `json:"air,omitempty"`
	WaterWhy string             `json:"waterWhy,omitempty"`
	AirWhy   string             `json:"airWhy,omitempty"`
}

// Livelihood is how a town lives, from the engine's last settlement.
type Livelihood struct {
	Homes    int     `json:"homes"`
	Fed      float64 `json:"fed"`
	Provided float64 `json:"provided"`
	Sick     float64 `json:"sick"`
}

// GeographySummary is the engine's reading of a town's land (`town/src/geography.ts`).
type GeographySummary struct {
	Kind      string         `json:"kind"`
	Facts     GeographyFacts `json:"facts"`
	Fertility float64        `json:"fertility"`
	Water     float64        `json:"water"`
	Timber    float64        `json:"timber"`
	Stone     float64        `json:"stone"`
	Fish      float64        `json:"fish"`
	Harshness float64        `json:"harshness"`
	Drawn     bool           `json:"drawn"`
}

// MetroView is the town's households, core and districts, as the engine reports them (`town/src/metro.ts`).
type MetroView struct {
	Version int `json:"version"`
	// Households, Core and Districts are what stands: the core's homes as built and the districts as drawn.
	Households int            `json:"households"`
	Core       int            `json:"core"`
	Districts  int            `json:"districts"`
	List       []DistrictView `json:"list"`
	// Kept and EarnedCore are what the town is entitled to: the households its use keeps, and the core homes they earn.
	Kept       int `json:"kept,omitempty"`
	EarnedCore int `json:"earnedCore,omitempty"`
}

// DistrictView is one quarter past the core: its kind, households, height and place in the rings around
// the island.
type DistrictView struct {
	Kind       string `json:"kind"`
	Households int    `json:"households"`
	Storeys    int    `json:"storeys"`
	Ring       int    `json:"ring"`
	Slot       int    `json:"slot"`
}

// QuotaView is the town's 编制 as the engine reports it (`town/src/quota.ts`, version 1).
type QuotaView struct {
	Version int             `json:"version"`
	Kinds   []QuotaKind     `json:"kinds"`
	Sectors []QuotaSector   `json:"sectors"`
	Ratings QuotaRatingView `json:"ratings"`
}

// QuotaKind is one facility kind: its sector (1 农林牧渔, 2 工矿制造, 3 供销与公共服务), how many stand or
// rise, and its cap.
type QuotaKind struct {
	Kind   string `json:"kind"`
	Sector int    `json:"sector"`
	Used   int    `json:"used"`
	Cap    int    `json:"cap"`
}

// QuotaSector is a sector's total, a shared cap (healer and hospital, mine and smithy) counted once.
type QuotaSector struct {
	Sector int `json:"sector"`
	Used   int `json:"used"`
	Cap    int `json:"cap"`
}

// QuotaRatingView is what each rating allows: heavy works (工业), drainage pumps (电力), extra farms (水利).
type QuotaRatingView struct {
	Industry struct {
		Level    int `json:"level"`
		Heavy    int `json:"heavy"`
		HeavyCap int `json:"heavyCap"`
	} `json:"industry"`
	Power struct {
		Level int `json:"level"`
	} `json:"power"`
	Waterworks struct {
		Level int `json:"level"`
		Farms int `json:"farms"`
	} `json:"waterworks"`
}

// OperationState is the saved real-time production cursor, separate from earned construction.
type OperationState struct {
	Version       int     `json:"version"`
	Through       int64   `json:"through"`
	Minutes       float64 `json:"minutes"`
	SkippedRealMs int64   `json:"skippedRealMs"`
}

// AdvanceOutput is the engine's answer.
type AdvanceOutput struct {
	GoodsApplied   map[string]int    `json:"goodsApplied"`
	Deliveries     []DeliveryReceipt `json:"deliveries"`
	EngineVersion  string            `json:"engineVersion"`
	Tier           int               `json:"tier"`
	Name           string            `json:"name"`
	GrowthMinutes  float64           `json:"growthMinutes"`
	RebuildMinutes float64           `json:"rebuildMinutes"`
	Done           bool              `json:"done"`
	Spent          float64           `json:"spent"`
	RepairMinutes  float64           `json:"repairMinutes"`
	WeatherDay     *int64            `json:"weatherDay"`
	Official       *struct {
		Temperament string `json:"temperament"`
		Term        int64  `json:"term"`
	} `json:"official"`
	Summary   json.RawMessage   `json:"summary"`
	Events    []json.RawMessage `json:"events"`
	SaveGzB64 string            `json:"saveGzB64"`
	// Receipts answer the orders the engine took up in this call (ag-town-20 on).
	Receipts []CommandReceipt `json:"receipts"`
}

// ParsedSummary reads the fields the service needs from the engine's summary.
func (o AdvanceOutput) ParsedSummary() (Summary, error) {
	var s Summary
	err := json.Unmarshal(o.Summary, &s)
	return s, err
}

// Engine runs the embedded engine with Node, one town at a time.
type Engine struct {
	node    string
	script  string
	timeout time.Duration
	mu      sync.Mutex
}

// ErrNoNode means the engine cannot run on this host (no Node.js found).
var ErrNoNode = errors.New("town: Node.js not found; set TOWN_NODE to its path")

// NewEngine finds Node (TOWN_NODE, else PATH) and writes the engine where Node can read it: a file
// named by its own hash, so a new build never runs an old engine.
func NewEngine(nodePath, cacheDir string, timeout time.Duration) (*Engine, error) {
	if nodePath == "" {
		nodePath = "node"
	}
	node, err := exec.LookPath(nodePath)
	if err != nil {
		return nil, ErrNoNode
	}
	if cacheDir == "" {
		cacheDir = filepath.Join(os.TempDir(), "sub2api-town")
	}
	if err := os.MkdirAll(cacheDir, 0o700); err != nil {
		return nil, fmt.Errorf("town: engine cache: %w", err)
	}
	sum := sha256.Sum256(engineScript)
	script := filepath.Join(cacheDir, "engine-"+hex.EncodeToString(sum[:8])+".mjs")
	if current, err := os.ReadFile(script); err != nil || !bytes.Equal(current, engineScript) {
		tmp, err := os.CreateTemp(cacheDir, "engine-*.tmp")
		if err != nil {
			return nil, fmt.Errorf("town: engine cache: %w", err)
		}
		if _, err := tmp.Write(engineScript); err != nil {
			_ = tmp.Close()
			_ = os.Remove(tmp.Name())
			return nil, fmt.Errorf("town: engine cache: %w", err)
		}
		_ = tmp.Close()
		if err := os.Rename(tmp.Name(), script); err != nil {
			_ = os.Remove(tmp.Name())
			return nil, fmt.Errorf("town: engine cache: %w", err)
		}
	}
	if timeout <= 0 {
		timeout = 2 * time.Minute
	}
	return &Engine{node: node, script: script, timeout: timeout}, nil
}

type limitedBuffer struct {
	buf   bytes.Buffer
	limit int
	over  bool
}

func (b *limitedBuffer) Write(p []byte) (int, error) {
	if room := b.limit - b.buf.Len(); room < len(p) {
		b.over = true
		if room > 0 {
			_, _ = b.buf.Write(p[:room])
		}
		return len(p), nil
	}
	return b.buf.Write(p)
}

func (e *Engine) call(ctx context.Context, request any, result any) error {
	e.mu.Lock()
	defer e.mu.Unlock()
	body, err := json.Marshal(request)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, e.timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, e.node, fmt.Sprintf("--max-old-space-size=%d", engineHeapMB), e.script) // #nosec G702 -- Operator-configured Node (TOWN_NODE, resolved by LookPath) running AG's own embedded engine file; no shell, input on stdin.
	cmd.Stdin = bytes.NewReader(body)
	stdout := &limitedBuffer{limit: maxEngineOutput}
	stderr := &limitedBuffer{limit: maxEngineErrors}
	cmd.Stdout, cmd.Stderr = stdout, stderr
	cmd.Env = append(os.Environ(), "NODE_OPTIONS=")
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("town engine: %w: %s", err, strings.TrimSpace(firstLine(stderr.buf.String())))
	}
	if stdout.over {
		return fmt.Errorf("town engine: answer larger than %d bytes", maxEngineOutput)
	}
	var envelope struct {
		OK     bool            `json:"ok"`
		Result json.RawMessage `json:"result"`
	}
	if err := json.NewDecoder(io.LimitReader(&stdout.buf, maxEngineOutput)).Decode(&envelope); err != nil {
		return fmt.Errorf("town engine: unreadable answer: %w", err)
	}
	if !envelope.OK {
		return errors.New("town engine: refused")
	}
	return json.Unmarshal(envelope.Result, result)
}

func firstLine(s string) string {
	if i := strings.IndexByte(s, '\n'); i >= 0 {
		return s[:i]
	}
	return s
}

// Advance moves one town forward (see the engine's AdvanceInput).
func (e *Engine) Advance(ctx context.Context, in AdvanceInput) (AdvanceOutput, error) {
	var out AdvanceOutput
	if in.SaveGzB64 != nil {
		save, err := base64.StdEncoding.DecodeString(*in.SaveGzB64)
		if err != nil {
			return out, err
		}
		if err := checkTownSaveWriter(save); err != nil {
			return out, err
		}
	}
	err := e.call(ctx, map[string]any{"command": "advance", "input": in}, &out)
	if err == nil && out.SaveGzB64 == "" {
		err = errors.New("town engine: answer without a town")
	}
	return out, err
}

// Name is the town name the engine gives a seed at a tier.
func (e *Engine) Name(ctx context.Context, seed int64, tier int) (string, error) {
	var out struct {
		Name string `json:"name"`
	}
	err := e.call(ctx, map[string]any{"command": "name", "seed": seed, "tier": tier}, &out)
	return out.Name, err
}

func (o AdvanceOutput) officialID() *string {
	if o.Official == nil {
		return nil
	}
	return &o.Official.Temperament
}

func (o AdvanceOutput) officialTerm() *int64 {
	if o.Official == nil {
		return nil
	}
	return &o.Official.Term
}
