package ipcheck

import (
	"context"
	"errors"
	"io"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// ripeAnswers serves RIPEstat's answers and writes down every question.
func ripeAnswers(answers map[string]string) (*Lists, func() []string) {
	var mu sync.Mutex
	var asked []string
	lists := NewLists(func(_ context.Context, raw string) (io.ReadCloser, error) {
		mu.Lock()
		asked = append(asked, raw)
		mu.Unlock()
		question, _ := url.Parse(raw)
		call := strings.TrimSuffix(strings.TrimPrefix(question.Path, "/data/"), "/data.json")
		if data, ok := answers[call]; ok {
			return io.NopCloser(strings.NewReader(`{"status":"ok","data":` + data + `}`)), nil
		}
		return nil, errors.New("offline")
	})
	return lists, func() []string { mu.Lock(); defer mu.Unlock(); return asked }
}

var btResolver = &fakeResolver{txt: map[string][]string{
	"4.113.0.81.origin.asn.cymru.com": {"2856 | 81.0.0.0/12 | GB | ripencc | 2003-01-07"},
	"AS2856.asn.cymru.com":            {"2856 | GB | ripencc | 1993-03-18 | BT-UK-AS BTnet UK Regional network, GB"},
	"AS174.asn.cymru.com":             {"174 | US | arin | 1996-05-16 | COGENT-174 - Cogent Communications, US"},
}}

func routeState(route Route, id string) Check {
	for _, check := range route.Checks {
		if check.ID == id {
			return check
		}
	}
	return Check{}
}

func TestRouteReadsTheWayToTheNetwork(t *testing.T) {
	lists, asked := ripeAnswers(map[string]string{
		"maxmind-geo-lite": `{"located_resources":[{"locations":[
			{"country":"GB","city":"","resources":["81.0.0.0/12"],"latitude":51.5,"longitude":-0.12},
			{"country":"GB","city":"Leeds","resources":["81.0.113.0/24"],"latitude":53.8,"longitude":-1.55},
			{"country":"IE","city":"Cork","resources":["81.0.114.0/24"],"latitude":51.9,"longitude":-8.47}]}]}`,
		"looking-glass": `{"rrcs":[
			{"rrc":"RRC23","peers":[{"as_path":"174 2856"}]},
			{"rrc":"RRC01","peers":[{"as_path":"3356 174 2856"},{"as_path":"174 2856 2856 2856"}]},
			{"rrc":"RRC99","peers":[{"as_path":"2856"}]},{"rrc":"RRC06","peers":[]}]}`,
		"rpki-validation":      `{"status":"valid"}`,
		"routing-status":       `{"first_seen":{"time":"2002-04-05T08:00:00"},"visibility":{"v4":{"ris_peers_seeing":324,"total_ris_peers":325}},"origins":[{"origin":2856}]}`,
		"abuse-contact-finder": `{"abuse_contacts":["abuse@example.net"]}`,
	})
	route := New(btResolver, lists).Route(context.Background(), "81.0.113.4")

	require.Equal(t, "Leeds", route.Location.City, "the closest part of the block")
	require.Equal(t, Place{Country: "GB", City: "Leeds", Lat: 53.8, Lon: -1.55, Radius: cityRadius}, *route.Location)
	require.Equal(t, []string{"LON", "SIN"}, []string{route.Paths[0].Code, route.Paths[1].Code})
	require.Equal(t, []Hop{{174, "COGENT-174"}, {2856, "BT-UK-AS"}}, route.Paths[0].Hops, "the shortest way, each network once")
	require.Equal(t, StateClear, routeState(route, "rpki").State)
	require.Equal(t, StateClear, routeState(route, "origin").State)
	require.Equal(t, "324/325", routeState(route, "visibility").Detail)
	require.Equal(t, "2002-04-05", route.FirstSeen)
	require.Equal(t, "abuse@example.net", route.Abuse)
	require.Len(t, asked(), 5)
	for _, question := range asked() {
		require.NotContains(t, question, "81.0.113.4", "only the announced block is named, never the visitor's address")
	}
}

func TestRouteWarnsOfAWrongSignatureAndNamesEveryOrigin(t *testing.T) {
	lists, _ := ripeAnswers(map[string]string{
		"rpki-validation": `{"status":"invalid_asn"}`,
		"routing-status":  `{"first_seen":{},"visibility":{"v4":{"ris_peers_seeing":40,"total_ris_peers":325}},"origins":[{"origin":2856},{"origin":666}]}`,
	})
	route := New(btResolver, lists).Route(context.Background(), "81.0.113.4")
	require.Equal(t, StateHit, routeState(route, "rpki").State)
	require.Equal(t, StateInfo, routeState(route, "origin").State)
	require.Equal(t, "AS2856 AS666", routeState(route, "origin").Detail)
	require.Equal(t, StateInfo, routeState(route, "visibility").State)
	require.Equal(t, "GB", route.Location.Country, "the country of registration stands in")
	require.Empty(t, route.Location.City)
	require.Empty(t, route.Paths)
}

func TestRouteWithoutAnswersIsUnverified(t *testing.T) {
	lists, _ := ripeAnswers(nil)
	route := New(btResolver, lists).Route(context.Background(), "81.0.113.4")
	for _, check := range route.Checks {
		require.Equal(t, StateUnverified, check.State, check.ID)
	}
	require.Len(t, route.Checks, 3)

	private := New(btResolver, lists).Route(context.Background(), "192.168.1.20")
	require.Empty(t, private.Checks)
}

// RIPEstat hangs now and then: a question that hangs is asked again, a refused one is not.
func TestAHangingQuestionIsAskedAgain(t *testing.T) {
	patience := ripePatience
	ripePatience = []time.Duration{20 * time.Millisecond, 20 * time.Millisecond, time.Second}
	defer func() { ripePatience = patience }()
	var mu sync.Mutex
	asked := map[string]int{}
	lists := NewLists(func(ctx context.Context, raw string) (io.ReadCloser, error) {
		call := strings.Split(strings.TrimPrefix(raw, ripeURL), "/")[0]
		mu.Lock()
		asked[call]++
		times := asked[call]
		mu.Unlock()
		switch {
		case call != "rpki-validation":
			return nil, errors.New("429 Too Many Requests")
		case times < 3:
			<-ctx.Done()
			return nil, ctx.Err()
		}
		return io.NopCloser(strings.NewReader(`{"status":"ok","data":{"status":"valid"}}`)), nil
	})
	route := New(btResolver, lists).Route(context.Background(), "81.0.113.4")
	require.Equal(t, StateClear, routeState(route, "rpki").State)
	require.Equal(t, 3, asked["rpki-validation"])
	require.Equal(t, 1, asked["looking-glass"])
}

// A database answers "somewhere in the country" with one point in its middle. That point is not a place, so it is not told:
// the country's circle is. The same goes for the city of a mobile network.
func TestOnlyAKnownCityIsAPoint(t *testing.T) {
	locate := func(places, name string) *Place {
		lists, _ := ripeAnswers(map[string]string{"maxmind-geo-lite": `{"located_resources":[{"locations":[` + places + `]}]}`})
		resolver := &fakeResolver{txt: map[string][]string{
			"4.113.0.81.origin.asn.cymru.com": {"64500 | 81.0.0.0/12 | US | arin | 2003-01-07"},
			"AS64500.asn.cymru.com":           {"64500 | US | arin | 1993-03-18 | " + name},
		}}
		return New(resolver, lists).Route(context.Background(), "81.0.113.4").Location
	}
	middle := `{"country":"US","city":"","resources":["81.0.0.0/12"],"latitude":37.751,"longitude":-97.822}`
	place := locate(middle, "EXAMPLE, US")
	require.Equal(t, "US", place.Country)
	require.NotEqual(t, 37.751, place.Lat)
	require.Greater(t, place.Radius, 2000.0)

	seattle := middle + `,{"country":"US","city":"Seattle","resources":["81.0.113.0/24"],"latitude":47.6,"longitude":-122.3}`
	require.Equal(t, "Seattle", locate(seattle, "EXAMPLE, US").City)
	require.Empty(t, locate(seattle, "EXAMPLE-MOBILE, US").City)
	// A closer part of the block that names no city overrules the wider one that does.
	require.Empty(t, locate(`{"country":"US","city":"Seattle","resources":["81.0.0.0/12"],"latitude":47.6,"longitude":-122.3},{"country":"CA","city":"","resources":["81.0.113.0/24"]}`, "EXAMPLE, US").City)
}

func TestEveryCountryHasItsCircle(t *testing.T) {
	require.Greater(t, len(areas()), 240)
	for code, around := range areas() {
		require.Len(t, code, 2)
		require.LessOrEqual(t, max(around.lat, -around.lat), 90.0, code)
		require.LessOrEqual(t, max(around.lon, -around.lon), 180.0, code)
		require.GreaterOrEqual(t, around.radius, float64(cityRadius), code)
	}
}
