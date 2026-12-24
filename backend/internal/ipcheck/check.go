// Package ipcheck reports how clean the visitor's own connection IP looks (owner, 6 December 2026: the home page "可以
// 模拟 cleanip.io 的逻辑 … 提供给客户检查自己的ip纯洁度（非侵入，界面内可以说明）").
//
// It only ever checks the address the request came from; there is no way to look up someone else's IP. Every check is
// evidence: a list that answered "listed" is a hit, a list that answered "not listed" is clear, and a list that could
// not be asked is unverified, which never counts as clean. Sources, all free and keyless:
//
//   - Team Cymru's IP-to-ASN DNS service (the network, prefix, country and AS name);
//   - DNS blocklists queried the standard way (DroneBL, SpamCop, s5h, PSBL), which sends the IP to each list's operator
//     as a DNS name;
//   - the Tor Project's exit list, X4BNet's datacenter and VPN range lists and four threat lists (Spamhaus DROP, Emerging
//     Threats, blocklist.de, IPsum), downloaded by the server and matched locally, so the visitor's IP is not sent
//     anywhere for them;
//   - a short list of hosting networks and their AS names, and the networks of private relays (iCloud Private Relay,
//     Cloudflare WARP);
//   - RIPE NCC's RIPEstat for the route (route.go): it is asked about the announced network block, never about the IP.
//
// Nothing is kept (owner, 6 December 2026: the check must be "purely for their own knowledge" with "no data
// collected"): the report is computed for the request and returned; no result is cached, written to the database,
// tied to an account or written to the access log (middleware.Logger skips this path).
//
// The score follows the owner's earlier IP check (17 November 2026): the strongest network sign counts,
// not their sum (Tor 80, a criminal network 60, VPN 45, server network 45, private relay 25), blocklist listings together
// take at most 25, reports of attacks together at most 30 (24 December 2026), and the grades are A+ from 95, A from 85, B from 70, C from 55, D from 25, F below.
package ipcheck

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Check states.
const (
	StateHit        = "hit"        // the source lists this IP
	StateClear      = "clear"      // the source answered and does not list it
	StateUnverified = "unverified" // the source could not be asked; never evidence of cleanliness
	StateNA         = "na"         // the source does not cover this kind of address (IPv6 on an IPv4-only list)
	StateInfo       = "info"       // worth knowing, neither good nor bad (a route that is not signed)
)

// Verdicts.
const (
	VerdictClean      = "clean"
	VerdictCaution    = "caution"
	VerdictRisky      = "risky"
	VerdictUnverified = "unverified"
	VerdictLocal      = "local"
)

// Check is one line of the report.
type Check struct {
	ID     string `json:"id"`
	Group  string `json:"group"`
	State  string `json:"state"`
	Detail string `json:"detail,omitempty"`
	// Reason says why a list holds the address, as a key the page translates (only where the list says so).
	Reason string `json:"reason,omitempty"`
	// Weight is the number of points a hit takes off the score (0 for information only).
	Weight int `json:"weight"`
}

// Report is what the page shows.
type Report struct {
	IP         string    `json:"ip"`
	Version    int       `json:"version"`
	Public     bool      `json:"public"`
	ASN        int       `json:"asn,omitempty"`
	ASName     string    `json:"as_name,omitempty"`
	Prefix     string    `json:"prefix,omitempty"`
	Country    string    `json:"country,omitempty"`
	Registry   string    `json:"registry,omitempty"`
	Allocated  string    `json:"allocated,omitempty"`
	PTR        string    `json:"ptr,omitempty"`
	Type       string    `json:"type"`
	Checks     []Check   `json:"checks"`
	Score      int       `json:"score"`
	Grade      string    `json:"grade,omitempty"`
	Verdict    string    `json:"verdict"`
	Unverified int       `json:"unverified"`
	CheckedAt  time.Time `json:"checked_at"`
}

// Resolver is the part of net.Resolver the checks use.
type Resolver interface {
	LookupTXT(ctx context.Context, name string) ([]string, error)
	LookupHost(ctx context.Context, host string) ([]string, error)
	LookupAddr(ctx context.Context, addr string) ([]string, error)
}

type dnsbl struct {
	id, zone string
	ipv6     bool
	weight   int
	reasons  map[byte]string
}

// What DroneBL's answer 127.0.0.x stands for (dronebl.org/classes), in the words the page has.
var droneReasons = map[byte]string{
	3: "bot", 5: "bot", 6: "bot", 7: "ddos", 8: "proxy", 9: "proxy", 10: "proxy", 11: "proxy", 12: "resolver", 13: "bruteforce",
	14: "proxy", 15: "router", 16: "worm", 17: "bot", 19: "vpn",
}

// The blocklists asked over DNS: free to query at low volume, and each lists abused or spamming hosts.
var blocklists = []dnsbl{
	{id: "dnsbl:dronebl", zone: "dnsbl.dronebl.org", ipv6: true, weight: 15, reasons: droneReasons},
	{id: "dnsbl:spamcop", zone: "bl.spamcop.net", weight: 10},
	{id: "dnsbl:s5h", zone: "all.s5h.net", weight: 10},
	{id: "dnsbl:psbl", zone: "psbl.surriel.com", weight: 10},
}

const (
	weightTor        = 80
	weightDrop       = 60
	weightVPN        = 45
	weightDatacenter = 45
	weightRelay      = 25
	weightAttack     = 15
	dnsblCap         = 25
	threatCap        = 30
	lookupTimeout    = 2500 * time.Millisecond
)

// Private relays that hide the address for privacy (iCloud Private Relay egress through Akamai and Fastly, Cloudflare
// WARP): a lighter sign than a server network, and it takes the place of one.
var relayASNs = map[int]bool{13335: true, 36183: true, 54113: true}

// Checker runs the checks. The zero value is not usable; use New.
type Checker struct {
	resolver Resolver
	lists    *Lists
	fetch    Fetch
	ripe     chan struct{}
	now      func() time.Time
}

// New returns a Checker that resolves with resolver (net.DefaultResolver when nil) and matches against lists.
func New(resolver Resolver, lists *Lists) *Checker {
	if resolver == nil {
		resolver = net.DefaultResolver
	}
	if lists == nil {
		lists = NewLists(nil)
	}
	return &Checker{resolver: resolver, lists: lists, fetch: lists.fetch, ripe: make(chan struct{}, ripeAtOnce), now: time.Now}
}

// Check reports on ip. Nothing about it is kept once the report is returned.
func (c *Checker) Check(ctx context.Context, raw string) Report {
	addr, err := netip.ParseAddr(strings.TrimSpace(raw))
	if err != nil {
		return Report{IP: raw, Type: "unknown", Verdict: VerdictUnverified, Checks: []Check{}, CheckedAt: c.now()}
	}
	return c.run(ctx, addr.Unmap())
}

func isPublic(addr netip.Addr) bool {
	return addr.IsValid() && addr.IsGlobalUnicast() && !addr.IsPrivate() && !addr.IsLoopback() && !addr.IsLinkLocalUnicast()
}

func (c *Checker) run(parent context.Context, addr netip.Addr) Report {
	report := Report{IP: addr.String(), Version: 4, Type: "unknown", Checks: []Check{}, CheckedAt: c.now()}
	if addr.Is6() {
		report.Version = 6
	}
	if !isPublic(addr) {
		report.Verdict = VerdictLocal
		return report
	}
	report.Public = true
	ctx, cancel := context.WithTimeout(parent, 6*time.Second)
	defer cancel()

	c.lists.Snapshot() // starts the first download while the questions below are asked
	var wg sync.WaitGroup
	var mu sync.Mutex
	add := func(check Check) {
		mu.Lock()
		report.Checks = append(report.Checks, check)
		mu.Unlock()
	}

	wg.Add(1)
	go func() {
		defer wg.Done()
		origin, err := c.origin(ctx, addr)
		mu.Lock()
		defer mu.Unlock()
		if err == nil {
			report.ASN, report.Prefix, report.Country, report.Registry, report.ASName = origin.asn, origin.prefix, origin.country, origin.registry, origin.name
			report.Allocated = origin.allocated
		}
	}()
	wg.Add(1)
	go func() {
		defer wg.Done()
		name, check := c.reverse(ctx, addr)
		add(check)
		mu.Lock()
		report.PTR = name
		mu.Unlock()
	}()
	for _, list := range blocklists {
		wg.Add(1)
		go func() {
			defer wg.Done()
			add(c.askBlocklist(ctx, list, addr))
		}()
	}
	wg.Wait()

	// Lists matched locally.
	snapshot := c.lists.Await(ctx)
	// An IPv6 address is not on an IPv4-only list whatever it does: that list says nothing about it.
	v4only := func(check Check) Check {
		if addr.Is6() {
			check.State, check.Detail = StateNA, ""
		}
		return check
	}
	add(v4only(matchCheck("tor", "anonymity", weightTor, snapshot.TorReady, snapshot.Tor[addr], "")))
	vpnHit, vpnRange := snapshot.matchVPN(addr)
	add(matchCheck("vpn", "anonymity", weightVPN, snapshot.VPNReady, vpnHit, vpnRange))
	dropHit, dropRange := matchPrefixes(snapshot.Drop, addr)
	add(matchCheck("drop", "threats", weightDrop, snapshot.DropReady, dropHit, dropRange))
	add(v4only(matchCheck("compromised", "threats", weightAttack, snapshot.CompromisedReady, snapshot.Compromised[addr], "")))
	add(matchCheck("attacks", "threats", weightAttack, snapshot.AttacksReady, snapshot.Attacks[addr], ""))
	feeds := snapshot.Feeds[addr]
	add(v4only(matchCheck("feeds", "threats", weightAttack, snapshot.FeedsReady, feeds >= feedsMin, strconv.Itoa(feeds))))

	relay := relayASNs[report.ASN]
	add(matchCheck("relay", "anonymity", weightRelay, report.ASN != 0, relay, fmt.Sprintf("AS%d", report.ASN)))

	dcHit, dcDetail := snapshot.matchDatacenter(addr)
	byNetwork := hostingNetwork(report.ASN, report.ASName)
	datacenter := Check{ID: "datacenter", Group: "anonymity", Weight: weightDatacenter}
	switch {
	case relay:
		// A private relay's egress sits in a server network by design; the relay line already says so.
		datacenter.State = StateClear
	case dcHit:
		datacenter.State, datacenter.Detail = StateHit, dcDetail
	case byNetwork:
		datacenter.State, datacenter.Detail = StateHit, fmt.Sprintf("AS%d", report.ASN)
	case snapshot.DatacenterReady || report.ASN != 0:
		datacenter.State = StateClear
	default:
		datacenter.State = StateUnverified
	}
	add(datacenter)

	switch {
	case relay:
		report.Type = "relay"
	case datacenter.State == StateHit:
		report.Type = "datacenter"
	case report.ASN != 0 && mobileNetwork(report.ASName):
		report.Type = "mobile"
	case report.ASN != 0:
		report.Type = "isp"
	}
	score(&report)
	return report
}

func matchCheck(id, group string, weight int, ready, hit bool, detail string) Check {
	check := Check{ID: id, Group: group, Weight: weight, Detail: detail}
	switch {
	case hit:
		check.State = StateHit
	case ready:
		check.State, check.Detail = StateClear, ""
	default:
		check.State, check.Detail = StateUnverified, ""
	}
	return check
}

// score fills the score, the grade, the verdict and the unverified count. The strongest network sign (Tor, a criminal
// network, VPN, server network, private relay) takes its weight off 100 — they describe one connection, so they do not add
// up — the blocklist listings together take at most dnsblCap, and the reports of attacks at most threatCap. A check
// without a weight is information and does not count. When half or more of the scored checks could not be asked, the
// verdict is "unverified" instead of a clean bill the evidence does not support.
func score(report *Report) {
	sort.SliceStable(report.Checks, func(i, j int) bool { return checkOrder(report.Checks[i].ID) < checkOrder(report.Checks[j].ID) })
	network, listed, attacks, scored := 0, 0, 0, 0
	for _, check := range report.Checks {
		if check.State == StateNA || check.Weight == 0 {
			continue
		}
		scored++
		switch check.State {
		case StateUnverified:
			report.Unverified++
		case StateHit:
			switch {
			case check.Group == "lists":
				listed += check.Weight
			case check.Group == "threats" && check.ID != "drop":
				attacks += check.Weight
			default:
				network = max(network, check.Weight)
			}
		}
	}
	report.Score = max(100-network-min(listed, dnsblCap)-min(attacks, threatCap), 0)
	report.Grade = gradeOf(report.Score)
	switch {
	case scored == 0 || report.Unverified*2 >= scored:
		report.Verdict = VerdictUnverified
	case report.Score >= 85:
		report.Verdict = VerdictClean
	case report.Score >= 55:
		report.Verdict = VerdictCaution
	default:
		report.Verdict = VerdictRisky
	}
}

// gradeOf is the letter for a score, on the bands of the owner's earlier IP check.
func gradeOf(score int) string {
	switch {
	case score >= 95:
		return "A+"
	case score >= 85:
		return "A"
	case score >= 70:
		return "B"
	case score >= 55:
		return "C"
	case score >= 25:
		return "D"
	default:
		return "F"
	}
}

// The order of the lines on the page.
var order = []string{"tor", "vpn", "relay", "datacenter", "drop", "compromised", "attacks", "feeds", "dnsbl:dronebl", "dnsbl:spamcop", "dnsbl:s5h", "dnsbl:psbl"}

func checkOrder(id string) int {
	if at := slices.Index(order, id); at >= 0 {
		return at
	}
	return len(order)
}

// reverse asks for the address's name and then asks that name for its addresses (forward-confirmed reverse DNS): anyone
// may write any name into their reverse zone, so only a name that leads back to the address is confirmed.
func (c *Checker) reverse(ctx context.Context, addr netip.Addr) (string, Check) {
	check := Check{ID: "rdns", Group: "route", State: StateInfo}
	lookup, cancel := context.WithTimeout(ctx, lookupTimeout)
	defer cancel()
	names, err := c.resolver.LookupAddr(lookup, addr.String())
	if err != nil || len(names) == 0 {
		if !notListed(err) {
			check.State = StateUnverified
		}
		return "", check
	}
	forward, cancelForward := context.WithTimeout(ctx, lookupTimeout)
	defer cancelForward()
	for _, name := range names[:min(len(names), 3)] {
		answers, err := c.resolver.LookupHost(forward, strings.TrimSuffix(name, "."))
		if err != nil && !notListed(err) {
			check.State = StateUnverified
			continue
		}
		for _, answer := range answers {
			if found, err := netip.ParseAddr(answer); err == nil && found.Unmap() == addr {
				check.State = StateClear
				return strings.TrimSuffix(name, "."), check
			}
		}
	}
	return strings.TrimSuffix(names[0], "."), check
}

// notListed tells a real "no such name" from a question that got no answer.
func notListed(err error) bool {
	var dnsErr *net.DNSError
	return err == nil || errors.As(err, &dnsErr) && dnsErr.IsNotFound
}

func (c *Checker) askBlocklist(ctx context.Context, list dnsbl, addr netip.Addr) Check {
	check := Check{ID: list.id, Group: "lists", Weight: list.weight, Detail: list.zone}
	if addr.Is6() && !list.ipv6 {
		check.State = StateNA
		return check
	}
	lookup, cancel := context.WithTimeout(ctx, lookupTimeout)
	defer cancel()
	answers, err := c.resolver.LookupHost(lookup, reverseName(addr)+"."+list.zone)
	if err != nil {
		if notListed(err) {
			check.State = StateClear
		} else {
			check.State = StateUnverified
		}
		return check
	}
	for _, answer := range answers {
		ip, err := netip.ParseAddr(answer)
		if err != nil || !ip.Is4() {
			continue
		}
		octets := ip.As4()
		// 127.0.0.x means listed (DroneBL answers its own test entry with 127.0.0.1); 127.255.255.x is the list
		// refusing this resolver, and anything else (a fake-IP proxy resolver's 198.18.x.x) is no answer at all.
		if octets[0] == 127 && octets[1] == 0 && octets[2] == 0 && octets[3] >= 1 && octets[3] < 255 {
			check.State, check.Reason = StateHit, list.reasons[octets[3]]
			return check
		}
	}
	check.State = StateUnverified
	return check
}

// reverseName is the address in DNS-list order: 1.2.3.4 → 4.3.2.1; IPv6 as reversed nibbles.
func reverseName(addr netip.Addr) string {
	if addr.Is4() {
		b := addr.As4()
		return fmt.Sprintf("%d.%d.%d.%d", b[3], b[2], b[1], b[0])
	}
	b := addr.As16()
	parts := make([]string, 0, 32)
	for i := len(b) - 1; i >= 0; i-- {
		parts = append(parts, strconv.FormatUint(uint64(b[i]&0x0f), 16), strconv.FormatUint(uint64(b[i]>>4), 16))
	}
	return strings.Join(parts, ".")
}

type origin struct {
	asn                                        int
	prefix, country, registry, allocated, name string
}

// origin asks Team Cymru which network announces addr, then that network's name.
func (c *Checker) origin(ctx context.Context, addr netip.Addr) (origin, error) {
	zone := "origin.asn.cymru.com"
	if addr.Is6() {
		zone = "origin6.asn.cymru.com"
	}
	lookup, cancel := context.WithTimeout(ctx, lookupTimeout)
	defer cancel()
	records, err := c.resolver.LookupTXT(lookup, reverseName(addr)+"."+zone)
	if err != nil || len(records) == 0 {
		return origin{}, fmt.Errorf("origin: %w", err)
	}
	// "16509 | 3.5.0.0/19 | US | arin | 2017-05-03" (a multi-origin prefix lists several ASNs in the first field). A block
	// inside a wider one comes with a record for each: the narrowest is the one the traffic follows.
	var result origin
	narrowest := -1
	for _, record := range records {
		fields := splitCymru(record)
		if len(fields) < 4 {
			continue
		}
		asns := strings.Fields(fields[0])
		block, err := netip.ParsePrefix(fields[1])
		if len(asns) == 0 || err != nil || block.Bits() <= narrowest {
			continue
		}
		asn, err := strconv.Atoi(asns[0])
		if err != nil {
			continue
		}
		narrowest = block.Bits()
		result = origin{asn: asn, prefix: fields[1], country: strings.ToUpper(fields[2]), registry: fields[3]}
		if len(fields) > 4 {
			result.allocated = fields[4]
		}
	}
	if narrowest < 0 {
		return origin{}, errors.New("origin: no usable record")
	}
	result.name = c.asName(ctx, result.asn)
	return result, nil
}

// asName is the registered name of a network, empty when it cannot be read.
func (c *Checker) asName(ctx context.Context, asn int) string {
	lookup, cancel := context.WithTimeout(ctx, lookupTimeout)
	defer cancel()
	names, err := c.resolver.LookupTXT(lookup, fmt.Sprintf("AS%d.asn.cymru.com", asn))
	if err != nil || len(names) == 0 {
		return ""
	}
	// "16509 | US | arin | 2000-05-04 | AMAZON-02 - Amazon.com, Inc., US"
	if parts := splitCymru(names[0]); len(parts) >= 5 {
		return parts[4]
	}
	return ""
}

func splitCymru(record string) []string {
	parts := strings.Split(record, "|")
	for i := range parts {
		parts[i] = strings.TrimSpace(parts[i])
	}
	return parts
}
