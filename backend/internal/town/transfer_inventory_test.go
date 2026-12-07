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

func fixtureValue[T any](t *testing.T, value any) T {
	t.Helper()
	typed, ok := value.(T)
	require.True(t, ok, "unexpected fixture value type: %T", value)
	return typed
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
	w := fixtureValue[map[string]any](t, after["world"])
	beforeWorld := fixtureValue[map[string]any](t, before["world"])
	require.Equal(t, beforeWorld["resources"], w["resources"])
	e := fixtureValue[[]any](t, w["entities"])
	first := fixtureValue[map[string]any](t, e[0])
	require.Equal(t, "entity", first["future"])
	components := fixtureValue[map[string]any](t, first["components"])
	inv := fixtureValue[map[string]any](t, components["Town/Inventory"])
	require.Equal(t, "shelf", inv["future"])
	require.Equal(t, float64(2), fixtureValue[map[string]any](t, inv["stock"])["fish"])
	require.Equal(t, fixtureValue[[]any](t, beforeWorld["entities"])[2:], e[2:], "workplace buffers and homes never fund exports")
	var s map[string]any
	require.NoError(t, json.Unmarshal(summary, &s))
	stock := fixtureValue[map[string]any](t, s["stock"])
	require.Equal(t, float64(2), stock["fish"])
	require.Equal(t, float64(3), stock["wood"])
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
