package town

import (
	"database/sql"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/google/wire"
)

// ProviderSet provides the town service.
var ProviderSet = wire.NewSet(ProvideService)

// ProvideService makes and starts the town (idle unless TOWN_ENABLED=true). Seeds are HMACs keyed
// by the JWT secret, as the arcade's identities are; a town keeps its seed for life once made.
func ProvideService(db *sql.DB, cfg *config.Config) *Service {
	secret := ""
	if cfg != nil {
		secret = cfg.JWT.Secret
	}
	s := NewService(db, ConfigFromEnv(secret))
	s.Start()
	return s
}
