package ipcheck

import (
	"bufio"
	"bytes"
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// Range lists the server downloads and matches locally: the visitor's IP never leaves the server for these.
const (
	TorExitURL    = "https://check.torproject.org/torbulkexitlist"
	DatacenterURL = "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/datacenter/ipv4.txt"
	VPNURL        = "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/vpn/ipv4.txt"
	Datacenter6   = "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/datacenter/ipv6.txt"
	VPN6          = "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/vpn/ipv6.txt"
	// Networks run by criminals or hijacked by them (Spamhaus DROP: free for any use, with attribution).
	DropURL  = "https://www.spamhaus.org/drop/drop.txt"
	Drop6URL = "https://www.spamhaus.org/drop/dropv6.txt"
	// Hosts seen compromised (Emerging Threats Open), hosts reported for attacks on servers in the last 48 hours
	// (blocklist.de), and how many of some thirty threat feeds name a host (IPsum).
	CompromisedURL = "https://rules.emergingthreats.net/blockrules/compromised-ips.txt"
	AttacksURL     = "https://lists.blocklist.de/lists/all.txt"
	FeedsURL       = "https://raw.githubusercontent.com/stamparm/ipsum/master/ipsum.txt"
	// IPsum's own advice: a host on one or two feeds may be there by mistake.
	feedsMin     = 3
	listsRefresh = 12 * time.Hour
	listsRetry   = 15 * time.Minute
	listMaxBytes = 16 << 20
)

// Snapshot is one consistent set of the downloaded lists. A list that comes in two files, one for each kind of address, is
// ready when both have arrived.
type Snapshot struct {
	Tor              map[netip.Addr]bool
	TorReady         bool
	Datacenter       []netip.Prefix
	DatacenterReady  bool
	VPN              []netip.Prefix
	VPNReady         bool
	Drop             []netip.Prefix
	DropReady        bool
	Compromised      map[netip.Addr]bool
	CompromisedReady bool
	Attacks          map[netip.Addr]bool
	AttacksReady     bool
	Feeds            map[netip.Addr]int
	FeedsReady       bool
}

func (s Snapshot) matchDatacenter(addr netip.Addr) (bool, string) {
	return matchPrefixes(s.Datacenter, addr)
}

func (s Snapshot) matchVPN(addr netip.Addr) (bool, string) {
	return matchPrefixes(s.VPN, addr)
}

func matchPrefixes(prefixes []netip.Prefix, addr netip.Addr) (bool, string) {
	for _, prefix := range prefixes {
		if prefix.Contains(addr) {
			return true, prefix.String()
		}
	}
	return false, ""
}

// Fetch downloads one list.
type Fetch func(ctx context.Context, url string) (io.ReadCloser, error)

// Lists keeps the downloaded lists fresh: the first request starts a download, later ones refresh it every 12 hours
// (15 minutes after a failure) in the background. Until a list arrives its check is "unverified".
type Lists struct {
	fetch      Fetch
	now        func() time.Time
	mu         sync.RWMutex
	snapshot   Snapshot
	nextAt     time.Time
	refreshing atomic.Bool
	// tried is closed when the first download has ended, well or not.
	tried chan struct{}
	once  sync.Once
}

// NewLists returns lists fetched with fetch (an HTTP GET with a 20-second timeout when nil).
func NewLists(fetch Fetch) *Lists {
	if fetch == nil {
		fetch = httpFetch
	}
	return &Lists{fetch: fetch, now: time.Now, tried: make(chan struct{})}
}

var client = &http.Client{Timeout: 20 * time.Second}

func httpFetch(ctx context.Context, url string) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "ag-ipcheck/1")
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		_ = resp.Body.Close()
		return nil, fmt.Errorf("%s: %s", url, resp.Status)
	}
	return resp.Body, nil
}

// Snapshot returns the current lists and starts a refresh when they are due.
func (l *Lists) Snapshot() Snapshot {
	l.mu.RLock()
	snapshot, due := l.snapshot, !l.now().Before(l.nextAt)
	l.mu.RUnlock()
	if due && l.refreshing.CompareAndSwap(false, true) {
		go func() {
			defer l.refreshing.Store(false)
			l.Refresh(context.Background())
		}()
	}
	return snapshot
}

// Await is Snapshot for a visitor who comes right after a restart: it waits for the first download as long as ctx allows,
// so that they do not read "could not be asked" for lists that are a second away.
func (l *Lists) Await(ctx context.Context) Snapshot {
	snapshot := l.Snapshot()
	select {
	case <-l.tried:
	default:
		select {
		case <-l.tried:
		case <-ctx.Done():
		}
		snapshot = l.Snapshot()
	}
	return snapshot
}

// Refresh downloads every list; a list that fails keeps its previous copy.
func (l *Lists) Refresh(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()
	defer l.once.Do(func() { close(l.tried) })
	next := Snapshot{}
	var wg sync.WaitGroup
	var mu sync.Mutex
	failed := []any{}
	load := func(name string, ready *bool, read func() error) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if err := read(); err != nil {
				mu.Lock()
				failed = append(failed, name, err)
				mu.Unlock()
				return
			}
			*ready = true
		}()
	}
	load("tor", &next.TorReady, func() (err error) { next.Tor, err = download(ctx, l, parseAddrs, TorExitURL); return })
	load("datacenter", &next.DatacenterReady, func() (err error) {
		next.Datacenter, err = download(ctx, l, parsePrefixes, DatacenterURL, Datacenter6)
		return
	})
	load("vpn", &next.VPNReady, func() (err error) { next.VPN, err = download(ctx, l, parsePrefixes, VPNURL, VPN6); return })
	load("drop", &next.DropReady, func() (err error) { next.Drop, err = download(ctx, l, parsePrefixes, DropURL, Drop6URL); return })
	load("compromised", &next.CompromisedReady, func() (err error) {
		next.Compromised, err = download(ctx, l, parseAddrs, CompromisedURL)
		return
	})
	load("attacks", &next.AttacksReady, func() (err error) { next.Attacks, err = download(ctx, l, parseAddrs, AttacksURL); return })
	load("feeds", &next.FeedsReady, func() (err error) { next.Feeds, err = download(ctx, l, parseCounts, FeedsURL); return })
	wg.Wait()

	l.mu.Lock()
	defer l.mu.Unlock()
	last := l.snapshot
	if !next.TorReady {
		next.Tor, next.TorReady = last.Tor, last.TorReady
	}
	if !next.DatacenterReady {
		next.Datacenter, next.DatacenterReady = last.Datacenter, last.DatacenterReady
	}
	if !next.VPNReady {
		next.VPN, next.VPNReady = last.VPN, last.VPNReady
	}
	if !next.DropReady {
		next.Drop, next.DropReady = last.Drop, last.DropReady
	}
	if !next.CompromisedReady {
		next.Compromised, next.CompromisedReady = last.Compromised, last.CompromisedReady
	}
	if !next.AttacksReady {
		next.Attacks, next.AttacksReady = last.Attacks, last.AttacksReady
	}
	if !next.FeedsReady {
		next.Feeds, next.FeedsReady = last.Feeds, last.FeedsReady
	}
	l.snapshot = next
	if len(failed) > 0 {
		slog.Warn("ipcheck: list refresh incomplete", failed...)
		l.nextAt = l.now().Add(listsRetry)
		return
	}
	l.nextAt = l.now().Add(listsRefresh)
}

// download reads the files of one list as one; none of them may be missing or empty.
func download[T any](ctx context.Context, l *Lists, parse func(io.Reader) (T, error), urls ...string) (T, error) {
	var none T
	files := make([]io.Reader, 0, len(urls))
	for _, url := range urls {
		body, err := l.fetch(ctx, url)
		if err != nil {
			return none, err
		}
		text, err := io.ReadAll(io.LimitReader(body, listMaxBytes))
		_ = body.Close()
		if err != nil {
			return none, err
		}
		if len(bytes.TrimSpace(text)) == 0 {
			return none, fmt.Errorf("%s: empty", url)
		}
		files = append(files, bytes.NewReader(text), strings.NewReader("\n"))
	}
	return parse(io.MultiReader(files...))
}

func lines(r io.Reader, each func(string)) error {
	scanner := bufio.NewScanner(r)
	scanner.Buffer(make([]byte, 64*1024), 1024*1024)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || line[0] == '#' || line[0] == ';' {
			continue
		}
		each(line)
	}
	return scanner.Err()
}

func parseAddrs(r io.Reader) (map[netip.Addr]bool, error) {
	out := map[netip.Addr]bool{}
	err := lines(r, func(line string) {
		if addr, err := netip.ParseAddr(line); err == nil {
			out[addr.Unmap()] = true
		}
	})
	if err == nil && len(out) == 0 {
		err = fmt.Errorf("empty address list")
	}
	return out, err
}

// parseCounts reads "address<TAB>number of feeds" and keeps the addresses that enough feeds name.
func parseCounts(r io.Reader) (map[netip.Addr]int, error) {
	out := map[netip.Addr]int{}
	err := lines(r, func(line string) {
		fields := strings.Fields(line)
		if len(fields) != 2 {
			return
		}
		addr, addrErr := netip.ParseAddr(fields[0])
		count, countErr := strconv.Atoi(fields[1])
		if addrErr == nil && countErr == nil && count >= feedsMin {
			out[addr.Unmap()] = count
		}
	})
	if err == nil && len(out) == 0 {
		err = fmt.Errorf("empty feed list")
	}
	return out, err
}

// parsePrefixes reads one range a line; what follows the range on its line (Spamhaus's case number) is left out.
func parsePrefixes(r io.Reader) ([]netip.Prefix, error) {
	var out []netip.Prefix
	err := lines(r, func(line string) {
		line = strings.Fields(line)[0]
		if prefix, err := netip.ParsePrefix(line); err == nil {
			out = append(out, prefix.Masked())
		} else if addr, err := netip.ParseAddr(line); err == nil {
			out = append(out, netip.PrefixFrom(addr, addr.BitLen()))
		}
	})
	if err == nil && len(out) == 0 {
		err = fmt.Errorf("empty range list")
	}
	return out, err
}

// Networks whose address space is hosting, cloud or CDN (customers rent servers there, nobody's home broadband).
var hostingASNs = map[int]bool{
	16509: true, 14618: true, // Amazon
	15169: true, 396982: true, 19527: true, // Google Cloud
	8075: true, 8068: true, // Microsoft
	13335: true,               // Cloudflare
	14061: true,               // DigitalOcean
	63949: true,               // Akamai / Linode
	20473: true,               // Vultr (Choopa)
	16276: true,               // OVH
	24940: true, 213230: true, // Hetzner
	51167: true, 40021: true, // Contabo
	45102: true, 37963: true, // Alibaba Cloud
	132203: true, 45090: true, // Tencent Cloud
	31898: true,              // Oracle Cloud
	60781: true, 28753: true, // Leaseweb
	9009:   true, // M247
	54113:  true, // Fastly
	36352:  true, // ColoCrossing
	212238: true, // Datacamp / CDN77
	62240:  true, // Clouvider
	135377: true, // UCloud
}

var hostingWords = []string{"HOSTING", "DATACENTER", "DATA CENTER", "DATA-CENTER", "COLOCATION", "VPS", "DEDICATED SERVER", "SERVER", "CLOUD", "IDC"}

func hostingNetwork(asn int, name string) bool {
	if asn == 0 {
		return false
	}
	if hostingASNs[asn] {
		return true
	}
	upper := strings.ToUpper(name)
	for _, word := range hostingWords {
		if strings.Contains(upper, word) {
			return true
		}
	}
	return false
}

func mobileNetwork(name string) bool {
	upper := strings.ToUpper(name)
	for _, word := range []string{"MOBILE", "CELLULAR", "WIRELESS"} {
		if strings.Contains(upper, word) {
			return true
		}
	}
	return false
}
