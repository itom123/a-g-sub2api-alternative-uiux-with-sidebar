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
const saveWriterVersion = 15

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
	file, err := readTownSave(saveGz)
	if err != nil {
		return err
	}
	if err := checkWriterHeader(file["agCompatibility"]); err != nil {
		return err
	}
	_, err = capacityHeaderDay(file["agCapacity"], 0)
	return err
}

// Keep the same decompression ceiling for each small outer header read as for an engine save.
func readTownSave(saveGz []byte) (map[string]json.RawMessage, error) {
	if saveGz == nil {
		return nil, nil
	}
	z, err := gzip.NewReader(bytes.NewReader(saveGz))
	if err != nil {
		return nil, fmt.Errorf("town save writer check: %w", err)
	}
	defer func() { _ = z.Close() }()
	raw, err := io.ReadAll(io.LimitReader(z, maxEngineOutput+1))
	if err != nil || len(raw) > maxEngineOutput {
		return nil, errors.New("town save writer check: invalid or oversized save")
	}
	var file map[string]json.RawMessage
	if err := json.Unmarshal(raw, &file); err != nil || file == nil {
		return nil, errors.New("town save writer check: invalid save")
	}
	return file, nil
}

func capacityHeaderDay(raw json.RawMessage, fallback int64) (int64, error) {
	if raw == nil {
		return fallback, nil
	}
	var header map[string]any
	if err := json.Unmarshal(raw, &header); err != nil {
		return 0, fmt.Errorf("invalid town capacity adoption: %w", err)
	}
	version, versionOK := header["version"].(float64)
	day, dayOK := header["adoptedDay"].(float64)
	if !versionOK || version != 1 || !dayOK || math.Abs(day) > 9_007_199_254_740_991 || math.Trunc(day) != day {
		return 0, errors.New("invalid town capacity adoption")
	}
	return int64(day), nil
}

func capacityFromSave(saveGz []byte, today int64) (int64, error) {
	file, err := readTownSave(saveGz)
	if err != nil {
		return 0, err
	}
	return capacityHeaderDay(file["agCapacity"], today)
}
