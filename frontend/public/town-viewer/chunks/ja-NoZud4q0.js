import { K as e, R as t, U as n, a as r, b as ee, i, l as a, n as o, o as s, r as c, s as l, t as u, u as te, z as ne } from "./wording-Dqho1CJ2.js";
// inkline/src/i18n/ja/grammar.ts
var re = new Intl.ListFormat("ja", { type: "conjunction" }), ie = new Intl.ListFormat("ja", { type: "disjunction" }), ae = new Intl.NumberFormat("ja"), d = (e, t) => ({
	word: e,
	counter: t
}), f = (e, t) => `${e}${t.counter}`, p = (e, t) => `${t.word}${f(e, t)}`, oe = (e) => re.format(e), se = (e) => ie.format(e), ce = (e) => ae.format(e), m = (e) => `${e > 0 ? "+" : e < 0 ? "−" : ""}${Math.abs(e)}`, h = (e, t) => ({
	noun: d(e, "棟"),
	blurb: t
}), g = (e, t, n) => ({
	noun: d(e, t),
	blurb: n
}), le = {
	townhall: [
		h("町役場", "町の中心。物資の保管、税の徴収、食料を配る巡回人"),
		h("ギルド会館", "時計塔のある町役場。保管量は2倍、運搬人が増え、巡回人はより遠くまで歩き、町の運営費は1割安くなる"),
		h("市庁舎", "丸屋根を戴く都市の庁舎。保管量も運搬人も最大で、巡回人は最も遠くまで歩き、運営費は2割安くなる")
	],
	warehouse: [h("倉庫", "物資を、作る場所と使う場所の近くに保管する"), h("集積所", "荷積み場と巻き上げ機つき。保管量は2倍以上、運搬人が2人増える")],
	granary: [h("穀物庫", "食料を保管し、魚とパンを5倍長もちさせる")],
	lumberjack: [h("木こり小屋", "近くの育った木を伐って木材にする")],
	forester: [h("植林小屋", "近くの空き地に木を植える")],
	quarry: [h("採石場", "近くの岩から石材を切り出す"), h("石材工房", "起重機と石工小屋つき。掘り尽くした岩も3分の1ではなく全速で切り続ける。周りはさらに埃っぽくなる")],
	mine: [h("鉱山", "近くの鉱床から鉱石を掘る")],
	fishery: [h("漁師小屋", "魚をとる。2マス以内に自分だけの水辺が要る")],
	smokehouse: [h("燻製小屋", "魚を燻製にする。燻製魚は冬じゅうもつ")],
	sawmill: [h("製材所", "木材をひいて板材にする")],
	smithy: [h("鍛冶屋", "鉱石を鍛えて道具にする")],
	farm: [h("農場", "周りに畑を作り、小麦を収穫する"), h("荘園", "納屋と鳩小屋つき。3人目の働き手が同じ畑を1.5倍の速さで刈り取る")],
	mill: [h("製粉所", "小麦をひいて小麦粉にする")],
	bakery: [h("パン屋", "小麦粉を焼いてパンにする"), h("製パン所", "2つ目のかまどと3人目のパン職人。パンが6秒ではなく4秒ごとに焼ける")],
	sheep: [h("牧羊場", "羊の毛を刈って羊毛をとる")],
	weaver: [h("織物工房", "羊毛を織って布にする")],
	carpenter: [h("家具工房", "板材から家具を作る。富裕市民の町屋敷のため")],
	market: [h("市場", "売り子が、通りかかる家に魚、パン、布、家具を届ける"), h("屋内市場", "屋根のある市場。売り子はより遠くまで、より頻繁に回り、周りの通りも上等になる")],
	chapel: [h("礼拝堂", "司祭が、通りかかる家に信仰を届ける"), h("教会", "塔のある教会。司祭はより遠くまで、より頻繁に回り、周りの通りは最も上等になる")],
	firewatch: [h("火の番所", "火の番が道すがら家と工房の火の気を見回り、火事には火消しが駆けつける"), h("消防団", "鐘楼とポンプつき。火の番はより遠くまで、より頻繁に回り、火消しは2人ではなく4人で駆けつける")],
	healer: [h("診療所", "医師が道すがら家々を訪ね、病人を治す")],
	hospital: [h("病院", "医師がより頻繁に、より遠くまで往診する")],
	watchhouse: [h("衛兵所", "衛兵が通りを巡回し、道すがら家々の治安を守る")],
	builder: [h("修繕所", "大工が道すがら家や建物を板材と石材で修繕する")]
}, _ = (e, t = 0) => {
	let n = le[e];
	return n[Math.max(0, Math.min(t, n.length - 1))] ?? n[0];
}, v = {
	wood: d("木材", "本"),
	planks: d("板材", "枚"),
	stone: d("石材", "個"),
	ore: d("鉱石", "個"),
	tools: d("道具", "個"),
	fish: d("魚", "匹"),
	smoked: d("燻製魚", "匹"),
	wheat: d("小麦", "束"),
	flour: d("小麦粉", "袋"),
	bread: d("パン", "個"),
	wool: d("羊毛", "袋"),
	cloth: d("布", "枚"),
	furniture: d("家具", "点")
}, ue = (e, t) => `${v[e].word}${f(t, v[e])}`, y = {
	1: {
		people: "入植者",
		home: d("入植者の小屋", "軒")
	},
	2: {
		people: "市民",
		home: d("市民の家", "軒")
	},
	3: {
		people: "富裕市民",
		home: d("町屋敷", "軒")
	}
}, b = [
	"集落",
	"村",
	"町",
	"都市"
], x = (e) => b[Math.max(0, Math.min(e, b.length - 1))] ?? b[0], S = (e) => `「${x(e)}」`, de = {
	small: "小",
	medium: "中",
	large: "大"
}, C = {
	small: "小さな",
	medium: "中くらいの",
	large: "広い"
}, fe = {
	rich: {
		name: "豊か",
		blurb: "深い森、豊富な石材と鉱石、湖が2つ、潤沢な財源"
	},
	fair: {
		name: "ふつう",
		blurb: "無駄にしなければ、何でも足りるだけある"
	},
	harsh: {
		name: "痩せた",
		blurb: "まばらな森、わずかな石材、鉱床が1つ、湖が1つ"
	}
}, w = {
	rich: "豊かな土地",
	fair: "ふつうの土地",
	harsh: "痩せた土地"
}, T = {
	mild: "穏やか",
	normal: "平年並み",
	hard: "厳しい"
}, E = {
	mild: "穏やかな冬",
	normal: "平年並みの冬",
	hard: "厳しい冬"
}, D = {
	lawn: g("芝生", "マス", "公園を作るための芝"),
	flowers: g("花壇", "マス", "花を植えた縁取り。芝生より美しい"),
	path: g("砂利道", "マス", "公園を抜ける散歩道"),
	square: g("石畳の広場", "マス", "敷石の広場。像や噴水を置ける")
}, O = {
	lamp: g("街灯", "基", "散歩道に沿った鉄の街灯"),
	fountain: g("噴水", "基", "澄んだ水をたたえた石の水盤"),
	statue: g("像", "体", "石の創設者像。公園の誇り")
}, pe = {
	food: "食料",
	bread: "パン",
	cloth: "布",
	faith: "信仰",
	furniture: "家具"
}, me = {
	townhall: "役場",
	warehouse: "倉庫",
	granary: "穀倉",
	lumberjack: "木こり",
	forester: "森番",
	quarry: "石切",
	mine: "鉱山",
	fishery: "漁師",
	smokehouse: "燻製",
	sawmill: "製材",
	smithy: "鍛冶屋",
	farm: "農場",
	mill: "粉屋",
	bakery: "パン屋",
	sheep: "羊飼い",
	weaver: "機屋",
	market: "市場",
	chapel: "礼拝堂",
	firewatch: "火の番",
	healer: "薬師",
	hospital: "病院",
	watchhouse: "衛兵",
	builder: "大工",
	carpenter: "家具屋"
}, he = [
	"通り",
	"小路",
	"横丁",
	"坂",
	"町",
	"辻"
], k = (e) => e === null ? "町はずれ" : `${me[e.kind]}${e.kind === "townhall" ? "広場" : he[e.way % he.length]}`, A = {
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
	size: (e) => de[e],
	land: {
		name: (e) => fe[e].name,
		blurb: (e) => fe[e].blurb
	},
	winter: (e) => T[e],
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
	need: (e) => pe[e],
	place: k
}, j = (e, t) => l(e, t), M = (e) => s(e), N = i, P = te, F = r("タップ", "クリック"), I = j("market", _("market", 1).noun.word), ge = {
	founding: "町の創設",
	standing: "町を保つ",
	citizens: "市民を育てる",
	governing: "統治"
}, _e = {
	homes: {
		action: `${N("homes")}を選び、町役場を囲む灰色の道路に沿ってドラッグ${r("し、「建設」をタップします", "します")}。`,
		why: "入植者は道路に面した家に住みつき、どの家も税を納めます。それが町の収入です。",
		goal: "家が1軒建つ"
	},
	road: {
		action: `${N("road")}を選び、町役場の道路から水辺に向けて道路を引きます。`,
		why: `建物はどれも、辺のどれかの中央に道路が接していないと、誰もたどり着けません。次は${j("fishery")}で、近くに水が必要です。`,
		goal: "道路が水辺から2マス以内に届く"
	},
	fishery: {
		action: `${j("fishery")}を${F}し、水辺から2マス以内になるよう、その道路沿いに置きます。`,
		why: `入植者は${M("fish")}を食べます。最初に少しありますが、${M("fish")}は蓄えのうちに腐ります。`,
		goal: `${j("fishery")}が建つ`
	},
	look: {
		action: `${N("select")}で${j("fishery")}を${F}し、パネルを開きます。`,
		why: "建物には、道路で15マス以内の家から働き手が来ます。パネルには人数と、足を引っぱっているものが出ます。上部の仕事の数字はその合計です。",
		goal: "建物のパネルを開く"
	},
	lumberjack: {
		action: `木々のそばの道路沿いに${j("lumberjack")}を建てます。`,
		why: `${M("planks")}が残り少なく、家にも建物にも使います。${M("planks")}のもとは${M("wood")}です。`,
		goal: `${j("lumberjack")}が建つ`
	},
	sawmill: {
		action: `${j("lumberjack")}の近くの道路沿いに${j("sawmill")}を建てます。`,
		why: `物資は順に作られます。${j("lumberjack")}が${M("wood")}を伐り、${j("sawmill")}がそれをひいて${M("planks")}にします。その間は運搬人が道路を通って運びます。`,
		goal: `${j("sawmill")}が建つ`
	},
	term: {
		action: `${N("town")}パネルを開き、いちばん上にある目標を読みます。`,
		why: `目標を達成すると、町は集落から村、町、都市へと昇格し、そのたびに王室から報酬が届きます。考える時間が要るときは、${N("pause")}で時計を止められます。`,
		goal: "町のパネルを開く"
	},
	grow: {
		action: "家が10軒建つまで、道路と家を増やします。",
		why: `人が増えれば税も増え、${N("build")}メニューに新しい建物が加わります。ガイドが建物を勧めるのは、町に必要になってからです。`,
		goal: "家が10軒建つ"
	},
	quarry: {
		action: `白っぽい岩のそばの道路沿いに${j("quarry")}を建てます。`,
		why: `${M("stone")}が残り少なく、市民に必要な工房にも使います。黒っぽい岩は${M("ore")}で、あとで使います。`,
		goal: `${j("quarry")}が建つ`
	},
	cloth: {
		action: `${j("sheep")}と${j("weaver")}を、互いに近い道路沿いに建てます。`,
		why: `家は${M("bread")}、${M("cloth")}、信仰がそろうと市民の家になります。${j("sheep")}が${M("wool")}を刈り、${j("weaver")}がそれを織って${M("cloth")}にします。`,
		goal: `${j("sheep")}と${j("weaver")}が建つ`
	},
	chapel: {
		action: `家々の間の道路沿いに${j("chapel")}を建てます。`,
		why: `2つ目の必需品は信仰です。${j("chapel")}の司祭が通りかかる家に信仰を届け、${j("chapel")}は周りの通りを住みよくします。`,
		goal: `${j("chapel")}が建つ`
	},
	wheat: {
		action: `${j("farm")}と${j("mill")}を建てます。`,
		why: `3つ目の必需品は${M("bread")}で、いちばん長い連鎖です。${j("farm")}が${M("wheat")}を育て、${j("mill")}がそれをひいて${M("flour")}にします。`,
		goal: `${j("farm")}と${j("mill")}が建つ`
	},
	bakery: {
		action: `${j("mill")}の近くに${j("bakery")}を建てます。`,
		why: `${j("mill")}の${M("flour")}を焼いて${M("bread")}にします。食卓に${M("bread")}があれば、入植者の小屋でも税が1.5倍になります。`,
		goal: `${j("bakery")}が建つ`
	},
	citizens: {
		action: `${N("select")}で家を${F}し、市民が住むのにまだ何が足りないかを見ます。`,
		why: `${M("bread")}、${M("cloth")}、信仰、魅力度5の通りがそろい、蓄えから${M("planks")}と${M("stone")}が払えると、家は格上げされます。足りないものはパネルに出ます。`,
		goal: "最初の家に市民が住む"
	},
	goals: {
		action: `${N("town")}パネルを開き、目標まであとどれくらいかを見ます。`,
		why: "最初の市民が越してきました。位が上がるごとに、市民の割合がより多く求められます。",
		goal: "町のパネルを開く"
	},
	ranks: {
		action: `${N("town")}パネルの目標をすべて達成して、町の位を上げます。`,
		why: `2分間保てば町は昇格し、最後は都市になります。「町」の位で${j("market")}と${j("chapel")}を改築できます。手が必要なときはガイドが知らせます。`,
		goal: "町が「都市」になる"
	},
	crown: {
		action: "上部に出ている王室の要請の「送る」ボタンで、求められた品を送ります。",
		why: "金貨がもらえます。応えなかった要請は罰金になり、3回続けて逃すと任期が終わります。",
		goal: "品を送る"
	},
	winter: {
		action: `冬が来る前に${j("granary")}か${j("smokehouse")}を建てます。`,
		why: `冬は漁が鈍り、家々はよく食べ、${M("fish")}は蓄えのうちに腐ります。${j("granary")}なら5倍長もちし、${M("smoked")}は冬じゅうもちます。`,
		goal: `${j("granary")}か${j("smokehouse")}が建つ`
	},
	tools: {
		action: `${N("town")}パネルの「物資と交易」で、${M("tools")}を買う設定にします。`,
		why: `工房は${M("tools")}をすり減らします。新しく作れるのは${j("smithy")}だけで、市民10人で解禁されます。`,
		goal: `町が${M("tools")}を買う、または${j("smithy")}が建つ`
	},
	forester: {
		action: `${j("lumberjack")}の隣に${j("forester")}を建てます。`,
		why: `${j("lumberjack")}の周りの木が尽きかけています。${j("forester")}が新しい木を植えます。`,
		goal: `${j("forester")}が建つ`
	},
	firewatch: {
		action: `家々の間の道路沿いに${j("firewatch")}を建てます。`,
		why: `木造の小屋は燃えやすく、火事は隣へ燃え広がります。火の番が危険を抑え、火消しが火を消します。危険は${P("fire")}で見られます。`,
		goal: `${j("firewatch")}が建つ`
	},
	builder: {
		action: `傷んだ建物の近くに${j("builder")}を建てます。`,
		why: `傷んだ建物は半分の速さでしか働かず、崩れることもあります。大工が道すがら${M("planks")}と${M("stone")}で直します。状態は${P("condition")}で見られます。`,
		goal: `${j("builder")}が建つ`
	},
	market: {
		action: `町役場からいちばん遠い家々の間に${j("market")}を建てます。`,
		why: `町役場の巡回人は道路で20マスまでしか届かず、その先の家には食料が届きません。${j("market")}の売り子がもっと遠くまで運びます。`,
		goal: `${j("market")}が建つ`
	},
	markethall: {
		action: `${j("market")}（上に金色の矢印）を${F}し、パネルから${I}への改築を始めます。`,
		why: `どの食料の巡回人も届かない家があります。${I}の売り子はより遠く、より頻繁に回り、2つ目の${j("market")}の維持費もかかりません。`,
		goal: `${I}が建つ`
	},
	street: {
		action: `近くに${j("chapel")}か${j("market")}か公園を置き、工房を遠ざけて、この家の通りの魅力度を5に上げます。`,
		why: `${M("bread")}も${M("cloth")}も信仰もありますが、市民はまともな通りにしか住みません。魅力度は${P("appeal")}で見られます。`,
		goal: "上等な通りの家に市民が住む"
	},
	carpenter: {
		action: `${M("planks")}から${M("furniture")}を作る${j("carpenter")}を建てます。`,
		why: `富裕市民は町屋敷に住み、町屋敷には${M("furniture")}が要ります。格上げに2点、その後も${j("market")}からときどき1点ずつ必要です。町屋敷は税も住める人数もいちばん多い家です。`,
		goal: `${j("carpenter")}が建つ`
	},
	healer: {
		action: `家々の間の道路沿いに${j("healer")}を建てます。`,
		why: `病気が広がっています。病気の家には半分の人しか住めません。${j("healer")}の医師が家々を回って治します。危険は${P("health")}で見られます。`,
		goal: `${j("healer")}が建つ`
	},
	watchhouse: {
		action: `家々の間の道路沿いに${j("watchhouse")}を建てます。`,
		why: `貧しい通り、半分空いた家、低い支持率は泥棒を生みます。衛兵が通りを巡回して治安を守ります。危険は${P("order")}で見られます。`,
		goal: `${j("watchhouse")}が建つ`
	},
	trade: {
		action: `${N("town")}パネルの「物資と交易」で、余っている物資を売るか、足りない物資を買います。`,
		why: "指示するまで、町は何も交易しません。余った物資は、まだ稼いでいない金貨です。",
		goal: "町が何かを売る、または買う"
	},
	taxes: {
		action: `${N("town")}パネルで税を少し上げます。`,
		why: "町は満足していますが、金貨が減っています。支持率が高ければ増税に耐えられます。125%を超えると、長く残る恨みを買います。",
		goal: "税率を変える"
	},
	smithy: {
		action: `赤さびの筋が入った黒っぽい岩のそばに${j("mine")}を建て、${j("smithy")}も建てます。`,
		why: `${M("tools")}が残り少なく、どの工房もすり減らします。${j("mine")}が${M("ore")}を掘り、${j("smithy")}がそれを鍛えて${M("tools")}にします。`,
		goal: `${j("mine")}と${j("smithy")}が建つ`
	}
}, ve = {
	homesNoPlanks: () => `家は${M("planks")}を待っていますが、蓄えにありません。`,
	homesRising: () => `大工が蓄えから新しい家へ${M("planks")}を運んでいます。家が建てば入植者が越してきます。${N("speed")}で時間を早められます。`,
	siteNoPlanks: () => `蓄えに${M("planks")}がないので、工事が止まっています。${N("town")}パネルで何かを売るか、そこで${M("planks")}を買ってください。`,
	siteRising: () => `いまは工事中です。運搬人が蓄えから${M("planks")}と${M("stone")}を運び、大工が建てます。${N("speed")}で時間を早められます。`,
	homesLaid: () => "家10軒の区画ができました。大工が建てているところです。"
}, ye = {
	residents: (e) => `${j(e.kind)}は住民${e.needs}人で解禁されます（現在${e.now}人）。${N("homes")}を増やし、食べ物を絶やさないようにしましょう。`,
	citizens: (e) => `${j(e.kind)}は市民${e.needs}人で解禁されます（現在${e.now}人）。`,
	coins: (e) => `金貨を貯めましょう。${j(e.kind)}は金貨${e.cost}枚です（現在${e.now}枚）。家は毎分税を納めます。`
}, L = (e, t) => `${t}${v[e].counter}`, be = {
	chapters: ge,
	steps: _e,
	waiting: ve,
	locked: ye,
	upcoming: {
		lumberjack: (e) => `次：${M("planks")}が${L("planks", e.below)}を切ったら${j("lumberjack")}と${j("sawmill")}（現在${L("planks", e.now)}）。`,
		sawmill: (e) => `次：${M("planks")}が${L("planks", e.below)}を切ったら${j("sawmill")}（現在${L("planks", e.now)}）。`,
		quarry: (e) => `次：${M("stone")}が${L("stone", e.below)}を切ったら${j("quarry")}（現在${L("stone", e.now)}）。`
	}
}, R = (e) => `${e > 0 ? "+" : ""}${e}`, z = (e, t = 0) => _(e, t).noun.word, B = (e, t) => `${v[e].word}${f(t, v[e])}`, V = (e, t) => ({
	lead: e,
	text: t
}), xe = (e, t, n, r) => ({
	title: e,
	text: t,
	saveThen: n,
	without: r
}), Se = "建設", Ce = {
	chips: {
		goTo: (e) => `${z(e)}へ移動`,
		place: (e) => `${z(e)}を建てる`,
		build: (e) => `${z(e)}を建てる：${_(e).blurb}`
	},
	ago: {
		now: "たった今",
		minutes: (e) => `${e}分前`,
		hours: (e) => `${e}時間前`,
		yesterday: "昨日",
		days: (e) => `${e}日前`
	},
	common: {
		close: "閉じる",
		closeEsc: "閉じる（Esc）",
		cancel: "キャンセル",
		whatThisMeans: "説明",
		showWhere: "場所を表示",
		dismiss: "閉じる",
		coins: "金貨"
	},
	map: {
		place: (e) => {
			let t = z(e);
			return r(`${t}を置く場所をタップし、もう一度タップで建設`, `クリックで${t}を置く・Escで終了`);
		},
		layGround: (e) => {
			let t = D[e].noun.word;
			return r(`ドラッグで${t}の範囲を決め、「${Se}」をタップ`, `ドラッグで${t}を敷く・Escで終了`);
		},
		furnish: (e) => {
			let t = O[e].noun.word;
			return r(`${t}を置く公園のマスをタップし、もう一度タップで設置`, `公園のマスをクリックして${t}を置く・Escで終了`);
		},
		tapAgain: {
			remove: "もう一度タップで撤去",
			build: "もう一度タップでここに建設"
		},
		overlays: "地図の表示",
		stroke: {
			build: Se,
			cancel: "取消"
		}
	},
	toolbar: {
		town: {
			label: "町",
			title: "町の目標、数字、税、交易（T）"
		},
		more: "共有、ガイド、保存、読込、新しい町",
		pause: "町を一時停止、または再開（スペース）",
		runAt: (e, t) => `町を${e}で動かす（${t}）`,
		cycle: "速度を変える：1×、2×、4×",
		run: "町を動かす",
		pauseNow: "町を一時停止",
		runAtLast: (e) => `町を${e}×で動かす`
	},
	mapViews: {
		title: "地図の表示",
		help: "どれかで地図を色分けすると、町のうまくいっている所とそうでない所がわかります。もう一度キーを押す（またはクリックする）と消えます。",
		show: (e, t) => `地図に${e}を表示（${t}）。もう一度で非表示`
	},
	system: {
		share: {
			label: "共有",
			tip: "町の画像か、誰でも開いて眺めたり続きを遊んだりできるリンクを共有"
		},
		guide: {
			label: "ガイド",
			tip: "ガイドのオン・オフ：新しい町長に、次にすることとその理由を教える",
			turnOn: "ガイドを再びオンにする：次の一手とその理由が、ティッカーのいちばん上に出る",
			turnOff: "ガイドをオフにする"
		},
		language: {
			label: "言語",
			tip: "町を表示する言語を選ぶ"
		},
		save: {
			label: "保存",
			tip: "このブラウザに町を保存（2分ごとにも自動保存）"
		},
		load: {
			label: "読込",
			tip: "最新のセーブを読み込む：手動と自動保存の新しいほう"
		},
		newTown: {
			label: "新規",
			tip: "新しい土地に新しい町を作る"
		},
		recentre: {
			label: "中央へ",
			tip: "元の角度と中心に戻す"
		},
		leave: {
			load: xe("最新のセーブを読み込みますか？", "今の町は、最新のセーブ（手動か自動保存）に置き換わります。", "保存してから読み込む", "保存せずに読み込む"),
			newTown: xe("新しい町を作りますか？", "先に保存しなければ、この町は二度と戻りません。", "保存してから土地を選ぶ", "保存せずに土地を選ぶ"),
			stay: "このまま続ける"
		}
	},
	camera: {
		label: "カメラ",
		pan: {
			label: "移動",
			title: "ドラッグで視点を移動。道路、舗装、住宅、公園の地面のツールはドラッグで建設"
		},
		rotate: {
			label: "回転",
			title: "置く代わりにドラッグで回転。右ドラッグでも回転し、QとEで8分の1ずつ回る。"
		},
		zoomOut: "縮小",
		zoom: "カメラのズーム",
		zoomIn: "拡大",
		reset: {
			label: "カメラをリセット",
			title: "元の角度と中心（Home）"
		}
	},
	language: {
		current: (e) => `${e}（使用中）`,
		notKept: "このブラウザが選択を保存できないため、言語はそのままです"
	},
	credit: {
		typeonce: "Typeonce Games：Inkline Townの作者によるほかのゲーム",
		ritmo: "GitHubのritmo：Inkline Townを動かすECSランタイム",
		madeWith: "使用技術",
		madeBy: "制作：Typeonce",
		newTab: (e) => `${e}（新しいタブで開く）`
	},
	hud: {
		goods: {
			wood: "木こり小屋が伐り、製材所がひいて板材にする",
			planks: "家や建物の材料。製材所が木材から作る",
			stone: "建設と舗装に使う。採石場が岩から切り出すが、岩はいずれ尽きる",
			ore: "道具だけに使う。市民が10人になると鉱山が赤さびた鉱床から掘り、鍛冶屋が鍛えて道具にする",
			tools: "建設に使い、工房は50〜60回の作業ごとに1個すり減らす。鍛冶屋が作るか、買う",
			fish: "入植者の食料。漁師小屋が水辺でとる。約3分で腐る",
			smoked: "冬じゅうもつ魚。燻製小屋が作る",
			wheat: "農場が育て、製粉所がひいて小麦粉にする（冬はとれない）",
			flour: "製粉所で作られ、パン屋が焼いてパンにする",
			bread: "市民に必要な食料。パンのある小屋は税が1.5倍。約5分で腐る",
			wool: "牧羊場が刈り、織物工房が織って布にする",
			cloth: "市民に必要。魅力度5以上の通りにしか届かない",
			furniture: "富裕市民の町屋敷に必要。家具工房が板材から作る。町屋敷にふさわしい通りにしか届かない"
		},
		good: (e, t) => `${e}：${t}`,
		goodFlow: (e) => `直近1分：生産${e.made}、消費${e.used}${e.traded === 0 ? "" : `、${e.traded > 0 ? "購入" : "売却"}${Math.abs(e.traded)}`}。倉庫に${e.stock}、町中に${e.elsewhere}（工房や市場、運搬中）。`,
		stock: "町の倉庫にある物資と、それぞれの増減・クリックで町の生産と消費",
		goodsChip: "倉庫の物資",
		folk: "町の数字、目標、施策を開く（T）",
		treasury: {
			plain: "財源の金貨と、今の税率での毎分の増減・クリックで町の直近1分",
			counted: (e) => `財源の金貨・クリックで町の直近1分\n直近1分：${m(e.change)}（収入${e.made}、支出${e.used}${e.traded === 0 ? "" : `、交易${m(e.traded)}`}）\n今の税率で：毎分${m(e.net)}（税、交易、維持費、運営費）`
		},
		clock: {
			paused: "停止中",
			year: (e, t) => `${e}年目・${t}`,
			winter: (e, t) => `${E[e]}・春まで${t}`,
			winterIn: (e, t) => `冬まで${e}（${T[t]}）`,
			noMoreWinters: "任期中の冬はもうない",
			title: (e) => `${e.winter ? "冬：畑は眠り、漁は鈍り、家々はよく食べる" : "任期の残り時間"}\n暦：次の冬は${e.coming === null ? "任期の後" : T[e.coming]}、その次は${e.after === null ? "任期の後" : T[e.after]}。\n穏やか：漁獲${e.fishing.mild}%。平年並み：${e.fishing.normal}%。厳しい：期間が1.5倍、漁獲${e.fishing.hard}%、暖をとる家は火災の危険。`
		},
		approval: "支持率",
		settlers: "入植者",
		citizens: "市民",
		burghers: (e) => `富裕市民${e}`,
		jobs: {
			short: (e) => `${e}か所不足`,
			filled: "就業",
			filledTitle: "働いている人／必要な人：どの職場も人手が足りています。住民は道路で最大15マスまで歩いて働きに行きます。",
			shortTitle: (e, t) => `働いている人／必要な人。${e}か所の職場で人手不足：${t.map((e) => `${e.title}${e.assigned}/${e.needed}${e.nobodyNear ? "（道路15マス以内に家がない）" : ""}`).join("、")}。クリックで順に訪れます。`
		},
		flow: {
			counting: "町の物資を集計中：30秒で最初の数字が出ます…",
			made: {
				label: "生産",
				title: "直近1分に工房と採集で作られた量"
			},
			used: {
				label: "消費",
				title: "直近1分に食べた、加工した、建設に使った、腐った、送った量"
			},
			traded: {
				label: "交易",
				title: "直近1分に買った（+）、売った（−）量"
			},
			storage: {
				label: "倉庫",
				title: "町役場、倉庫、穀物庫にある量"
			},
			about: {
				label: "町中",
				title: "工房や市場、巡回人のかご、運搬人の箱にある量"
			}
		},
		crown: {
			asks: (e, t) => `王室の要請：${t}×${e}`,
			inStore: (e) => `在庫${e}`,
			terms: (e, t, n) => `${e}・期限${t}・${n}`,
			reward: (e) => `金貨+${e}`,
			send: "送る",
			sendTitle: (e, t, n) => `${B(e, t)}を王室に送り、金貨${n}枚を得る`,
			notEnough: (e) => `倉庫の${v[e].word}がまだ足りない`
		},
		warnings: {
			bankruptIn: (e) => V("借金", `財源が戻らなければ${e}後に破産`),
			debt: V("借金", "賃金が払えていない"),
			revoltIn: (e) => V("騒乱", `${e}後に町長が追放される`),
			restless: V("不穏", "支持率が反乱に向かって下がっている"),
			emptying: V("流出", "人々が町を去っている"),
			patience: (e) => V("王室の忍耐", `${e}回続けて要請を逃した。あと1回で町長は罷免`),
			rises: (e, t) => V("目標すべて達成", `${t}後に町は${S(e)}になる`)
		}
	},
	ticker: {
		bulb: "ガイドと、いま注意すべきこと",
		tucked: "ガイドは右上の電球の中にあります",
		guideOff: "ガイドはオフ・右下から再びオンにできます",
		ago: {
			now: "たった今",
			seconds: (e) => `${e}秒前`,
			minutes: (e) => `${e}分前`
		},
		guide: (e) => `ガイド・${e}`,
		step: (e, t) => `ステップ${e}/${t}`,
		firstSteps: "新しい町の最初の一歩",
		hide: "隠す",
		hideTitle: "ガイドをオフにする（右下のガイドボタンで再びオン）",
		doneWhen: (e) => `完了条件：${e}`,
		skip: "このステップを飛ばす",
		tuck: "隠す：ガイドは右上の電球に残ります",
		now: "現在",
		lately: "最近"
	},
	town: {
		title: "町",
		sub: (e) => `${C[e.size]}${w[e.land]}・${x(e.rank)}・第${e.term}期（${e.minutes}分）`,
		seed: (e) => `シード${e}`,
		goals: {
			title: "目標",
			help: "町は集落から村、町、都市へと昇格します。次の位の目標をすべて同時に達成して2分間保つと、王室から報酬が届き、ゲームは続きます。一度上がった位は下がりません。",
			top: (e) => `最高の位、${S(e)}です。任期を重ねて町を保ち続けましょう。`,
			holding: (e, t) => `すべて達成：あと${t}保てば、${S(e)}から${S(e + 1)}になります。`,
			toward: (e) => `現在は${S(e)}。これらを達成すると${S(e + 1)}になります。`
		},
		approval: {
			title: "支持率",
			help: "支持率が高いと家に住む人が増え、低いと減ります。−50が2分続くと、町は町長を追放します。",
			heading: "現在 → 向かう先"
		},
		treasury: {
			title: "財源",
			help: "毎分の金貨です。税は食料の届いた家からだけ、満たした必需品に応じて入ります。運営費は家ごとにかかり、町の大きさより速く増えます。大きな町では小屋を1軒増やしても納める税とほぼ同じ費用がかかりますが、市民の家や町屋敷なら同じ費用で2〜3倍の人が住めます。借金が3分続くと破産します。",
			taxes: "税",
			supplied: "すべての家に行き渡れば",
			trade: "交易",
			upkeep: "維持費",
			admin: "運営費",
			net: "毎分",
			netCoins: (e) => `金貨${m(e)}`,
			leftOnTable: (e) => `毎分金貨${e}枚を取り逃している：飢えた家は何も納めず、パンのある小屋は1.5倍、上等な通りは4分の1増し`
		},
		taxes: {
			title: "税率",
			help: `税を下げると支持率が上がり、上げると下がります（各階層の人数で重みづけ）。100%を超えると出ていく住民もいて、入植者は市民より先に出ていくため、税率を上げても収入が増えるとは限りません。各税率の下には、家々が落ち着いたときに各段階で納める額が出ます。${ee.grudge.above}%を超えると、税率を戻しても消えない恨みも残ります。最後に税を下げても、任期中の取り立ては帳消しになりません。`,
			slider: "ドラッグで税率を設定。ダブルクリックで標準の100%",
			effect: (e, t) => `${e === 0 ? "標準の税率" : `支持率${m(e)}`}${t ? "・この高さが続く間は恨みがたまり、ゆっくりとしか消えない" : ""}`,
			outlook: (e, t) => `落ち着いたときの毎分の税：${e.map((e) => `${e.rate}%で${e.taxes}`).join("・")}・最大は${t}%`,
			outlookTitle: "この税率が続き、家々が落ち着いたときの全世帯からの毎分の税：100%を超えると住民は出ていき、支持率も税率に従う"
		},
		people: {
			title: "人々",
			settlers: "入植者",
			citizens: "市民",
			burghers: "うち富裕市民",
			homes: "家",
			jobs: "就業",
			jobsOf: (e, t) => `${e}/${t}`,
			staffed: "どの職場も人手が足りている",
			short: (e, t, n) => `${e}か所で人手不足：${t.map((e) => `${e.title}${e.assigned}/${e.needed}${e.nobodyNear ? "（届く範囲に誰もいない）" : ""}`).join("、")}${n ? "、…" : ""}・仕事の数字をクリックで順に訪れる`
		},
		needs: {
			title: "家への供給",
			help: "飢えた家は税を納めません。入植者には市場から食料（魚、燻製魚、パン）が必要で、パンもあれば小屋の税は1.5倍になります。巡回1回で住民4人につき魚かパンを1つ届けるので、市民の家は小屋の2倍、町屋敷は3倍食べます。市民と富裕市民にはパン、布、信仰が、富裕市民にはさらに家具工房の家具が必要です。布は魅力度5以上、家具は12以上の通りにしか届きません。魚は約3分、パンは5分で腐り、穀物庫なら5倍長もちします。",
			larder: "食料の蓄え",
			eaten: "消費・直近1分の腐敗",
			trouble: "病気の家・火事"
		},
		crown: {
			title: "王室",
			help: "王室の求めに応えると金貨がもらえます。逃した要請は罰金になり、町はしばらくその無礼を覚えています。続けて逃しすぎると、王室は町長を罷免します。",
			tally: "達成・未達",
			wants: (e, t, n) => `要請：${e}・残り${t}・${n}`,
			what: (e, t) => B(e, t),
			reward: (e) => `金貨+${e}`,
			next: (e, t) => `次の要請まで${e}・${t}回続けて逃すと任期終了`
		},
		trade: {
			title: "物資と交易",
			help: "商人は数秒ごとに訪れます。物資のスライダーを左に動かすと町が残す量を超えた分を売り、右に動かすとその量まで買います（価格は1.5倍）。端に寄せるほど1回の量が増え、中央では売りも買いもしません。売れば値が下がり、買えば3倍の速さで上がります。高値はゆっくりしか戻らないので、買うのは不足を補う程度にしましょう。買った食料に頼る町は、毎分の出費が増えていきます。",
			keep: "蓄えておく量",
			keepTitle: "町が各物資を残しておく量：これを超えた分だけ売り、これまでしか買わない",
			keepNote: "各物資：これを超えた分だけ売り、これまでしか買わない",
			deal: (e) => `左にドラッグで${v[e].word}を売り、右で買う。端ほど、商人が来るたびの量が増える。ダブルクリックで取引をやめる。`,
			none: "取引なし",
			sell: (e) => `売り≤${e}/分`,
			buy: (e) => `買い≤${e}/分`,
			price: (e, t) => `単価${e}${t === null ? "" : `（${t}%）`}`,
			asks: "商人の売値（1つあたり）",
			pays: "商人の買値（1つあたり）"
		},
		chronicle: "年代記"
	},
	build: {
		title: "建設",
		sub: r("選んでから、置く場所をタップ", "選んでから地図をクリック・Escで終了"),
		categories: {
			storage: "保管",
			gathering: "採集",
			crafts: "工房",
			food: "食料",
			services: "公共"
		},
		cost: "費用",
		does: "役割",
		needsResidents: (e) => `住民${e}人が必要`,
		needsCitizens: (e) => `市民${e}人が必要`,
		recipe: (e) => `${e.seconds}秒ごとに${e.input ? `${B(e.input, e.inputs)}から` : ""}${B(e.output, e.batch)}を作る`,
		serves: (e) => `巡回人は入口から道路${e}マス以内の家を回る`,
		holds: (e, t) => `各物資を${e}まで保管${t === null ? "" : `し、食料を${t}倍長もちさせる`}`,
		crew: (e, t) => `働き手は${y[t].people}${e}人、道路15マス以内の家から`,
		appeal: (e, t) => `隣の魅力度${R(e)}、${t}マスまで${e < 0 ? "：家は遠ざける" : "：家に好まれる"}`,
		upkeep: "維持費：建っている間の毎分の金貨（休止中は4分の1）",
		option: (e, t) => `${A.kind.title(e)}：${_(e).blurb}${t.workers > 0 ? `・道路15マス以内から${t.citizens ? "市民" : "入植者"}${t.workers}人` : ""}${t.range === null ? "" : `・巡回は道路${t.range}マス`}${t.appeal ? `・魅力度${R(t.appeal.value)}、${t.appeal.reach}マスまで` : ""}・毎分金貨${t.upkeep}枚`,
		parks: {
			title: "公園",
			help: `地面を敷いてから、その上に調度品を置きます。つながった地面は1つの公園になり、置く物が多いほど周りの通りが良くなります（市民には${n.tiers[2].appeal}、町屋敷には${n.tiers[3].appeal}が必要）。調度品は${e.cellsPerProp}マスにつき1つ有効で、公園どうしが接する所では最も立派なものが満額で効きます。`,
			ground: "地面・ドラッグで範囲を決める",
			furnishings: "調度品・公園のマスをクリック",
			beauty: "公園に加わる美しさ",
			upkeep: "維持費（毎分の金貨）",
			piece: (e, t, n) => `${e}：${t}・美しさ+${n.beauty}${n.ground ? "（1マスあたり）" : ""}・毎分金貨${n.upkeep}枚`
		}
	},
	selection: {
		park: "公園",
		ruin: "廃墟",
		home: {
			1: "入植者が住み、力仕事をする",
			2: "市民が住み、熟練の仕事をし、税を2倍納める",
			3: "富裕市民が住み、最も多く税を納める"
		},
		aboutRuin: "撤去して土地を空ける",
		aboutPark: "この地面とつながったすべてのマス：地面を広げたり調度品を置いたりすると、周りの通りが良くなる",
		status: "状態",
		statuses: {
			building: "建設中",
			idle: "待機中",
			working: "稼働中",
			starved: "材料不足",
			blocked: "停滞",
			unstaffed: "人手不足",
			unconnected: "道路なし",
			paused: "休止中"
		},
		causes: {
			burnt: "焼失",
			collapsed: "倒壊",
			derelict: "荒廃"
		},
		parkWorth: (e, t) => `${R(e)}、${t}マスまで`,
		whatMakesIt: "内訳",
		whatIsLeft: "残っているもの",
		pause: "作業を休止",
		resume: "作業を再開",
		pauseTitle: "休止中の建物は働き手がいなくなり、維持費は4分の1になる",
		closeHome: "家を閉鎖",
		reopenHome: "家を再開",
		closeTitle: "閉鎖した家は空き家になり、税も町役場の運営費もかかりません。再開すれば入植者が戻ります。",
		remove: "撤去"
	},
	upgrade: {
		title: (e, t) => `${z(e, t)}に改築`,
		begin: (e, t) => `${z(e, t)}への改築を始める`,
		needed: (e) => `いま必要：${e}`,
		notNeeded: "まだ不要：必要になると金色の矢印が出る",
		pay: "支払い",
		get: "得られるもの",
		now: "着工時",
		price: (e) => c(e),
		short: (e) => `${c(e)}不足`,
		later: "あとで運び込む",
		lacks: (e) => `蓄えに${e.map((e) => o(e.good, e.count)).join("、")}が足りない：届くまで工事は待つ`,
		fromStore: "蓄えから：届きしだい工事が進む",
		upkeepAfter: "改築後の維持費",
		goesOn: "工事の間も稼働を続け、敷地の中に足場が組まれる"
	},
	charter: {
		by: "作",
		sub: "土地を選び、任期が終わる前に町を目標まで育てましょう。",
		land: {
			title: "土地",
			note: (e, t) => `「町」の目標${e}${t}`,
			residents: (e) => `住民${e}人`,
			income: (e) => `+${e}/分`,
			tip: (e, t) => `「町」の位には住民${e}人と毎分金貨${t}枚の収入が必要です。「村」はそれより少なく、「都市」は多く必要です`
		},
		term: {
			title: "任期",
			label: (e) => `${e}分`,
			years: (e, t) => `${e}年（1年${t}分）`,
			winters: (e) => `冬${e}回`,
			tip: (e, t) => `1×で${e}分：${t}年間、2年目からは毎年の終わりに冬が来る`
		},
		richness: {
			title: "豊かさ",
			coins: (e) => `初期金貨${e}枚`
		},
		reroll: "↻別の土地",
		rerollTitle: (e) => `別の土地を引く（いまはシード${e}）`,
		cells: (e) => `${e}マス`,
		trees: (e) => `木${e}本`,
		stone: (e) => `石${e}`,
		ore: (e) => `鉱石${e}`,
		start: "新しく始める",
		resume: "保存した町を続ける",
		resumeTitle: (e, t) => `このブラウザに保存した町を続ける：${e}${t === null ? "" : `・保存：${t}`}`
	},
	reckoning: {
		lost: "任期は失敗・結果を見る",
		over: (e) => `第${e}期終了・結果を見る`,
		title: (e, t) => `第${e}期終了：${t}`,
		verdict: {
			unrooted: "町は根づかなかった",
			flourishing: "繁栄",
			holding: "持ちこたえている",
			declining: "衰退"
		},
		facts: {
			rank: "位",
			minutes: "在任（分）",
			residents: "住民",
			citizens: "市民・富裕",
			coins: "金貨",
			approval: "支持率",
			crown: "要請：達成・未達",
			score: "得点"
		},
		legend: "— 住民（破線：次の位）・金貨・- - 支持率・網かけ：冬",
		next: "次の任期",
		nextTitle: (e) => `さらに${e}分務める：同じ町、新しい冬、王室の要請はまた小さく始まる`,
		retire: "引退して新しい町を作る",
		found: "新しい町を作る",
		look: "町を眺める",
		share: "町を共有",
		shareTitle: "町と評価の画像、または誰でも開けるリンク"
	},
	card: {
		lost: (e) => e,
		over: (e, t, n) => `${x(e)}：第${t}期終了、${n}`,
		playing: (e, t, n) => `${x(e)}・${t}年目・第${n}期`,
		land: (e, t, n) => `${C[e]}${w[t]}・任期${n}分`,
		residents: "住民",
		citizens: "市民",
		coins: "金貨",
		approval: "支持率"
	},
	share: {
		title: "町を共有",
		sub: "画像をどこにでも投稿するか、リンクを作りましょう。リンクを開いた人には、あなたがいま見ている位置からこの町が動いている様子が見え、ここから続きを遊べます。",
		sharePicture: "画像を共有",
		savePicture: "画像を保存",
		makeLink: "リンクを作る",
		making: "リンクを作成中…",
		again: "もう一度リンクを作る",
		shareLink: "リンクを共有",
		copyLink: "リンクをコピー",
		open: "開く",
		noPicture: "画像を作れませんでした",
		offered: {
			shared: () => "共有しました",
			notShared: () => "共有されませんでした",
			saved: (e) => `画像を${e.name}として保存しました`,
			copied: () => "リンクをコピーしました",
			link: (e) => e.url
		},
		failed: {
			unreachable: (e) => e.sending ? "町を共有するためのサーバーに接続できませんでした" : "その町のサーバーに接続できませんでした",
			notFound: () => "そのリンクで共有された町はありません（共有は6か月間保存されます）",
			refused: (e) => `${e.sending ? "町を共有できませんでした" : "その町を開けませんでした"}：${e.error ?? `サーバーの応答は${e.status}`}`,
			unpacked: () => "町をまとめられませんでした"
		},
		notShared: "町を共有できませんでした",
		notOpened: "その町を開けませんでした"
	},
	visit: {
		shared: "共有された町",
		play: "ここから遊ぶ",
		playTitle: "この町を自分のものにする：建設も統治もでき、このブラウザに自動保存される",
		yours: "町はあなたのものです。遊ぶうちに自動保存されます",
		own: "自分の町を作る"
	},
	save: {
		notReady: "準備中",
		saved: "保存しました",
		title: (e) => `${C[e.size]}${w[e.land]}・${e.year}年目・${e.minutes}分経過`,
		untitled: "ある町",
		earlier: "以前のセーブ",
		loaded: (e) => `「${e}」を読み込みました`,
		loadedAuto: (e) => `自動保存を読み込みました：${e}`,
		trouble: {
			nothingSaved: (e) => e.auto ? "自動保存はまだありません" : "まだ何も保存されていません",
			unreadable: () => "セーブを読めませんでした",
			wrongVersion: (e) => e.older ? "古いバージョンのゲームのセーブです" : "新しいバージョンのゲームのセーブです",
			rejected: (e) => `このゲームに合わないセーブです：${e.reason}`,
			storageFailed: (e) => `保存できませんでした：${e.reason}`,
			unsaveable: (e) => `町を保存できませんでした：${e.reason}`
		}
	},
	signup: {
		label: "Typeonce Gamesの新作",
		moment: {
			lead: "3年目の春。",
			text: "町は最初の冬を越えました。"
		},
		headline: "Typeonceの次のゲームを、いち早く遊ぼう",
		body: "Inkline TownはTypeonce Gamesが作っています。メールアドレスを残せば、次の無料ゲームを公開の日にお届けします。",
		email: "メールアドレス",
		placeholder: "you@example.com",
		submit: "新作を受け取る",
		keep: "遊び続ける",
		outcome: {
			ok: "受信箱を確認して、登録を完了してください。",
			invalid_email: "メールアドレスが正しくないようです。",
			rate_limited: "試行回数が多すぎます。1分待ってから、もう一度お試しください。",
			unavailable: "送信できませんでした。もう一度お試しください。"
		}
	},
	loading: "町を描いています…",
	fatal: {
		start: (e) => `町を開始できませんでした：${e}`,
		frame: (e) => `無効なフレーム間隔：${e}`,
		stopped: "システムの障害で町が止まりました。",
		loop: (e) => `無効な固定ループ設定：${e}`
	}
}, H = (e, t = 0) => l(e, _(e, t).noun.word), U = (e) => s(e), W = (e, t) => `${U(e)}${f(t, v[e])}`, we = (e) => Object.entries(e).filter(([, e]) => e > 0), G = (e) => [...e.coins > 0 ? [c(e.coins)] : [], ...we(e.materials).map(([e, t]) => o(e, t))].join(" · "), K = (e) => {
	let t = we(e.back).map(([e, t]) => o(e, t)).join("、");
	return [...e.fee === 0 ? [] : [c(-e.fee, !0)], ...t ? [`${t}を回収`] : []].join("・");
}, q = d("金貨", "枚"), Te = (e) => `${e > 0 ? "+" : e < 0 ? "−" : ""}${Math.abs(e)}`, Ee = {
	coins: (e, t = !1) => t ? `${q.word}${Te(e)}` : p(e, q),
	rate: (e, t = !1) => t ? `毎分${q.word}${Te(e)}` : `毎分${p(e, q)}`,
	good: (e, t) => ue(e, t),
	perMinute: "/分"
}, De = d("家", "軒"), Oe = d("建物", "棟"), ke = {
	founded: (e) => `${C[e.size]}${w[e.land]}に町を開きました。任期は${e.term}分です。`,
	nextTerm: (e) => `第${e.term}期：町長の任期がさらに${e.minutes}分続きます。`,
	residents: (e) => `住民が${e.mark}人になりました。`,
	treasuryEmpty: () => "財源が底をつきました。賃金が払えません。",
	uproar: () => "町は騒然としています。",
	bankrupt: () => "破産：王室が町長から財源を取り上げました。",
	revolt: () => "反乱：町の人々が町長を追放しました。",
	abandoned: () => "放棄：人々が町を去りました。",
	dismissed: (e) => `罷免：王室は、要請に${e.patience}回応えなかった町長を解任しました。`,
	termOver: (e) => `第${e.term}期が終わりました。町は${S(e.rank)}として健在です。`,
	goalsMet: (e) => `${S(e.rank)}の目標をすべて達成しました。あとは維持するだけです。`,
	rankReached: (e) => `町は${S(e.rank)}になりました。王室から金貨${e.reward}枚が届きます。`,
	crownAsks: (e) => `王室が${e.minutes}分以内に${W(e.good, e.amount)}を求めています。報酬は金貨${e.reward}枚です。`,
	crownUnanswered: (e) => `王室の求めた${W(e.good, e.amount)}を届けられませんでした。罰金は金貨${e.fine}枚です。`,
	crownSent: (e) => `王室に${W(e.good, e.amount)}を送り、金貨${e.reward}枚を受け取りました。`,
	winter: (e) => `${e.year}年目、${E[e.severity]}です。畑は眠り、漁獲は${e.fishing}%に落ちます。${e.heating ? "家々は暖をとるために火をたきます。" : ""}`,
	spring: (e) => `${e.year}年目の春です。`,
	winterComing: (e) => `あと1分で冬です。暦によれば${E[e.severity]}になりそうです。食料の蓄えは${e.larder}、町は毎分${e.eats}を食べます。`,
	fire: (e) => `${k(e.place)}で火事！`,
	fireOver: (e) => {
		let t = [...e.homes > 0 ? [p(e.homes, De)] : [], ...e.buildings > 0 ? [p(e.buildings, Oe)] : []];
		return `${k(e.place)}の火事：${t.length > 0 ? `${t.join("と")}が焼け落ちました` : "鎮火しました"}。`;
	},
	sickness: (e) => `${k(e.place)}で病気が出ました。医師なら治せます。`,
	theftCoins: (e) => `${k(e.place)}で泥棒が金貨${e.coins}枚を盗んでいきました。`,
	theftGoods: (e) => `${k(e.place)}で泥棒が${U(e.good)}を盗んでいきました。`,
	derelict: (e) => `${k(e.place)}の家が盗難のあと空き家になり、荒れ果てました。`,
	collapsed: (e) => `${k(e.place)}の${e.kind === null ? "家" : H(e.kind)}が崩れ落ちました。誰も修繕しなかったのです。`,
	rotted: (e) => `この1分で、${e.rotted === 1 ? "蓄えの魚かパンが1つ" : `蓄えの魚とパンが合わせて${e.rotted}個`}腐りました。${e.made === null ? `${H("granary")}なら${U("fish")}と${U("bread")}が5倍長もちし、${U("smoked")}は腐りません。` : `町は毎分約${e.made}の食料を作り、${e.eaten}を食べています。${l("fishery")}を減らすか、${H("smokehouse")}を建てるか、${U("fish")}を売れば無駄が減ります。`}`,
	lastRock: (e) => e.ore ? `露天の${U("ore")}を掘り尽くしました。掘った跡からも少しずつ採れます。${U("ore")}と${U("tools")}は商人から買えます。` : `露天の${U("stone")}を切り尽くしました。掘った跡からも少しずつ採れます。${U("stone")}は商人から買えます。`,
	worksBegin: (e) => `${H(e.kind, e.level - 1)}の工事が始まりました。${_(e.kind, e.level).noun.word}になります。`,
	upgraded: (e) => `${H(e.kind, e.level - 1)}が${_(e.kind, e.level).noun.word}になりました。`,
	legacy: (e) => e.text
}, Ae = {
	bankrupt: "破産",
	revolt: "反乱",
	abandoned: "放棄",
	dismissed: "罷免",
	over: "任期満了"
}, J = {
	residents: (e) => `住民${e.needs}人が必要（現在${e.has}人）`,
	citizens: (e) => `市民${e.needs}人が必要（現在${e.has}人）`
}, je = (e) => `${S(e)}への昇格が必要`, Me = {
	locked: (e) => `${A.kind.title(e.kind)}：${u(J, e.lock)}`,
	pieceLocked: (e) => `${O[e.prop].noun.word}：もっと大きな町が必要です`,
	noRoom: () => "そこには置けません",
	short: (e) => `${e.of === "coins" ? "金貨" : v[e.of].word}が足りません`,
	parkFirst: () => "先に公園の地面を敷いてください",
	rockUnworked: () => "先に掘り尽くしてください。撤去できるのは掘った跡だけです",
	hallStays: () => "町役場は撤去できません",
	salvageFee: (e) => `撤去には${c(e.fee)}かかります`,
	pulledDown: (e) => {
		let t = K(e.salvage);
		return `${e.cancelled ? "取り消しました" : "撤去しました"}${t ? `・${t}` : ""}${e.lost > 0 ? `（${e.lost}は倉庫に入りきりませんでした）` : ""}`;
	},
	crownSent: (e) => `送りました・${c(e.reward, !0)}`,
	upgradeBlocked: (e) => `${A.kind.title(e.kind, e.level)}：${je(e.rank)}`,
	worksBegun: (e) => `${A.kind.title(e.kind, e.level)}・${c(-e.coins, !0)}・運搬人が${G({
		coins: 0,
		materials: e.materials
	})}を運びます`
}, Ne = {
	select: {
		label: "選択",
		title: "選択：建物や家を選んで、何をしているかを見る"
	},
	road: {
		label: "道路",
		title: "道路：ドラッグして敷く"
	},
	pave: {
		label: "舗装",
		title: "舗装：道路に沿ってドラッグして舗装する"
	},
	homes: {
		label: "住宅",
		title: "住宅：道路に沿ってドラッグして家を並べる"
	},
	build: {
		label: "建設",
		title: "建設メニューを開く"
	},
	bulldoze: {
		label: "撤去",
		title: "撤去：マスの上にあるものを取り除く"
	},
	town: {
		label: "町",
		title: "町のパネルを開く：目標、税、交易"
	},
	speed: {
		label: "速度",
		title: "時間を早める：1×、2×、4×"
	},
	pause: {
		label: "停止",
		title: "町を一時停止する、または再開する"
	}
}, Pe = {
	select: "建物や家をクリックして何をしているかを見る・ドラッグで移動・ホイールでズーム",
	road: `ドラッグして道路を敷く・1マス${c(2)}`,
	pave: `道路に沿ってドラッグして舗装する。運搬人と巡回人が${t}倍の速さで歩け、沿道の家にも好まれる・1マス${c(ne.coins)}と${o("stone", ne.stone)}`,
	homes: `道路に沿ってドラッグして家を並べる・1軒${G(n.cost)}`,
	build: "建物を選び、クリックして置く・Escで終了",
	bulldoze: "建物、家、道路、木、畑をクリックして取り除く"
}, Fe = {
	appeal: {
		label: "魅力度",
		chip: "魅力度マップ",
		title: "地図を魅力度で色分けする"
	},
	workers: {
		label: "労働者",
		chip: "労働者マップ",
		title: "地図を労働者で色分けする"
	},
	fire: {
		label: "火災",
		chip: "火災マップ",
		title: "地図を火災の危険度で色分けする"
	},
	health: {
		label: "健康",
		chip: "健康マップ",
		title: "地図を病気の危険度で色分けする"
	},
	order: {
		label: "治安",
		chip: "治安マップ",
		title: "地図を盗難の危険度で色分けする"
	},
	condition: {
		label: "状態",
		chip: "状態マップ",
		title: "地図を建物の傷み具合で色分けする"
	}
}, Y = (e, t = 0) => _(e, t).noun.word, X = (e, t) => l(e, t), Z = i("town"), Ie = (e) => y[e === "citizens" ? 2 : 1].people, Q = (e) => `${Math.round(e * 10) / 10}秒`, Le = {
	kind: (e) => Y(e.kind, e.level),
	homes: () => "隣の立派な家",
	water: () => "水辺",
	woods: () => "森",
	paved: () => "舗装道路",
	ruin: () => "廃墟",
	worn: () => "傷んだ家",
	park: () => "公園"
}, Re = (e, t = 2) => e.filter((e) => e.value < 0).slice(0, t).map((e) => `${u(Le, e.label)}${m(e.value)}`).join("、"), ze = {
	source: Le,
	against: Re,
	short: (e, t) => {
		let n = Re(e.parts);
		return `ここは${m(e.desirability)}、必要${t}${n ? `：${n}` : ""}`;
	},
	advice: (e) => e ? `工房を遠ざけるか、公園、${X("chapel")}、舗装を加える` : `隣に公園、${X("chapel")}、舗装道路を加える`
}, Be = {
	food: "市場の売り子が最近来ていない",
	bread: "市場の売り子が最近パンを持って来ていない",
	cloth: "市場の売り子が最近布を持って来ていない",
	faith: "礼拝堂の司祭が最近来ていない",
	furniture: "市場の売り子が最近家具を持って来ていない"
}, Ve = {
	food: {
		why: "町に食料の蓄えがない",
		fix: `水辺に${X("fishery")}を建てる。いちばん早い`
	},
	bread: {
		why: "町にパンがない",
		fix: `${X("bakery")}を建てる。${X("farm")}の${s("wheat")}が${X("mill")}へ、その${s("flour")}が${X("bakery")}へ行く`
	},
	cloth: {
		why: "町に布がない",
		fix: `${X("weaver")}を建てる。${X("sheep")}の${s("wool")}を織る`
	},
	furniture: {
		why: "町に家具がない",
		fix: `${X("carpenter")}を建てる。${s("planks")}から${s("furniture")}を作る`
	}
}, He = {
	fire: "火災",
	health: "病気",
	order: "盗難"
}, Ue = {
	noWalker: (e) => e.service === "market" ? {
		why: "市場の売り子がこの通りまで来ない",
		fix: `${X("market")}を建てる。売り子は道路${e.range}マス、${X("townhall")}の巡回人は${e.hallRange}マスまで歩く`
	} : {
		why: "礼拝堂の司祭がこの通りまで来ない",
		fix: `${X("chapel")}を建てる。司祭は道路${e.range}マスまで歩く`
	},
	tooPoor: (e) => ({
		why: `${pe[e.need]}は魅力度${e.needed}以上の通りにしか届かず、ここは${m(e.desirability)}`,
		fix: "通りを良くする（「通り」を参照）"
	}),
	noneInTown: (e) => Ve[e.need],
	notLately: (e) => ({ why: Be[e.need] }),
	unkept: (e) => ({
		why: `${e.high.map((e) => He[e]).join("、")}が抑えられていない`,
		fix: `${X("firewatch")}、${X("healer")}、${X("watchhouse")}のすべてがここを回る必要がある`
	})
}, We = {
	stone: "石材",
	ore: "鉱石",
	field: "実った畑"
}, Ge = {
	unconnected: () => ({
		label: "道路なし",
		why: "辺のどれかの中央に道路が必要",
		fix: "辺のどれかに沿って道路を敷く"
	}),
	noWorkersNear: (e) => ({
		label: "働き手なし",
		why: `道路15マス以内に${e.crew === "citizens" ? "市民（または入植者）の家" : "入植者の小屋"}がない`,
		fix: "もっと近くに家を並べるか、近くの家まで道路を引く"
	}),
	workersTaken: () => ({
		label: "働き手なし",
		why: "近くの人はみな仕事がある",
		fix: "道路15マス以内に家を増やす"
	}),
	full: () => ({
		label: "満杯",
		why: "作った物の行き場がない",
		fix: `近くに${X("warehouse")}を建てるか、${Z}パネルで余りを売る`
	}),
	paused: () => ({
		label: "休止中",
		why: "働き手なし、維持費は4分の1",
		fix: "下のボタンで作業を再開する"
	}),
	fishedOut: (e) => ({
		label: "魚なし",
		why: `届く水を獲り尽くした。どの水辺も漁のあと${e.seconds}秒休む`,
		fix: `自分だけの長い岸を与えるか、この水の${X("fishery")}を減らす`
	}),
	noWater: (e) => ({
		label: "水なし",
		why: `${e.radius}マス以内に水がない`,
		fix: "岸辺に建て直す"
	}),
	workedOut: (e) => ({
		label: "掘り尽くし",
		why: `届く掘り跡から、ときどき${v[e.source].word}が少し採れるだけ`,
		fix: `新しい岩のそばに建てるか、${Z}パネルで${s(e.source)}を買う`
	}),
	growing: (e) => ({
		label: "待機中",
		why: `届く${e.source === "tree" ? "木" : "畑"}はまだ育っている`
	}),
	noTrees: (e) => ({
		label: "木なし",
		why: `${e.radius}マス以内に育った木がない`,
		fix: `近くに${X("forester")}を建てる。木を植え直す`
	}),
	noSource: (e) => ({
		label: `${We[e.source]}なし`,
		why: `${e.radius}マス以内に${We[e.source]}がない`,
		fix: "もっと近くに建て直す"
	}),
	noInput: (e) => ({
		label: `${v[e.good].word}なし`,
		why: `${v[e.good].word}待ち`,
		fix: e.maker ? `${X(e.maker)}を建てるか、${Z}パネルで${s(e.good)}を買う` : `${Z}パネルで${s(e.good)}を買う`
	}),
	nothingToHandOut: () => ({
		label: "配る物なし",
		why: "ここに魚もパンも布もない",
		fix: "倉庫の蓄えを満たす（配る物は倉庫から持ち出す）"
	}),
	noPlanks: () => ({
		label: "板材なし",
		why: "直すための材料がない",
		fix: `${X("sawmill")}を建てる`
	}),
	waiting: () => ({
		label: "待機中",
		why: "待機中"
	}),
	onFire: () => ({
		label: "火事！",
		why: "働き手が逃げ出した",
		fix: `${X("firewatch")}の火消しが火を消す`
	})
}, Ke = {
	output: (e) => ({
		label: v[e.good].word,
		value: `毎分${e.from} → ${e.to}（1回${Q(e.secondsFrom)} → ${Q(e.secondsTo)}）`
	}),
	workers: (e) => ({
		label: "働き手",
		value: `${e.from} → ${e.to}`
	}),
	holds: (e) => ({
		label: "保管量",
		value: `各物資${e.from} → ${e.to}`
	}),
	carriers: (e) => ({
		label: "運搬人",
		value: `${e.from} → ${e.to}`
	}),
	firefighters: (e) => ({
		label: "火消し",
		value: `${e.from} → ${e.to}`
	}),
	reach: (e) => ({
		label: "巡回範囲",
		value: `道路${e.from} → ${e.to}マス`
	}),
	calls: (e) => ({
		label: "巡回の間隔",
		value: `${Q(e.from)} → ${Q(e.to)}`
	}),
	deep: () => ({ label: "掘り尽くした岩も3分の1でなく全速で切る" }),
	admin: (e) => ({
		label: "運営費",
		value: `${e.from}% → ${e.to}%減`
	}),
	appeal: (e) => ({
		label: "周りの魅力度",
		value: `${e.from === null ? "0" : m(e.from)} → ${m(e.to)}`,
		...e.reach === null ? {} : { note: `${e.reach}マスまで` }
	}),
	upkeep: (e) => ({
		label: "維持費",
		value: `${e.from} → ${a(e.to)}`
	})
}, qe = {
	nextRank: "次の位で必要",
	shelvesFull: "棚がいっぱい",
	rockWorked: "岩を掘り尽くした",
	millsWait: `${X("mill")}が${s("wheat")}を待っている`,
	breadShort: `全力で焼いても家々に${s("bread")}が行き渡らない`,
	unreached: "どの食料の巡回人も届かない家がある",
	beyondPriest: "司祭の届かない家がある",
	fireRisk: "周りの通りの家は火災の危険が高い"
}, Je = {
	change: Ke,
	line: (e) => `${[e.label, ...e.value === void 0 ? [] : [e.value]].join("：")}${e.note === void 0 ? "" : `（${e.note}）`}`,
	price: (e) => {
		let t = G({
			coins: 0,
			materials: e.materials
		});
		return `着工時に${c(e.coins)}${t ? `・運搬人が${t}を運ぶ` : ""}`;
	},
	short: (e) => `${c(e)}不足`,
	wanted: qe,
	hint: (e) => `${qe[e.reason]}：${X(e.kind, Y(e.kind, e.level))}は${Y(e.kind, e.level + 1)}に改築できる。金色の矢印の下の建物を${r("タップ", "クリック")}して開始`,
	path: (e, t) => `${Y(e, t)} → ${Y(e, t + 1)}`,
	underWay: "工事中：運搬人が資材を運んでいる",
	begin: "クリックで開始：その間も稼働を続ける",
	pick: (e) => `改築：${Y(e)}を選ぶ・Escで終了`,
	pickOne: "改築する建物を選んでください",
	already: (e) => `${Y(e)}はすでに改築中です`,
	becoming: (e, t) => `${Y(e, t)}に改築中`,
	built: "完成",
	stillBring: (e) => `運搬人が${e}をまだ運んでいる。その間も稼働を続ける`,
	allIn: "資材はすべて届いた。大工が仕上げていて、その間も稼働を続ける"
}, Ye = {
	tree: "木",
	stone: "白っぽい石の岩",
	ore: "黒っぽい鉱石の岩",
	water: "水"
}, Xe = {
	problem: {
		noRoad: () => "辺のどれかの中央に道路が必要",
		nothingNear: (e) => `${e.radius}マス以内に${Ye[e.source]}がない`
	},
	refused: (e, t) => `${Y(e)}：${t}`
}, Ze = {
	appeal: {
		title: "魅力度",
		keys: {
			townhouses: `${n.tiers[3].appeal}以上：町屋敷`,
			citizens: `${n.tiers[2].appeal}以上：市民`,
			settlers: "0〜4：入植者のみ",
			fewer: "0未満：人も税も減る",
			squalid: `${n.squalid}以下：不潔`
		},
		note: "1点ごとに効きます。0を下回ると、小屋は1点ごとに住める人も税も減り、上回ると税が増えます。工房は家を遠ざけ、公園（置く物が多いほど遠くまで効く）、礼拝堂、市場、舗装道路は家を引き寄せます。"
	},
	workers: {
		title: "労働者",
		keys: {
			staffed: "人手十分",
			short: "人手不足",
			none: "働き手なし",
			settlers: "入植者の家",
			citizens: "市民の家"
		},
		note: "住民は道路で最大15マスまで歩いて働きに行きます。職場を選ぶと、その範囲と範囲内の家が見られます。"
	},
	fire: {
		title: "火災",
		keys: {
			good: "見回り済み",
			fair: "上昇中",
			bad: "危険、または火事"
		},
		note: "建物にも色がつきます。火の番所の火の番は、道すがら家と工房の危険をすべて元に戻します。朱色は半分を超えた印で、まだ間に合います。木造の小屋、かまど、炉、過密が危険を高めます。"
	},
	health: {
		title: "健康",
		keys: {
			good: "往診済み",
			fair: "上昇中",
			bad: "危険、または病気"
		},
		note: "診療所の医師が危険を元に戻し、病人を治します。飢え、過密、不潔、採石場の埃、よどんだ水が危険を高めます。"
	},
	order: {
		title: "治安",
		keys: {
			good: "保たれている",
			fair: "上昇中",
			bad: "泥棒がいる"
		},
		note: "衛兵所の衛兵が治安を保ちます。低い支持率、不潔、満員でない家が危険を高めます。まず盗難が起き、次に家が荒れ果てます。"
	},
	condition: {
		title: "状態",
		keys: {
			good: "手入れ良好",
			fair: "要修繕",
			bad: "荒廃：半分の速さ"
		},
		note: "修繕所の大工が、通りかかった建物を板材と石材で直します。0になると崩れ落ちます。"
	}
}, Qe = (e, t) => `魅力度${m(e)}、${t}マスまで`, $ = {
	burnt: "焼失",
	collapsed: "倒壊",
	derelict: "荒廃"
}, $e = {
	status: {
		building: "建設中",
		idle: "待機中",
		working: "稼働中",
		starved: "材料不足",
		blocked: "停滞",
		unstaffed: "人手不足",
		unconnected: "道路なし",
		paused: "休止中"
	},
	street: ze,
	cause: Ue,
	causeLine: (e) => e.fix === void 0 ? e.why : `${e.why}：${e.fix}`,
	problem: Ge,
	problemLine: (e) => `${e.label}：${e.why}`,
	upgrade: Je,
	place: Xe,
	legend: Ze,
	risk: {
		ok: "良好",
		some: (e) => `${e}%`,
		high: (e) => `高い（${e}%）`
	},
	salvage: (e) => {
		let t = K(e.salvage);
		return `${e.cancelled ? "取消" : "撤去"}${t ? `：${t}` : ""}`;
	},
	mood: {
		base: "町の気分",
		needs: "必需品の充足",
		taxes: "現在の税",
		grudge: "過去の税への恨み",
		debt: "未払いの賃金",
		crown: "王室の不興",
		winter: "飢えた冬"
	},
	goal: {
		text: {
			residents: (e) => `住民${e}人`,
			citizens: (e) => `うち市民${e}%`,
			burghers: (e) => `うち富裕市民${e}%`,
			approval: (e) => `支持率${e}以上`,
			income: (e) => `毎分金貨${e}枚、借金なし`,
			hall: (e) => Y("townhall", e)
		},
		value: {
			residents: (e) => `${e}`,
			citizens: (e) => `${e}%`,
			burghers: (e) => `${e}%`,
			approval: (e) => `${e}`,
			income: (e) => `${e}`,
			hall: (e, t) => e >= t ? "完成" : "未完成"
		}
	},
	alerts: {
		fire: (e, t) => `火事${e}件：${t ? `${X("firewatch")}の火消しが向かっている` : `近くに${X("firewatch")}を建てる。火消しが火を消す`}`,
		sick: (e, t) => `病気の家${e}軒、住める人は半分：${t ? `道路で届く範囲の${X("healer")}が治す` : `家々の間に${X("healer")}を建てる`}`,
		idle: (e) => `材料待ち：${e.map((e) => `${X(e.kind)}${e.n > 1 ? `×${e.n}` : ""}に${s(e.good)}が必要`).join("、")}。作る建物を増やすか、${Z}パネルで買う`,
		remote: (e) => `${e.map((e) => `${X(e.kind)}${e.n > 1 ? `×${e.n}` : ""}`).join("、")}に働き手がいない：道路15マス以内に${i("homes")}を並べるか、近くの家まで道路を引く`,
		hungry: `食料の蓄えがなく、家々は飢えて税を納めない：${X("fishery")}をもう1棟建てるか、${Z}パネルで${s("fish")}を買う`
	},
	building: {
		beingBuilt: "建設中",
		waitingFor: "資材待ち",
		carriersBring: "運搬人が倉庫から運ぶ。町にない物は町のパネルで買う",
		builders: "大工",
		atWork: "作業中",
		workers: "働き手",
		staffed: (e, t) => `${e}/${t}人`,
		nobodyNear: (e) => `道路15マス以内に${Ie(e)}が住んでいない：もっと近くに家を並べる`,
		allTaken: "近くの人はみな仕事がある：道路15マス以内に家を増やす",
		apprentices: "入植者が市民の代わりに、4分の3の速さで働いている",
		makes: "生産",
		recipe: (e, t) => e ? `${s(e)} → ${s(t)}` : v[t].word,
		walkersOut: "巡回中",
		handedOut: "直近1分の配布",
		handedTo: (e) => `巡回先の家${e}軒へ`,
		nothing: "なし",
		nobodyNeeded: "巡回先に、手持ちの物を必要とする家がなかった",
		shelf: "いまの在庫",
		holds: "保管量",
		tools: "道具",
		none: "なし",
		noTools: "届くまで半分の速さ：鍛冶屋が作るか、町のパネルで買う",
		upkeep: "維持費",
		upkeepValue: (e) => a(e),
		condition: "状態",
		runDown: "半分の速さで、崩れるおそれもある：修繕所が直す",
		wearing: "修繕所の大工が通りかかると直す",
		fireRisk: "火災の危険",
		fireCure: "火の番所の火の番が通りかかると下がる",
		appeal: "周りの魅力度",
		work: "作業",
		running: "運営",
		help: {
			upkeep: "維持費は建っている間ずっと毎分かかります。休止中は4分の1です。",
			condition: "どんな物も傷みます。修繕所が直します。",
			hot: "かまどや炉があり、それ自体にも2マス以内の家にも火災の危険があります。",
			appeal: (e, t) => `${e}マス先までの通りの住みよさを変えます。${t ? "近くの家は住める人が減り、税も減ります。" : ""}`
		}
	},
	house: {
		household: "世帯",
		beingBuilt: "建設中",
		builders: "大工",
		waitingPlank: "板材待ち",
		closed: "閉鎖中",
		empty: "空き家",
		closedNote: "税を納めず、町役場の負担にもならない：再開すれば入植者が戻る",
		fewer: {
			sick: "病気の間は半分",
			disapproval: "町が町長を支持しない間は減る",
			street: (e) => `通りが貧しいので少ない：${e}`,
			taxed: (e) => `税率${e}%で減っている：出ていく人がいる`,
			needs: "必需品がすべてそろうまで少ない"
		},
		onFire: "火事",
		fled: "全員避難",
		sick: "病気",
		halved: "半分",
		sickNote: "1分で治るか、診療所の医師が来れば治る",
		residents: "住民",
		living: (e, t) => `${e}/${t}人`,
		pays: "納税",
		paying: (e) => a(e),
		hungry: "飢え",
		hungryNote: "飢え：食料がなく、税もない",
		could: (e) => `必需品がすべてそろえば${a(e)}`,
		worksAt: "勤め先",
		workplace: (e) => Y(e),
		nothingNearby: "近くになし",
		needs: "必需品",
		met: "✓",
		missing: "不足",
		forTier: (e) => `${y[e].people}に必要`,
		street: "通り",
		streetOf: (e, t) => `${m(e)}/${t}`,
		desirability: (e) => m(e),
		services: "公共サービス",
		rebuilding: "建て替え",
		rebuilt: "完了✓",
		shortOf: (e) => `町に${[...e.coins > 0 ? [c(e.coins)] : [], ...Object.entries(e.materials).map(([e, t]) => o(e, t))].join("、")}が足りない`,
		waitsForStore: `蓄えにそろうまで今の段階で待つ：作るか、${Z}パネルで買う`,
		rebuiltAlready: "建て替え済み：費用なしで元に戻る",
		readyFor: (e) => `${y[e].people}を迎える準備完了`,
		readyNote: "次の住民が越してくると格上げされ、そのとき建て替え費用を払う",
		safety: "危険と傷み",
		risks: "危険",
		allLow: "すべて低い",
		riskOf: {
			fire: "火災の危険",
			health: "病気の危険",
			order: "盗難の危険"
		},
		cure: {
			fire: "火の番所の火の番が下げる",
			health: "診療所の医師が下げる",
			order: "衛兵所の衛兵が下げる"
		},
		robbed: "盗難",
		times: (e) => `${e}回`,
		condition: "状態",
		runDown: "通りの魅力を下げ、崩れるおそれもある：修繕所が直す",
		wearing: "修繕所の大工が通りかかると直す",
		needsHelp: {
			1: `赤はいま必要なもの。黄は市民の家になるために必要なもので、市民の家は住める人も税も2倍です。パンだけでも小屋の税は1.5倍になります。必需品は巡回人が道路沿いに届けます。「通り」はその場所の住みよさです（市民には魅力度${n.tiers[2].appeal}が必要）。`,
			2: `赤はいま必要なもので、欠けると入植者に戻ります。黄は富裕市民の町屋敷になるために必要なもので、魅力度${n.tiers[3].appeal}の通りと、火の番所、診療所、衛兵所すべての巡回が条件です。`,
			3: "赤はいま必要なもので、欠けると市民に戻ります。"
		},
		safetyHelp: "どの家も火事、病気、盗難の危険が少しずつ高まります。対応する施設の巡回人が通りかかると下がります。",
		summary: (e) => `住民${e}人`
	},
	park: {
		worth: Qe,
		part: {
			ground: (e) => e.capped ? "地面（効くのはここまで）" : "地面",
			ways: () => "通りからの入口",
			prop: (e) => O[e.prop].noun.word
		},
		size: "広さ",
		sizeOf: (e, t) => `${e}マス・美しさ${t}`,
		madeOf: "内訳",
		parts: (e) => e.map((e) => `${e.label}${e.value}`).join("、") || "まだなし",
		streets: "周りの通り",
		ways: "通りからの入口",
		waysIn: (e) => `${e}${e > 2 ? "（有効は2つまで）" : ""}`,
		none: "なし",
		noWays: "砂利道か石畳の広場を道路までつなぐ：1つにつき+1.5、有効は2つまで",
		furnishings: "有効な調度品",
		furnished: (e, t) => `${e}/${t}`,
		crowded: (e) => `${e}個多すぎる：有効なのは公園2マスにつき1個なので、地面を広げる`,
		nicerWith: "あるとよい物",
		missing: (e) => e.map((e) => O[e].noun.word).join("、"),
		upkeep: "維持費",
		upkeepValue: (e) => a(e)
	},
	ruin: {
		cause: $,
		happened: "何があったか",
		what: {
			burnt: "焼け落ちた",
			collapsed: "修繕されずに崩れ落ちた",
			derelict: "盗難のあと荒れ果てた"
		},
		appeal: "周りの魅力度",
		untilCleared: "撤去するまで続く"
	},
	tooltip: {
		building: (e) => `${Y(e.kind, e.level)}・${e.state}${e.works ? `・${Y(e.kind, e.works.level)}に改築中、${e.works.percent}%完成` : ""}`,
		bulldozeBuilding: (e, t, n) => `${Y(e, t)}・${n}`,
		hallStays: "町役場は撤去できない",
		bulldozeHome: (e, t) => `${y[e].home.word}・${t}`,
		homeClosed: (e) => `${y[e].home.word}・閉鎖中`,
		home: (e) => `${y[e.tier].home.word}・住民${e.residents}人・魅力度${e.desirability}${e.burning ? "・火事！" : e.sick ? "・病気" : ""}`,
		ruin: (e) => `廃墟・${$[e]}・撤去で片づく`,
		park: (e, t) => `公園・${"prop" in e ? O[e.prop].noun.word : D[e.ground].noun.word}${t ? `・${t.cells}マス・${Qe(t.value, t.reach)}` : ""}`,
		placeLocked: (e, t) => `${Y(e)}・${u(J, t)}`,
		placeNoRoom: (e) => `${Y(e)}・ここには置けない`,
		placeProblem: (e, t) => `${Y(e)}・${t}`,
		placeCost: (e, t) => `${Y(e)}・${G(t)}`,
		pave: (e) => `舗装・1マス${c(e.coins)}と${o("stone", e.stone)}・歩くのが速くなる`,
		desirability: (e) => `魅力度${e}`,
		cancel: "ここで離すと取り消し",
		homesWorth: (e) => e > 0 ? `・食料が届けば${a(e, !0)}` : "・税より運営費がかかる：上等な家ほど税が多い",
		homes: (e, t) => `住宅・1軒${G(e)}${t ?? "・道路沿いに並べる"}`,
		road: (e) => `道路・1マス${c(e)}`,
		roadStroke: (e, t) => `道路${e}マス・${G(t)}`,
		homesStroke: (e, t, n) => `家${e}軒・${G(t)}${n}`,
		paveStroke: (e, t) => `舗装${e}マス・${G(t)}`,
		groundStroke: (e, t, n) => `${D[e].noun.word}${t}マス・${G(n)}`,
		ground: (e, t, n) => `${D[e].noun.word}・${G(t)}${n === null ? "" : `・公園の魅力度${m(n)}`}`,
		prop: (e, t, n) => `${O[e].noun.word}・${G(t)}${n ? `・公園の魅力度${m(n.value)}${n.before === null ? "" : `（現在${m(n.before)}）`}` : ""}${n?.crowded ? "・置きすぎ" : ""}`,
		propNeedsPark: (e) => `${O[e].noun.word}・先に公園の地面を敷く`,
		removeProp: (e) => `${O[e].noun.word}を撤去`,
		removeGround: (e) => `${D[e].noun.word}を撤去`,
		workedFace: (e) => `${e ? "鉱石" : "石材"}の掘り跡・撤去で片づく`,
		rock: (e, t) => `${e ? "鉱石" : "石材"}・残り${t}`,
		walkersReach: (e) => `巡回人は入口から道路${e}マスまで届く`,
		workersFrom: "働き手は道路15マス以内の家から来る",
		residentsWalk: "住民は道路15マス以内の職場へ歩く"
	}
}, et = {
	locale: "ja",
	format: {
		signed: m,
		grouping: ce,
		and: oe,
		or: se
	},
	...A,
	cost: G,
	salvage: K,
	amount: Ee,
	chronicle: ke,
	ended: Ae,
	notice: Me,
	lock: J,
	needsRank: je,
	commands: Ne,
	toolbar: Pe,
	mapViews: Fe,
	guide: be,
	view: $e,
	page: Ce
};
export { et as ja };
