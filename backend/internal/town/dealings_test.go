package town

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestDealGoodsAreTheEnginesGoods(t *testing.T) {
	source, err := os.ReadFile(filepath.Join("..", "..", "..", "town", "inkline", "src", "game", "content", "goods.ts"))
	require.NoError(t, err)
	list := regexp.MustCompile(`export const goodIds = \[([^\]]*)\]`).FindSubmatch(source)
	require.NotNil(t, list, "goods.ts names its goods")
	var engine []string
	for _, quoted := range regexp.MustCompile(`"(\w+)"`).FindAllSubmatch(list[1], -1) {
		engine = append(engine, string(quoted[1]))
	}
	require.Equal(t, engine, dealGoods, "the dealings deal in exactly the engine's goods")
}

func TestAidGoesOnlyToHungryNeighboursWithinTheDaysLimit(t *testing.T) {
	hungry := RegionTown{Condition: "hungry"}
	require.Equal(t, "notNeeded", aidRefusal(RegionTown{Condition: "thriving"}, 5, 1, 0), "a fed town needs no grain")
	require.Equal(t, "notNeeded", aidRefusal(RegionTown{Condition: "recovering"}, 5, 1, 0))
	require.Equal(t, "notNeeded", aidRefusal(hungry, 5, 0, 0), "a town with no upkeep needs none")
	require.Equal(t, "noFund", aidRefusal(hungry, 0, 1, 0), "an empty public fund sends nothing")
	require.Equal(t, "full", aidRefusal(hungry, 5, 1, aidLimitOfUpkeep), "a granary that had half a day's help today takes no more")
	for _, c := range []string{"hungry", "famine", "ruined"} {
		require.Equal(t, "", aidRefusal(RegionTown{Condition: c}, 5, 1, 0), c)
	}
	// A quarter or half a day of the neighbour's upkeep, within the fund and what it may still take.
	require.InDelta(t, 0.25, aidPoints(0.25, 5, 1, 0), 1e-9)
	require.InDelta(t, 0.5, aidPoints(0.5, 5, 1, 0), 1e-9)
	require.InDelta(t, 0.5, aidPoints(9, 5, 1, 0), 1e-9, "never more than half a day")
	require.InDelta(t, 0.25, aidPoints(0, 5, 1, 0), 1e-9, "never less than a quarter")
	require.InDelta(t, 0.1, aidPoints(0.5, 0.1, 1, 0), 1e-9, "never more than the fund holds")
	require.InDelta(t, 0.2, aidPoints(0.5, 5, 1, 0.3), 1e-9, "never past the day's limit")
}

func TestGoodsPromisedAreNotDealtTwice(t *testing.T) {
	stock := map[string]int{"planks": 30, "fish": 4}
	require.Equal(t, 20, available(stock, map[string]int{"planks": -10}, "planks"), "goods promised out are not available")
	require.Equal(t, 30, available(stock, map[string]int{"planks": 5}, "planks"), "goods on their way in are not counted yet")
	require.Equal(t, 0, available(stock, map[string]int{"fish": -9}, "fish"), "never below none")
	require.Equal(t, 0, available(stock, nil, "ore"))
}

func TestGiftsAndBartersAreBounded(t *testing.T) {
	require.Equal(t, "", amountRefusal(GoodAmount{Good: "planks", Amount: giftMost}, giftMost, 50))
	require.Equal(t, "badGood", amountRefusal(GoodAmount{Good: "coins", Amount: 1}, giftMost, 50), "only goods: never coins, points or balances")
	require.Equal(t, "badAmount", amountRefusal(GoodAmount{Good: "planks", Amount: 0}, giftMost, 50))
	require.Equal(t, "badAmount", amountRefusal(GoodAmount{Good: "planks", Amount: giftMost + 1}, giftMost, 50))
	require.Equal(t, "noGoods", amountRefusal(GoodAmount{Good: "planks", Amount: 5}, giftMost, 4))

	give, want := GoodAmount{Good: "planks", Amount: 10}, GoodAmount{Good: "fish", Amount: 12}
	require.Equal(t, "", offerRefusal(give, want, 10))
	require.Equal(t, "sameGood", offerRefusal(give, GoodAmount{Good: "planks", Amount: 3}, 10))
	require.Equal(t, "badGood", offerRefusal(give, GoodAmount{Good: "points", Amount: 3}, 10))
	require.Equal(t, "badAmount", offerRefusal(give, GoodAmount{Good: "fish", Amount: barterMost + 1}, 10))
	require.Equal(t, "noGoods", offerRefusal(give, want, 9), "the offering town must have what it gives")
}

func TestNeighbourGoodsAreNamesOnly(t *testing.T) {
	stock := map[string]int{"planks": 80, "fish": 3, "stone": 30}
	short, spare := shortOf(stock), spareOf(stock)
	require.Contains(t, short, "fish")
	require.Contains(t, short, "ore", "a good it has none of is short")
	require.NotContains(t, short, "stone")
	require.Equal(t, []string{"planks"}, spare)
}

func TestLinkedTownsAreBothWays(t *testing.T) {
	at := func(id, x, y int64) RegionTown {
		town := regionTown(id, id)
		town.X, town.Y = sql.NullInt64{Int64: x, Valid: true}, sql.NullInt64{Int64: y, Valid: true}
		return town
	}
	// Town 5 is far out: none of the cluster counts it among its nearest, but it counts them.
	towns := []RegionTown{at(1, 0, 0), at(2, 1, 0), at(3, 0, 1), at(4, 1, 1), at(5, 9, 9)}
	ids := func(ts []RegionTown) []int64 {
		out := []int64{}
		for _, t := range ts {
			out = append(out, t.UserID)
		}
		return out
	}
	require.Len(t, linkedWith(towns, 5), neighbourCount)
	require.Contains(t, ids(linkedWith(towns, 4)), int64(5), "a town whose nearest it is, is linked with it too")
	for _, id := range []int64{1, 2, 3, 4, 5} {
		require.NotContains(t, ids(linkedWith(towns, id)), id, "never linked with itself")
	}
}

func TestOfferIDsAreShortAndChecked(t *testing.T) {
	id, err := newOfferID()
	require.NoError(t, err)
	require.True(t, validOfferID(id))
	require.Len(t, id, 32, "128-bit transfer IDs belong to the settlement table, not pair-quota links")
	for _, bad := range []string{"", "xyz", "0123456789ab'", strings.Repeat("a", 13), "zzzzzzzzzzzz"} {
		require.False(t, validOfferID(bad), bad)
	}
}

func TestRefusedDealingsSayWhyAndWhen(t *testing.T) {
	gin.SetMode(gin.TestMode)
	next := time.Date(2026, 12, 8, 9, 30, 0, 0, time.UTC)
	for _, c := range []struct {
		err    error
		status int
		reason string
	}{
		{&DealingError{Reason: "waiting", Next: &next}, http.StatusConflict, "waiting"},
		{refuse("notNeighbour"), http.StatusConflict, "notNeighbour"},
		{os.ErrClosed, http.StatusInternalServerError, ""},
	} {
		w := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(w)
		dealingFailed(ctx, c.err)
		require.Equal(t, c.status, w.Code)
		var body struct {
			Reason   string            `json:"reason"`
			Metadata map[string]string `json:"metadata"`
		}
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &body))
		require.Equal(t, c.reason, body.Reason)
		if c.reason == "waiting" {
			require.Equal(t, "2026-12-08T09:30:00Z", body.Metadata["next"])
		}
	}
}

// Administrators play their own towns since 8 December 2026: a town that is off refuses them as it
// refuses any customer.
func TestDealingsNeedTheTownOnForEveryone(t *testing.T) {
	gin.SetMode(gin.TestMode)
	svc := &Service{cfg: Config{Enabled: false}}
	for _, admin := range []bool{true, false} {
		h := NewHandler(svc, func(*gin.Context) (int64, bool) { return 7, true }, func(*gin.Context) bool { return admin })
		r := gin.New()
		h.Register(r.Group("/town"))
		for _, path := range []string{"/town/dealings/aid", "/town/dealings/gift", "/town/dealings/offers", "/town/dealings/offers/0123456789ab/accept"} {
			w := httptest.NewRecorder()
			req := httptest.NewRequest("POST", path, strings.NewReader(`{"to":"x","good":"planks","amount":1,"give":{"good":"planks","amount":1},"want":{"good":"fish","amount":1}}`))
			req.Header.Set("Idempotency-Key", "unit-test-request-0001")
			r.ServeHTTP(w, req)
			require.Equal(t, http.StatusConflict, w.Code, "a town that is off deals with nobody, administrator or not (%s, admin %v)", path, admin)
		}
	}
}
