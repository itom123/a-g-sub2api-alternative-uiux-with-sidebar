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
		text, ok := map[string]string{
			TorExitURL: tor, DatacenterURL: dc, VPNURL: vpn,
			Datacenter6:    "2001:310::/32\n",
			VPN6:           "2001:550:1d05::/48\n",
			DropURL:        "; Spamhaus DROP List\n1.10.16.0/20 ; SBL256894\n",
			Drop6URL:       "; Spamhaus IPv6 DROP List\n2001:678:254::/48 ; SBL697648\n",
			CompromisedURL: "101.32.189.19\n",
			AttacksURL:     "101.32.189.19\n2001:678:254::9\n",
			FeedsURL:       "# IPsum\n101.32.189.19\t9\n101.32.216.220\t2\n",
		}[url]
		if !ok {
			return nil, errors.New("unexpected url")
		}
		return io.NopCloser(strings.NewReader(text)), nil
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
	resolver := &fakeResolver{fail: map[string]bool{"dnsbl.dronebl.org": true, "bl.spamcop.net": true, "all.s5h.net": true, "psbl.surriel.com": true}}
	lists := NewLists(func(context.Context, string) (io.ReadCloser, error) { return nil, errors.New("offline") })
	lists.Refresh(context.Background())
	report := New(resolver, lists).Check(context.Background(), "81.0.113.4")
	require.Equal(t, StateUnverified, stateOf(report, "dnsbl:dronebl"))
	require.Equal(t, StateUnverified, stateOf(report, "tor"))
	require.Equal(t, StateUnverified, stateOf(report, "datacenter"))
	require.Equal(t, VerdictUnverified, report.Verdict)
	require.Equal(t, 12, report.Unverified)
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
		return io.NopCloser(strings.NewReader(map[string]string{TorExitURL: "185.220.101.1\n", VPNURL: "45.83.0.0/22\n", VPN6: "2001:550:1d05::/48\n"}[url])), nil
	})
	lists.Refresh(context.Background())
	ok = false
	lists.Refresh(context.Background())
	snapshot := lists.snapshot
	require.True(t, snapshot.TorReady)
	require.False(t, snapshot.DatacenterReady, "an empty file is not a list")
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

// The threat lists: a criminal network is a sign of its own, reports of attacks add up to their own cap.
func TestThreatListsAreScored(t *testing.T) {
	lists := readyLists(t, "185.220.101.1\n", "3.5.0.0/19\n", "45.83.0.0/22\n")
	check := func(ip string) Report { return New(&fakeResolver{}, lists).Check(context.Background(), ip) }

	attacker := check("101.32.189.19")
	for _, id := range []string{"compromised", "attacks", "feeds"} {
		require.Equal(t, StateHit, stateOf(attacker, id), id)
	}
	require.Equal(t, 70, attacker.Score, "three reports of 15, capped at 30")

	require.Equal(t, StateClear, stateOf(check("101.32.216.220"), "feeds"), "two feeds may be wrong")

	criminal := check("1.10.17.1")
	require.Equal(t, StateHit, stateOf(criminal, "drop"))
	require.Equal(t, 40, criminal.Score)
	require.Equal(t, VerdictRisky, criminal.Verdict)
}

// A list of IPv4 addresses says nothing about an IPv6 address, so it must not call it clear.
func TestIPv6IsOnlyClearedByListsThatKnowIPv6(t *testing.T) {
	lists := readyLists(t, "185.220.101.1\n", "3.5.0.0/19\n", "45.83.0.0/22\n")
	report := New(&fakeResolver{}, lists).Check(context.Background(), "2001:678:254::9")
	for id, state := range map[string]string{
		"tor": StateNA, "compromised": StateNA, "feeds": StateNA, "vpn": StateClear, "datacenter": StateClear, "drop": StateHit, "attacks": StateHit,
	} {
		require.Equal(t, state, stateOf(report, id), id)
	}
	require.Equal(t, StateHit, stateOf(New(&fakeResolver{}, lists).Check(context.Background(), "2001:550:1d05::1"), "vpn"))
}

func TestDroneBLSaysWhy(t *testing.T) {
	resolver := &fakeResolver{host: map[string][]string{"4.113.0.81.dnsbl.dronebl.org": {"127.0.0.13"}}}
	report := New(resolver, readyLists(t, "185.220.101.1\n", "3.5.0.0/19\n", "45.83.0.0/22\n")).Check(context.Background(), "81.0.113.4")
	for _, check := range report.Checks {
		if check.ID == "dnsbl:dronebl" {
			require.Equal(t, "bruteforce", check.Reason)
		}
	}
	require.Equal(t, 85, report.Score)
}

// Only a name that leads back to the address is confirmed; none of it changes the score.
func TestReverseNameMustLeadBack(t *testing.T) {
	lists := readyLists(t, "185.220.101.1\n", "3.5.0.0/19\n", "45.83.0.0/22\n")
	run := func(host map[string][]string, fail map[string]bool) Report {
		resolver := &fakeResolver{ptr: map[string][]string{"81.0.113.4": {"home.example.net."}}, host: host, fail: fail}
		return New(resolver, lists).Check(context.Background(), "81.0.113.4")
	}
	require.Equal(t, StateClear, stateOf(run(map[string][]string{"home.example.net": {"81.0.113.4"}}, nil), "rdns"))
	require.Equal(t, StateInfo, stateOf(run(map[string][]string{"home.example.net": {"192.0.2.7"}}, nil), "rdns"))
	require.Equal(t, StateUnverified, stateOf(run(nil, map[string]bool{"home.example.net": true}), "rdns"))
	report := run(nil, nil)
	require.Equal(t, StateInfo, stateOf(report, "rdns"))
	require.Equal(t, 100, report.Score)
	require.Equal(t, "home.example.net", report.PTR)
}

// The first visitor after a restart waits for the lists instead of reading that nothing could be asked.
func TestTheFirstCheckWaitsForTheLists(t *testing.T) {
	source := readyLists(t, "185.220.101.1\n", "3.5.0.0/19\n", "45.83.0.0/22\n")
	report := New(&fakeResolver{}, NewLists(source.fetch)).Check(context.Background(), "185.220.101.1")
	require.Equal(t, StateHit, stateOf(report, "tor"))
	require.Equal(t, 1, report.Unverified, "only the relay line, which needs the network's number")
}

func TestTheNarrowestAnnouncedBlockCounts(t *testing.T) {
	resolver := &fakeResolver{txt: map[string][]string{"4.113.0.81.origin.asn.cymru.com": {
		"2856 | 81.0.0.0/12 | GB | ripencc | 2003-01-07", "64500 | 81.0.113.0/24 | NL | ripencc | 2020-01-07", "broken",
	}}}
	report := New(resolver, readyLists(t, "185.220.101.1\n", "3.5.0.0/19\n", "45.83.0.0/22\n")).Check(context.Background(), "81.0.113.4")
	require.Equal(t, "81.0.113.0/24", report.Prefix)
	require.Equal(t, 64500, report.ASN)
}
