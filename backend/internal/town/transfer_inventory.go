package town

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"sort"
)

// reserveSavedGoods removes real goods from every saved Town/Storage, matching mayor.read's stock
// census. A reservation cannot be consumed by the simulation while its offer is waiting. Unknown
// save/world/component fields survive; entity IDs, positions, seed and earned development do not move.
func reserveSavedGoods(saveGz, summaryJSON []byte, goods map[string]int) ([]byte, []byte, error) {
	z, err := gzip.NewReader(bytes.NewReader(saveGz))
	if err != nil {
		return nil, nil, fmt.Errorf("town reservation save: %w", err)
	}
	defer func() { _ = z.Close() }()
	raw, err := io.ReadAll(io.LimitReader(z, maxEngineOutput+1))
	if err != nil || len(raw) > maxEngineOutput {
		return nil, nil, errors.New("town reservation save is invalid or too large")
	}
	var file, world map[string]json.RawMessage
	if err := json.Unmarshal(raw, &file); err != nil {
		return nil, nil, err
	}
	if err := checkWriterHeader(file["agCompatibility"]); err != nil {
		return nil, nil, err
	}
	if _, err := capacityHeaderDay(file["agCapacity"], 0); err != nil {
		return nil, nil, err
	}
	var version int
	if string(file["format"]) != `"inkline-town/save"` || json.Unmarshal(file["version"], &version) != nil || version != 12 {
		return nil, nil, errors.New("town reservation save format is unsupported")
	}
	if err := json.Unmarshal(file["world"], &world); err != nil {
		return nil, nil, err
	}
	var entities []map[string]json.RawMessage
	if err := json.Unmarshal(world["entities"], &entities); err != nil {
		return nil, nil, err
	}
	type shelf struct {
		index      int
		id         int64
		components map[string]json.RawMessage
		inventory  map[string]json.RawMessage
		stock      map[string]int
	}
	shelves := []shelf{}
	total := map[string]int{}
	for i, entity := range entities {
		var c map[string]json.RawMessage
		if err := json.Unmarshal(entity["components"], &c); err != nil {
			return nil, nil, err
		}
		storage := string(c["Town/Storage"])
		if storage == "" || storage == "null" || storage == "false" || c["Town/Inventory"] == nil {
			continue
		}
		var inv map[string]json.RawMessage
		if err := json.Unmarshal(c["Town/Inventory"], &inv); err != nil {
			return nil, nil, err
		}
		stock := map[string]int{}
		if err := json.Unmarshal(inv["stock"], &stock); err != nil {
			return nil, nil, err
		}
		var id int64
		if err := json.Unmarshal(entity["id"], &id); err != nil {
			return nil, nil, err
		}
		for good, n := range stock {
			if n < 0 || n > 1_000_000_000 || total[good] > 1_000_000_000-n {
				return nil, nil, errors.New("town reservation inventory is invalid")
			}
			total[good] += n
		}
		shelves = append(shelves, shelf{i, id, c, inv, stock})
	}
	for good, n := range goods {
		if !isGood(good) || n < 1 || n > 1000 {
			return nil, nil, refuse("badAmount")
		}
		if total[good] < n {
			return nil, nil, refuse("noGoods")
		}
	}
	sort.Slice(shelves, func(i, j int) bool { return shelves[i].id < shelves[j].id })
	for good, amount := range goods {
		left := amount
		for i := range shelves {
			n := min(left, shelves[i].stock[good])
			shelves[i].stock[good] -= n
			left -= n
			if left == 0 {
				break
			}
		}
		total[good] -= amount
	}
	for _, shelf := range shelves {
		shelf.inventory["stock"], err = json.Marshal(shelf.stock)
		if err != nil {
			return nil, nil, err
		}
		shelf.components["Town/Inventory"], err = json.Marshal(shelf.inventory)
		if err != nil {
			return nil, nil, err
		}
		entities[shelf.index]["components"], err = json.Marshal(shelf.components)
		if err != nil {
			return nil, nil, err
		}
	}
	world["entities"], err = json.Marshal(entities)
	if err != nil {
		return nil, nil, err
	}
	file["world"], err = json.Marshal(world)
	if err != nil {
		return nil, nil, err
	}
	raw, err = json.Marshal(file)
	if err != nil {
		return nil, nil, err
	}
	var compressed bytes.Buffer
	w := gzip.NewWriter(&compressed)
	if _, err := w.Write(raw); err != nil {
		return nil, nil, err
	}
	if err := w.Close(); err != nil {
		return nil, nil, err
	}
	var summary map[string]json.RawMessage
	if err := json.Unmarshal(summaryJSON, &summary); err != nil || summary == nil {
		return nil, nil, errors.New("town reservation summary is invalid")
	}
	summary["stock"], err = json.Marshal(total)
	if err != nil {
		return nil, nil, err
	}
	nextSummary, err := json.Marshal(summary)
	return compressed.Bytes(), nextSummary, err
}
