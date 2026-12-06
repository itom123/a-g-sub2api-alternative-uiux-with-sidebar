package ipcheck

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/netip"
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
	listsRefresh  = 12 * time.Hour
	listsRetry    = 15 * time.Minute
	listMaxBytes  = 16 << 20
)

// Snapshot is one consistent set of the downloaded lists.
type Snapshot struct {
	Tor             map[netip.Addr]bool
	TorReady        bool
	Datacenter      []netip.Prefix
	DatacenterReady bool
	VPN             []netip.Prefix
	VPNReady        bool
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
}

// NewLists returns lists fetched with fetch (an HTTP GET with a 20-second timeout when nil).
func NewLists(fetch Fetch) *Lists {
	if fetch == nil {
		client := &http.Client{Timeout: 20 * time.Second}
		fetch = func(ctx context.Context, url string) (io.ReadCloser, error) {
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
	}
	return &Lists{fetch: fetch, now: time.Now}
}

// Snapshot returns the current lists and starts a refresh when they are due.
func (l *Lists) Snapshot() Snapshot {
	if l == nil {
		return Snapshot{}
	}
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

// Refresh downloads every list; a list that fails keeps its previous copy.
func (l *Lists) Refresh(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()
	tor, torErr := l.download(ctx, TorExitURL, parseAddrs)
	dc, dcErr := l.download(ctx, DatacenterURL, parsePrefixes)
	vpn, vpnErr := l.download(ctx, VPNURL, parsePrefixes)

	l.mu.Lock()
	defer l.mu.Unlock()
	next := l.snapshot
	if addrs, ok := tor.(map[netip.Addr]bool); torErr == nil && ok {
		next.Tor, next.TorReady = addrs, true
	}
	if prefixes, ok := dc.([]netip.Prefix); dcErr == nil && ok {
		next.Datacenter, next.DatacenterReady = prefixes, true
	}
	if prefixes, ok := vpn.([]netip.Prefix); vpnErr == nil && ok {
		next.VPN, next.VPNReady = prefixes, true
	}
	l.snapshot = next
	if torErr != nil || dcErr != nil || vpnErr != nil {
		slog.Warn("ipcheck: list refresh incomplete", "tor", torErr, "datacenter", dcErr, "vpn", vpnErr)
		l.nextAt = l.now().Add(listsRetry)
		return
	}
	l.nextAt = l.now().Add(listsRefresh)
}

func (l *Lists) download(ctx context.Context, url string, parse func(io.Reader) (any, error)) (any, error) {
	body, err := l.fetch(ctx, url)
	if err != nil {
		return nil, err
	}
	defer func() { _ = body.Close() }()
	return parse(io.LimitReader(body, listMaxBytes))
}

func lines(r io.Reader, each func(string)) error {
	scanner := bufio.NewScanner(r)
	scanner.Buffer(make([]byte, 64*1024), 1024*1024)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		each(line)
	}
	return scanner.Err()
}

func parseAddrs(r io.Reader) (any, error) {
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

func parsePrefixes(r io.Reader) (any, error) {
	var out []netip.Prefix
	err := lines(r, func(line string) {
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
