package town

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"io"
	"testing"

	"github.com/stretchr/testify/require"
)

func stockSave(t *testing.T, text string) []byte {
	t.Helper()
	var b bytes.Buffer
	w := gzip.NewWriter(&b)
	_, err := w.Write([]byte(text))
	require.NoError(t, err)
	require.NoError(t, w.Close())
	return b.Bytes()
}

func stockJSON(t *testing.T, compressed []byte) map[string]any {
	t.Helper()
	z, err := gzip.NewReader(bytes.NewReader(compressed))
	require.NoError(t, err)
	defer func() { _ = z.Close() }()
	data, err := io.ReadAll(z)
	require.NoError(t, err)
	var file map[string]any
	require.NoError(t, json.Unmarshal(data, &file))
	return file
}

func TestReservationUsesActualWarehousesAndPreservesOtherSaveFields(t *testing.T) {
	const file = `{"format":"inkline-town/save","version":12,"future":{"keep":9007199254740991},"agDevelopment":{"points":500,"commitment":2},"world":{"resources":{"seed":45,"future":"preserve"},"entities":[
	{"id":20,"future":"entity","components":{"Town/Storage":{},"Town/Inventory":{"cap":50,"stock":{"fish":7,"wood":2},"future":"shelf"},"Town/Tile":{"x":4,"y":7}}},
	{"id":3,"components":{"Town/Storage":{},"Town/TownHall":{},"Town/Inventory":{"cap":50,"stock":{"fish":3,"wood":1}}}},
	{"id":30,"components":{"Town/Building":{"kind":"fishery"},"Town/Inventory":{"cap":20,"stock":{"fish":99}}}},
	{"id":40,"components":{"Town/House":{"people":2},"Town/Tile":{"x":9,"y":2}}}]}}`
	save := stockSave(t, file)
	next, summary, err := reserveSavedGoods(save, []byte(`{"homes":1,"development":{"commitment":2},"stock":{"fish":10,"wood":3}}`), map[string]int{"fish": 8})
	require.NoError(t, err)
	before, after := stockJSON(t, save), stockJSON(t, next)
	require.Equal(t, before["future"], after["future"])
	require.Equal(t, before["agDevelopment"], after["agDevelopment"])
	w := after["world"].(map[string]any)
	require.Equal(t, before["world"].(map[string]any)["resources"], w["resources"])
	e := w["entities"].([]any)
	first := e[0].(map[string]any)
	require.Equal(t, "entity", first["future"])
	inv := first["components"].(map[string]any)["Town/Inventory"].(map[string]any)
	require.Equal(t, "shelf", inv["future"])
	require.Equal(t, float64(2), inv["stock"].(map[string]any)["fish"])
	require.Equal(t, before["world"].(map[string]any)["entities"].([]any)[2:], e[2:], "workplace buffers and homes never fund exports")
	var s map[string]any
	require.NoError(t, json.Unmarshal(summary, &s))
	require.Equal(t, float64(2), s["stock"].(map[string]any)["fish"])
	require.Equal(t, float64(3), s["stock"].(map[string]any)["wood"])
	require.Equal(t, float64(1), s["homes"])
	require.Equal(t, map[string]any{"commitment": float64(2)}, s["development"])
	_, _, err = reserveSavedGoods(save, []byte(`{"stock":{}}`), map[string]int{"fish": 11})
	require.ErrorContains(t, err, "noGoods", "uncounted workplace stock cannot be exported")
	require.Equal(t, before, stockJSON(t, save), "failed reservation does not mutate the original")
}

func TestReservationRejectsInvalidOrUnbackedInventory(t *testing.T) {
	for _, file := range []string{
		`{"format":"other","world":{"entities":[]}}`,
		`{"format":"inkline-town/save","world":{"entities":[{"id":1,"components":{"Town/Storage":{},"Town/Inventory":{"stock":{"fish":-1}}}}]}}`,
		`{"format":"inkline-town/save","world":{"entities":[]}}`,
	} {
		_, _, err := reserveSavedGoods(stockSave(t, file), []byte(`{"stock":{}}`), map[string]int{"fish": 1})
		require.Error(t, err)
	}
}
