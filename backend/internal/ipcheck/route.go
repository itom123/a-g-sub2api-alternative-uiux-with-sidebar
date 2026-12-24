package ipcheck

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

// The route: how the internet reaches the network the visitor is in (owner, 24 December 2026: "more powerful at cyber
// security level … show the user how the topology looks like"). RIPE NCC's RIPEstat answers it from public routing data,
// free and keyless. It is asked about the announced network block only; where in that block the visitor stands is looked up
// here, in its answer, so the visitor's IP is not sent.
const (
	ripeURL      = "https://stat.ripe.net/data/"
	ripeAtOnce   = 6 // RIPEstat allows eight questions at a time from one address
	ripeMaxBytes = 8 << 20
	routeTimeout = 14 * time.Second
	routeGrace   = 4 * time.Second
	routePaths   = 6
	cityRadius   = 100
)

// RIPEstat answers most questions within a second, but now and then one hangs for ten or more. A question that hangs is
// given up and asked again, so it neither holds up the page nor takes a place from the others; the last try has what is
// left of routeTimeout.
var ripePatience = []time.Duration{3 * time.Second, 4 * time.Second, routeTimeout}

// Place is where a public database puts the network, not where the visitor is: somewhere within Radius km of the point. The
// city is named only when it is known; else the point and the radius are those of the country (areas.go).
type Place struct {
	Country string  `json:"country"`
	City    string  `json:"city,omitempty"`
	Lat     float64 `json:"lat"`
	Lon     float64 `json:"lon"`
	Radius  float64 `json:"radius_km"`
}

// Hop is one network on the way.
type Hop struct {
	ASN  int    `json:"asn"`
	Name string `json:"name,omitempty"`
}

// Trace is the shortest way from one of RIPE's route collectors to the visitor's network.
type Trace struct {
	Code string  `json:"code"`
	Lat  float64 `json:"lat"`
	Lon  float64 `json:"lon"`
	Hops []Hop   `json:"hops"`
}

// Route is what the page draws on the earth.
type Route struct {
	Location  *Place  `json:"location,omitempty"`
	FirstSeen string  `json:"first_seen,omitempty"`
	Abuse     string  `json:"abuse,omitempty"`
	Checks    []Check `json:"checks"`
	Paths     []Trace `json:"paths"`
}

type collector struct {
	id, code string
	lat, lon float64
}

// RIPE's collectors, the first six far apart; a later one stands in when an earlier one has no route.
var collectors = []collector{
	{"RRC01", "LON", 51.51, -0.13}, {"RRC11", "NYC", 40.71, -74.01}, {"RRC14", "PAO", 37.44, -122.14},
	{"RRC06", "TYO", 35.68, 139.77}, {"RRC23", "SIN", 1.35, 103.82}, {"RRC15", "SAO", -23.55, -46.63},
	{"RRC19", "JNB", -26.2, 28.05}, {"RRC03", "AMS", 52.37, 4.9}, {"RRC12", "FRA", 50.11, 8.68},
	{"RRC26", "DXB", 25.2, 55.27}, {"RRC16", "MIA", 25.76, -80.19}, {"RRC21", "PAR", 48.86, 2.35},
	{"RRC07", "STO", 59.33, 18.07}, {"RRC10", "MIL", 45.46, 9.19},
}

// Route traces the network raw is in. Like Check it keeps nothing.
func (c *Checker) Route(parent context.Context, raw string) Route {
	route := Route{Checks: []Check{}, Paths: []Trace{}}
	addr, err := netip.ParseAddr(strings.TrimSpace(raw))
	if err != nil || !isPublic(addr.Unmap()) {
		return route
	}
	addr = addr.Unmap()
	ctx, cancel := context.WithTimeout(parent, routeTimeout)
	defer cancel()
	signature := Check{ID: "rpki", Group: "route", State: StateUnverified}
	single := Check{ID: "origin", Group: "route", State: StateUnverified}
	reach := Check{ID: "visibility", Group: "route", State: StateUnverified}

	from, err := c.origin(ctx, addr)
	block, blockErr := netip.ParsePrefix(from.prefix)
	if err == nil && blockErr == nil {
		// The place and the ways are the picture. Once they are there, the rest has routeGrace to arrive.
		rest, stop := context.WithCancel(ctx)
		defer stop()
		var picture, all sync.WaitGroup
		start := func(group *sync.WaitGroup, ask func()) {
			group.Add(1)
			go func() {
				defer group.Done()
				ask()
			}()
		}
		start(&picture, func() { route.Location = c.locate(ctx, block, addr, from) })
		start(&picture, func() { route.Paths = c.paths(ctx, block) })
		start(&all, func() { signature = c.signature(rest, signature, block, from.asn) })
		start(&all, func() { single, reach, route.FirstSeen = c.announced(rest, single, reach, block) })
		start(&all, func() { route.Abuse = c.abuse(rest, block) })
		picture.Wait()
		grace := time.AfterFunc(routeGrace, stop)
		defer grace.Stop()
		all.Wait()
	}
	route.Checks = append(route.Checks, signature, single, reach)
	return route
}

// askRipe reads one RIPEstat answer. Only a question that hung is asked again; a refusal is an answer.
func askRipe[T any](ctx context.Context, c *Checker, call string, query url.Values) (T, error) {
	var answer T
	var err error
	for _, patience := range ripePatience {
		try, cancel := context.WithTimeout(ctx, patience)
		answer, err = askOnce[T](try, c, call, query)
		hung := try.Err() != nil
		cancel()
		if err == nil || !hung || ctx.Err() != nil {
			break
		}
	}
	return answer, err
}

// askOnce asks when one of the ripeAtOnce places is free.
func askOnce[T any](ctx context.Context, c *Checker, call string, query url.Values) (T, error) {
	var answer struct {
		Status string `json:"status"`
		Data   T      `json:"data"`
	}
	select {
	case c.ripe <- struct{}{}:
		defer func() { <-c.ripe }()
	case <-ctx.Done():
		return answer.Data, ctx.Err()
	}
	body, err := c.fetch(ctx, ripeURL+call+"/data.json?"+query.Encode())
	if err != nil {
		return answer.Data, err
	}
	defer func() { _ = body.Close() }()
	if err := json.NewDecoder(io.LimitReader(body, ripeMaxBytes)).Decode(&answer); err != nil {
		return answer.Data, err
	}
	if answer.Status != "ok" {
		return answer.Data, fmt.Errorf("%s: %s", call, answer.Status)
	}
	return answer.Data, nil
}

func about(block netip.Prefix) url.Values { return url.Values{"resource": {block.String()}} }

// locate finds the visitor's own part of the block in the block's list of places. In tests with some 290 home connections in
// over 70 countries (RIPE Atlas, 24 December 2026) the country was right for 98 percent, and a named city within 50 km for
// 81 percent and within 100 km for 86 percent; hence cityRadius. A mobile network leaves for the internet in a few cities
// whatever city the phone is in, so there only the country is told. Without an answer the country of registration stands in.
func (c *Checker) locate(ctx context.Context, block netip.Prefix, addr netip.Addr, from origin) *Place {
	data, _ := askRipe[struct {
		Located []struct {
			Locations []struct {
				Country   string   `json:"country"`
				City      string   `json:"city"`
				Resources []string `json:"resources"`
				Latitude  *float64 `json:"latitude"`
				Longitude *float64 `json:"longitude"`
			} `json:"locations"`
		} `json:"located_resources"`
	}](ctx, c, "maxmind-geo-lite", about(block))
	country := from.country
	var city *Place
	closest := -1
	for _, located := range data.Located {
		for _, location := range located.Locations {
			for _, resource := range location.Resources {
				part, err := netip.ParsePrefix(resource)
				if err != nil || !part.Contains(addr) || part.Bits() <= closest || location.Country == "" {
					continue
				}
				closest, country, city = part.Bits(), strings.ToUpper(location.Country), nil
				if location.City != "" && location.Latitude != nil && location.Longitude != nil {
					city = &Place{Country: country, City: location.City, Lat: *location.Latitude, Lon: *location.Longitude, Radius: cityRadius}
				}
			}
		}
	}
	if city != nil && !mobileNetwork(from.name) {
		return city
	}
	if around, ok := areas()[country]; ok {
		return &Place{Country: country, Lat: around.lat, Lon: around.lon, Radius: around.radius}
	}
	return nil
}

// paths reads the shortest route each collector knows, and names the networks on it.
func (c *Checker) paths(ctx context.Context, block netip.Prefix) []Trace {
	out := []Trace{}
	data, err := askRipe[struct {
		Collectors []struct {
			ID    string `json:"rrc"`
			Peers []struct {
				Path string `json:"as_path"`
			} `json:"peers"`
		} `json:"rrcs"`
	}](ctx, c, "looking-glass", about(block))
	if err != nil {
		return out
	}
	shortest := map[string][]Hop{}
	for _, entry := range data.Collectors {
		for _, peer := range entry.Peers {
			hops := readPath(peer.Path)
			if best, ok := shortest[entry.ID]; len(hops) > 0 && (!ok || len(hops) < len(best)) {
				shortest[entry.ID] = hops
			}
		}
	}
	for _, from := range collectors {
		if hops := shortest[from.id]; len(hops) > 0 && len(out) < routePaths {
			out = append(out, Trace{Code: from.code, Lat: from.lat, Lon: from.lon, Hops: hops})
		}
	}

	names := map[int]string{}
	var wg sync.WaitGroup
	var mu sync.Mutex
	for _, path := range out {
		for _, hop := range path.Hops {
			mu.Lock()
			_, asked := names[hop.ASN]
			if !asked {
				names[hop.ASN] = ""
			}
			mu.Unlock()
			if asked {
				continue
			}
			wg.Add(1)
			go func() {
				defer wg.Done()
				// "COGENT-174 - Cogent Communications, US": the first word is the network's own short name.
				name, _, _ := strings.Cut(c.asName(ctx, hop.ASN), " ")
				mu.Lock()
				names[hop.ASN] = strings.TrimSuffix(name, ",")
				mu.Unlock()
			}()
		}
	}
	wg.Wait()
	for _, path := range out {
		for i := range path.Hops {
			path.Hops[i].Name = names[path.Hops[i].ASN]
		}
	}
	return out
}

// readPath turns "3356 2856 2856" into its networks. A network that names itself several times to look farther away is one
// network, and a set in braces is left out.
func readPath(path string) []Hop {
	var hops []Hop
	for _, field := range strings.Fields(path) {
		asn, err := strconv.Atoi(field)
		if err != nil || len(hops) > 0 && hops[len(hops)-1].ASN == asn {
			continue
		}
		hops = append(hops, Hop{ASN: asn})
	}
	return hops
}

// signature asks whether the network that announces the block is the one its owner signed for (RPKI, RFC 6811).
func (c *Checker) signature(ctx context.Context, check Check, block netip.Prefix, asn int) Check {
	data, err := askRipe[struct {
		Status string `json:"status"`
	}](ctx, c, "rpki-validation", url.Values{"resource": {fmt.Sprintf("AS%d", asn)}, "prefix": {block.String()}})
	switch {
	case err != nil:
	case data.Status == "valid":
		check.State = StateClear
	case strings.HasPrefix(data.Status, "invalid"):
		check.State = StateHit
	case data.Status == "unknown":
		check.State = StateInfo
	}
	return check
}

// announced asks who announces the block, how much of the internet sees it, and since when.
func (c *Checker) announced(ctx context.Context, single, reach Check, block netip.Prefix) (Check, Check, string) {
	type seen struct {
		Seeing int `json:"ris_peers_seeing"`
		Total  int `json:"total_ris_peers"`
	}
	data, err := askRipe[struct {
		First struct {
			Time string `json:"time"`
		} `json:"first_seen"`
		Visibility struct {
			V4 seen `json:"v4"`
			V6 seen `json:"v6"`
		} `json:"visibility"`
		Origins []struct {
			ASN int `json:"origin"`
		} `json:"origins"`
	}](ctx, c, "routing-status", about(block))
	if err != nil {
		return single, reach, ""
	}
	// Several networks with one block is normal for a shared (anycast) address and is also what a hijack looks like.
	switch len(data.Origins) {
	case 0:
	case 1:
		single.State = StateClear
	default:
		single.State = StateInfo
		names := make([]string, len(data.Origins))
		for i, origin := range data.Origins {
			names[i] = fmt.Sprintf("AS%d", origin.ASN)
		}
		single.Detail = strings.Join(names, " ")
	}
	peers := data.Visibility.V4
	if block.Addr().Is6() {
		peers = data.Visibility.V6
	}
	if peers.Total > 0 {
		reach.State, reach.Detail = StateInfo, fmt.Sprintf("%d/%d", peers.Seeing, peers.Total)
		if peers.Seeing*10 >= peers.Total*9 {
			reach.State = StateClear
		}
	}
	first, _, _ := strings.Cut(data.First.Time, "T")
	return single, reach, first
}

// abuse is the address the network's owner registered for reports.
func (c *Checker) abuse(ctx context.Context, block netip.Prefix) string {
	data, err := askRipe[struct {
		Contacts []string `json:"abuse_contacts"`
	}](ctx, c, "abuse-contact-finder", about(block))
	if err != nil || len(data.Contacts) == 0 || !strings.Contains(data.Contacts[0], "@") {
		return ""
	}
	return data.Contacts[0]
}
