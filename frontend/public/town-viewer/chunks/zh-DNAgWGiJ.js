import { K as e, R as t, U as n, a as r, b as ee, i, l as a, n as o, o as s, r as c, s as l, t as u, u as te, z as d } from "./wording-Dqho1CJ2.js";
// inkline/src/i18n/zh/grammar.ts
var ne = new Intl.ListFormat("zh", { type: "conjunction" }), re = new Intl.ListFormat("zh", { type: "disjunction" }), ie = new Intl.NumberFormat("zh"), f = (e, t = "") => ({
	word: e,
	measure: t
}), p = (e, t) => t.measure === "" ? `${e} ${t.word}` : `${e} ${t.measure}${t.word}`, ae = (e) => ne.format(e), oe = (e) => re.format(e), se = (e) => ie.format(e), m = (e) => `${e > 0 ? "+" : e < 0 ? "−" : ""}${Math.abs(e)}`, h = (e, t) => ({
	noun: f(e, "座"),
	blurb: t
}), g = (e, t, n) => ({
	noun: f(e, t),
	blurb: n
}), ce = {
	townhall: [
		h("市政厅", "城镇的中心：储存物资、征收税款，并派出配送员供应食物"),
		h("行会大厅", "配有钟楼的市政建筑：仓储容量翻倍，运输员增多，配送范围扩大，行政开支降低 10%"),
		h("城市政厅", "穹顶下的城市行政中心：仓储容量、运输员人数和配送范围达到最高，行政开支降低 20%")
	],
	warehouse: [h("仓库", "在生产地和使用地附近储存物资"), h("货运仓库", "设有装卸场与吊机：仓储容量超过原来的两倍，运输员增加两人")],
	granary: [h("粮仓", "储存食物，使鲜鱼和面包的腐坏速度降至五分之一")],
	lumberjack: [h("伐木场", "砍伐附近长成的树木，获得原木")],
	forester: [h("林务所", "在附近的空地上种树")],
	quarry: [h("采石场", "开采附近岩石中的石料"), h("石工作坊", "设有吊架与石工棚：可全速开采采空矿面，免受三分之一速度的限制，但粉尘会进一步降低周围宜居度")],
	mine: [h("矿场", "开采附近矿床中的矿石")],
	fishery: [h("渔场", "捕鱼；两格以内需要有独立的捕鱼水域")],
	smokehouse: [h("熏鱼坊", "将鲜鱼熏制，使其能储存一整个冬季")],
	sawmill: [h("锯木厂", "将原木锯成木板")],
	smithy: [h("铁匠铺", "将矿石锻造成工具")],
	farm: [h("农场", "在周围播种农田，收获小麦"), h("庄园", "配有谷仓与鸽舍：增加一名工人，更快地收获周围农田")],
	mill: [h("磨坊", "将小麦磨成面粉")],
	bakery: [h("面包坊", "将面粉烤成面包"), h("烘焙工坊", "增加一座烤炉和一名面包师：每批面包的制作时间由六秒缩短至四秒")],
	sheep: [h("牧羊场", "剪取羊毛")],
	weaver: [h("织布坊", "将羊毛织成布料")],
	carpenter: [h("木工坊", "用木板制作家具，供应富裕市民居住的市民宅邸")],
	market: [h("市场", "配送员向沿途住宅供应鲜鱼、熏鱼、面包、布料和家具"), h("市场大厅", "带顶大厅：配送员出发更频繁、走得更远，并改善周围街区的宜居度")],
	chapel: [h("教堂", "传教士为沿途住宅提供信仰服务"), h("大教堂", "带钟楼的教堂：传教士出发更频繁、走得更远，并显著改善周围街区的宜居度")],
	firewatch: [h("消防站", "巡查员降低沿途住宅与工坊的火灾风险，消防员赶赴火场灭火"), h("消防队", "配有钟楼与水泵：巡查更频繁、范围更远，消防员由两人增加至四人")],
	healer: [h("医馆", "医师巡视沿途住宅，治疗病人")],
	hospital: [h("医院", "医师巡视更频繁，服务范围更大")],
	watchhouse: [h("治安所", "警员沿街巡逻，维护沿途住宅的治安")],
	builder: [h("修缮工坊", "工匠使用木板和石料修缮沿途的住宅与建筑")]
}, _ = (e, t = 0) => {
	let n = ce[e];
	return n[Math.max(0, Math.min(t, n.length - 1))] ?? n[0];
}, v = {
	wood: f("原木"),
	planks: f("木板"),
	stone: f("石料"),
	ore: f("矿石"),
	tools: f("工具"),
	fish: f("鲜鱼"),
	smoked: f("熏鱼"),
	wheat: f("小麦"),
	flour: f("面粉"),
	bread: f("面包"),
	wool: f("羊毛"),
	cloth: f("布料"),
	furniture: f("家具")
}, y = {
	1: {
		people: "移民",
		home: f("移民小屋", "栋")
	},
	2: {
		people: "市民",
		home: f("市民住宅", "栋")
	},
	3: {
		people: "富裕市民",
		home: f("市民宅邸", "栋")
	}
}, b = [
	"聚落",
	"村庄",
	"城镇",
	"城市"
], x = (e) => b[Math.max(0, Math.min(e, b.length - 1))] ?? b[0], S = (e) => `“${x(e)}”`, C = {
	small: "小型",
	medium: "中型",
	large: "大型"
}, w = {
	rich: {
		name: "富饶",
		blurb: "茂密森林、充足石料与矿石、两片湖泊，以及充裕的启动资金"
	},
	fair: {
		name: "适中",
		blurb: "各类资源足够使用，前提是避免浪费"
	},
	harsh: {
		name: "贫瘠",
		blurb: "稀疏森林、少量石料、一处矿床和一片湖泊"
	}
}, T = (e, t) => `${C[e]}地图，资源${w[t].name}`, E = {
	mild: "暖冬",
	normal: "普通冬季",
	hard: "严冬"
}, D = {
	lawn: g("草坪", "格", "铺设公园的草地"),
	flowers: g("花坛", "格", "种满花卉，比草坪更美观"),
	path: g("碎石小径", "格", "穿过公园的小径"),
	square: g("石铺广场", "格", "石块铺成的广场，可摆放雕像或喷泉")
}, O = {
	lamp: g("路灯", "件", "小径旁的铁制路灯"),
	fountain: g("喷泉", "件", "盛着清水的石制喷泉"),
	statue: g("雕像", "件", "城镇奠基者的石像，公园的骄傲")
}, le = {
	food: "食物",
	bread: "面包",
	cloth: "布料",
	faith: "信仰",
	furniture: "家具"
}, ue = {
	townhall: "市政",
	warehouse: "仓库",
	granary: "粮仓",
	lumberjack: "木材",
	forester: "森林",
	quarry: "采石",
	mine: "矿山",
	fishery: "渔人",
	smokehouse: "熏鱼",
	sawmill: "锯木",
	smithy: "铁匠",
	farm: "农场",
	mill: "磨坊",
	bakery: "面包",
	sheep: "牧羊",
	weaver: "织布",
	market: "集市",
	chapel: "教堂",
	firewatch: "消防",
	healer: "医馆",
	hospital: "医院",
	watchhouse: "治安",
	builder: "修缮",
	carpenter: "木工"
}, de = [
	"巷",
	"街",
	"里",
	"路",
	"弄",
	"步道"
], k = (e) => e === null ? "城镇边缘" : `${ue[e.kind]}${e.kind === "townhall" ? "广场" : de[e.way % de.length]}`, A = {
	kind: {
		title: (e, t = 0) => _(e, t).noun.word,
		name: (e, t = 0) => _(e, t).noun.word,
		blurb: (e, t = 0) => _(e, t).blurb
	},
	good: { name: (e) => v[e].word },
	tier: {
		people: (e) => y[e].people,
		home: (e) => y[e].home.word
	},
	rank: (e) => x(e),
	size: (e) => C[e],
	land: {
		name: (e) => w[e].name,
		blurb: (e) => w[e].blurb
	},
	winter: (e) => E[e],
	ground: {
		title: (e) => D[e].noun.word,
		name: (e) => D[e].noun.word,
		blurb: (e) => D[e].blurb
	},
	prop: {
		title: (e) => O[e].noun.word,
		name: (e) => O[e].noun.word,
		blurb: (e) => O[e].blurb
	},
	need: (e) => le[e],
	place: k
}, j = (e, t) => l(e, t), M = (e) => s(e), N = i, P = te, F = r("轻点", "点击"), I = j("market", _("market", 1).noun.word), fe = {
	chapters: {
		founding: "建立城镇",
		standing: "维持运转",
		citizens: "吸引市民",
		governing: "治理城镇"
	},
	steps: {
		homes: {
			action: `选择${N("homes")}，沿市政厅周围的灰色道路拖动${r("，再轻点“建造”", "")}。`,
			why: "移民会入住与道路相连的住宅；有食物供应的住宅缴纳税款，为城镇带来收入。",
			goal: "一栋住宅建成"
		},
		road: {
			action: `选择${N("road")}，从市政厅周围的道路向水边拖动铺路。`,
			why: `建筑一侧的中点必须连接道路，人员才能到达。接下来要建${j("fishery")}，需要靠近水域。`,
			goal: "道路延伸至距水域两格以内"
		},
		fishery: {
			action: `${F}${j("fishery")}，将其放在这条道路旁，距水域不超过两格。`,
			why: `移民需要食物。城镇最初只有少量${M("fish")}，且库存中的${M("fish")}会逐渐腐坏。`,
			goal: `一座${j("fishery")}建成`
		},
		look: {
			action: `使用${N("select")}，再${F}${j("fishery")}打开详情面板。`,
			why: "建筑的工人来自十五格道路内的住宅；详情面板显示人手和运转障碍，顶部就业计数汇总所有岗位。",
			goal: "打开一座建筑的详情面板"
		},
		lumberjack: {
			action: `在树林旁、与道路相连的位置建造${j("lumberjack")}。`,
			why: `${M("planks")}即将耗尽，而住宅和建筑都需要木板。先采集${M("wood")}，才能加工${M("planks")}。`,
			goal: `一座${j("lumberjack")}建成`
		},
		sawmill: {
			action: `在${j("lumberjack")}附近、与道路相连的位置建造${j("sawmill")}。`,
			why: `物资通过生产链加工：${j("lumberjack")}获取${M("wood")}，${j("sawmill")}将其加工成${M("planks")}，运输员沿道路在建筑之间搬运。`,
			goal: `一座${j("sawmill")}建成`
		},
		term: {
			action: `打开${N("town")}面板，查看顶部的发展目标。`,
			why: `达成目标可让聚落依次晋升为村庄、城镇和城市，每次晋升都会获得王室奖励。需要考虑布局时，可用${N("pause")}让时间停下。`,
			goal: "打开城镇面板"
		},
		grow: {
			action: "继续铺路、建造住宅，直到十栋住宅建成。",
			why: `人口增加会带来更多税收，并在${N("build")}菜单中解锁新建筑。引导只会在城镇需要时建议建造。`,
			goal: "十栋住宅建成"
		},
		quarry: {
			action: `在浅色岩石旁、与道路相连的位置建造${j("quarry")}。`,
			why: `${M("stone")}即将耗尽，市民所需的工坊都要用到石料。深色岩石是${M("ore")}，稍后才会用到。`,
			goal: `一座${j("quarry")}建成`
		},
		cloth: {
			action: `建造${j("sheep")}和${j("weaver")}，让两者相邻并连接道路。`,
			why: `住宅需要${M("bread")}、${M("cloth")}和信仰才能升级为市民住宅。${j("sheep")}获取${M("wool")}，${j("weaver")}将其织成${M("cloth")}。`,
			goal: `一座${j("sheep")}和一座${j("weaver")}建成`
		},
		chapel: {
			action: `在住宅区中、与道路相连的位置建造${j("chapel")}。`,
			why: `第二项需求是信仰。${j("chapel")}的传教士为沿途住宅提供信仰服务，${j("chapel")}也会提高街区宜居度。`,
			goal: `一座${j("chapel")}建成`
		},
		wheat: {
			action: `建造${j("farm")}和${j("mill")}。`,
			why: `第三项需求是${M("bread")}，它的生产链最长：${j("farm")}种植${M("wheat")}，${j("mill")}将小麦磨成${M("flour")}。`,
			goal: `一座${j("farm")}和一座${j("mill")}建成`
		},
		bakery: {
			action: `在${j("mill")}附近建造${j("bakery")}。`,
			why: `面包坊把${j("mill")}的${M("flour")}烤成${M("bread")}。${y[1].home.word}获得${M("bread")}供应后，税收也会增加 50%。`,
			goal: `一座${j("bakery")}建成`
		},
		citizens: {
			action: `使用${N("select")}，再${F}住宅，查看升级为市民住宅还缺少什么。`,
			why: `住宅获得${M("bread")}、${M("cloth")}和信仰，街区宜居度达到 5，并从库存支付${M("planks")}与${M("stone")}后，即可升级。详情面板会列出尚未满足的条件。`,
			goal: "首栋住宅入住市民"
		},
		goals: {
			action: `打开${N("town")}面板，查看距离发展目标还有多远。`,
			why: "首批市民已入住；城镇等级越高，要求的市民占比也越高。",
			goal: "打开城镇面板"
		},
		ranks: {
			action: `达成${N("town")}面板中的全部目标，提升城镇等级。`,
			why: `同时满足全部目标并维持两分钟，即可晋升，最高成为城市。达到城镇等级后，${j("market")}和${j("chapel")}可原地升级。需要处理问题时，引导会及时提醒。`,
			goal: "晋升为城市"
		},
		crown: {
			action: "用顶部王室要求中的“交付”按钮，送出所需物资。",
			why: "交付可获得金币；逾期会被罚款，连续三次未交付将导致任期失败。",
			goal: "交付所需物资"
		},
		winter: {
			action: `在冬季到来前建造${j("granary")}或${j("smokehouse")}。`,
			why: `冬季捕鱼减少，居民食物消耗加快，${M("fish")}还会在库存中腐坏。${j("granary")}可将保鲜时间延长至五倍，${M("smoked")}则能储存整个冬季。`,
			goal: `一座${j("granary")}或${j("smokehouse")}建成`
		},
		tools: {
			action: `在${N("town")}面板的“物资与贸易”中，将${M("tools")}设为买入。`,
			why: `工坊会消耗${M("tools")}，只有${j("smithy")}能生产新工具；市民达到 10 人时解锁铁匠铺。`,
			goal: `设为买入${M("tools")}，或建成${j("smithy")}`
		},
		forester: {
			action: `在${j("lumberjack")}旁建造${j("forester")}。`,
			why: `${j("lumberjack")}附近的树木即将砍完，${j("forester")}可以补种。`,
			goal: `一座${j("forester")}建成`
		},
		firewatch: {
			action: `在住宅区中、与道路相连的位置建造${j("firewatch")}。`,
			why: `木制小屋容易着火，火势还会蔓延至邻居。消防巡查员降低火灾风险，消防员负责灭火。${P("fire")}可显示火灾风险。`,
			goal: `一座${j("firewatch")}建成`
		},
		builder: {
			action: `在破旧建筑附近建造${j("builder")}。`,
			why: `破旧建筑效率减半，还有坍塌风险。修缮工坊的工匠使用${M("planks")}和${M("stone")}维修沿途建筑。${P("condition")}可显示建筑状况。`,
			goal: `一座${j("builder")}建成`
		},
		market: {
			action: `在距离市政厅较远的住宅区建造${j("market")}。`,
			why: `部分住宅超出了市政厅配送员的二十格道路范围，无法获得食物。${j("market")}可向更远的街区配送。`,
			goal: `一座${j("market")}建成`
		},
		markethall: {
			action: `${F}上方带金色箭头的${j("market")}，在详情面板中开始升级${I}。`,
			why: `部分住宅位于所有配送员的服务范围之外。${I}配送更频繁、范围更远，无需另建一座${j("market")}。`,
			goal: `一座${I}建成`
		},
		street: {
			action: `将这栋住宅所在街区的宜居度提高至 5：在附近增建${j("chapel")}、${j("market")}或公园，并让工坊远离住宅。`,
			why: `这栋住宅已有${M("bread")}、${M("cloth")}和信仰，但市民还要求街区宜居。${P("appeal")}可显示宜居度。`,
			goal: "优质街区的一栋住宅入住市民"
		},
		carpenter: {
			action: `建造${j("carpenter")}，用${M("planks")}制作${M("furniture")}。`,
			why: `富裕市民居住的市民宅邸需要${M("furniture")}：首次升级要消耗两件，此后还需${j("market")}定期配送，才能维持等级。市民宅邸容纳人数最多，税收也最高。`,
			goal: `一座${j("carpenter")}建成`
		},
		healer: {
			action: `在住宅区中、与道路相连的位置建造${j("healer")}。`,
			why: `疾病正在蔓延，患病住宅的容量减半。${j("healer")}的医师会巡视住宅、治疗病人。${P("health")}可显示疾病风险。`,
			goal: `一座${j("healer")}建成`
		},
		watchhouse: {
			action: `在住宅区中、与道路相连的位置建造${j("watchhouse")}。`,
			why: `宜居度低、住宅半空和支持度低都会增加盗窃风险。治安所警员沿街巡逻，维护秩序。${P("order")}可显示治安风险。`,
			goal: `一座${j("watchhouse")}建成`
		},
		trade: {
			action: `在${N("town")}面板的“物资与贸易”中，出售积压物资，或买入短缺物资。`,
			why: "新城镇默认不交易物资。出售多余物资，可以换取金币。",
			goal: "设为出售或买入一种物资"
		},
		taxes: {
			action: `在${N("town")}面板中适当提高税率。`,
			why: "居民较满意，但城镇正在亏损，可考虑适当加税。税率超过 125% 会积累持久的怨恨。",
			goal: "调整一次税率"
		},
		smithy: {
			action: `在带锈色纹路的深色岩石旁建造${j("mine")}，并建造${j("smithy")}。`,
			why: `${M("tools")}即将耗尽，工坊还会持续消耗。${j("mine")}开采${M("ore")}，${j("smithy")}将矿石锻造成${M("tools")}。`,
			goal: `一座${j("mine")}和一座${j("smithy")}建成`
		}
	},
	waiting: {
		homesNoPlanks: () => `住宅正在等待${M("planks")}，但仓储中已无木板。`,
		homesRising: () => `施工人员正从仓储向新住宅运送${M("planks")}，建成后移民便会入住。${N("speed")}可加快时间。`,
		siteNoPlanks: () => `库存中的${M("planks")}已耗尽，工地正在等待：在${N("town")}面板出售多余物资，或购买${M("planks")}。`,
		siteRising: () => `目前仍是工地：运输员先从仓储运来${M("planks")}和${M("stone")}，随后开始搭建。${N("speed")}可加快时间。`,
		homesLaid: () => "十栋住宅已放置，正在施工。"
	},
	locked: {
		residents: (e) => `${j(e.kind)}需要 ${e.needs} 位居民才能解锁（当前 ${e.now} 位）：增建${N("homes")}并保证食物供应。`,
		citizens: (e) => `${j(e.kind)}需要 ${e.needs} 位市民才能解锁（当前 ${e.now} 位）。`,
		coins: (e) => `先积攒金币：${j(e.kind)}需要 ${e.cost} 金币（当前 ${e.now}）。住宅每分钟缴纳税款。`
	},
	upcoming: {
		lumberjack: (e) => `接下来：${M("planks")}库存低于 ${e.below} 时建造${j("lumberjack")}和${j("sawmill")}（当前 ${e.now}）。`,
		sawmill: (e) => `接下来：${M("planks")}库存低于 ${e.below} 时建造${j("sawmill")}（当前 ${e.now}）。`,
		quarry: (e) => `接下来：${M("stone")}库存低于 ${e.below} 时建造${j("quarry")}（当前 ${e.now}）。`
	}
}, L = (e) => `${e > 0 ? "+" : ""}${e}`, R = (e, t = 0) => _(e, t).noun.word, z = (e, t) => p(t, v[e]), B = (e, t) => ({
	lead: e,
	text: t
}), V = (e, t, n, r) => ({
	title: e,
	text: t,
	saveThen: n,
	without: r
}), H = "建造", pe = {
	chips: {
		goTo: (e) => `定位${R(e)}`,
		place: (e) => `建造${R(e)}`,
		build: (e) => `建造${R(e)}：${_(e).blurb}`
	},
	ago: {
		now: "刚刚",
		minutes: (e) => `${e} 分钟前`,
		hours: (e) => `${e} 小时前`,
		yesterday: "昨天",
		days: (e) => `${e} 天前`
	},
	common: {
		close: "关闭",
		closeEsc: "关闭（Esc）",
		cancel: "取消",
		whatThisMeans: "查看说明",
		showWhere: "定位",
		dismiss: "收起",
		coins: "金币"
	},
	map: {
		place: (e) => {
			let t = R(e);
			return r(`轻点预览${t}的位置，再次轻点确认建造`, `点击放置${t} · Esc 取消`);
		},
		layGround: (e) => {
			let t = D[e].noun.word;
			return r(`拖出矩形铺设${t}，然后轻点“${H}”`, `拖出矩形铺设${t} · Esc 取消`);
		},
		furnish: (e) => {
			let t = O[e].noun.word;
			return r(`轻点公园格子预览${t}，再次轻点确认摆放`, `点击公园格子摆放${t} · Esc 取消`);
		},
		tapAgain: {
			remove: "再次轻点确认拆除",
			build: "再次轻点确认在此建造"
		},
		overlays: "地图图层",
		stroke: {
			build: H,
			cancel: "取消"
		}
	},
	toolbar: {
		town: {
			label: "城镇",
			title: "城镇目标、统计、税率和贸易（T）"
		},
		more: "更多操作：分享、引导、保存、读取、新城镇",
		pause: "暂停或继续游戏（空格键）",
		runAt: (e, t) => `以 ${e} 运行（${t}）`,
		cycle: "切换速度：1×、2×、4×",
		run: "继续游戏",
		pauseNow: "暂停游戏",
		runAtLast: (e) => `以 ${e} 倍速运行`
	},
	mapViews: {
		title: "地图图层",
		help: "按这些指标给地图着色，查看城镇各处的情况；再次按快捷键或点击即可隐藏。",
		show: (e, t) => `在地图上显示${e}（${t}）；再次点击隐藏`
	},
	system: {
		share: {
			label: "分享",
			tip: "分享城镇图片，或生成链接，让他人查看城镇并继续游玩"
		},
		guide: {
			label: "引导",
			tip: "开关新手引导：提示下一步做什么，以及原因",
			turnOn: "重新开启引导，在动态栏顶部查看下一步及其原因",
			turnOff: "关闭引导"
		},
		language: {
			label: "语言",
			tip: "选择城镇显示的语言"
		},
		save: {
			label: "保存",
			tip: "将城镇保存到此浏览器（每两分钟自动保存）"
		},
		load: {
			label: "读取",
			tip: "读取最新的手动或自动存档"
		},
		newTown: {
			label: "新城镇",
			tip: "在新地图上建立城镇"
		},
		recentre: {
			label: "重置镜头",
			tip: "恢复初始角度和中心"
		},
		leave: {
			load: V("读取最新存档？", "当前城镇将被最新的手动或自动存档替换。", "保存后读取", "不保存，直接读取"),
			newTown: V("建立新城镇？", "除非先保存，否则当前城镇将永久丢失。", "保存后选择新地图", "不保存，直接选择新地图"),
			stay: "继续游戏"
		}
	},
	camera: {
		label: "地图镜头",
		pan: {
			label: "平移",
			title: "拖动平移；道路、铺石、住宅和公园地面工具通过拖动建造"
		},
		rotate: {
			label: "旋转",
			title: "拖动旋转地图；右键拖动也可旋转，Q 和 E 每次旋转八分之一圈"
		},
		zoomOut: "缩小",
		zoom: "镜头缩放",
		zoomIn: "放大",
		reset: {
			label: "重置镜头",
			title: "恢复初始角度和中心（Home）"
		}
	},
	language: {
		current: (e) => `${e}（当前使用）`,
		notKept: "此浏览器无法保存所选语言，界面语言保持不变"
	},
	credit: {
		typeonce: "Typeonce Games：Inkline Town 作者的更多游戏",
		ritmo: "GitHub 上的 ritmo：制作 Inkline Town 所用的 ECS 运行时",
		madeWith: "基于",
		madeBy: "由 Typeonce 制作",
		newTab: (e) => `${e}（在新标签页中打开）`
	},
	hud: {
		goods: {
			wood: "伐木场砍伐树木；锯木厂将原木加工成木板",
			planks: "住宅和建筑的建材：锯木厂将原木加工成木板",
			stone: "用于建筑和铺路：采石场从有限的岩石中开采",
			ore: "仅用于制造工具：达到 10 位市民后，矿场从锈红色矿床开采矿石，铁匠铺将其锻造成工具",
			tools: "用于建筑；工坊每工作 50 或 60 次消耗一件，可由铁匠铺生产或购买",
			fish: "移民的食物：渔场在水边捕鱼；约三分钟后腐坏",
			smoked: "能储存一整个冬季的鱼：由熏鱼坊制作",
			wheat: "农场种植小麦；磨坊将其磨成面粉（冬季停止种植）",
			flour: "由磨坊生产；面包坊将其烤成面包",
			bread: "市民所需的食物；供应面包的移民小屋税收增加 50%；约五分钟后腐坏",
			wool: "牧羊场剪取羊毛；织布坊将其织成布料",
			cloth: "市民的需求：只配送到宜居度至少为 5 的街区",
			furniture: "富裕市民的需求：木工坊用木板制作家具，只配送到宜居度适合市民宅邸的街区"
		},
		good: (e, t) => `${e}：${t}`,
		goodFlow: (e) => `上分钟：生产 ${e.made}，消耗 ${e.used}${e.traded === 0 ? "" : `，${e.traded > 0 ? "买入" : "卖出"} ${Math.abs(e.traded)}`}。仓储 ${e.stock}，城镇其他处 ${e.elsewhere}（工坊、市场和运输途中）。`,
		stock: "仓储物资及其变化趋势 · 点击查看生产与消耗",
		goodsChip: "查看库存、生产与消耗",
		folk: "打开城镇统计、目标和政策面板（T）",
		treasury: {
			plain: "财政金币及当前每分钟收支 · 点击查看上分钟收支",
			counted: (e) => `财政金币 · 点击查看上分钟收支\n上分钟：${m(e.change)}（收入 ${e.made}，支出 ${e.used}${e.traded === 0 ? "" : `，贸易 ${m(e.traded)}`}）\n按当前税率：${m(e.net)}/分钟（税收、贸易、维护、行政）`
		},
		clock: {
			paused: "已暂停",
			year: (e, t) => `第 ${e} 年 · ${t}`,
			winter: (e, t) => `${E[e]} · 距离春季 ${t}`,
			winterIn: (e, t) => `距离冬季 ${e}（${E[t]}）`,
			noMoreWinters: "本任期不再有冬季",
			title: (e) => `${e.winter ? "冬季：农田停产，捕鱼减少，食物消耗加快" : "任期剩余时间"}\n年历：下个冬季为${e.coming === null ? "任期之外" : E[e.coming]}，再下个为${e.after === null ? "任期之外" : E[e.after]}。\n暖冬：捕鱼量 ${e.fishing.mild}%。普通冬季：${e.fishing.normal}%。严冬：时长增加 50%，捕鱼量 ${e.fishing.hard}%，住宅取暖增加火灾风险。`
		},
		approval: "支持度",
		settlers: "移民",
		citizens: "市民",
		burghers: (e) => `${e} 富裕市民`,
		jobs: {
			short: (e) => `${e} 处缺人 · 点击定位`,
			filled: "已就业",
			filledTitle: "已就业人数 / 所需人数：所有工作场所人手充足。居民最多步行 15 格道路上班。",
			shortTitle: (e, t) => `已就业人数 / 所需人数。${e} 处工作场所缺人：${t.map((e) => `${e.title} ${e.assigned}/${e.needed}${e.nobodyNear ? "（15 格道路内无住宅）" : ""}`).join("、")}。点击逐一定位。`
		},
		flow: {
			counting: "正在统计城镇物资，首批数据将在半分钟后显示……",
			made: {
				label: "生产",
				title: "上分钟由工坊和采集建筑生产"
			},
			used: {
				label: "消耗",
				title: "上分钟用于食用、加工、建造，以及腐坏和交付的物资"
			},
			traded: {
				label: "交易",
				title: "上分钟买入（+）或卖出（−）"
			},
			storage: {
				label: "仓储",
				title: "存放在市政厅、仓库和粮仓中"
			},
			about: {
				label: "城镇其他处",
				title: "位于工坊、市场，或由服务人员和运输员携带"
			}
		},
		crown: {
			asks: (e, t) => `王室要求 ${e} ${t}`,
			inStore: (e) => `库存 ${e}`,
			terms: (e, t, n) => `${e} · 剩余 ${t} · ${n}`,
			reward: (e) => `+${e} 金币`,
			send: "交付",
			sendTitle: (e, t, n) => `交付 ${z(e, t)}，获得 ${n} 金币`,
			notEnough: (e) => `库存${v[e].word}不足`
		},
		warnings: {
			bankruptIn: (e) => B("负债", `若财政未改善，将在 ${e} 后破产`),
			debt: B("负债", "工资无法支付"),
			revoltIn: (e) => B("骚乱", `居民将在 ${e} 后驱逐市长`),
			restless: B("不满", "支持度偏低，有骚乱风险"),
			emptying: B("人口流失", "居民正在离开城镇"),
			patience: (e) => B("王室耐心", `已连续 ${e} 次未交付；再有一次市长就会被撤换`),
			rises: (e, t) => B("所有目标已达成", `再保持 ${t} 即可晋升为${S(e)}`)
		}
	},
	ticker: {
		bulb: "新手引导与当前需要关注的问题",
		tucked: "引导已收起，可轻点右上角灯泡重新查看",
		guideOff: "引导已关闭 · 可从右下方重新开启",
		ago: {
			now: "刚刚",
			seconds: (e) => `${e} 秒前`,
			minutes: (e) => `${e} 分钟前`
		},
		guide: (e) => `引导 · ${e}`,
		step: (e, t) => `第 ${e}/${t} 步`,
		firstSteps: "新城镇的入门步骤",
		hide: "隐藏引导",
		hideTitle: "关闭引导（可通过右下角的引导按钮重新开启）",
		doneWhen: (e) => `完成条件：${e}`,
		skip: "跳过此步骤",
		tuck: "收起引导，之后可轻点右上角灯泡查看",
		now: "当前",
		lately: "最近"
	},
	town: {
		title: "城镇",
		sub: (e) => `${T(e.size, e.land)} · ${x(e.rank)} · 第 ${e.term} 届任期，${e.minutes} 分钟`,
		seed: (e) => `地图种子 ${e}`,
		goals: {
			title: "晋升目标",
			help: "城镇由聚落逐步发展为村庄、城镇和城市。同时满足下一级的全部目标并保持两分钟，即可晋级并获得王室奖励。晋级不会结束游戏，已获得的等级也不会降低。",
			top: (e) => `当前等级：${x(e)}，已达最高等级。继续执政，让城镇长久繁荣。`,
			holding: (e, t) => `目标全部达成：再维持 ${t}，即可从${S(e)}晋升为${S(e + 1)}。`,
			toward: (e) => `当前等级：${x(e)}。完成以下目标可晋升为${S(e + 1)}。`
		},
		approval: {
			title: "支持度",
			help: "支持度高时，住宅容纳更多居民；低时则减少。支持度持续两分钟处于 −50 或以下，居民会赶走市长。",
			heading: "当前 → 目标"
		},
		treasury: {
			title: "财政",
			help: "以下为每分钟收支。有食物的住宅才缴税，税额随需求满足程度变化。行政开支按住宅计算，且增长快于城镇规模：在大型城镇中，多建一座移民小屋的开支约等于它缴纳的税款，而市民住宅或市民宅邸以同样的开支可容纳两到三倍的人口。连续负债三分钟将导致破产。",
			taxes: "税收",
			supplied: "需求全部满足时",
			trade: "贸易",
			upkeep: "维护费",
			admin: "行政开支",
			net: "每分钟",
			netCoins: (e) => `${m(e)} 金币`,
			leftOnTable: (e) => `每分钟少收 ${e} 金币：挨饿的住宅不纳税，供应面包的小屋多缴 50%，优质街区最多多缴 25%`
		},
		taxes: {
			title: "税率",
			help: `降税提高支持度，加税降低支持度，影响按各阶层人口加权。税率超过 100% 还会使部分居民迁出，移民比市民更敏感，因此加税未必增收。下方列出各档税率稳定后的预计税收。超过 ${ee.grudge.above}% 会积累怨恨，即使降税也只会缓慢消退，任期末突击降税无法抹去长期重税的影响。`,
			slider: "拖动调整税率；双击恢复标准税率 100%",
			effect: (e, t) => `${e === 0 ? "标准税率" : `支持度 ${m(e)}`}${t ? " · 维持高税率会积累怨恨，降税后也只会缓慢消退" : ""}`,
			outlook: (e, t) => `稳定后税收/分钟：${e.map((e) => `${e.rate}% ${e.taxes}`).join(" · ")} · ${t}% 时最高`,
			outlookTitle: "各档税率稳定后的每分钟住宅税收估算：超过 100% 会使部分居民迁出，税率也会影响支持度"
		},
		people: {
			title: "人口",
			settlers: "移民",
			citizens: "市民",
			burghers: "其中富裕市民",
			homes: "住宅",
			jobs: "已就业",
			jobsOf: (e, t) => `${e}/${t}`,
			staffed: "所有工作场所人手充足",
			short: (e, t, n) => `${e} 处缺少工人：${t.map((e) => `${e.title} ${e.assigned}/${e.needed}${e.nobodyNear ? "（范围内无人）" : ""}`).join("、")}${n ? "、…" : ""} · 点击就业人数逐一定位`
		},
		needs: {
			title: "需求满足情况",
			help: "挨饿的住宅不缴税。移民需要市场供应鲜鱼、熏鱼或面包；小屋获得面包后，税收增加 50%。每次送餐按每四位居民一份计算，向上取整；满员市民住宅的消耗为小屋的两倍，市民宅邸为三倍。市民需要面包、布料与信仰，富裕市民还需要木工坊生产的家具。布料只配送到宜居度至少为 5 的街区，家具则至少需要 12。鲜鱼约三分钟腐坏，面包约五分钟；粮仓可将保鲜时间延长至五倍。",
			larder: "食物库存",
			eaten: "上分钟食用 · 腐坏",
			trouble: "患病住户 · 着火建筑"
		},
		crown: {
			title: "王室",
			help: "交付王室要求的物资可获得金币。逾期会受罚，并暂时降低支持度；连续多次未交付，王室将撤换市长。",
			tally: "已交付 · 未交付",
			wants: (e, t, n) => `需要 ${e} · 剩余 ${t} · ${n}`,
			what: (e, t) => z(e, t),
			reward: (e) => `+${e} 金币`,
			next: (e, t) => `下次要求还有 ${e} · 连续 ${t} 次未交付将结束任期`
		},
		trade: {
			title: "物资与贸易",
			help: "商人每隔几秒交易一次。将滑块向左拖动，出售超过保留量的物资；向右拖动，以标价的 1.5 倍购入至保留量。拖得越远，每次交易量越大；居中时停止交易。出售使价格下降，购买使价格上涨，上涨速度为下降的三倍；高价回落也很慢。进口适合临时补缺，长期依赖进口食物会让开销不断增加。",
			keep: "库存保留量",
			keepTitle: "每种物资的保留量：只出售超过此数量的库存，只购买至此数量",
			keepNote: "每种物资均适用：超过保留量才出售，不足时最多购入至保留量",
			deal: (e) => `向左拖动出售${v[e].word}，向右拖动购买；离中点越远，每次交易量越大。双击停止交易。`,
			none: "不交易",
			sell: (e) => `出售 ≤${e}/分钟`,
			buy: (e) => `购买 ≤${e}/分钟`,
			price: (e, t) => `${e} 金币${t === null ? "" : `（${t}%）`}`,
			asks: "商人出售每件物资的价格",
			pays: "商人收购每件物资的价格"
		},
		chronicle: "大事记"
	},
	build: {
		title: "建造",
		sub: r("选择建筑，再轻点地图预览位置", "选择建筑，再点击地图放置 · Esc 取消"),
		categories: {
			storage: "仓储",
			gathering: "采集",
			crafts: "制造",
			food: "食品",
			services: "公共服务"
		},
		cost: "费用",
		does: "效果",
		needsResidents: (e) => `需要 ${e} 位居民`,
		needsCitizens: (e) => `需要 ${e} 位市民`,
		recipe: (e) => `${e.input ? `将 ${z(e.input, e.inputs)}加工成 ${z(e.output, e.batch)}` : `生产 ${z(e.output, e.batch)}`}，每 ${e.seconds} 秒一次`,
		serves: (e) => `服务人员为距入口 ${e} 格道路内的住宅提供服务`,
		holds: (e, t) => `每种物资最多储存 ${e} 件${t === null ? "" : `，鲜鱼和面包的腐坏速度降至原来的 1/${t}`}`,
		crew: (e, t) => `需要 ${e} 位${y[t].people}，来自 15 格道路内的住宅`,
		appeal: (e, t) => `周围宜居度 ${L(e)}，影响 ${t} 格${e < 0 ? "：住宅应远离" : "：适合住宅"}`,
		upkeep: "维护费：每分钟的金币支出（暂停时为四分之一）",
		option: (e, t) => `${A.kind.title(e)}：${_(e).blurb}${t.workers > 0 ? ` · ${t.workers} 位${t.citizens ? "市民" : "移民"}工人，来自 15 格道路以内` : ""}${t.range === null ? "" : ` · 服务范围 ${t.range} 格道路`}${t.appeal ? ` · 宜居度 ${L(t.appeal.value)}，影响 ${t.appeal.reach} 格` : ""} · ${t.upkeep} 金币/分钟`,
		parks: {
			title: "公园",
			help: `先铺地面，再摆放设施。相连地面组成一座公园，设施越丰富，周围宜居度越高（市民住宅需要 ${n.tiers[2].appeal}，市民宅邸需要 ${n.tiers[3].appeal}）。每 ${e.cellsPerProp} 格地面可计入一件设施；多座公园的影响重叠时，最优公园全额计入。`,
			ground: "地面 · 拖出矩形铺设",
			furnishings: "设施 · 点击公园格子摆放",
			beauty: "为公园增加的美观值",
			upkeep: "维护费，金币/分钟",
			piece: (e, t, n) => `${e}：${t} · 美观值 +${n.beauty}${n.ground ? "/格" : ""} · ${n.upkeep} 金币/分钟`
		}
	},
	selection: {
		park: "公园",
		ruin: "废墟",
		home: {
			1: "移民居住于此，负责基础劳动",
			2: "市民居住于此，负责技术工作，人均基础税额为移民的两倍",
			3: "富裕市民居住于此，基础税额最高"
		},
		aboutRuin: "拆除废墟以清理地块",
		aboutPark: "所有相连地块组成这座公园；扩建地面或摆放设施，提高附近街区的宜居度",
		status: "运行状态",
		statuses: {
			building: "施工中",
			idle: "空闲",
			working: "工作中",
			starved: "缺少原料",
			blocked: "库存已满",
			unstaffed: "缺少工人",
			unconnected: "未连接道路",
			paused: "已暂停"
		},
		causes: {
			burnt: "烧毁",
			collapsed: "坍塌",
			derelict: "荒废"
		},
		parkWorth: (e, t) => `${L(e)}，影响 ${t} 格`,
		whatMakesIt: "构成与效果",
		whatIsLeft: "残留情况",
		pause: "暂停工作",
		resume: "恢复工作",
		pauseTitle: "暂停的建筑不雇佣工人，维护费降至四分之一",
		closeHome: "关闭住宅",
		reopenHome: "重新开放住宅",
		closeTitle: "关闭的住宅保持空置，不缴税，也不产生行政开支。重新开放后，居民会逐渐入住。",
		remove: "拆除"
	},
	upgrade: {
		title: (e, t) => `升级为${R(e, t)}`,
		begin: (e, t) => `开始建造${R(e, t)}`,
		needed: (e) => `当前需要：${e}`,
		notNeeded: "暂不急需，出现需求时会显示金色箭头",
		pay: "需要支付",
		get: "升级效果",
		now: "开工时支付",
		price: (e) => c(e),
		short: (e) => `还缺 ${c(e)}`,
		later: "随后送达的建材",
		lacks: (e) => `库存还缺 ${e.map((e) => o(e.good, e.count)).join("、")}，施工按材料送达推进，材料不足时将在对应进度等待`,
		fromStore: "运输员从仓储送来材料，施工随材料送达推进",
		upkeepAfter: "升级后维护费",
		goesOn: "施工期间建筑继续工作，脚手架搭建在原有地块内"
	},
	charter: {
		by: "作者",
		sub: "选择地图，在任期结束前达成城镇发展目标。",
		land: {
			title: "地图大小",
			note: (e, t) => `城镇等级目标 ${e}${t}`,
			residents: (e) => `${e} 位居民`,
			income: (e) => `+${e}/分钟`,
			tip: (e, t) => `城镇等级需要 ${e} 位居民和每分钟 ${t} 金币的净收入；村庄要求较低，城市要求更高`
		},
		term: {
			title: "任期",
			label: (e) => `${e} 分钟`,
			years: (e, t) => `${e} 年，每年 ${t} 分钟`,
			winters: (e) => `${e} 个冬季`,
			tip: (e, t) => `正常速度下 ${e} 分钟，共 ${t} 年；第一年之后，每年年末迎来冬季`
		},
		richness: {
			title: "资源丰度",
			coins: (e) => `初始 ${e} 金币`
		},
		reroll: "↻ 换张地图",
		rerollTitle: (e) => `重新生成地图（当前种子 ${e}）`,
		cells: (e) => `${e} 格`,
		trees: (e) => `${e} 棵树`,
		stone: (e) => `${e} 处石料`,
		ore: (e) => `${e} 处矿石`,
		start: "新建城镇",
		resume: "继续存档",
		resumeTitle: (e, t) => `继续此浏览器中的存档：${e}${t === null ? "" : `，${t}保存`}`
	},
	reckoning: {
		lost: "任期失败 · 查看原因",
		over: (e) => `第 ${e} 届任期结束 · 查看结算`,
		title: (e, t) => `第 ${e} 届任期结束：${t}`,
		verdict: {
			unrooted: "城镇未能扎根",
			flourishing: "欣欣向荣",
			holding: "勉强维持",
			declining: "走向衰败"
		},
		facts: {
			rank: "城镇等级",
			minutes: "执政分钟数",
			residents: "居民",
			citizens: "市民 · 富裕市民",
			coins: "金币",
			approval: "支持度",
			crown: "王室交付 · 逾期",
			score: "得分"
		},
		legend: "— 人口（虚线为下一级目标） · 金币 · - - 支持度 · 阴影为冬季",
		next: "下一任期",
		nextTitle: (e) => `继续执政 ${e} 分钟：保留城镇，重新生成冬季，王室要求从较少物资重新开始`,
		retire: "卸任并新建城镇",
		found: "建立新城镇",
		look: "查看城镇",
		share: "分享城镇",
		shareTitle: "分享城镇图片和任期评价，或生成分享链接"
	},
	card: {
		lost: (e) => e,
		over: (e, t, n) => `${x(e)}：第 ${t} 届任期结束，${n}`,
		playing: (e, t, n) => `${x(e)} · 第 ${t} 年 · 第 ${n} 届任期`,
		land: (e, t, n) => `${C[e]} · ${w[t].name}资源 · 任期 ${n} 分钟`,
		residents: "居民",
		citizens: "市民",
		coins: "金币",
		approval: "支持度"
	},
	share: {
		title: "分享城镇",
		sub: "可保存或分享城镇图片，也可生成链接。打开链接的人会从当前视角看到城镇运行，并可接手继续游玩。",
		sharePicture: "分享图片",
		savePicture: "保存图片",
		makeLink: "生成链接",
		making: "正在生成链接…",
		again: "重新生成链接",
		shareLink: "分享链接",
		copyLink: "复制链接",
		open: "打开",
		noPicture: "无法生成图片",
		offered: {
			shared: () => "已分享",
			notShared: () => "已取消分享",
			saved: (e) => `图片已保存为 ${e.name}`,
			copied: () => "链接已复制",
			link: (e) => e.url
		},
		failed: {
			unreachable: (e) => e.sending ? "无法连接服务器，暂时无法分享城镇" : "无法连接服务器，暂时无法读取城镇",
			notFound: () => "此链接下没有城镇（分享链接保留六个月）",
			refused: (e) => `${e.sending ? "无法分享城镇" : "无法打开这座城镇"}：${e.error ?? `服务器返回状态码 ${e.status}`}`,
			unpacked: () => "无法生成城镇存档"
		},
		notShared: "无法分享城镇",
		notOpened: "无法打开这座城镇"
	},
	visit: {
		shared: "分享的城镇",
		play: "接手游玩",
		playTitle: "接手这座城镇，继续建设和治理；进度会自动保存在此浏览器中",
		yours: "已接手城镇：游玩进度将自动保存",
		own: "建立自己的城镇"
	},
	save: {
		notReady: "尚未就绪",
		saved: "已保存",
		title: (e) => `${T(e.size, e.land)} · 第 ${e.year} 年 · 已进行 ${e.minutes} 分钟`,
		untitled: "一座城镇",
		earlier: "旧版存档",
		loaded: (e) => `已读取：${e}`,
		loadedAuto: (e) => `已读取自动存档：${e}`,
		trouble: {
			nothingSaved: (e) => e.auto ? "尚无自动存档" : "尚无存档",
			unreadable: () => "无法读取存档",
			wrongVersion: (e) => e.older ? "该存档来自旧版游戏" : "该存档来自新版游戏",
			rejected: (e) => `存档与当前游戏不兼容：${e.reason}`,
			storageFailed: (e) => `保存失败：${e.reason}`,
			unsaveable: (e) => `无法保存城镇：${e.reason}`
		}
	},
	signup: {
		label: "Typeonce Games 的新游戏",
		moment: {
			lead: "第 3 年，春季到来。",
			text: "城镇熬过了第一个冬季。"
		},
		headline: "抢先玩到 Typeonce 的下一款游戏",
		body: "Inkline Town 由 Typeonce Games 制作。留下邮箱，下一款免费游戏发布当天就会送到你手中。",
		email: "邮箱地址",
		placeholder: "you@example.com",
		submit: "获取新游戏",
		keep: "继续游戏",
		outcome: {
			ok: "请查收邮件以确认订阅。",
			invalid_email: "这个邮箱地址似乎不正确。",
			rate_limited: "尝试次数过多，请稍等一分钟再试。",
			unavailable: "提交失败，请重试。"
		}
	},
	loading: "正在绘制城镇…",
	fatal: {
		start: (e) => `城镇启动失败：${e}`,
		frame: (e) => `无效的帧间隔：${e}`,
		stopped: "系统发生错误，城镇已停止运行。",
		loop: (e) => `固定循环选项无效：${e}`
	}
}, U = (e, t = 0) => l(e, _(e, t).noun.word), W = (e) => s(e), G = (e) => Object.entries(e).filter(([, e]) => e > 0), K = (e) => [...e.coins > 0 ? [c(e.coins)] : [], ...G(e.materials).map(([e, t]) => o(e, t))].join(" · "), q = (e) => {
	let t = G(e.back).map(([e, t]) => o(e, t)).join("、");
	return [...e.fee === 0 ? [] : [c(-e.fee, !0)], ...t ? [`返还 ${t}`] : []].join(" · ");
}, J = (e, t) => t ? m(e) : `${e}`, me = {
	coins: (e, t = !1) => `${J(e, t)} 金币`,
	rate: (e, t = !1) => `${J(e, t)} 金币/分钟`,
	good: (e, t) => p(t, v[e]),
	perMinute: "/分钟"
}, he = f("住宅", "栋"), ge = f("建筑", "栋"), _e = {
	founded: (e) => `城镇建立于${T(e.size, e.land)}，任期 ${e.term} 分钟。`,
	nextTerm: (e) => `第 ${e.term} 届任期：市长继续执政 ${e.minutes} 分钟。`,
	residents: (e) => `城镇居民已达 ${e.mark} 位。`,
	treasuryEmpty: () => "财政资金耗尽：工资无法支付。",
	uproar: () => "城镇陷入骚乱。",
	bankrupt: () => "破产：王室收回了市长的财政管理权。",
	revolt: () => "叛乱：居民赶走了市长。",
	abandoned: () => "废弃：居民已离开城镇。",
	dismissed: (e) => `撤职：市长连续 ${e.patience} 次未满足要求，王室已将其撤换。`,
	termOver: (e) => `第 ${e.term} 届任期结束，${x(e.rank)}仍在运转。`,
	goalsMet: (e) => `${S(e.rank)}的全部目标已达成，保持达标即可晋级。`,
	rankReached: (e) => `城镇已晋升为${S(e.rank)}，王室赏赐 ${e.reward} 金币。`,
	crownAsks: (e) => `王室要求在 ${e.minutes} 分钟内交付 ${e.amount} ${W(e.good)}，奖励 ${e.reward} 金币。`,
	crownUnanswered: (e) => `王室要求的 ${e.amount} ${W(e.good)}未按时交付：罚款 ${e.fine} 金币。`,
	crownSent: (e) => `已向王室交付 ${e.amount} ${W(e.good)}，获得 ${e.reward} 金币。`,
	winter: (e) => `第 ${e.year} 年，${E[e.severity]}到来：农田停产，捕鱼量降至 ${e.fishing}%${e.heating ? "；住宅生火取暖" : ""}。`,
	spring: (e) => `第 ${e.year} 年，春季到来。`,
	winterComing: (e) => `一分钟后进入${E[e.severity]}：食物库存 ${e.larder} 份，城镇每分钟消耗 ${e.eats} 份。`,
	fire: (e) => `${k(e.place)}发生火灾！`,
	fireOver: (e) => {
		let t = [...e.homes > 0 ? [p(e.homes, he)] : [], ...e.buildings > 0 ? [p(e.buildings, ge)] : []];
		return `${k(e.place)}的火灾：${t.length > 0 ? `${t.join("和 ")}被烧毁` : "已扑灭"}。`;
	},
	sickness: (e) => `${k(e.place)}出现疾病：医师可以治疗。`,
	theftCoins: (e) => `${k(e.place)}的盗贼偷走了 ${e.coins} 金币。`,
	theftGoods: (e) => `${k(e.place)}的盗贼偷走了${W(e.good)}。`,
	derelict: (e) => `${k(e.place)}的一栋住宅多次遭窃，居民离开后房屋荒废。`,
	collapsed: (e) => `${k(e.place)}的${e.kind === null ? "一栋住宅" : U(e.kind)}因无人修缮而坍塌。`,
	rotted: (e) => `本分钟库存中有 ${e.rotted} 份鲜鱼或面包腐坏：${e.made === null ? `${U("granary")}可使${W("fish")}和${W("bread")}的腐坏速度降至五分之一，${W("smoked")}不会腐坏` : `城镇每分钟约生产 ${e.made} 份食物，消耗 ${e.eaten} 份：减少${l("fishery")}、建${U("smokehouse")}或出售${W("fish")}可避免浪费`}。`,
	lastRock: (e) => e.ore ? `最后一处露天${W("ore")}已采尽，采空矿面仍会缓慢产出少量矿石。也可向商人购买${W("ore")}和${W("tools")}。` : `最后一处露天${W("stone")}已采尽，采空矿面仍会缓慢产出少量石料。也可向商人购买${W("stone")}。`,
	worksBegin: (e) => `${U(e.kind, e.level - 1)}开始升级施工，完工后将成为${_(e.kind, e.level).noun.word}。`,
	upgraded: (e) => `${U(e.kind, e.level - 1)}已升级为${_(e.kind, e.level).noun.word}。`,
	legacy: (e) => e.text
}, ve = {
	bankrupt: "破产",
	revolt: "叛乱",
	abandoned: "废弃",
	dismissed: "撤职",
	over: "任期结束"
}, Y = {
	residents: (e) => `需要 ${e.needs} 位居民（当前 ${e.has} 位）`,
	citizens: (e) => `需要 ${e.needs} 位市民（当前 ${e.has} 位）`
}, ye = (e) => `需要城镇等级达到${S(e)}`, be = {
	locked: (e) => `${A.kind.title(e.kind)}${u(Y, e.lock)}`,
	pieceLocked: (e) => `${O[e.prop].noun.word}需要更大的城镇`,
	noRoom: () => "此处空间不足",
	short: (e) => `${e.of === "coins" ? "金币" : v[e.of].word}不足`,
	parkFirst: () => "请先铺设公园地面",
	rockUnworked: () => "请先采尽矿藏，只有采空矿面可以清理",
	hallStays: () => "市政厅不可拆除",
	salvageFee: (e) => `拆除需要 ${c(e.fee)}`,
	pulledDown: (e) => {
		let t = q(e.salvage);
		return `${e.cancelled ? "已取消施工" : "已拆除"}${t ? ` · ${t}` : ""}${e.lost > 0 ? `（${e.lost} 份物资因仓储空间不足而损失）` : ""}`;
	},
	crownSent: (e) => `已交付 · ${c(e.reward, !0)}`,
	upgradeBlocked: (e) => `${A.kind.title(e.kind, e.level)}${ye(e.rank)}`,
	worksBegun: (e) => `${A.kind.title(e.kind, e.level)} · ${c(-e.coins, !0)} · 运输员将送来 ${K({
		coins: 0,
		materials: e.materials
	})}`
}, xe = {
	select: {
		label: "选择",
		title: "选择建筑或住宅查看详情"
	},
	road: {
		label: "道路",
		title: "道路：拖动铺设"
	},
	pave: {
		label: "铺石",
		title: "铺石：沿道路拖动铺设石料"
	},
	homes: {
		label: "住宅",
		title: "住宅：沿道路拖动建造一排住宅"
	},
	build: {
		label: "建造",
		title: "打开建造菜单"
	},
	bulldoze: {
		label: "拆除",
		title: "拆除格子上的建筑或设施"
	},
	town: {
		label: "城镇",
		title: "打开城镇面板：目标、税收与贸易"
	},
	speed: {
		label: "倍速",
		title: "切换速度：1×、2×、4×"
	},
	pause: {
		label: "暂停",
		title: "暂停或继续游戏"
	}
}, Se = {
	select: "点击建筑或住宅查看详情 · 拖动平移 · 滚轮缩放",
	road: `拖动铺设道路 · 每格 ${c(2)}`,
	pave: `沿道路拖动铺石：运输员和服务人员的速度提升至 ${t} 倍，并提高沿街宜居度 · 每格 ${c(d.coins)}和 ${o("stone", d.stone)}`,
	homes: `拖动沿道路建造住宅 · 每栋 ${K(n.cost)}`,
	build: "选择建筑，再点击放置 · Esc 取消",
	bulldoze: "点击拆除建筑、住宅、道路、树木或农田"
}, Ce = {
	appeal: {
		label: "宜居度",
		chip: "宜居度视图",
		title: "按宜居度着色"
	},
	workers: {
		label: "劳动力",
		chip: "劳动力视图",
		title: "按劳动力分布着色"
	},
	fire: {
		label: "火灾",
		chip: "火灾视图",
		title: "按火灾风险着色"
	},
	health: {
		label: "健康",
		chip: "健康视图",
		title: "按健康风险着色"
	},
	order: {
		label: "治安",
		chip: "治安视图",
		title: "按盗窃风险着色"
	},
	condition: {
		label: "建筑状况",
		chip: "建筑状况视图",
		title: "按建筑状况着色"
	}
}, X = (e, t = 0) => _(e, t).noun.word, Z = (e, t) => l(e, t), Q = i("town"), we = (e) => y[e === "citizens" ? 2 : 1].people, $ = (e) => `${Math.round(e * 10) / 10} 秒`, Te = {
	kind: (e) => X(e.kind, e.level),
	homes: () => "邻近优质住宅",
	water: () => "水域",
	woods: () => "树林",
	paved: () => "石铺道路",
	ruin: () => "废墟",
	worn: () => "破旧住宅",
	park: () => "公园"
}, Ee = (e, t = 2) => e.filter((e) => e.value < 0).slice(0, t).map((e) => `${u(Te, e.label)} ${m(e.value)}`).join("、"), De = {
	source: Te,
	against: Ee,
	short: (e, t) => {
		let n = Ee(e.parts);
		return `当前 ${m(e.desirability)}，需要 ${t}${n ? `：${n}` : ""}`;
	},
	advice: (e) => e ? `移走附近工业建筑，或增建公园、${Z("chapel")}、石铺道路` : `在附近增建公园、${Z("chapel")}或石铺道路`
}, Oe = {
	food: "市场配送员近期未经过",
	bread: "市场配送员近期未携带面包经过",
	cloth: "市场配送员近期未携带布料经过",
	faith: "传教士近期未经过",
	furniture: "市场配送员近期未携带家具经过"
}, ke = {
	food: {
		why: "城镇没有食物库存",
		fix: `在水边建造${Z("fishery")}，这是最快的办法`
	},
	bread: {
		why: "城镇没有面包",
		fix: `建造${Z("bakery")}：${Z("farm")}的${s("wheat")}送至${Z("mill")}，${s("flour")}再送至${Z("bakery")}`
	},
	cloth: {
		why: "城镇没有布料",
		fix: `建造${Z("weaver")}：将${Z("sheep")}的${s("wool")}织成布料`
	},
	furniture: {
		why: "城镇没有家具",
		fix: `建造${Z("carpenter")}：用${s("planks")}制作${s("furniture")}`
	}
}, Ae = {
	fire: "火灾",
	health: "疾病",
	order: "治安"
}, je = {
	noWalker: (e) => e.service === "market" ? {
		why: "市场配送员无法到达此街区",
		fix: `建造${Z("market")}：市场配送范围为 ${e.range} 格道路，${Z("townhall")}为 ${e.hallRange} 格`
	} : {
		why: "传教士无法到达此街区",
		fix: `建造${Z("chapel")}：传教士可行走 ${e.range} 格道路`
	},
	tooPoor: (e) => ({
		why: `此处不配送${le[e.need]}：街区宜居度至少需要 ${e.needed}，当前为 ${m(e.desirability)}`,
		fix: "提高街区宜居度（查看“街区”一项）"
	}),
	noneInTown: (e) => ke[e.need],
	notLately: (e) => ({ why: Oe[e.need] }),
	unkept: (e) => ({
		why: `${e.high.map((e) => Ae[e]).join("、")}风险未受控制`,
		fix: `${Z("firewatch")}、${Z("healer")}和${Z("watchhouse")}的服务人员都需要经过此处`
	})
}, Me = {
	stone: "石料",
	ore: "矿石",
	field: "成熟作物"
}, Ne = {
	unconnected: () => ({
		label: "未连接道路",
		why: "建筑一侧的中点需要连接道路",
		fix: "沿建筑一侧铺设道路"
	}),
	noWorkersNear: (e) => ({
		label: "缺少工人",
		why: `15 格道路内没有${e.crew === "citizens" ? "市民住宅（或移民小屋）" : "移民小屋"}`,
		fix: "在附近建造住宅，或铺路连接附近住宅"
	}),
	workersTaken: () => ({
		label: "缺少工人",
		why: "附近居民都已有工作",
		fix: "在 15 格道路内增建住宅"
	}),
	full: () => ({
		label: "库存已满",
		why: "产品无处可送",
		fix: `在附近建造${Z("warehouse")}，或在${Q}面板中出售积压物资`
	}),
	paused: () => ({
		label: "已暂停",
		why: "不雇佣工人，维护费为四分之一",
		fix: "点击下方按钮恢复工作"
	}),
	fishedOut: (e) => ({
		label: "鱼群恢复中",
		why: `范围内水域已被捕捞，每处水域捕鱼后需休养 ${e.seconds} 秒`,
		fix: `为渔场保留更长的独立岸线，或减少同片水域上的${Z("fishery")}`
	}),
	noWater: (e) => ({
		label: "没有水域",
		why: `${e.radius} 格内没有水域`,
		fix: "将其重建在岸边"
	}),
	workedOut: (e) => ({
		label: "矿藏已采尽",
		why: `范围内的采空矿面会缓慢产出少量${v[e.source].word}`,
		fix: `在未采尽的矿藏旁重建，或在${Q}面板中购买${s(e.source)}`
	}),
	growing: (e) => ({
		label: "等待中",
		why: `范围内的${e.source === "tree" ? "树木" : "作物"}尚未成熟`
	}),
	noTrees: (e) => ({
		label: "没有成熟树木",
		why: `${e.radius} 格内没有成熟树木`,
		fix: `在附近建造${Z("forester")}，补种树木`
	}),
	noSource: (e) => ({
		label: `缺少${Me[e.source]}`,
		why: `${e.radius} 格内没有${Me[e.source]}`,
		fix: "在资源附近重建"
	}),
	noInput: (e) => ({
		label: `缺少${v[e.good].word}`,
		why: `等待${v[e.good].word}`,
		fix: e.maker ? `建造${Z(e.maker)}，或在${Q}面板中购买${s(e.good)}` : `在${Q}面板中购买${s(e.good)}`
	}),
	nothingToHandOut: () => ({
		label: "无物资可配送",
		why: "没有可配送的鲜鱼、面包或布料",
		fix: "补充仓储物资，配送员从中取货"
	}),
	noPlanks: () => ({
		label: "缺少木板",
		why: "没有可供修缮的材料",
		fix: `建造${Z("sawmill")}`
	}),
	waiting: () => ({
		label: "等待中",
		why: "等待中"
	}),
	onFire: () => ({
		label: "着火了！",
		why: "工人已逃离",
		fix: `${Z("firewatch")}的消防员可扑灭火灾`
	})
}, Pe = {
	output: (e) => ({
		label: v[e.good].word,
		value: `每分钟 ${e.from} → ${e.to}（每批耗时 ${$(e.secondsFrom)} → ${$(e.secondsTo)}）`
	}),
	workers: (e) => ({
		label: "工人",
		value: `${e.from} → ${e.to} 人`
	}),
	holds: (e) => ({
		label: "每种物资容量",
		value: `${e.from} → ${e.to}`
	}),
	carriers: (e) => ({
		label: "运输员",
		value: `${e.from} → ${e.to} 人`
	}),
	firefighters: (e) => ({
		label: "消防员",
		value: `${e.from} → ${e.to} 人`
	}),
	reach: (e) => ({
		label: "服务范围",
		value: `${e.from} → ${e.to} 格道路`
	}),
	calls: (e) => ({
		label: "服务人员出发间隔",
		value: `${$(e.from)} → ${$(e.to)}`
	}),
	deep: () => ({ label: "全速开采采空矿面，免受三分之一速度的限制" }),
	admin: (e) => ({
		label: "行政开支减免",
		value: `${e.from}% → ${e.to}%`
	}),
	appeal: (e) => ({
		label: "周围宜居度",
		value: `${e.from === null ? "0" : m(e.from)} → ${m(e.to)}`,
		...e.reach === null ? {} : { note: `影响 ${e.reach} 格` }
	}),
	upkeep: (e) => ({
		label: "维护费",
		value: `${e.from} → ${a(e.to)}`
	})
}, Fe = {
	nextRank: "下一级晋升要求此项升级",
	shelvesFull: "仓储已满",
	rockWorked: "范围内矿藏已采尽",
	millsWait: `${Z("mill")}正在等待${s("wheat")}`,
	breadShort: `已全速生产，住宅仍缺少${s("bread")}`,
	unreached: "有住宅超出所有食物配送员的服务范围",
	beyondPriest: "有住宅超出传教士的服务范围",
	fireRisk: "所服务街区的住宅火灾风险较高"
}, Ie = {
	change: Pe,
	line: (e) => `${[e.label, ...e.value === void 0 ? [] : [e.value]].join(" ")}${e.note === void 0 ? "" : `，${e.note}`}`,
	price: (e) => {
		let t = K({
			coins: 0,
			materials: e.materials
		});
		return `立即支付 ${c(e.coins)}${t ? ` · 运输员送来 ${t}` : ""}`;
	},
	short: (e) => `还缺 ${c(e)}`,
	wanted: Fe,
	hint: (e) => `${Fe[e.reason]}：${Z(e.kind, X(e.kind, e.level))}可升级为${X(e.kind, e.level + 1)}。${r("轻点", "点击")}金色箭头下的建筑，开始施工`,
	path: (e, t) => `${X(e, t)} → ${X(e, t + 1)}`,
	underWay: "施工中：运输员正在送来建材",
	begin: "点击开始施工，期间建筑继续工作",
	pick: (e) => `升级：选择一座${X(e)} · Esc 取消`,
	pickOne: "请选择要升级的建筑",
	already: (e) => `${X(e)}正在升级施工`,
	becoming: (e, t) => `正在升级为${X(e, t)}`,
	built: "施工进度",
	stillBring: (e) => `运输员仍在送来 ${e}，建筑继续工作`,
	allIn: "材料已齐，施工人员正在搭建；建筑继续工作"
}, Le = {
	tree: "树木",
	stone: "浅色石料岩石",
	ore: "深色矿石岩石",
	water: "水域"
}, Re = {
	problem: {
		noRoad: () => "建筑一侧的中点需要连接道路",
		nothingNear: (e) => `${e.radius} 格内没有${Le[e.source]}`
	},
	refused: (e, t) => `${X(e)}：${t}`
}, ze = {
	appeal: {
		title: "宜居度",
		keys: {
			townhouses: `${n.tiers[3].appeal} 以上：市民宅邸`,
			citizens: `${n.tiers[2].appeal} 以上：市民住宅`,
			settlers: "0 至 4：仅限移民",
			fewer: "低于 0：人口与税收减少",
			squalid: `${n.squalid} 及以下：脏乱`
		},
		note: "宜居度每一点都有效：低于 0 会减少入住人数和税收，高于 0 增加税收。工业降低宜居度；公园、教堂、市场和石铺道路提高宜居度。公园越丰富，影响范围越大。"
	},
	workers: {
		title: "劳动力",
		keys: {
			staffed: "人手充足",
			short: "人手不足",
			none: "没有工人",
			settlers: "移民住宅",
			citizens: "市民住宅"
		},
		note: "居民最多步行 15 格道路上班。选择工作场所可查看招工范围和范围内住宅。"
	},
	fire: {
		title: "火灾",
		keys: {
			good: "已巡查",
			fair: "上升",
			bad: "高风险或着火"
		},
		note: "建筑也会按风险着色。消防站巡查员会重置沿途住宅和工坊的火灾风险；朱红色表示风险已超过一半，仍有时间干预。木制小屋、炉灶、锻炉和拥挤都会增加风险。"
	},
	health: {
		title: "健康",
		keys: {
			good: "已诊治",
			fair: "上升",
			bad: "高风险或患病"
		},
		note: "医馆医师重置疾病风险并治疗病人。饥饿、拥挤、脏乱、采石粉尘和静水都会增加风险。"
	},
	order: {
		title: "治安",
		keys: {
			good: "治安良好",
			fair: "上升",
			bad: "盗窃频发"
		},
		note: "治安所警员维护秩序。低支持度、脏乱和入住不足会增加风险；先发生盗窃，之后住宅可能荒废。"
	},
	condition: {
		title: "建筑状况",
		keys: {
			good: "维护良好",
			fair: "需要修缮",
			bad: "破旧：效率减半"
		},
		note: "修缮工坊的工匠使用木板与石料维修沿途建筑。状况降至零时建筑坍塌。"
	}
}, Be = (e, t) => `宜居度 ${m(e)}，影响 ${t} 格`, Ve = {
	burnt: "烧毁",
	collapsed: "坍塌",
	derelict: "荒废"
}, He = {
	status: {
		building: "施工中",
		idle: "空闲",
		working: "工作中",
		starved: "缺少原料",
		blocked: "库存已满",
		unstaffed: "缺少工人",
		unconnected: "未连接道路",
		paused: "已暂停"
	},
	street: De,
	cause: je,
	causeLine: (e) => e.fix === void 0 ? e.why : `${e.why}：${e.fix}`,
	problem: Ne,
	problemLine: (e) => `${e.label}：${e.why}`,
	upgrade: Ie,
	place: Re,
	legend: ze,
	risk: {
		ok: "正常",
		some: (e) => `${e}%`,
		high: (e) => `高，${e}%`
	},
	salvage: (e) => {
		let t = q(e.salvage);
		return `${e.cancelled ? "取消施工" : "拆除"}${t ? `：${t}` : ""}`;
	},
	mood: {
		base: "城镇基础支持",
		needs: "需求满足",
		taxes: "当前税率",
		grudge: "高税率积累的怨恨",
		debt: "拖欠工资",
		crown: "王室不满",
		winter: "冬季饥饿"
	},
	goal: {
		text: {
			residents: (e) => `${e} 位居民`,
			citizens: (e) => `市民占比 ${e}%`,
			burghers: (e) => `富裕市民占比 ${e}%`,
			approval: (e) => `支持度至少 ${e}`,
			income: (e) => `每分钟净收入 ${e} 金币，且无负债`,
			hall: (e) => X("townhall", e)
		},
		value: {
			residents: (e) => `${e}`,
			citizens: (e) => `${e}%`,
			burghers: (e) => `${e}%`,
			approval: (e) => `${e}`,
			income: (e) => `${e}`,
			hall: (e, t) => e >= t ? "已建成" : "尚未建成"
		}
	},
	alerts: {
		fire: (e, t) => `${e} 处着火：${t ? `${Z("firewatch")}的消防员正在赶来` : `请在附近建造${Z("firewatch")}，派出消防员灭火`}`,
		sick: (e, t) => `${e} 户患病，容纳人数减半：${t ? `道路服务范围内的${Z("healer")}可上门治愈` : `请在住宅区建造${Z("healer")}`}`,
		idle: (e) => `生产停滞：${e.map((e) => `${Z(e.kind)}${e.n > 1 ? ` ×${e.n} ` : ""}缺少${s(e.good)}`).join("、")}。请增建原料生产设施，或在${Q}面板中购买`,
		remote: (e) => `缺少工人：${e.map((e) => `${Z(e.kind)}${e.n > 1 ? ` ×${e.n}` : ""}`).join("、")}。请在 15 格道路内建造${i("homes")}，或铺路连接附近住宅`,
		hungry: `没有食物库存，居民挨饿且不缴税：请增建${Z("fishery")}，或在${Q}面板中购买${s("fish")}`
	},
	building: {
		beingBuilt: "施工中",
		waitingFor: "等待物资",
		carriersBring: "运输员从仓储运来建材；缺少的物资可在城镇面板中购买",
		builders: "施工人员",
		atWork: "施工中",
		workers: "劳动力",
		staffed: (e, t) => `${e}/${t}`,
		nobodyNear: (e) => `15 格道路内没有${we(e)}，请在附近建造住宅`,
		allTaken: "附近居民都已有工作，请在 15 格道路内增建住宅",
		apprentices: "移民代替市民工作，效率为正常的四分之三",
		makes: "生产",
		recipe: (e, t) => e ? `${s(e)} → ${s(t)}` : v[t].word,
		walkersOut: "外出服务人员",
		handedOut: "上分钟配送",
		handedTo: (e) => `配送至 ${e} 户住宅`,
		nothing: "暂无",
		nobodyNeeded: "沿途住宅暂无需要的物资",
		shelf: "当前货架库存",
		holds: "库存",
		tools: "工具",
		none: "无",
		noTools: "缺少工具时效率减半；可由铁匠铺生产，或在城镇面板中购买",
		upkeep: "维护费",
		upkeepValue: (e) => a(e),
		condition: "建筑状况",
		runDown: "效率减半，并有坍塌风险；修缮工坊可维修",
		wearing: "修缮工坊的工匠经过时会进行维修",
		fireRisk: "火灾风险",
		fireCure: "消防站的巡查员经过时可降低风险",
		appeal: "周围宜居度",
		work: "工作情况",
		running: "维护与影响",
		help: {
			upkeep: "建成后每分钟支付维护费，暂停时为四分之一。",
			condition: "建筑会逐渐老化，修缮工坊可进行维修。",
			hot: "烤炉或锻炉会增加自身及两格内住宅的火灾风险。",
			appeal: (e, t) => `影响周围 ${e} 格的宜居度${t ? "，附近住宅的容纳人数和税收可能减少" : ""}。`
		}
	},
	house: {
		household: "住户",
		beingBuilt: "施工中",
		builders: "施工人员",
		waitingPlank: "等待木板送达",
		closed: "已关闭",
		empty: "空置",
		closedNote: "不缴税，也不产生行政开支；重新开放后居民会逐渐入住",
		fewer: {
			sick: "患病期间容纳人数减半",
			disapproval: "支持度偏低，入住人数减少",
			street: (e) => `街区环境较差，入住人数减少：${e}`,
			taxed: (e) => `税率为 ${e}%，部分居民迁出`,
			needs: "需求尚未全部满足，入住人数减少"
		},
		onFire: "着火了",
		fled: "居民已逃离",
		sick: "患病",
		halved: "容纳人数减半",
		sickNote: "一分钟后病情消退，或由医馆的医师上门治愈",
		residents: "居民",
		living: (e, t) => `${e}/${t}`,
		pays: "纳税",
		paying: (e) => a(e),
		hungry: "挨饿",
		hungryNote: "挨饿：没有食物，不缴税",
		could: (e) => `需求全部满足时可缴 ${a(e)}`,
		worksAt: "工作地点",
		workplace: (e) => X(e),
		nothingNearby: "附近暂无工作",
		needs: "需求",
		met: "✓",
		missing: "缺少",
		forTier: (e) => `升级为${y[e].home.word}所需`,
		street: "街区",
		streetOf: (e, t) => `${m(e)}/${t}`,
		desirability: (e) => m(e),
		services: "公共服务",
		rebuilding: "改建费用",
		rebuilt: "已完成 ✓",
		shortOf: (e) => `城镇还缺 ${[...e.coins > 0 ? [c(e.coins)] : [], ...Object.entries(e.materials).map(([e, t]) => o(e, t))].join("、")}`,
		waitsForStore: `材料备齐前保持当前等级；可自行生产，或在${Q}面板中购买`,
		rebuiltAlready: "已完成改建，恢复到该等级无需再次付费",
		readyFor: (e) => `可升级为${y[e].home.word}`,
		readyNote: "下一位居民入住时升级，并支付本次改建费用",
		safety: "风险与状况",
		risks: "风险",
		allLow: "均较低",
		riskOf: {
			fire: "火灾风险",
			health: "疾病风险",
			order: "盗窃风险"
		},
		cure: {
			fire: "消防站的巡查员可降低风险",
			health: "医馆的医师可降低风险",
			order: "治安所的警员可降低风险"
		},
		robbed: "遭窃次数",
		times: (e) => `${e}×`,
		condition: "建筑状况",
		runDown: "降低周围宜居度，并有坍塌风险；修缮工坊可维修",
		wearing: "修缮工坊的工匠经过时会进行维修",
		needsHelp: {
			1: `红色为当前需求，黄色为升级所需。市民住宅容量翻倍，人均基础税额也翻倍；移民小屋仅获得面包供应，税收便可提高 50%。服务人员沿道路满足需求，街区宜居度反映环境好坏（市民需要 ${n.tiers[2].appeal}）。`,
			2: `红色为当前需求，缺少时会降级为移民小屋。黄色为升级为富裕市民居住的市民宅邸所需：街区宜居度达到 ${n.tiers[3].appeal}，并有消防站、医馆与治安所的服务人员经过。`,
			3: "红色为当前需求，缺少时会降级为市民住宅。"
		},
		safetyHelp: "住宅的火灾、疾病与盗窃风险会缓慢上升，对应的服务人员经过时可降低风险。",
		summary: (e) => `${e} 位居民`
	},
	park: {
		worth: Be,
		part: {
			ground: (e) => e.capped ? "地面（已达计入上限）" : "地面",
			ways: () => "连接道路的入口",
			prop: (e) => O[e.prop].noun.word
		},
		size: "规模",
		sizeOf: (e, t) => `${e} 格 · 美观值 ${t}`,
		madeOf: "组成",
		parts: (e) => e.map((e) => `${e.label} ${e.value}`).join("、") || "暂无",
		streets: "周围街区",
		ways: "连接道路的入口",
		waysIn: (e) => `${e}${e > 2 ? "（仅计入 2 个）" : ""}`,
		none: "无",
		noWays: "铺设碎石小径或石铺广场连接道路：每个入口 +1.5，最多计入两个",
		furnishings: "计入效果的设施",
		furnished: (e, t) => `${e}/${t}`,
		crowded: (e) => `超出 ${e} 件：每两格公园地面可计入一件设施，请扩建地面`,
		nicerWith: "建议添置",
		missing: (e) => e.map((e) => O[e].noun.word).join("、"),
		upkeep: "维护费",
		upkeepValue: (e) => a(e)
	},
	ruin: {
		cause: Ve,
		happened: "原因",
		what: {
			burnt: "被火灾烧毁",
			collapsed: "因无人修缮而坍塌",
			derelict: "多次遭窃后被遗弃"
		},
		appeal: "周围宜居度",
		untilCleared: "拆除清理后消除影响"
	},
	tooltip: {
		building: (e) => `${X(e.kind, e.level)} · ${e.state}${e.works ? ` · 正在升级为${X(e.kind, e.works.level)}，已完成 ${e.works.percent}%` : ""}`,
		bulldozeBuilding: (e, t, n) => `${X(e, t)} · ${n}`,
		hallStays: "市政厅不可拆除",
		bulldozeHome: (e, t) => `${y[e].home.word} · ${t}`,
		homeClosed: (e) => `${y[e].home.word} · 已关闭`,
		home: (e) => `${y[e.tier].home.word} · ${e.residents} 位居民 · 宜居度 ${e.desirability}${e.burning ? " · 着火了！" : e.sick ? " · 患病" : ""}`,
		ruin: (e) => `废墟 · ${Ve[e]} · 拆除以清理`,
		park: (e, t) => `公园 · ${"prop" in e ? O[e.prop].noun.word : D[e.ground].noun.word}${t ? ` · ${t.cells} 格 · ${Be(t.value, t.reach)}` : ""}`,
		placeLocked: (e, t) => `${X(e)} · ${u(Y, t)}`,
		placeNoRoom: (e) => `${X(e)} · 此处空间不足`,
		placeProblem: (e, t) => `${X(e)} · ${t}`,
		placeCost: (e, t) => `${X(e)} · ${K(t)}`,
		pave: (e) => `铺石 · 每格 ${c(e.coins)} 和 ${o("stone", e.stone)} · 提高步行速度`,
		desirability: (e) => `宜居度 ${e}`,
		cancel: "在此松手可取消",
		homesWorth: (e) => e > 0 ? ` · 供餐后净收入 ${a(e, !0)}` : " · 新增行政开支高于税收：升级住宅更划算",
		homes: (e, t) => `住宅 · 每栋 ${K(e)}${t ?? " · 请沿道路建造"}`,
		road: (e) => `道路 · 每格 ${c(e)}`,
		roadStroke: (e, t) => `${e} 格道路 · ${K(t)}`,
		homesStroke: (e, t, n) => `${e} 栋住宅 · ${K(t)}${n}`,
		paveStroke: (e, t) => `铺石 ${e} 格 · ${K(t)}`,
		groundStroke: (e, t, n) => `${D[e].noun.word} · ${t} 格 · ${K(n)}`,
		ground: (e, t, n) => `${D[e].noun.word} · ${K(t)}${n === null ? "" : ` · 公园宜居度 ${m(n)}`}`,
		prop: (e, t, n) => `${O[e].noun.word} · ${K(t)}${n ? ` · 公园宜居度 ${m(n.value)}${n.before === null ? "" : `（当前 ${m(n.before)}）`}` : ""}${n?.crowded ? " · 设施过密" : ""}`,
		propNeedsPark: (e) => `${O[e].noun.word} · 请先铺设公园地面`,
		removeProp: (e) => `拆除${O[e].noun.word}`,
		removeGround: (e) => `移除${D[e].noun.word}`,
		workedFace: (e) => `${e ? "矿石" : "石料"}采空矿面 · 可拆除清理`,
		rock: (e, t) => `${e ? "矿石" : "石料"} · 剩余 ${t}`,
		walkersReach: (e) => `服务人员从入口出发，覆盖 ${e} 格道路`,
		workersFrom: "工人来自 15 格道路以内的住宅",
		residentsWalk: "居民步行上班范围为 15 格道路"
	}
}, Ue = {
	locale: "zh",
	format: {
		signed: m,
		grouping: se,
		and: ae,
		or: oe
	},
	...A,
	cost: K,
	salvage: q,
	amount: me,
	chronicle: _e,
	ended: ve,
	notice: be,
	lock: Y,
	needsRank: ye,
	commands: xe,
	toolbar: Se,
	mapViews: Ce,
	guide: fe,
	view: He,
	page: pe
};
export { Ue as zh };
