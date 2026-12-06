// The home page's IP check (owner, 6 December 2026: cleanip.io's logic, kept in the glitch and hacker-CLI look,
// non-intrusive and explained on the page).
export default {
  title: 'IP check',
  lead: 'See how the IP you are connecting from looks on public lists and in network records.',
  command: 'agctl ip-check --self',
  run: 'Run check',
  rerun: 'Check again',
  running: 'Checking…',
  idle: 'Nothing is looked up until you press “Run check”.',
  querying: 'Querying lists and network records',
  score: 'Cleanliness',
  scoreNote: 'Out of 100, with points taken off for the evidence below. It is a reference, not a prediction of whether any service will accept this IP.',
  verdicts: { clean: 'Clean', caution: 'Worth a look', risky: 'High risk', unverified: 'Not enough evidence', local: 'Local address' },
  verdictNotes: {
    clean: 'No anonymous exit or blocklist record was found.',
    caution: 'One or more items are worth a look; see the hits below.',
    risky: 'Several anonymity or abuse records; many services restrict IPs like this.',
    unverified: 'Half or more of the checks could not be completed, so cleanliness cannot be judged.',
    local: 'You are connecting from a private or local address; there is no public IP to check.'
  },
  groups: { anonymity: 'Anonymous exits', lists: 'Blocklists', network: 'Network', browser: 'This browser · compared on your device only' },
  checks: {
    tor: 'Tor exit node',
    vpn: 'VPN / proxy range',
    datacenter: 'Datacenter / cloud range',
    dronebl: 'DroneBL · hijacked hosts and open proxies',
    spamcop: 'SpamCop · spam sources',
    s5h: 's5h · abuse sources',
    timezone: 'Browser time zone / IP location',
    language: 'Browser language'
  },
  states: { hit: 'hit', clear: 'clear', unverified: 'unverified', na: 'n/a', match: 'match', mismatch: 'mismatch', info: 'info' },
  partialScore: 'The figure above counts only the checks that finished.',
  facts: { ip: 'IP', network: 'Network', prefix: 'Prefix', country: 'Country', ptr: 'Reverse DNS', type: 'Type' },
  types: { datacenter: 'Datacenter / cloud', mobile: 'Mobile network', isp: 'Broadband ISP', unknown: 'Unknown' },
  none: 'none',
  cached: 'Result from the last 10 minutes, cached',
  failed: 'The check failed. Please try again later.',
  rateLimited: 'Too many checks. Please try again in a minute.',
  privacyTitle: 'What the check does and does not do',
  privacy: {
    self: 'It checks only the IP you are connecting to this site from; no other IP can be looked up.',
    dns: 'The network is looked up through Team Cymru’s public DNS service, and the blocklists DroneBL, SpamCop and s5h are queried the standard DNS way. These two steps send this IP, as a DNS query, to the operators of those services.',
    lists: 'The Tor exit, datacenter and VPN range lists are downloaded by the server from the Tor Project and X4BNet and matched here, so your IP is not sent to anyone for them.',
    storage: 'The result is kept in server memory for 10 minutes, never written to a database and never tied to an account; the rate-limit count is kept per IP for 1 minute. As with any page on this site, the server’s ordinary access logs record the connecting IP.',
    browser: 'Time zone and language are compared in your browser and never uploaded; no fingerprinting, cookies or tracking scripts.',
    evidence: 'A check that could not be completed never counts as clean. The score is only a reference.'
  }
}
