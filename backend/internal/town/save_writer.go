package town

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
)

// Increment with town/src/save-writer.ts when a new writer understands new simulation semantics.
// Shipping this bridge before expansion makes it a safe, read-only rollback target for newer saves.
const saveWriterVersion = 14

var ErrTownSaveReadOnly = errors.New("town save requires a newer writer")

func checkWriterHeader(raw json.RawMessage) error {
	if raw == nil {
		return nil // Existing world-format-12 saves predate the writer requirement.
	}
	var header map[string]any
	if err := json.Unmarshal(raw, &header); err != nil {
		return fmt.Errorf("invalid town save writer requirement: %w", err)
	}
	version, versionOK := header["version"].(float64)
	minimum, minimumOK := header["minimumWriter"].(float64)
	if !versionOK || version != 1 || !minimumOK || minimum < 1 || minimum > 9_007_199_254_740_991 || math.Trunc(minimum) != minimum {
		return errors.New("invalid town save writer requirement")
	}
	if minimum > saveWriterVersion {
		return fmt.Errorf("%w: minimum %.0f, current %d", ErrTownSaveReadOnly, minimum, saveWriterVersion)
	}
	return nil
}

func checkTownSaveWriter(saveGz []byte) error {
	if saveGz == nil {
		return nil
	}
	z, err := gzip.NewReader(bytes.NewReader(saveGz))
	if err != nil {
		return fmt.Errorf("town save writer check: %w", err)
	}
	defer func() { _ = z.Close() }()
	raw, err := io.ReadAll(io.LimitReader(z, maxEngineOutput+1))
	if err != nil || len(raw) > maxEngineOutput {
		return errors.New("town save writer check: invalid or oversized save")
	}
	var file map[string]json.RawMessage
	if err := json.Unmarshal(raw, &file); err != nil || file == nil {
		return errors.New("town save writer check: invalid save")
	}
	return checkWriterHeader(file["agCompatibility"])
}
