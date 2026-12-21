package ipcheck

import (
	"context"
	"errors"
	"io"
	"net"
	"net/netip"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/require"
)

type fakeResolver struct {
	txt   map[string][]string
	host  map[string][]string
	fail  map[string]bool
	ptr   map[string][]string
	asked atomic.Int32
}

func notFound(name string) error {
	return &net.DNSError{Err: "no such host", Name: name, IsNotFound: true}
}

func (f *fakeResolver) LookupTXT(_ context.Context, name string) ([]string, error) {
	f.asked.Add(1)
	if records, ok := f.txt[name]; ok {
		return records, nil
	}
	return nil, notFound(name)
}

func (f *fakeResolver) LookupHost(_ context.Context, host string) ([]string, error) {
	f.asked.Add(1)
	for zone := range f.fail {
		if strings.HasSuffix(host, zone) {
			return nil, &net.DNSError{Err: "i/o timeout", Name: host, IsTimeout: true}
		}
	}
	if answers, ok := f.host[host]; ok {
		return answers, nil
	}
	return nil, notFound(host)
}

func (f *fakeResolver) LookupAddr(_ context.Context, addr string) ([]string, error) {
	if names, ok := f.ptr[addr]; ok {
		return names, nil
	}
	return nil, notFound(addr)
}

func readyLists(t *testing.T, tor, dc, vpn string) *Lists {
	t.Helper()
	lists := NewLists(func(_ context.Context, url string) (io.ReadCloser, error) {
		switch url {
		case TorExitURL:
			return io.NopCloser(strings.NewReader(tor)), nil
		case DatacenterURL:
			return io.NopCloser(strings.NewReader(dc)), nil
		case VPNURL:
			return io.NopCloser(strings.NewReader(vpn)), nil
		}
		return nil, errors.New("unexpected url")
	})
	lists.Refresh(context.Background())
	return lists
}

func stateOf(report Report, id string) string {
	for _, check := range report.Checks {
		if check.ID == id {
			return check.State
		}
	}
	return ""
}

func TestCleanResidentialAddressScoresFullMarks(t *testing.T) {
	resolver := &fakeResolver{
		txt: map[string][]string{
			"4.113.0.81.origin.asn.cymru.com": {"2856 | 81.0.0.0/12 | GB | ripencc | 2003-01-07"},
			"AS2856.asn.cymru.com":            {"2856 | GB | ripencc | 1993-03-18 | BT-UK-AS BTnet UK Regional network, GB"},
		},
		ptr: map[string][]string{"81.0.113.4": {"host81-0-113-4.range81-0.btcentralplus.com."}},
	}
	report := New(resolver, readyLists(t, "185.220.101.1\n", "3.5.0.0/19\n", "45.83.0.0/22\n")).Check(context.Background(), "81.0.113.4")

	require.True(t, report.Public)
	require.Equal(t, 2856, report.ASN)
	require.Equal(t, "GB", report.Country)
	require.Equal(t, "isp", report.Type)
	require.Equal(t, "host81-0-113-4.range81-0.btcentralplus.com", report.PTR)
	require.Equal(t, StateClear, stateOf(report, "tor"))
	require.Equal(t, StateClear, stateOf(report, "dnsbl:dronebl"))
	require.Equal(t, 100, report.Score)
	require.Equal(t, "A+", report.Grade)
	require.Equal(t, VerdictClean, report.Verdict)
}

func TestHitsTakeTheirWeightAndListsAreCapped(t *testing.T) {
	resolver := &fakeResolver{
		txt: map[string][]string{
			"1.101.220.185.origin.asn.cymru.com": {"60729 | 185.220.101.0/24 | DE | ripencc | 2015-11-10"},
			"AS60729.asn.cymru.com":              {"60729 | DE | ripencc | 2013-11-04 | ZWIEBELFREUNDE, DE"},
		},
		host: map[string][]string{
			"1.101.220.185.dnsbl.dronebl.org": {"127.0.0.1"},
			"1.101.220.185.bl.spamcop.net":    {"127.0.0.2"},
			"1.101.220.185.all.s5h.net":       {"127.0.0.2"},
		},
	}
	report := New(resolver, readyLists(t, "185.220.101.1\n", "3.5.0.0/19\n", "45.83.0.0/22\n")).Check(context.Background(), "185.220.101.1")

	require.Equal(t, StateHit, stateOf(report, "tor"))
	require.Equal(t, StateHit, stateOf(report, "dnsbl:spamcop"))
	// 100 - 80 (Tor, the strongest network sign) - 25 (three listings, 35 points, capped at 25) = 0
	require.Equal(t, 0, report.Score)
	require.Equal(t, "F", report.Grade)
	require.Equal(t, VerdictRisky, report.Verdict)
	require.Equal(t, "tor", report.Checks[0].ID, "anonymity first")
}

func TestHostingNetworkIsADatacenterEvenOffTheRangeList(t *testing.T) {
	resolver := &fakeResolver{txt: map[string][]string{
		"10.0.0.13.origin.asn.cymru.com": {"16509 | 13.0.0.0/11 | US | arin | 2017-05-03"},
		"AS16509.asn.cymru.com":          {"16509 | US | arin | 2000-05-04 | AMAZON-02 - Amazon.com, Inc., US"},
	}}
	report := New(resolver, readyLists(t, "185.220.101.1\n", "3.5.0.0/19\n", "45.83.0.0/22\n")).Check(context.Background(), "13.0.0.10")
	require.Equal(t, "datacenter", report.Type)
	require.Equal(t, StateHit, stateOf(report, "datacenter"))
	require.Equal(t, 55, report.Score)
	require.Equal(t, "C", report.Grade)
	require.Equal(t, VerdictCaution, report.Verdict)
}

// A private relay (here iCloud Private Relay through Akamai) is a lighter sign than a server network and replaces it.
func TestPrivateRelayIsLighterThanAServerNetwork(t *testing.T) {
	resolver := &fakeResolver{txt: map[string][]string{
		"10.0.0.172.origin.asn.cymru.com": {"36183 | 172.224.0.0/12 | US | arin | 2020-11-11"},
		"AS36183.asn.cymru.com":           {"36183 | US | arin | 2015-06-23 | AKAMAI-AS - Akamai Technologies, Inc., US"},
	}}
	report := New(resolver, readyLists(t, "185.220.101.1\n", "172.224.0.0/12\n", "45.83.0.0/22\n")).Check(context.Background(), "172.0.0.10")
	require.Equal(t, "relay", report.Type)
	require.Equal(t, StateHit, stateOf(report, "relay"))
	require.Equal(t, StateClear, stateOf(report, "datacenter"))
	require.Equal(t, 75, report.Score)
	require.Equal(t, "B", report.Grade)
}

func TestNetworkSignsDoNotAddUp(t *testing.T) {
	// On the VPN list and in a server network: the stronger sign (45) counts once.
	resolver := &fakeResolver{txt: map[string][]string{
		"9.1.83.45.origin.asn.cymru.com": {"9009 | 45.83.0.0/22 | GB | ripencc | 2019-01-01"},
		"AS9009.asn.cymru.com":           {"9009 | GB | ripencc | 2001-01-01 | M247 - M247 Europe SRL, RO"},
	}}
	report := New(resolver, readyLists(t, "185.220.101.1\n", "3.5.0.0/19\n", "45.83.0.0/22\n")).Check(context.Background(), "45.83.1.9")
	require.Equal(t, StateHit, stateOf(report, "vpn"))
	require.Equal(t, StateHit, stateOf(report, "datacenter"))
	require.Equal(t, 55, report.Score)
}

// A list that could not be asked is never evidence of a clean address.
func TestUnansweredChecksAreUnverifiedNotClean(t *testing.T) {
	resolver := &fakeResolver{fail: map[string]bool{"dnsbl.dronebl.org": true, "bl.spamcop.net": true, "all.s5h.net": true}}
	lists := NewLists(func(context.Context, string) (io.ReadCloser, error) { return nil, errors.New("offline") })
	lists.Refresh(context.Background())
	report := New(resolver, lists).Check(context.Background(), "81.0.113.4")
	require.Equal(t, StateUnverified, stateOf(report, "dnsbl:dronebl"))
	require.Equal(t, StateUnverified, stateOf(report, "tor"))
	require.Equal(t, StateUnverified, stateOf(report, "datacenter"))
	require.Equal(t, VerdictUnverified, report.Verdict)
	require.Equal(t, 7, report.Unverified)
}

func TestIPv6SkipsIPv4OnlyListsAndUsesNibbles(t *testing.T) {
	resolver := &fakeResolver{}
	report := New(resolver, readyLists(t, "185.220.101.1\n", "3.5.0.0/19\n", "45.83.0.0/22\n")).Check(context.Background(), "2a00:23c8::1")
	require.Equal(t, 6, report.Version)
	require.Equal(t, StateNA, stateOf(report, "dnsbl:spamcop"))
	require.Equal(t, StateClear, stateOf(report, "dnsbl:dronebl"))
	require.Equal(t, "1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.c.3.2.0.0.a.2", reverseName(netip.MustParseAddr("2a00:23c8::1")))
}

func TestPrivateAddressesAreNotChecked(t *testing.T) {
	resolver := &fakeResolver{}
	report := New(resolver, NewLists(nil)).Check(context.Background(), "192.168.1.20")
	require.False(t, report.Public)
	require.Equal(t, VerdictLocal, report.Verdict)
	require.Zero(t, resolver.asked.Load(), "nothing is asked about a private address")
}

// Nothing is kept: a second check asks the sources again.
func TestNothingIsKeptBetweenChecks(t *testing.T) {
	resolver := &fakeResolver{}
	checker := New(resolver, readyLists(t, "185.220.101.1\n", "3.5.0.0/19\n", "45.83.0.0/22\n"))
	checker.Check(context.Background(), "81.0.113.4")
	asked := resolver.asked.Load()
	require.Positive(t, asked)
	checker.Check(context.Background(), "81.0.113.4")
	require.Equal(t, 2*asked, resolver.asked.Load())
}

func TestListsKeepThePreviousCopyWhenARefreshFails(t *testing.T) {
	ok := true
	lists := NewLists(func(_ context.Context, url string) (io.ReadCloser, error) {
		if !ok {
			return nil, errors.New("offline")
		}
		return io.NopCloser(strings.NewReader(map[string]string{TorExitURL: "185.220.101.1\n", DatacenterURL: "3.5.0.0/19\n", VPNURL: "45.83.0.0/22\n"}[url])), nil
	})
	lists.Refresh(context.Background())
	ok = false
	lists.Refresh(context.Background())
	snapshot := lists.snapshot
	require.True(t, snapshot.TorReady)
	require.True(t, snapshot.Tor[netip.MustParseAddr("185.220.101.1")])
	hit, _ := snapshot.matchVPN(netip.MustParseAddr("45.83.1.9"))
	require.True(t, hit)
}

// A proxy resolver that answers every name with a fake address must not read as "listed" or as "clear".
func TestFakeResolverAnswersAreUnverified(t *testing.T) {
	resolver := &fakeResolver{host: map[string][]string{
		"4.113.0.81.dnsbl.dronebl.org": {"198.18.5.2"},
		"4.113.0.81.bl.spamcop.net":    {"127.255.255.254"},
	}}
	report := New(resolver, readyLists(t, "185.220.101.1\n", "3.5.0.0/19\n", "45.83.0.0/22\n")).Check(context.Background(), "81.0.113.4")
	require.Equal(t, StateUnverified, stateOf(report, "dnsbl:dronebl"))
	require.Equal(t, StateUnverified, stateOf(report, "dnsbl:spamcop"))
	require.Equal(t, StateClear, stateOf(report, "dnsbl:s5h"))
}
