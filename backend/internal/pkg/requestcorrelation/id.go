package requestcorrelation

import (
	"strings"

	"github.com/google/uuid"
)

// CanonicalEdgeID validates syntax, not provenance. The caller must separately
// establish immediate-peer trust; UUID version is intentionally unrestricted.
func CanonicalEdgeID(value string) string {
	if len(value) != 36 {
		return ""
	}
	parsed, err := uuid.Parse(value)
	if err != nil || parsed == uuid.Nil || parsed.String() != strings.ToLower(value) {
		return ""
	}
	return parsed.String()
}
