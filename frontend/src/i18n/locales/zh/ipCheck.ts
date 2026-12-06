// 首页的网络纯净度自查（owner, 6 December 2026: 首页只保留这个检测，语气友善，不提敏感信息，讲清楚不收集任何数据、纯粹供访客自己了解）。
export default {
  siteNav: '站点',
  title: '网络纯净度自查',
  lead: '看看你此刻上网用的 IP，在公开名单上是什么样子。结果只显示在你自己的屏幕上，仅供你自己了解。',
  command: 'agctl ip-check --self',
  run: '开始检查',
  rerun: '再查一次',
  running: '检查中…',
  idle: '准备好了就点「开始检查」。在你点击之前，什么都不会发生。',
  querying: '正在查阅公开名单',
  score: '纯净度',
  scoreNote: '满分 100，分数越高，说明公开名单上的记号越少。这只是一个参考，不代表任何网站会怎样看待你的网络。',
  verdicts: { clean: '很干净', caution: '有些记号', risky: '记号较多', unverified: '暂时查不全', local: '本地网络' },
  verdictNotes: {
    clean: '公开名单上没有发现需要留意的记号。',
    caution: '有一两处记号，下面列出了是哪些。这很常见，比如用了云服务器、加速器或隐私中继。',
    risky: '这个 IP 在公开名单上的记号较多，一些网站可能会多请你做几次验证。',
    unverified: '这次有一部分名单没能查到，暂时给不出完整的结论，稍后可以再试一次。',
    local: '你正在通过本地或内部网络访问，没有可以检查的公网 IP。'
  },
  partialScore: '上面的分数只算了这次查到的部分。',
  groups: { anonymity: '中转与匿名网络', lists: '公开黑名单', network: '网络归属', browser: '本机信号 · 只在你的浏览器里比较' },
  checks: {
    tor: 'Tor 出口',
    vpn: 'VPN / 代理网段',
    relay: '隐私中继（如 iCloud 专用代理）',
    datacenter: '机房 / 云服务器网段',
    dronebl: 'DroneBL · 被控主机与开放代理',
    spamcop: 'SpamCop · 垃圾邮件来源',
    s5h: 's5h · 滥用来源',
    timezone: '浏览器时区 / IP 所在地',
    language: '浏览器语言'
  },
  states: { hit: '有记号', clear: '无记号', unverified: '没查到', na: '不适用', match: '一致', mismatch: '不一致', info: '仅供参考' },
  facts: { ip: 'IP', network: '网络', prefix: '网段', country: '国家/地区', ptr: '反向解析', type: '类型' },
  types: { datacenter: '机房 / 云', mobile: '移动网络', isp: '宽带运营商', relay: '隐私中继', unknown: '未知' },
  none: '无',
  failed: '这次没能查完，请稍后再试。',
  rateLimited: '查得有点频繁啦，请过一分钟再试。',
  privacyTitle: '关于你的隐私',
  privacy: {
    nothing: '我们不收集你的数据。这次检查的结果只显示在你的屏幕上，不写入任何记录，不与任何账号关联，关掉页面就没有了。',
    self: '只会检查你自己当前的网络，没有办法查别人。',
    dns: '查公开黑名单时，会像邮件服务器核对来信那样，向名单公开的查询服务问一句这个地址是否在册；Tor、机房和 VPN 名单则在本站直接比对。',
    browser: '时区和语言只在你的浏览器里比较，不会上传。没有 Cookie，没有追踪，也不需要登录。',
    fair: '为了不被滥用，同一网络一分钟内最多可以查十次。',
    knowledge: '这个检查纯粹供你自己参考，分数不代表任何网站的判断。'
  }
}
