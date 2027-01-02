package modelcheck

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/library"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/wire"
)

// ProviderSet provides the model check.
var ProviderSet = wire.NewSet(ProvideService)

// ProvideService makes and starts the check. Until an administrator turns the weekly run on, it only looks at its plan.
func ProvideService(db *sql.DB, cfg *config.Config, repo service.SettingRepository, settings *service.SettingService, accounts service.AccountRepository,
	load *service.ConcurrencyService, gateway *service.GatewayService, openai *service.OpenAIGatewayService, telegram *service.TelegramService,
) *Service {
	log := slog.Default().With("component", "model_check")
	dir := strings.TrimSpace(cfg.Pricing.DataDir)
	if dir == "" {
		dir = "data"
	}
	s := New(Deps{
		Store:    Store{DB: db},
		Books:    NewBooks(library.Store{Dir: filepath.Join(dir, "model-check")}, library.Source{}, log),
		Settings: settingsTable{repo},
		Visible:  settings.ModelCheckPageEnabled,
		Room: func(ctx context.Context, groupID int64, model string) (bool, error) {
			return service.ModelCheckHasRoom(ctx, accounts, load, groupID, model)
		},
		Accounts: &service.ModelCheckGateway{Accounts: accounts, Load: load, OpenAI: openai, Generic: gateway},
		Names: func(ctx context.Context, groupID int64) []string {
			return gateway.GetAvailableModels(ctx, &groupID, "")
		},
		Tell: func(ctx context.Context, render func(string) string) {
			if telegram.TellAdmins(ctx, render) == 0 {
				// The log is the second channel: the administrators see it in the system log.
				log.Error("model_check_notice", "text", render("en"))
			}
		},
		BaseURL: fmt.Sprintf("http://127.0.0.1:%d", cfg.Server.Port),
		// No proxy and no shared limits: the requests stay on this machine.
		Client: &http.Client{Transport: &http.Transport{MaxIdleConnsPerHost: modelsAtOnce * requestsAtOnce, IdleConnTimeout: time.Minute}},
		Log:    log,
	})
	s.Start()
	return s
}

// settingsTable gives an empty value for a setting that was never stored.
type settingsTable struct{ service.SettingRepository }

func (t settingsTable) Get(ctx context.Context, key string) (string, error) {
	value, err := t.GetValue(ctx, key)
	if errors.Is(err, service.ErrSettingNotFound) {
		return "", nil
	}
	return value, err
}
