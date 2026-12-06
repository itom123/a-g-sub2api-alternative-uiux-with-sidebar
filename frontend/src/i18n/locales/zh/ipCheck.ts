// 首页 IP 纯净度检测（owner, 6 December 2026: 模拟 cleanip.io 的逻辑，保留 glitch 与黑客 CLI 界面，非侵入并在界面内说明）。
export default {
  title: 'IP 纯净度检测',
  lead: '看看你现在连接本站所用的 IP，在公开名单和网络归属上是什么样子。',
  command: 'agctl ip-check --self',
  run: '运行检测',
  rerun: '重新检测',
  running: '检测中…',
  idle: '点击「运行检测」后才开始；在此之前不会查询任何名单。',
  querying: '正在查询名单与网络归属',
  score: '纯净度',
  scoreNote: '满分 100，由下列证据扣分得出。这是参考分，不代表任何平台是否接受这个 IP。',
  verdicts: { clean: '干净', caution: '需留意', risky: '高风险', unverified: '证据不足', local: '本地地址' },
  verdictNotes: {
    clean: '没有发现匿名出口或黑名单记录。',
    caution: '有一项或几项值得留意，见下方命中项。',
    risky: '命中多项匿名或滥用记录，很多服务会限制这类 IP。',
    unverified: '一半或更多的检查没能完成，不能据此判断干净与否。',
    local: '你是通过内网或本机地址访问的，没有可检测的公网 IP。'
  },
  groups: { anonymity: '匿名出口', lists: '黑名单', network: '网络归属', browser: '本机信号 · 只在你的浏览器里比较' },
  checks: {
    tor: 'Tor 出口节点',
    vpn: 'VPN / 代理网段',
    datacenter: '机房 / 云服务器网段',
    dronebl: 'DroneBL · 被控主机与开放代理',
    spamcop: 'SpamCop · 垃圾邮件来源',
    s5h: 's5h · 滥用来源',
    timezone: '浏览器时区 / IP 所在地',
    language: '浏览器语言'
  },
  states: { hit: '命中', clear: '未命中', unverified: '未能核验', na: '不适用', match: '一致', mismatch: '不一致', info: '信息' },
  partialScore: '上面的分数只算了已完成的检查。',
  facts: { ip: 'IP', network: '网络', prefix: '网段', country: '国家/地区', ptr: '反向解析', type: '类型' },
  types: { datacenter: '机房 / 云', mobile: '移动网络', isp: '宽带运营商', unknown: '未知' },
  none: '无',
  cached: '10 分钟内的结果，来自缓存',
  failed: '检测失败，请稍后再试。',
  rateLimited: '检测太频繁了，请一分钟后再试。',
  privacyTitle: '检测怎么做，不做什么',
  privacy: {
    self: '只检查你当前连接本站使用的 IP，无法查询别人的 IP。',
    dns: '网络归属通过 Team Cymru 的公开 DNS 服务查询；黑名单按标准 DNS 方式查询 DroneBL、SpamCop 和 s5h。这两步会把这个 IP 以 DNS 查询的形式发给这些服务的运营方。',
    lists: 'Tor 出口、机房和 VPN 网段名单由服务器定期从 Tor Project 和 X4BNet 下载，在本站比对，你的 IP 不会因此发给第三方。',
    storage: '结果只在服务器内存里保留 10 分钟，不写入数据库，也不与账号关联；限流计数按 IP 保留 1 分钟。和访问本站任何页面一样，服务器的常规访问日志会记录连接 IP。',
    browser: '时区和语言只在你的浏览器里比较，不会上传；不使用指纹、Cookie 或追踪脚本。',
    evidence: '没能核验的检查不算作「干净」。分数只是参考。'
  }
}
