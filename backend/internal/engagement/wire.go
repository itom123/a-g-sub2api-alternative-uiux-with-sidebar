package engagement

import (
	"database/sql"

	"github.com/google/wire"
)

// ProviderSet provides the engagement service.
var ProviderSet = wire.NewSet(ProvideService)

// ProvideService makes and starts the service (idle when ENGAGEMENT_DISABLED=true).
func ProvideService(db *sql.DB) *Service {
	s := NewService(db)
	s.Start()
	return s
}
