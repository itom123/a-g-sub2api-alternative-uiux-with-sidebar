export default {
  siteNav: 'Site',
  title: 'IP check',
  lead: 'Check whether your public IP is listed as a VPN, a relay or a source of spam.',
  command: 'agctl ip-check --self',
  run: 'Start check',
  rerun: 'Check again',
  running: 'Checking…',
  idle: 'No lookup runs until you start.',
  querying: 'Reading the public lists',
  score: 'Cleanliness',
  scoreNote: 'Out of 100: the higher the score, the fewer marks on public lists. It is only a reference, not how any website will see your network.',
  verdicts: { clean: 'Clean', caution: 'A few marks', risky: 'Several marks', unverified: 'Not fully checked', local: 'Local network' },
  verdictNotes: {
    clean: 'Nothing worth noting on the public lists.',
    caution: 'One or two marks, listed below. This is common, for example with a cloud server, an accelerator or a privacy relay.',
    risky: 'This IP has several marks on public lists; some websites may ask you to verify a few more times.',
    unverified: 'Some lists could not be reached this time, so there is no full answer yet. Try again in a little while.',
    local: 'You are on a local or internal network; there is no public IP to check.'
  },
  partialScore: 'The figure above counts only what could be checked this time.',
  groups: { anonymity: 'Relays and anonymity networks', lists: 'Public blocklists', network: 'Network', browser: 'This browser · compared on your device only' },
  checks: {
    tor: 'Tor exit',
    vpn: 'VPN / proxy range',
    relay: 'Privacy relay (such as iCloud Private Relay)',
    datacenter: 'Datacenter / cloud range',
    dronebl: 'DroneBL · hijacked hosts and open proxies',
    spamcop: 'SpamCop · spam sources',
    s5h: 's5h · abuse sources',
    timezone: 'Browser time zone / IP location',
    language: 'Browser language'
  },
  states: { hit: 'marked', clear: 'clear', unverified: 'not reached', na: 'n/a', match: 'match', mismatch: 'differs', info: 'for reference' },
  facts: { ip: 'IP', network: 'Network', prefix: 'Prefix', country: 'Country', ptr: 'Reverse DNS', type: 'Type' },
  types: { datacenter: 'Datacenter / cloud', mobile: 'Mobile network', isp: 'Broadband provider', relay: 'Privacy relay', unknown: 'Unknown' },
  none: 'none',
  failed: 'The check could not finish. Please try again later.',
  rateLimited: 'That was a lot of checks. Please try again in a minute.',
  privacyTitle: 'About your privacy',
  privacy: {
    nothing: 'We do not collect your data. Results stay on this page and are never linked to your account.',
    self: 'It only checks your own current network; there is no way to check anyone else.',
    dns: 'For the public blocklists it asks each list’s public lookup service whether this address is listed, the way mail servers check incoming mail; the Tor, datacenter and VPN lists are compared here directly.',
    browser: 'Time zone and language are compared in your browser and never uploaded. No cookies, no tracking, no sign-in needed.',
    fair: 'To prevent abuse, one network can run the check up to ten times a minute.',
    knowledge: 'This check is purely for your own reference; the score is not any website’s judgement.'
  }
}
