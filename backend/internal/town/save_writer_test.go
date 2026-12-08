package town

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestSaveWriterRequirementsFailClosed(t *testing.T) {
	for _, text := range []string{`{}`, `{"agCompatibility":{"version":1,"minimumWriter":1}}`, `{"agCompatibility":{"version":1,"minimumWriter":14,"future":true}}`} {
		require.NoError(t, checkTownSaveWriter(stockSave(t, text)))
	}
	for _, header := range []string{`null`, `[]`, `{}`, `{"version":2,"minimumWriter":1}`, `{"version":1,"minimumWriter":0}`, `{"version":1,"minimumWriter":1.5}`, `{"version":1,"minimumWriter":"14"}`, `{"version":1,"minimumWriter":9007199254740992}`} {
		require.ErrorContains(t, checkWriterHeader(json.RawMessage(header)), "invalid town save writer", header)
	}
	require.NoError(t, checkTownSaveWriter(nil))
	require.Error(t, checkTownSaveWriter([]byte("not gzip")))
	require.Error(t, checkTownSaveWriter(stockSave(t, `null`)))
	require.ErrorIs(t, checkWriterHeader(json.RawMessage(fmt.Sprintf(`{"version":1,"minimumWriter":%d}`, saveWriterVersion+1))), ErrTownSaveReadOnly)
}

func TestFutureSaveNeverStartsNodeOrReservesStock(t *testing.T) {
	text := fmt.Sprintf(`{"format":"inkline-town/save","version":12,"agCompatibility":{"version":1,"minimumWriter":%d},"world":{"entities":[]}}`, saveWriterVersion+1)
	save := stockSave(t, text)
	encoded := base64.StdEncoding.EncodeToString(save)
	engine := &Engine{node: "this-node-must-not-start"}
	out, err := engine.Advance(context.Background(), AdvanceInput{SaveGzB64: &encoded})
	require.ErrorIs(t, err, ErrTownSaveReadOnly)
	require.Empty(t, out.SaveGzB64)
	next, summary, err := reserveSavedGoods(save, []byte(`{"stock":{"fish":10}}`), map[string]int{"fish": 1})
	require.ErrorIs(t, err, ErrTownSaveReadOnly)
	require.Nil(t, next)
	require.Nil(t, summary)
	require.Equal(t, stockJSON(t, stockSave(t, text)), stockJSON(t, save))
}
