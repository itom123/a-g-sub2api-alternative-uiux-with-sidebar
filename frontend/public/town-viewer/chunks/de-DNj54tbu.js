import { K as e, R as t, U as n, a as r, b as ee, i as te, l as ne, n as re, o as ie, r as i, s as ae, t as oe, u as se, z as ce } from "./wording-Dqho1CJ2.js";
// inkline/src/i18n/de/grammar.ts
var le = new Intl.PluralRules("de"), ue = new Intl.ListFormat("de", { type: "conjunction" }), de = new Intl.ListFormat("de", { type: "disjunction" }), fe = new Intl.NumberFormat("de"), pe = new Intl.NumberFormat("de", { maximumFractionDigits: 1 }), me = {
	nom: 0,
	acc: 1,
	dat: 2,
	gen: 3
}, he = (e) => /(s|ß|x|z|sch)$/.test(e) ? `${e}es` : `${e}s`, a = (e, t, n = he(e)) => ({
	one: e,
	other: t,
	gender: "m",
	genitive: n,
	oblique: e
}), o = (e, t, n = he(e)) => ({
	one: e,
	other: t,
	gender: "n",
	genitive: n,
	oblique: e
}), s = (e, t) => ({
	one: e,
	other: t,
	gender: "f",
	genitive: e,
	oblique: e
}), ge = (e) => /[ns]$/.test(e) ? e : `${e}n`, c = (e, t = "nom", n = !1) => n ? t === "dat" ? ge(e.other) : e.other : t === "nom" ? e.one : t === "gen" ? e.genitive : e.oblique, _e = (e, t, n = "nom") => c(t, n, le.select(e) !== "one"), l = (e, t, n = "nom") => `${e} ${_e(e, t, n)}`, ve = {
	m: [
		"der",
		"den",
		"dem",
		"des"
	],
	f: [
		"die",
		"die",
		"der",
		"der"
	],
	n: [
		"das",
		"das",
		"dem",
		"des"
	],
	pl: [
		"die",
		"die",
		"den",
		"der"
	]
}, ye = {
	m: [
		"ein",
		"einen",
		"einem",
		"eines"
	],
	f: [
		"eine",
		"eine",
		"einer",
		"einer"
	],
	n: [
		"ein",
		"ein",
		"einem",
		"eines"
	]
}, be = [
	"keine",
	"keine",
	"keinen",
	"keiner"
], u = (e, t = "nom", n = !1) => ve[n ? "pl" : e.gender][me[t]], xe = (e, t = "nom") => ye[e.gender][me[t]], Se = (e, t = "nom", n = !1) => n ? be[me[t]] : `k${ye[e.gender][me[t]]}`, Ce = (e, t = !1) => t ? "keine" : e.gender === "m" ? "keiner" : e.gender === "f" ? "keine" : "keines", d = (e, t = "nom", n = !1) => `${u(e, t, n)} ${c(e, t, n)}`, f = (e, t = "nom") => `${xe(e, t)} ${c(e, t)}`, p = (e, t = "nom", n = !1) => `${Se(e, t, n)} ${c(e, t, n)}`, we = {
	"an dem": "am",
	"an das": "ans",
	"in dem": "im",
	"in das": "ins",
	"zu dem": "zum",
	"zu der": "zur",
	"von dem": "vom",
	"bei dem": "beim"
}, Te = (e, t, n, r = !1) => {
	let ee = `${e} ${u(n, t, r)}`;
	return we[ee] ?? ee;
}, m = (e, t, n, r = !1) => `${Te(e, t, n, r)} ${c(n, t, r)}`, Ee = {
	m: [
		"er",
		"ihn",
		"ihm",
		"seiner"
	],
	f: [
		"sie",
		"sie",
		"ihr",
		"ihrer"
	],
	n: [
		"es",
		"es",
		"ihm",
		"seiner"
	],
	pl: [
		"sie",
		"sie",
		"ihnen",
		"ihrer"
	]
}, h = (e, t = "nom", n = !1) => Ee[n ? "pl" : e.gender][me[t]], g = (e, t, n = "nom", r = !1) => `${e.gender === "f" ? "ihr" : "sein"}${Se(t, n, r).slice(4)} ${c(t, n, r)}`, De = {
	none: {
		m: [
			"er",
			"en",
			"em",
			"en"
		],
		f: [
			"e",
			"e",
			"er",
			"er"
		],
		n: [
			"es",
			"es",
			"em",
			"en"
		],
		pl: [
			"e",
			"e",
			"en",
			"er"
		]
	},
	the: {
		m: [
			"e",
			"en",
			"en",
			"en"
		],
		f: [
			"e",
			"e",
			"en",
			"en"
		],
		n: [
			"e",
			"e",
			"en",
			"en"
		],
		pl: [
			"en",
			"en",
			"en",
			"en"
		]
	},
	a: {
		m: [
			"er",
			"en",
			"en",
			"en"
		],
		f: [
			"e",
			"e",
			"en",
			"en"
		],
		n: [
			"es",
			"es",
			"en",
			"en"
		],
		pl: [
			"en",
			"en",
			"en",
			"en"
		]
	}
}, _ = (e, t, n = "nom", r = "none", ee = !1) => `${e}${De[r][ee ? "pl" : t.gender][me[n]]}`, Oe = [
	"null",
	"ein",
	"zwei",
	"drei",
	"vier",
	"fünf",
	"sechs",
	"sieben",
	"acht",
	"neun",
	"zehn",
	"elf",
	"zwölf"
], ke = (e) => Oe[e] ?? `${e}`, Ae = (e, t, n = "nom") => e === 0 ? p(t, n) : e === 1 ? f(t, n) : `${ke(e)} ${c(t, n, !0)}`, v = (e) => e.charAt(0).toLocaleUpperCase("de") + e.slice(1), je = (e) => ue.format(e), Me = (e) => de.format(e), Ne = (e) => pe.format(e), Pe = (e) => fe.format(e), y = (e) => `${e}\u00a0%`, b = (e) => `${e > 0 ? "+" : e < 0 ? "−" : ""}${Math.abs(e)}`, x = (e, t) => ({
	noun: e,
	blurb: t
}), S = {
	1: {
		people: a("Siedler", "Siedler"),
		home: s("Siedlerhütte", "Siedlerhütten")
	},
	2: {
		people: a("Bürger", "Bürger"),
		home: o("Bürgerhaus", "Bürgerhäuser")
	},
	3: {
		people: a("Patrizier", "Patrizier"),
		home: o("Patrizierhaus", "Patrizierhäuser")
	}
}, Fe = o("Rathaus", "Rathäuser"), Ie = {
	townhall: [
		x(Fe, "das Herz des Ortes: Lager, Steuern und ein Läufer mit Vorräten"),
		x(o("Gildenhaus", "Gildenhäuser"), `${f(Fe)} mit Uhrturm: fasst doppelt so viel, schickt mehr Träger, sein Läufer geht weiter, und es verwaltet den Ort um ein Zehntel billiger`),
		x(a("Stadtpalast", "Stadtpaläste", "Stadtpalastes"), "ein Kuppelbau für die Stadt: fasst am meisten, schickt die meisten Träger, sein Läufer geht am weitesten, und er verwaltet den Ort um ein Fünftel billiger")
	],
	warehouse: [x(o("Lagerhaus", "Lagerhäuser"), "lagert Waren näher dort, wo sie entstehen und gebraucht werden"), x(a("Packhof", "Packhöfe"), "ein Ladehof mit Kran: fasst mehr als doppelt so viel und schickt zwei Träger mehr")],
	granary: [x(a("Kornspeicher", "Kornspeicher"), "lagert Nahrung und hält Fisch und Brot fünfmal so lange frisch")],
	lumberjack: [x(s("Holzfällerhütte", "Holzfällerhütten"), "fällt ausgewachsene Bäume in der Nähe für Holz")],
	forester: [x(s("Försterei", "Förstereien"), "pflanzt Bäume auf freiem Boden in der Nähe")],
	quarry: [x(a("Steinbruch", "Steinbrüche"), "bricht Steine aus den Felsen in der Nähe"), x(s("Steinhauerei", "Steinhauereien"), "ein Ladebaum und eine Steinmetzhütte: bricht abgebauten Fels weiter in vollem Tempo, nicht zu einem Drittel; ein staubigerer Nachbar")],
	mine: [x(o("Bergwerk", "Bergwerke"), "fördert Erz aus einem Vorkommen in der Nähe")],
	fishery: [x(s("Fischerei", "Fischereien"), "fängt Fisch; braucht ein eigenes Stück Wasser im Umkreis von zwei Feldern")],
	smokehouse: [x(s("Räucherei", "Räuchereien"), "räuchert Fisch, der sich dann den ganzen Winter hält")],
	sawmill: [x(o("Sägewerk", "Sägewerke"), "sägt Holz zu Brettern")],
	smithy: [x(s("Schmiede", "Schmieden"), "schmiedet Erz zu Werkzeug")],
	farm: [x(a("Bauernhof", "Bauernhöfe"), "bestellt die Äcker ringsum und erntet den Weizen"), x(a("Gutshof", "Gutshöfe"), "eine Scheune und ein Taubenschlag: eine dritte Hand erntet dieselben Äcker anderthalbmal so schnell")],
	mill: [x(s("Mühle", "Mühlen"), "mahlt Weizen zu Mehl")],
	bakery: [x(s("Bäckerei", "Bäckereien"), "backt Mehl zu Brot"), x(s("Großbäckerei", "Großbäckereien"), "ein zweiter Ofen und ein dritter Bäcker: Brot alle vier Sekunden statt alle sechs")],
	sheep: [x(s("Schäferei", "Schäfereien"), "schert Schafe für Wolle")],
	weaver: [x(s("Weberei", "Webereien"), "webt Wolle zu Tuch")],
	carpenter: [x(s("Tischlerei", "Tischlereien"), `baut Möbel aus Brettern, für ${d(S[3].home, "acc", !0)}`)],
	market: [x(a("Markt", "Märkte", "Marktes"), "ein Läufer bringt Fisch, Brot, Tuch und Möbel zu den Häusern, an denen er vorbeikommt"), x(s("Markthalle", "Markthallen"), "eine überdachte Halle: Ihr Läufer geht weiter und öfter, und die Straße ringsum wird feiner")],
	chapel: [x(s("Kapelle", "Kapellen"), "ein Läufer bringt den Glauben zu den Häusern, an denen er vorbeikommt"), x(s("Kirche", "Kirchen"), "eine Kirche mit Turm: Ihr Priester geht weiter und öfter, und die Straßen ringsum werden die feinsten")],
	firewatch: [x(s("Feuerwache", "Feuerwachen"), "ein Brandwächter prüft Häuser und Werkstätten am Weg auf Feuer; Feuerwehrleute eilen zu jedem Brand"), x(o("Spritzenhaus", "Spritzenhäuser"), "ein Glockenturm und eine Spritze: Sein Brandwächter geht weiter und öfter, und vier Feuerwehrleute rücken aus statt zwei")],
	healer: [x(s("Baderstube", "Baderstuben"), "ein Bader besucht die Häuser am Weg und heilt die Kranken")],
	hospital: [x(o("Spital", "Spitäler"), "die Ärzte kommen öfter und gehen weiter")],
	watchhouse: [x(o("Wachhaus", "Wachhäuser"), "ein Büttel geht durch die Straßen und hält in den Häusern am Weg Ordnung")],
	builder: [x(a("Bauhof", "Bauhöfe"), "ein Maurer bessert Häuser und Gebäude am Weg aus, mit Brettern und Steinen")]
}, C = (e, t = 0) => {
	let n = Ie[e];
	return n[Math.max(0, Math.min(t, n.length - 1))] ?? n[0];
}, Le = (e, t = {
	one: e.one,
	other: e.other
}) => ({
	...e,
	name: e.other,
	many: !0,
	unit: t
}), w = (e, t = {
	one: e.one,
	other: e.one
}) => ({
	...e,
	name: e.one,
	many: !1,
	unit: t
}), T = {
	wood: w(o("Holz", "Hölzer")),
	planks: Le(o("Brett", "Bretter")),
	stone: Le(a("Stein", "Steine")),
	ore: w(o("Erz", "Erze")),
	tools: w(o("Werkzeug", "Werkzeuge"), {
		one: "Werkzeug",
		other: "Werkzeuge"
	}),
	fish: w(a("Fisch", "Fische"), {
		one: "Fisch",
		other: "Fische"
	}),
	smoked: w(a("Räucherfisch", "Räucherfische"), {
		one: "Räucherfisch",
		other: "Räucherfische"
	}),
	wheat: w(a("Weizen", "Weizen")),
	flour: w(o("Mehl", "Mehle")),
	bread: w(o("Brot", "Brote"), {
		one: "Brot",
		other: "Brote"
	}),
	wool: w(s("Wolle", "Wollen")),
	cloth: w(o("Tuch", "Tuche")),
	furniture: Le(o("Möbel", "Möbel"), {
		one: "Möbelstück",
		other: "Möbel"
	})
}, Re = (e, t, n = !1) => {
	let r = T[e];
	return t === 1 || r.unit.one === r.unit.other ? `${t} ${t === 1 ? r.unit.one : r.unit.other}` : `${t} ${n && !/[ns]$/.test(r.unit.other) ? `${r.unit.other}n` : r.unit.other}`;
}, ze = [
	a("Weiler", "Weiler"),
	o("Dorf", "Dörfer"),
	o("Städtchen", "Städtchen"),
	s("Stadt", "Städte")
], E = (e) => ze[Math.max(0, Math.min(e, ze.length - 1))] ?? ze[0], D = (e, t = e) => ({
	name: e,
	stem: t
}), Be = {
	small: D("klein"),
	medium: D("mittel", "mittelgroß"),
	large: D("groß")
}, Ve = {
	rich: {
		...D("reich"),
		blurb: "dichte Wälder, viel Stein und Erz, zwei Seen, eine volle Kasse"
	},
	fair: {
		...D("ordentlich"),
		blurb: "genug von allem, wenn nichts verschwendet wird"
	},
	harsh: {
		...D("karg"),
		blurb: "lichte Wälder, wenig Stein, ein einziges Erzvorkommen, ein einziger See"
	}
}, He = o("Land", "Länder"), O = {
	mild: D("mild"),
	normal: D("normal"),
	hard: D("hart")
}, k = a("Winter", "Winter"), A = {
	lawn: x(a("Rasen", "Rasen"), "Gras, auf dem sich ein Park anlegen lässt"),
	flowers: x(o("Blumenbeet", "Blumenbeete"), "bepflanzte Rabatten: hübscher als Rasen"),
	path: x(a("Kiesweg", "Kieswege"), "ein Spazierweg durch den Park"),
	square: x(a("Pflasterplatz", "Pflasterplätze"), "Pflastersteine, auf denen eine Statue oder ein Brunnen stehen kann")
}, j = {
	lamp: x(s("Laterne", "Laternen"), "ein eiserner Laternenpfahl am Weg"),
	fountain: x(a("Brunnen", "Brunnen"), "ein Steinbecken mit frischem Wasser"),
	statue: x(s("Statue", "Statuen"), "ein Gründer aus Stein, der Stolz des Parks")
}, Ue = {
	food: "Nahrung",
	bread: "Brot",
	cloth: "Tuch",
	faith: "Glaube",
	furniture: "Möbel"
}, We = {
	townhall: "Rathaus",
	warehouse: "Lager",
	granary: "Speicher",
	lumberjack: "Holz",
	forester: "Forst",
	quarry: "Steinbruch",
	mine: "Gruben",
	fishery: "Fischer",
	smokehouse: "Räucher",
	sawmill: "Säger",
	smithy: "Schmiede",
	farm: "Bauern",
	mill: "Mühlen",
	bakery: "Bäcker",
	sheep: "Schäfer",
	weaver: "Weber",
	market: "Markt",
	chapel: "Kapellen",
	firewatch: "Brand",
	healer: "Bader",
	hospital: "Spital",
	watchhouse: "Büttel",
	builder: "Maurer",
	carpenter: "Tischler"
}, Ge = [
	{
		end: "Gasse",
		at: "in der"
	},
	{
		end: "Straße",
		at: "in der"
	},
	{
		end: "Zeile",
		at: "in der"
	},
	{
		end: "Weg",
		at: "im"
	},
	{
		end: "Winkel",
		at: "im"
	},
	{
		end: "Steig",
		at: "am"
	}
], Ke = {
	end: "Platz",
	at: "auf dem"
}, qe = (e) => e.kind === "townhall" ? Ke : Ge[e.way % Ge.length] ?? Ke, Je = (e, t) => `${e}${t.charAt(0).toLocaleLowerCase("de")}${t.slice(1)}`, Ye = (e) => e === null ? "der Ortsrand" : Je(We[e.kind], qe(e).end), M = (e) => e === null ? "am Ortsrand" : `${qe(e).at} ${Ye(e)}`, Xe = {
	kind: {
		title: (e, t = 0) => v(C(e, t).noun.one),
		name: (e, t = 0) => C(e, t).noun.one,
		blurb: (e, t = 0) => C(e, t).blurb
	},
	good: { name: (e) => T[e].name },
	tier: {
		people: (e) => S[e].people.other,
		home: (e) => S[e].home.one
	},
	rank: (e) => E(e).one,
	size: (e) => Be[e].name,
	land: {
		name: (e) => Ve[e].name,
		blurb: (e) => Ve[e].blurb
	},
	winter: (e) => O[e].name,
	ground: {
		title: (e) => v(A[e].noun.one),
		name: (e) => A[e].noun.one,
		blurb: (e) => A[e].blurb
	},
	prop: {
		title: (e) => v(j[e].noun.one),
		name: (e) => j[e].noun.one,
		blurb: (e) => j[e].blurb
	},
	need: (e) => Ue[e],
	place: Ye
}, Ze = (e, t) => C(e, t).noun, Qe = (e, t = "nom", n = 0) => ae(e, c(Ze(e, n), t)), $e = (e, t = "nom", n = 0) => ae(e, c(Ze(e, n), t, !0)), N = (e, t = "nom", n = 0) => `${u(Ze(e, n), t)} ${Qe(e, t, n)}`, et = (e, t = "nom", n = 0) => `${u(Ze(e, n), t, !0)} ${$e(e, t, n)}`, P = (e, t = "nom", n = 0) => `${xe(Ze(e, n), t)} ${Qe(e, t, n)}`, tt = (e, t, n, r = 0) => `${Te(e, t, Ze(n, r))} ${Qe(n, t, r)}`, nt = (e, t = 0) => N(e, "gen", t), F = (e) => T[e], I = (e, t = "nom") => {
	let n = c(F(e), t, F(e).many);
	return n === F(e).name ? ie(e) : ie(e, n);
}, rt = (e, t = "nom") => `${u(F(e), t, F(e).many)} ${I(e, t)}`, it = (e, t) => {
	let n = t === 1 ? F(e).unit.one : F(e).unit.other;
	return `${t} ${n === F(e).name ? ie(e) : ie(e, n)}`;
}, L = te, at = se, ot = r("tippe", "klicke"), st = r("Tippe", "Klicke"), ct = (e, t, n) => T[e].many ? n : t, lt = (e) => `${I(e)} ${ct(e, "wird", "werden")} knapp`, ut = C("townhall").noun, dt = (e) => E(e), ft = S[1].people, R = S[2].people, pt = a("Einwohner", "Einwohner"), mt = o("Fenster", "Fenster"), ht = s("Straße", "Straßen"), gt = a("Brandwächter", "Brandwächter"), _t = a("Feuerwehrmann", "Feuerwehrleute"), vt = a("Maurer", "Maurer"), yt = a("Büttel", "Büttel"), bt = `${L("speed")} lässt die Zeit schneller laufen.`, xt = "Bauen", St = {
	founding: "Gründung",
	standing: "Den Ort erhalten",
	citizens: "Bürger gewinnen",
	governing: "Regieren"
}, Ct = {
	homes: {
		action: `Nimm ${L("homes")} und ziehe entlang der grauen Straße um ${d(ut, "acc")}${r(`, dann tippe auf ${xt}`, "")}.`,
		why: `${ft.other} ziehen in Häuser, die an einer Straße liegen, und jedes Haus zahlt Steuern: die Einnahmen des Ortes.`,
		goal: "ein Haus steht"
	},
	road: {
		action: `Nimm ${L("road")} und ziehe von der Straße ${m("an", "dat", ut)} eine neue zum Wasser.`,
		why: `Jedes Gebäude braucht eine Straße an der Mitte einer seiner Seiten, sonst erreicht es niemand. Als Nächstes kommt ${N("fishery")}, und ${h(C("fishery").noun)} braucht Wasser in der Nähe.`,
		goal: "eine Straße bis auf zwei Felder ans Wasser reicht"
	},
	fishery: {
		action: `${st} auf ${Qe("fishery", "acc")} und setze ${h(C("fishery").noun, "acc")} an diese Straße, höchstens zwei Felder vom Wasser entfernt.`,
		why: `${ft.other} essen ${I("fish", "acc")}. Der Ort hat anfangs ein wenig davon, und im Lager ${ct("fish", "verdirbt", "verderben")} ${I("fish")}.`,
		goal: `${P("fishery")} steht`
	},
	look: {
		action: `Nimm ${L("select")} und ${ot} auf ${N("fishery", "acc")}, um ${g(C("fishery").noun, mt, "acc")} zu öffnen.`,
		why: "Ein Gebäude braucht Arbeiter aus Häusern im Umkreis von 15 Straßenfeldern; sein Fenster zeigt, wie viele es hat und was es bremst. Der Arbeitszähler oben zählt alle zusammen.",
		goal: "du das Fenster eines Gebäudes öffnest"
	},
	lumberjack: {
		action: `Baue ${P("lumberjack", "acc")} an einer Straße neben den Bäumen.`,
		why: `${lt("planks")}, und jedes Haus und Gebäude kostet ${ct("planks", "etwas", "welche")}. Aus ${I("wood", "dat")} entstehen ${I("planks")}.`,
		goal: `${P("lumberjack")} steht`
	},
	sawmill: {
		action: `Baue ${P("sawmill", "acc")} an einer Straße ${tt("bei", "dat", "lumberjack")}.`,
		why: `Waren entstehen in Ketten: ${v(N("lumberjack"))} liefert ${I("wood", "acc")}, und ${N("sawmill")} sägt daraus ${I("planks", "acc")}. Träger bringen die Waren über die Straßen hin und her.`,
		goal: `${P("sawmill")} steht`
	},
	term: {
		action: `Öffne das Fenster ${L("town")} und lies die Ziele ganz oben.`,
		why: `Erreichst du sie, steigt der Ort ${m("von", "dat", dt(0))} ${m("zu", "dat", dt(1))}, ${m("zu", "dat", dt(2))} und ${m("zu", "dat", dt(3))} auf, jedes Mal mit einem Lohn der Krone. ${L("pause")} hält die Uhr an, wenn du nachdenken willst.`,
		goal: "du das Fenster des Ortes öffnest"
	},
	grow: {
		action: "Lege weitere Straßen und Häuser an, bis zehn Häuser stehen.",
		why: `Mehr Leute zahlen mehr Steuern und schalten neue Gebäude unter ${L("build")} frei. Der Ratgeber fragt nach einem Gebäude erst, wenn der Ort es braucht.`,
		goal: "10 Häuser stehen"
	},
	quarry: {
		action: `Baue ${P("quarry", "acc")} an einer Straße neben den hellen Felsen.`,
		why: `${lt("stone")}, und die Werkstätten, die ${R.other} brauchen, kosten ${ct("stone", "etwas", "welche")}. Die dunklen Felsen sind ${I("ore")}, für später.`,
		goal: `${P("quarry")} steht`
	},
	cloth: {
		action: `Baue ${P("sheep", "acc")} und ${P("weaver", "acc")} an Straßen nahe beieinander.`,
		why: `Mit ${I("bread", "dat")}, ${I("cloth", "dat")} und Glauben wird ein Haus ${m("zu", "dat", S[2].home)}. ${v(N("sheep"))} schert ${I("wool", "acc")}, und ${N("weaver")} webt daraus ${I("cloth", "acc")}.`,
		goal: `${P("sheep")} und ${P("weaver")} stehen`
	},
	chapel: {
		action: `Baue ${P("chapel", "acc")} an einer Straße zwischen den Häusern.`,
		why: `Glaube ist das zweite Bedürfnis. Der Läufer ${nt("chapel")} bringt ihn zu den Häusern an seinem Weg, und ${N("chapel")} macht ${g(C("chapel").noun, ht, "acc")} wohnlicher.`,
		goal: `${P("chapel")} steht`
	},
	wheat: {
		action: `Baue ${P("farm", "acc")} und ${P("mill", "acc")}.`,
		why: `${I("bread")} ist das dritte Bedürfnis und die längste Kette: ${v(N("farm"))} baut ${I("wheat", "acc")} an, und ${N("mill")} mahlt daraus ${I("flour", "acc")}.`,
		goal: `${P("farm")} und ${P("mill")} stehen`
	},
	bakery: {
		action: `Baue ${P("bakery", "acc")} ${tt("bei", "dat", "mill")}.`,
		why: `${v(h(C("bakery").noun))} backt aus ${rt("flour", "dat")} ${nt("mill")} ${I("bread", "acc")}. Schon ${f(S[1].home)} mit ${I("bread", "dat")} auf dem Tisch zahlt die Hälfte mehr.`,
		goal: `${P("bakery")} steht`
	},
	citizens: {
		action: `Nimm ${L("select")} und ${ot} auf ein Haus, um zu sehen, was ihm noch für ${R.other} fehlt.`,
		why: `Mit ${I("bread", "dat")}, ${I("cloth", "dat")}, Glauben und einer Straße mit Wohnwert 5 wächst ein Haus, sobald das Lager ${rt("planks", "acc")} und ${I("stone", "acc")} dafür hergibt. Sein Fenster zeigt, was fehlt.`,
		goal: `das erste Haus ${R.other} beherbergt`
	},
	goals: {
		action: `Öffne das Fenster ${L("town")}, um zu sehen, wie nah die Ziele sind.`,
		why: `Die ersten ${R.other} sind eingezogen, und jeder Rang verlangt einen größeren Anteil von ihnen.`,
		goal: "du das Fenster des Ortes öffnest"
	},
	ranks: {
		action: `Erfülle alle Ziele im Fenster ${L("town")}, um den Rang des Ortes zu heben.`,
		why: `Halte sie zwei Minuten, und der Ort steigt auf, bis ${m("zu", "dat", dt(3))}. Ab dem Rang ${dt(2).one} gibt es Ausbauten für ${N("market", "acc")} und ${N("chapel", "acc")}. Der Ratgeber meldet sich, wenn etwas dich braucht.`,
		goal: `der Ort ${f(dt(3))} ist`
	},
	crown: {
		action: "Schicke der Krone, was sie verlangt, mit dem Knopf „Senden“ an ihrer Forderung oben.",
		why: "Sie zahlt in Talern. Eine unbeantwortete Forderung kostet eine Strafe, und drei verpasste in Folge beenden deine Amtszeit.",
		goal: "die Waren gesandt sind"
	},
	winter: {
		action: `Baue ${P("granary", "acc")} oder ${P("smokehouse", "acc")}, bevor der Winter kommt.`,
		why: `Im Winter fängt man weniger, die Häuser essen mehr, und ${I("fish")} ${ct("fish", "verdirbt", "verderben")} im Lager. ${v(P("granary"))} hält ${h(T.fish, "acc", T.fish.many)} fünfmal so lange frisch, und ${I("smoked")} hält sich den ganzen Winter.`,
		goal: `${P("granary")} oder ${P("smokehouse")} steht`
	},
	tools: {
		action: `Stelle im Fenster ${L("town")} unter Waren und Handel ${I("tools", "acc")} auf Kaufen.`,
		why: `Werkstätten verbrauchen ${I("tools", "acc")}, und nur ${P("smithy")} stellt ${h(T.tools, "acc", T.tools.many)} her; ${h(C("smithy").noun)} öffnet ab ${l(10, R, "dat")}.`,
		goal: `der Ort ${I("tools", "acc")} kauft oder ${P("smithy")} steht`
	},
	forester: {
		action: `Baue ${P("forester", "acc")} neben ${N("lumberjack", "dat")}.`,
		why: `${v(N("lumberjack", "dat"))} gehen die Bäume aus, und ${P("forester")} pflanzt ${h(C("lumberjack").noun, "dat")} neue.`,
		goal: `${P("forester")} steht`
	},
	firewatch: {
		action: `Baue ${P("firewatch", "acc")} an einer Straße zwischen den Häusern.`,
		why: `Holzhütten fangen Feuer, und ein Brand greift auf die Nachbarn über. ${v(g(C("firewatch").noun, gt))} hält die Gefahr gering, und ${g(C("firewatch").noun, _t, "nom", !0)} löschen Brände. Die ${at("fire")} zeigt die Gefahr.`,
		goal: `${P("firewatch")} steht`
	},
	builder: {
		action: `Baue ${P("builder", "acc")} bei den abgenutzten Gebäuden.`,
		why: `Ein heruntergekommenes Gebäude arbeitet im halben Tempo und kann einstürzen. ${v(g(C("builder").noun, vt))} bessert aus, woran er vorbeikommt, mit ${I("planks", "dat")} und ${I("stone", "dat")}. Die ${at("condition")} zeigt ihren Zustand.`,
		goal: `${P("builder")} steht`
	},
	market: {
		action: `Baue ${P("market", "acc")} zwischen den Häusern, die am weitesten ${m("von", "dat", ut)} entfernt sind.`,
		why: `Manche Häuser liegen außer Reichweite des Läufers ${m("von", "dat", ut)}, der nur 20 Straßenfelder weit kommt, und bekommen keine Nahrung. Der Läufer ${P("market", "gen")} trägt sie weiter.`,
		goal: `${P("market")} steht`
	},
	markethall: {
		action: `${st} auf ${N("market", "acc")} (der goldene Pfeil darüber) und beginne in ${g(C("market").noun, mt, "dat")} den Ausbau ${tt("zu", "dat", "market", 1)}.`,
		why: `Manche Häuser liegen jenseits jedes Läufers mit Nahrung. Der Läufer ${P("market", "gen", 1)} geht weiter und öfter, ohne den Unterhalt ${xe(C("market").noun, "gen")} ${_("zweit", C("market").noun, "gen", "a")} ${Qe("market", "gen")}.`,
		goal: `${P("market", "nom", 1)} steht`
	},
	street: {
		action: `Hebe die Straße dieses Hauses auf Wohnwert 5: Setze ${P("chapel", "acc")}, ${P("market", "acc")} oder einen Park in die Nähe, und halte Werkstätten fern.`,
		why: `Es hat ${I("bread", "acc")}, ${I("cloth", "acc")} und Glauben, aber ${R.other} wohnen nur an einer ordentlichen Straße. Die ${at("appeal")} zeigt den Wohnwert.`,
		goal: `ein Haus an einer feinen Straße ${R.other} beherbergt`
	},
	carpenter: {
		action: `Baue ${P("carpenter", "acc")}: ${v(h(C("carpenter").noun))} macht ${I("furniture", "acc")} aus ${I("planks", "dat")}.`,
		why: `${S[3].people.other} wohnen in ${c(S[3].home, "dat", !0)}, und ${f(S[3].home)} braucht ${I("furniture", "acc")}: zwei Stück für den Aufstieg und ab und zu ein neues ${tt("von", "dat", "market")}, um es zu bleiben. Sie zahlen am meisten und beherbergen die meisten Leute.`,
		goal: `${P("carpenter")} steht`
	},
	healer: {
		action: `Baue ${P("healer", "acc")} an einer Straße zwischen den Häusern.`,
		why: `Krankheit breitet sich aus, und ein krankes Haus beherbergt nur halb so viele Leute. Der Bader ${tt("aus", "dat", "healer")} besucht die Häuser und heilt sie. Die ${at("health")} zeigt die Gefahr.`,
		goal: `${P("healer")} steht`
	},
	watchhouse: {
		action: `Baue ${P("watchhouse", "acc")} an einer Straße zwischen den Häusern.`,
		why: `Arme Straßen, halb leere Häuser und geringe Zustimmung ziehen Diebe an. ${v(g(C("watchhouse").noun, yt))} geht durch die Straßen und hält Ordnung. Die ${at("order")} zeigt die Gefahr.`,
		goal: `${P("watchhouse")} steht`
	},
	trade: {
		action: `Verkaufe im Fenster ${L("town")} unter Waren und Handel eine Ware, die sich stapelt, oder kaufe eine, die knapp wird.`,
		why: "Der Ort treibt keinen Handel, bis du es ihm sagst, und übrige Waren sind Taler, die nur darauf warten, verdient zu werden.",
		goal: "der Ort etwas verkauft oder kauft"
	},
	taxes: {
		action: `Erhöhe die Steuern im Fenster ${L("town")} ein wenig.`,
		why: `Der Ort ist zufrieden, verliert aber Taler, und die Zustimmung verträgt höhere Steuern. Über ${y(125)} bleibt ein Groll, der anhält.`,
		goal: "ein Steuersatz geändert ist"
	},
	smithy: {
		action: `Baue ${P("mine", "acc")} neben den dunklen, rostgeäderten Felsen und ${P("smithy", "acc")}.`,
		why: `${lt("tools")}, und jede Werkstatt verbraucht ${h(T.tools, "acc", T.tools.many)}. ${v(N("mine"))} fördert ${I("ore", "acc")}, und ${N("smithy")} schmiedet daraus ${I("tools", "acc")}.`,
		goal: `${P("mine")} und ${P("smithy")} stehen`
	}
}, wt = {
	homesNoPlanks: () => `Die Häuser warten auf ${I("planks", "acc")}, aber das Lager hat nichts davon.`,
	homesRising: () => `Bauleute tragen ${I("planks", "acc")} vom Lager zu den neuen Häusern, und ${ft.other} ziehen ein, sobald eines steht. ${bt}`,
	siteNoPlanks: () => `Im Lager sind ${Se(T.planks, "nom", T.planks.many)} ${I("planks")} mehr, also wartet die Baustelle: Verkaufe etwas im Fenster ${L("town")}, oder kaufe dort ${I("planks", "acc")}.`,
	siteRising: () => `Vorerst ist es eine Baustelle: Träger bringen ${I("planks", "acc")} und ${I("stone", "acc")} aus dem Lager, dann bauen die Bauleute es auf. ${bt}`,
	homesLaid: () => "Zehn Häuser sind angelegt: Die Bauleute errichten sie gerade."
}, Tt = {
	residents: (e) => `${v(N(e.kind))} gibt es ab ${l(e.needs, pt, "dat")} (jetzt ${e.now}): Lege mehr ${L("homes")} an und versorge sie mit Nahrung.`,
	citizens: (e) => `${v(N(e.kind))} gibt es ab ${l(e.needs, R, "dat")} (jetzt ${e.now}).`,
	coins: (e) => `Spare: ${v(N(e.kind))} kostet ${e.cost} Taler (jetzt ${e.now}). Häuser zahlen jede Minute Steuern.`
}, Et = (e, t) => `sobald ${rt(e)} unter ${t.below} ${ct(e, "fällt", "fallen")} (jetzt ${t.now})`, Dt = {
	chapters: St,
	steps: Ct,
	waiting: wt,
	locked: Tt,
	upcoming: {
		lumberjack: (e) => `Als Nächstes: ${P("lumberjack")} und ${P("sawmill")}, ${Et("planks", e)}.`,
		sawmill: (e) => `Als Nächstes: ${P("sawmill")}, ${Et("planks", e)}.`,
		quarry: (e) => `Als Nächstes: ${P("quarry")}, ${Et("stone", e)}.`
	}
}, Ot = (e) => Object.entries(e).filter(([, e]) => e > 0), z = (e) => [...e.coins > 0 ? [i(e.coins)] : [], ...Ot(e.materials).map(([e, t]) => re(e, t))].join(" · "), kt = (e) => {
	let t = Ot(e.back).map(([e, t]) => re(e, t)).join(", ");
	return [...e.fee === 0 ? [] : [i(-e.fee, !0)], ...t ? [`${t} zurück`] : []].join(" · ");
}, B = a("Taler", "Taler"), At = (e, t) => t ? b(e) : `${e}`, V = {
	coins: (e, t = !1) => `${At(e, t)} ${_e(Math.abs(e), B)}`,
	rate: (e, t = !1) => `${At(e, t)} ${_e(Math.abs(e), B)} pro Minute`,
	good: (e, t) => Re(e, t),
	perMinute: "/min"
}, jt = o("Haus", "Häuser"), Mt = o("Gebäude", "Gebäude"), Nt = (e, t) => {
	let n = T[e];
	return `${v(u(n, "nom", n.many))} ${_("letzt", n, "nom", "the", n.many)} ${_("freiliegend", n, "nom", "the", n.many)} ${I(e)} ${n.many ? "sind" : "ist"} ${t}`;
}, Pt = {
	founded: (e) => `Gegründet auf ${_(Be[e.size].stem, He, "dat")}, ${_(Ve[e.land].stem, He, "dat")} ${c(He, "dat")}, für eine Amtszeit von ${e.term} Minuten.`,
	nextTerm: (e) => `Amtszeit ${e.term}: Der Bürgermeister bleibt weitere ${e.minutes} Minuten im Amt.`,
	residents: (e) => `${e.mark} Einwohner.`,
	treasuryEmpty: () => "Die Kasse ist leer: Die Löhne bleiben unbezahlt.",
	uproar: () => "Im Ort herrscht Aufruhr.",
	bankrupt: () => "Bankrott: Die Krone hat dem Bürgermeister die Kasse aus der Hand genommen.",
	revolt: () => "Aufstand: Der Ort hat den Bürgermeister verjagt.",
	abandoned: () => "Verlassen: Die Leute haben den Ort aufgegeben.",
	dismissed: (e) => `Abgesetzt: Die Krone hat einen Bürgermeister ersetzt, der ${e.patience} ihrer Forderungen unbeantwortet ließ.`,
	termOver: (e) => `Amtszeit ${e.term} ist vorüber; ${d(E(e.rank))} besteht fort.`,
	goalsMet: (e) => `Alle Ziele für ${f(E(e.rank), "acc")} sind erreicht: Der Ort muss sie nur noch halten.`,
	rankReached: (e) => `Der Ort ist jetzt ${f(E(e.rank))}: Die Krone schickt ${l(e.reward, B)}.`,
	crownAsks: (e) => `Die Krone verlangt ${it(e.good, e.amount)} binnen ${Ne(e.minutes)} Minuten, für ${l(e.reward, B)}.`,
	crownUnanswered: (e) => `Die Krone wartete vergeblich auf ${it(e.good, e.amount)}: eine Strafe von ${l(e.fine, B, "dat")}.`,
	crownSent: (e) => `An die Krone gesandt: ${it(e.good, e.amount)}, für ${l(e.reward, B)}.`,
	winter: (e) => `${v(xe(k))} ${_(O[e.severity].stem, k, "nom", "a")} ${k.one}, Jahr ${e.year}: Die Äcker ruhen, und die Fischereien fangen nur ${y(e.fishing)}${e.heating ? "; die Häuser heizen, um warm zu bleiben" : ""}.`,
	spring: (e) => `Frühling im Jahr ${e.year}.`,
	winterComing: (e) => `In einer Minute kommt der Winter, und laut Almanach wird er ${O[e.severity].name}: ${e.larder} Nahrung im Lager; der Ort isst ${e.eats} pro Minute.`,
	fire: (e) => `Feuer ${M(e.place)}!`,
	fireOver: (e) => {
		let t = [...e.homes > 0 ? [Ae(e.homes, jt)] : [], ...e.buildings > 0 ? [Ae(e.buildings, Mt)] : []];
		return `Feuer ${M(e.place)}: ${t.length > 0 ? `${je(t)} verloren` : "gelöscht"}.`;
	},
	sickness: (e) => `Krankheit ${M(e.place)}: Ein Bader kann sie heilen.`,
	theftCoins: (e) => `Diebe haben ${M(e.place)} ${l(e.coins, B)} gestohlen.`,
	theftGoods: (e) => `Diebe haben ${M(e.place)} ${I(e.good, "acc")} gestohlen.`,
	derelict: (e) => `Ein Haus ${M(e.place)} stand nach den Diebstählen leer und verfällt nun.`,
	collapsed: (e) => e.kind === null ? `Ein Haus ${M(e.place)} ist eingestürzt: Niemand hat es ausgebessert.` : `${v(N(e.kind))} ${M(e.place)} ist eingestürzt: Niemand hat ${h(C(e.kind).noun, "acc")} ausgebessert.`,
	rotted: (e) => {
		let t = T.fish, n = T.bread;
		return `In dieser Minute ${e.rotted === 1 ? `ist ${f(t)} oder ${f(n)}` : `sind ${ke(e.rotted)} ${c(t, "nom", !0)} und ${c(n, "nom", !0)}`} im Lager verdorben: ${e.made === null ? `${v(P("granary"))} hält ${I("fish", "acc")} und ${I("bread", "acc")} fünfmal so lange frisch, und ${I("smoked")} verdirbt nicht` : `Der Ort erzeugt etwa ${e.made} Nahrung pro Minute und isst ${e.eaten}: Weniger ${$e("fishery")}, ${P("smokehouse")} oder der Verkauf von ${I("fish", "dat")} würde den Verderb beenden`}.`;
	},
	lastRock: (e) => e.ore ? `${Nt("ore", "abgebaut")}: Die alten Abbauwände geben noch ein wenig her, langsam. Händler verkaufen ${I("ore", "acc")} und ${I("tools", "acc")}.` : `${Nt("stone", "gebrochen")}: Die alten Abbauwände geben noch ein wenig her, langsam. Händler verkaufen ${I("stone", "acc")}.`,
	worksBegin: (e) => `Die Arbeiten ${tt("an", "dat", e.kind, e.level - 1)} beginnen: ${v(h(C(e.kind, e.level - 1).noun))} wird ${f(C(e.kind, e.level).noun)}.`,
	upgraded: (e) => `${v(N(e.kind, "nom", e.level - 1))} ist jetzt ${f(C(e.kind, e.level).noun)}.`,
	legacy: (e) => e.text
}, Ft = {
	bankrupt: "Bankrott",
	revolt: "Aufstand",
	abandoned: "Verlassen",
	dismissed: "Abgesetzt",
	over: "die Amtszeit ist vorüber"
}, It = a("Einwohner", "Einwohner"), Lt = a("Bürger", "Bürger"), Rt = {
	residents: (e) => `erst ab ${l(e.needs, It, "dat")} (der Ort hat ${e.has})`,
	citizens: (e) => `erst ab ${l(e.needs, Lt, "dat")} (der Ort hat ${e.has})`
}, zt = (e) => `der Ort muss erst ${f(E(e))} sein`, Bt = {
	locked: (e) => `${Xe.kind.title(e.kind)}: ${oe(Rt, e.lock)}`,
	pieceLocked: (e) => `${v(j[e.prop].noun.one)}: erst in einem größeren Ort`,
	noRoom: () => "Dort ist kein Platz",
	short: (e) => `Nicht genug ${e.of === "coins" ? B.other : T[e.of].name}`,
	parkFirst: () => "Lege zuerst Parkboden an",
	rockUnworked: () => "Erst ganz abbauen: Räumen lässt sich nur eine abgebaute Wand",
	hallStays: () => `${v(d(C("townhall").noun))} bleibt`,
	salvageFee: (e) => `Der Abriss kostet ${i(e.fee)}`,
	pulledDown: (e) => `${e.cancelled ? "Bau abgebrochen" : "Abgerissen"} · ${kt(e.salvage)}${e.lost > 0 ? ` (${e.lost} ${e.lost === 1 ? "fand" : "fanden"} keinen Platz im Lager)` : ""}`,
	crownSent: (e) => `Gesandt · ${i(e.reward, !0)}`,
	upgradeBlocked: (e) => `${Xe.kind.title(e.kind, e.level)}: ${zt(e.rank)}`,
	worksBegun: (e) => `${Xe.kind.title(e.kind, e.level)} · ${i(-e.coins, !0)} · Träger bringen ${z({
		coins: 0,
		materials: e.materials
	})}`
}, Vt = (e) => `${e > 0 ? "+" : ""}${e}`, Ht = (e) => `${e}`.replace(".", ","), H = (e, t = 0) => C(e, t).noun, U = (e, t = "nom") => c(T[e], t, T[e].many), W = (e, t = "acc") => h(T[e], t, T[e].many), Ut = (e, t, n) => T[e].many ? n : t, G = S[1].people, K = S[2].people, q = S[3].people, J = S[1].home, Wt = S[2].home, Gt = S[3].home, Kt = a("Einwohner", "Einwohner"), qt = o("Feld", "Felder"), Jt = o("Straßenfeld", "Straßenfelder"), Yt = a("Baum", "Bäume"), Xt = s("verpasste Forderung", "verpasste Forderungen"), Zt = (e) => `im Umkreis von ${l(e, Jt, "dat")}`, Qt = "Bauen", $t = (e, t) => ({
	lead: e,
	text: t
}), en = (e, t, n, r) => ({
	title: e,
	text: t,
	saveThen: n,
	without: r
}), tn = (e, t, n = "nom") => `${_(Be[e].stem, He, n)}, ${_(Ve[t].stem, He, n)} ${c(He, n)}`, nn = `${m("von", "dat", E(0))} ${m("zu", "dat", E(1))}, ${m("zu", "dat", E(2))} und ${m("zu", "dat", E(3))}`, rn = {
	chips: {
		goTo: (e) => `Gehe ${m("zu", "dat", H(e))}`,
		place: (e) => `Baue ${f(H(e), "acc")}`,
		build: (e) => `Baue ${f(H(e), "acc")}: ${C(e).blurb}`
	},
	ago: {
		now: "gerade eben",
		minutes: (e) => `vor ${e} min`,
		hours: (e) => `vor ${e} h`,
		yesterday: "gestern",
		days: (e) => `vor ${e} Tagen`
	},
	common: {
		close: "Schließen",
		closeEsc: "Schließen (Esc)",
		cancel: "Abbrechen",
		whatThisMeans: "Was das bedeutet",
		showWhere: "Zeig mir, wo",
		dismiss: "Verwerfen",
		coins: B.other
	},
	map: {
		place: (e) => {
			let t = H(e);
			return r(`Tippe auf eine Stelle für ${d(t, "acc")}, dann tippe erneut, um ${h(t, "acc")} zu bauen`, `Klicke, um ${f(t, "acc")} zu platzieren · Esc zum Beenden`);
		},
		layGround: (e) => {
			let t = A[e].noun;
			return r(`Ziehe ein Rechteck für ${f(t, "acc")}, dann tippe auf ${Qt}`, `Ziehe ein Rechteck für ${f(t, "acc")} · Esc zum Beenden`);
		},
		furnish: (e) => {
			let t = j[e].noun;
			return r(`Tippe auf ein Parkfeld für ${d(t, "acc")}, dann tippe erneut, um ${h(t, "acc")} aufzustellen`, `Klicke auf ein Parkfeld, um ${f(t, "acc")} aufzustellen · Esc zum Beenden`);
		},
		tapAgain: {
			remove: "erneut tippen zum Entfernen",
			build: "erneut tippen, um hier zu bauen"
		},
		overlays: "Kartenansichten",
		stroke: {
			build: Qt,
			cancel: "Abbrechen"
		}
	},
	toolbar: {
		town: {
			label: "Ort",
			title: "Ziele, Zahlen, Steuern und Handel des Ortes (T)"
		},
		more: "Teilen, Ratgeber, Speichern, Laden, neuer Ort",
		pause: "Halte den Ort an, oder lass ihn weiterlaufen (Leertaste)",
		runAt: (e, t) => `Lass den Ort mit ${e} laufen (${t})`,
		cycle: "Tempo ändern: 1×, 2×, 4×",
		run: "Den Ort laufen lassen",
		pauseNow: "Den Ort anhalten",
		runAtLast: (e) => `Den Ort mit ${e}× laufen lassen`
	},
	mapViews: {
		title: "Kartenansichten",
		help: "Färbe die Karte nach einer davon, um zu sehen, wo es dem Ort gut oder schlecht geht. Drücke die Taste erneut (oder klicke), um sie auszublenden.",
		show: (e, t) => `Ansicht „${e}“ über der Karte zeigen (${t}); noch einmal zum Ausblenden`
	},
	system: {
		share: {
			label: "Teilen",
			tip: "Teile ein Bild des Ortes, oder einen Link, den jeder öffnen kann, um zuzusehen und weiterzuspielen"
		},
		guide: {
			label: "Ratgeber",
			tip: "Schalte den Ratgeber an oder aus: Er sagt einem neuen Bürgermeister, was als Nächstes zu tun ist, und warum",
			turnOn: "Schalte den Ratgeber wieder an: ein nächster Schritt, und warum, oben im Ticker",
			turnOff: "Schalte den Ratgeber aus"
		},
		language: {
			label: "Sprache",
			tip: "Wähle die Sprache, in der der Ort zu lesen ist"
		},
		save: {
			label: "Speichern",
			tip: "Speichere den Ort in diesem Browser (er speichert sich auch alle zwei Minuten selbst)"
		},
		load: {
			label: "Laden",
			tip: "Lade den neuesten Spielstand: deinen oder den automatischen, je nachdem, welcher neuer ist"
		},
		newTown: {
			label: "Neuer Ort",
			tip: "Gründe einen neuen Ort auf neuem Land"
		},
		recentre: {
			label: "Zentrieren",
			tip: "Zurück zum ursprünglichen Winkel und zur Mitte"
		},
		leave: {
			load: en("den neuesten Spielstand laden?", "Der Ort, wie er jetzt ist, wird durch den neuesten Spielstand ersetzt (deinen oder den automatischen).", "Speichern, dann laden", "Laden ohne Speichern"),
			newTown: en("einen neuen Ort gründen?", "Dieser Ort ist für immer verloren, wenn er nicht vorher gespeichert wird.", "Speichern, dann neues Land wählen", "Neues Land ohne Speichern wählen"),
			stay: "Weiterspielen"
		}
	},
	camera: {
		label: "Kartenkamera",
		pan: {
			label: "Schieben",
			title: "Ziehen verschiebt die Karte; die Werkzeuge Straße, Pflaster, Häuser und Parkboden bauen beim Ziehen"
		},
		rotate: {
			label: "Drehen",
			title: "Ziehen dreht, statt zu platzieren. Ziehen mit der rechten Maustaste dreht auch, und Q und E drehen um ein Achtel."
		},
		zoomOut: "Herauszoomen",
		zoom: "Kamerazoom",
		zoomIn: "Hineinzoomen",
		reset: {
			label: "Kamera zurücksetzen",
			title: "Ursprünglicher Winkel und Mitte (Pos1)"
		}
	},
	language: {
		current: (e) => `${e} (aktiv)`,
		notKept: "Dieser Browser hat die Wahl nicht behalten, also bleibt die Sprache, wie sie ist"
	},
	credit: {
		typeonce: "Typeonce Games: weitere Spiele vom Macher von Inkline Town",
		ritmo: "ritmo auf GitHub: die ECS-Laufzeit, mit der Inkline Town gemacht ist",
		madeWith: "Gemacht mit",
		madeBy: "Gemacht von Typeonce",
		newTab: (e) => `${e} (öffnet in einem neuen Tab)`
	},
	hud: {
		goods: {
			wood: `kommt ${m("aus", "dat", H("lumberjack"), !0)}; ${f(H("sawmill"))} sägt daraus ${U("planks")}`,
			planks: `woraus Häuser und Gebäude gebaut werden: ${f(H("sawmill"))} macht ${W("planks")} aus ${U("wood", "dat")}`,
			stone: `zum Bauen und Pflastern: ${d(H("quarry"), "nom", !0)} brechen ${W("stone")} aus Felsen, die zur Neige gehen`,
			ore: `nur für ${U("tools", "acc")}: Sobald der Ort 10 ${K.other} hat, fördert ${W("ore")} ${f(H("mine"))} aus den rostroten Vorkommen, und ${f(H("smithy"))} schmiedet daraus ${U("tools", "acc")}`,
			tools: `zum Bauen, und Werkstätten verschleißen alle 50 oder 60 Arbeitsgänge ein Stück: ${f(H("smithy"))} schmiedet ${W("tools")}, oder kaufe ${W("tools")}`,
			fish: `Nahrung für ${G.other}: ${d(H("fishery"), "nom", !0)} fangen ${W("fish")} am Wasser; ${W("fish", "nom")} ${Ut("fish", "verdirbt", "verderben")} in etwa drei Minuten`,
			smoked: `${U("fish")}, ${u(T.smoked)} sich den ganzen Winter hält: ${f(H("smokehouse"))} räuchert ${W("smoked")}`,
			wheat: `${d(H("farm"), "nom", !0)} bauen ${W("wheat")} an; ${f(H("mill"))} mahlt daraus ${U("flour", "acc")} (nicht im Winter)`,
			flour: `kommt von ${f(H("mill"), "dat")}; ${f(H("bakery"))} backt daraus ${U("bread", "acc")}`,
			bread: `Nahrung, die ${K.other} brauchen, und ${f(J)} mit ${U("bread", "dat")} zahlt die Hälfte mehr: ${W("bread", "nom")} ${Ut("bread", "verdirbt", "verderben")} in etwa fünf Minuten`,
			wool: `${d(H("sheep"), "nom", !0)} scheren ${W("wool")}; ${f(H("weaver"))} webt daraus ${U("cloth", "acc")}`,
			cloth: `${K.other} brauchen ${W("cloth")}: ${v(W("cloth", "nom"))} ${Ut("cloth", "wird", "werden")} nur an Straßen mit Wohnwert 5 oder mehr geliefert`,
			furniture: `${q.other} brauchen ${W("furniture")} in ihren ${c(Gt, "dat", !0)}: ${f(H("carpenter"))} macht ${W("furniture")} aus ${U("planks", "dat")}; ${W("furniture", "nom")} ${Ut("furniture", "wird", "werden")} nur an Straßen geliefert, die fein genug für ${c(Gt, "acc", !0)} sind`
		},
		good: (e, t) => `${e}: ${t}`,
		goodFlow: (e) => `Letzte Minute: ${e.made} erzeugt, ${e.used} verbraucht${e.traded === 0 ? "" : `, ${Math.abs(e.traded)} ${e.traded > 0 ? "gekauft" : "verkauft"}`}. ${e.stock} im Lager, ${e.elsewhere} im Ort verteilt (in Werkstätten und Märkten, und unterwegs).`,
		stock: "Waren im Lager des Ortes, und wohin sich jede bewegt · klicke, um zu sehen, was der Ort erzeugt und verbraucht",
		goodsChip: "Die Waren im Lager",
		folk: "Öffne die Zahlen, Ziele und Stellschrauben des Ortes (T)",
		treasury: {
			plain: "Taler in der Kasse, und was sie bei den jetzigen Sätzen pro Minute gewinnt (oder verliert) · klicke für die letzte Minute des Ortes",
			counted: (e) => `Taler in der Kasse · klicke für die letzte Minute des Ortes\nLetzte Minute: ${b(e.change)} (eingenommen ${e.made}, ausgegeben ${e.used}${e.traded === 0 ? "" : `, Handel ${b(e.traded)}`})\nBei den jetzigen Sätzen: ${b(e.net)}/min (Steuern, Handel, Unterhalt, Verwaltung)`
		},
		clock: {
			paused: "Pause",
			year: (e, t) => `Jahr ${e} · ${t}`,
			winter: (e, t) => `${_(O[e].stem, k)} ${k.one} · Frühling in ${t}`,
			winterIn: (e, t) => `${k.one} in ${e} (${O[t].name})`,
			noMoreWinters: "kein Winter mehr",
			title: (e) => {
				let t = (e) => e === null ? "liegt nach der Amtszeit" : `wird ${O[e].name}`;
				return `${e.winter ? "Winter: Die Äcker ruhen, der Fischfang ist langsam, und die Häuser essen schneller" : "Restzeit der Amtszeit"}\nDer Almanach: Der kommende Winter ${t(e.coming)}, der danach ${t(e.after)}.\n${v(O.mild.name)}: Fischfang bei ${y(e.fishing.mild)}. ${v(O.normal.name)}: ${y(e.fishing.normal)}. ${v(O.hard.name)}: anderthalbmal so lang, Fischfang bei ${y(e.fishing.hard)}, und heizende Häuser sind brandgefährdet.`;
			}
		},
		approval: "Zustimmung",
		settlers: G.other,
		citizens: K.other,
		burghers: (e) => l(e, q),
		jobs: {
			short: (e) => `${e} ${e === 1 ? "fehlt" : "fehlen"} · klick`,
			filled: "besetzt",
			filledTitle: "Arbeiter im Einsatz von benötigten Arbeitern: Jede Arbeitsstätte ist voll besetzt. Einwohner gehen höchstens 15 Straßenfelder weit zur Arbeit.",
			shortTitle: (e, t) => `Arbeiter im Einsatz von benötigten Arbeitern. ${e > 1 ? `${e} Arbeitsstätten fehlen` : "Einer Arbeitsstätte fehlen"} Leute: ${t.map((e) => `${e.title} ${e.assigned}/${e.needed}${e.nobodyNear ? ` (keine Häuser ${Zt(15)})` : ""}`).join(", ")}. Klicke, um sie der Reihe nach zu besuchen.`
		},
		flow: {
			counting: "Die Waren des Ortes werden gezählt: Die ersten Zahlen kommen in einer halben Minute…",
			made: {
				label: "Ertrag",
				title: "In der letzten Minute von Werkstätten und Sammlern erzeugt"
			},
			used: {
				label: "Verbrauch",
				title: "In der letzten Minute gegessen, verarbeitet, verbaut, verdorben oder weggeschickt"
			},
			traded: {
				label: "Handel",
				title: "In der letzten Minute gekauft (+) oder verkauft (−)"
			},
			storage: {
				label: "Lager",
				title: `${v(m("in", "dat", H("townhall")))}, ${m("in", "dat", H("warehouse"), !0)} und ${m("in", "dat", H("granary"), !0)}`
			},
			about: {
				label: "unterwegs",
				title: `In Werkstätten und ${c(H("market"), "dat", !0)}, in den Körben der Läufer und den Kisten der Träger`
			}
		},
		crown: {
			asks: (e, t) => `die Krone verlangt ${e} ${t}`,
			inStore: (e) => `${e} im Lager`,
			terms: (e, t, n) => `${e} · noch ${t} · ${n}`,
			reward: (e) => V.coins(e, !0),
			send: "Senden",
			sendTitle: (e, t, n) => `Schicke der Krone ${Re(e, t)} für ${V.coins(n)}`,
			notEnough: (e) => `Noch nicht genug ${U(e)} im Lager`
		},
		warnings: {
			bankruptIn: (e) => $t("Verschuldet:", `Bankrott in ${e}, wenn sich die Kasse nicht erholt`),
			debt: $t("Verschuldet:", "die Löhne bleiben unbezahlt"),
			revoltIn: (e) => $t("Aufruhr:", `der Ort verjagt den Bürgermeister in ${e}`),
			restless: $t("Unruhe:", "die Zustimmung sinkt Richtung Aufstand"),
			emptying: $t("Abwanderung:", "die Leute verlassen den Ort"),
			patience: (e) => $t("Die Geduld der Krone:", `${l(e, Xt)} in Folge; noch eine, und der Bürgermeister wird abgesetzt`),
			rises: (e, t) => $t("Alle Ziele erfüllt:", `der Ort wird in ${t} ${f(E(e))}`)
		}
	},
	ticker: {
		bulb: "Der Ratgeber, und was jetzt Aufmerksamkeit braucht",
		tucked: "Der Ratgeber steckt in der Glühbirne oben rechts",
		guideOff: "Ratgeber aus · unten rechts wieder einschalten",
		ago: {
			now: "gerade eben",
			seconds: (e) => `vor ${e} s`,
			minutes: (e) => `vor ${e} min`
		},
		guide: (e) => `Ratgeber · ${e}`,
		step: (e, t) => `Schritt ${e} von ${t}`,
		firstSteps: "Die ersten Schritte eines neuen Ortes",
		hide: "Ratgeber aus",
		hideTitle: "Schalte den Ratgeber aus (der Ratgeber-Knopf unten rechts schaltet ihn wieder an)",
		doneWhen: (e) => `fertig, wenn ${e}`,
		skip: "Diesen Schritt überspringen",
		tuck: "Verbergen: Der Ratgeber bleibt in der Glühbirne oben rechts",
		now: "jetzt",
		lately: "zuletzt"
	},
	town: {
		title: "Ort",
		sub: (e) => `${tn(e.size, e.land)} · ${f(E(e.rank))} · Amtszeit ${e.term}, ${e.minutes} Minuten`,
		seed: (e) => `Startwert ${e}`,
		goals: {
			title: "Ziele",
			help: `Der Ort wächst ${nn}. Erfülle alle Ziele des nächsten Rangs zugleich und halte sie zwei Minuten: Die Krone schickt eine Belohnung, und das Spiel geht weiter. Ein Rang geht nie verloren.`,
			top: (e) => `${v(f(E(e)))}, der höchste Rang: Erhalte ${h(E(e), "acc")}, Amtszeit um Amtszeit.`,
			holding: (e, t) => `Alle erfüllt: Halte sie noch ${t}, und ${d(E(e))} wird ${f(E(e + 1))}.`,
			toward: (e) => `Jetzt ${f(E(e))}: Diese Ziele machen ${h(E(e), "acc")} zu ${f(E(e + 1), "dat")}.`
		},
		approval: {
			title: "Zustimmung",
			help: "Häuser beherbergen mehr Bewohner, wenn die Zustimmung hoch ist, und weniger, wenn sie niedrig ist. Bei −50 für zwei Minuten verjagt der Ort den Bürgermeister.",
			heading: "jetzt → Richtung"
		},
		treasury: {
			title: "Kasse",
			help: `Taler pro Minute. Steuern kommen nur von Häusern, die versorgt sind, im Verhältnis zu den Bedürfnissen, die sie erfüllt haben. Die Verwaltung wird nach Häusern berechnet und wächst schneller als der Ort: In einem großen Ort kostet ${xe(J)} ${_("weiter", J, "nom", "a")} ${J.one} etwa so viel, wie ${h(J)} zahlt, während ${f(Wt)} oder ${f(Gt)} zwei- oder dreimal so viele Leute zu denselben Kosten beherbergt. Drei Minuten verschuldet, und der Ort ist bankrott.`,
			taxes: "Steuern",
			supplied: "wenn jedes Haus versorgt wäre",
			trade: "Handel",
			upkeep: "Unterhalt",
			admin: "Verwaltung",
			net: "pro Minute",
			netCoins: (e) => V.coins(e, !0),
			leftOnTable: (e) => `${V.rate(e)} verschenkt: Ein hungriges Haus zahlt nichts, ${f(J)} mit ${U("bread", "dat")} die Hälfte mehr, eine feine Straße ein Viertel mehr`
		},
		taxes: {
			title: "Steuersätze",
			help: `Niedrigere Steuern heben die Zustimmung, höhere senken sie, gewichtet danach, wie viele es von jeder Stufe gibt. Über ${y(100)} ziehen auch manche Einwohner weg, ${G.other} früher als ${K.other}, also bringt ein höherer Satz nicht immer mehr ein: Unter jedem Satz steht, was die Häuser bei jeder Stufe zahlen würden, sobald sie sich eingependelt haben. Über ${y(ee.grudge.above)} hegt der Ort außerdem einen Groll, der den Satz überdauert: Steuern am Ende zu senken, macht eine Amtszeit des Auspressens nicht ungeschehen.`,
			slider: `Ziehe, um den Satz einzustellen; Doppelklick für die üblichen ${y(100)}`,
			effect: (e, t) => `${e === 0 ? "der übliche Satz" : `${b(e)} Zustimmung`}${t ? " · solange er so hoch bleibt, wächst ein Groll, der nur langsam vergeht" : ""}`,
			outlook: (e, t) => `Steuern pro Minute, eingependelt: ${e.map((e) => `${y(e.rate)} ${e.taxes}`).join(" · ")} · am meisten bei ${y(t)}`,
			outlookTitle: `Steuern pro Minute von allen Häusern, wenn dieser Satz bliebe und die Häuser sich einpendelten: Über ${y(100)} ziehen Einwohner weg, und die Zustimmung folgt dem Satz`
		},
		people: {
			title: "Einwohner",
			settlers: G.other,
			citizens: K.other,
			burghers: `davon ${q.other}`,
			homes: "Häuser",
			jobs: "Stellen besetzt",
			jobsOf: (e, t) => `${e} von ${t}`,
			staffed: "jede Arbeitsstätte ist voll besetzt",
			short: (e, t, n) => `${e} ohne volle Belegschaft: ${t.map((e) => `${e.title} ${e.assigned}/${e.needed}${e.nobodyNear ? " (niemand in Reichweite)" : ""}`).join(", ")}${n ? ", …" : ""} · klicke auf den Arbeitszähler, um sie zu besuchen`
		},
		needs: {
			title: "versorgte Häuser",
			help: `Ein hungriges Haus zahlt keine Steuern. ${G.other} brauchen Nahrung (${U("fish", "acc")}, ${U("smoked", "acc")} oder ${U("bread", "acc")}) von ${f(H("market"), "dat")}, und ${f(J)}, ${u(J)} zusätzlich ${U("bread", "acc")} hat, zahlt die Hälfte mehr; ein Besuch versorgt ein Haus mit ${f(T.fish, "dat")} oder ${f(T.bread, "dat")} je vier Bewohner, also isst ${f(Wt)} doppelt so viel wie ${f(J)} und ${f(Gt)} dreimal so viel; ${K.other} und ${q.other} brauchen ${U("bread", "acc")}, ${U("cloth", "acc")} und Glauben, ${q.other} außerdem ${U("furniture", "acc")} von ${f(H("carpenter"), "dat")}. ${U("cloth")} ${Ut("cloth", "wird", "werden")} nur an Straßen mit Wohnwert 5 oder mehr geliefert, ${U("furniture")} an Straßen ab 12. ${U("fish")} ${Ut("fish", "verdirbt", "verderben")} in etwa drei Minuten und ${U("bread")} in fünf; ${f(H("granary"))} hält beides fünfmal so lange frisch.`,
			larder: "Nahrung im Lager",
			eaten: "gegessen · verdorben/min",
			trouble: "kranke Häuser · brennend"
		},
		crown: {
			title: "die Krone",
			help: "Wer der Krone schickt, was sie verlangt, verdient Taler. Eine verpasste Forderung kostet eine Strafe, und der Ort erinnert sich eine Weile an den Affront; zu viele verpasste in Folge, und die Krone setzt den Bürgermeister ab.",
			tally: "erfüllt · verpasst",
			wants: (e, t, n) => `Will ${e} · noch ${t} · ${n}`,
			what: (e, t) => Re(e, t),
			reward: (e) => V.coins(e, !0),
			next: (e, t) => `Nächste Forderung in ${e} · ${t} verpasste in Folge beenden die Amtszeit`
		},
		trade: {
			title: "Waren und Handel",
			help: "Händler kommen alle paar Sekunden. Ziehe den Regler einer Ware nach links, um zu verkaufen, was über den Vorrat hinausgeht, nach rechts, um bis dahin zuzukaufen (zum anderthalbfachen Preis); je weiter, desto mehr bei jedem Besuch; die Mitte handelt nicht. Die Preise fallen, wenn der Ort verkauft, und steigen dreimal so schnell, wenn er kauft; ein hoher Preis beruhigt sich nur langsam, also gleicht Zukaufen einen Mangel aus, aber ein Ort, der von gekaufter Nahrung lebt, zahlt jede Minute mehr.",
			keep: "im Lager behalten",
			keepTitle: "Wie viel der Ort von jeder Ware behält: Er verkauft nur, was darüber liegt, und kauft nur bis dahin zu",
			keepNote: "je Ware: verkauft wird nur darüber, gekauft nur bis dahin",
			deal: (e) => `Nach links ziehen, um ${U(e, "acc")} zu verkaufen, nach rechts, um ${W(e)} zu kaufen; je weiter, desto mehr bei jedem Besuch der Händler. Doppelklick beendet den Handel damit.`,
			none: "kein Handel",
			sell: (e) => `Verkauf ≤${e}/min`,
			buy: (e) => `Einkauf ≤${e}/min`,
			price: (e, t) => `${Ht(e)} T${t === null ? "" : ` (${y(t)})`}`,
			asks: "was Händler für ein Stück verlangen",
			pays: "was Händler für ein Stück zahlen"
		},
		chronicle: "Chronik"
	},
	build: {
		title: "Bauen",
		sub: r("Wähle eins, dann tippe auf die Karte, wo es hin soll", "Wähle eins, dann klicke auf die Karte · Esc zum Beenden"),
		categories: {
			storage: "Lager",
			gathering: "Rohstoffe",
			crafts: "Handwerk",
			food: "Nahrung",
			services: "Dienste"
		},
		cost: "Kosten",
		does: "Zweck",
		needsResidents: (e) => `ab ${l(e, Kt, "dat")}`,
		needsCitizens: (e) => `ab ${l(e, K, "dat")}`,
		recipe: (e) => `${e.input ? `macht aus ${Re(e.input, e.inputs, !0)} ${Re(e.output, e.batch)}` : `macht ${Re(e.output, e.batch)}`} alle ${Ht(e.seconds)} s`,
		serves: (e) => `die Läufer versorgen die Häuser bis ${e} Straßenfelder ab der Tür`,
		holds: (e, t) => `fasst bis zu ${e} je Ware${t === null ? "" : `, und hält Nahrung ${t}-mal so lange frisch`}`,
		crew: (e, t) => `${l(e, S[t].people)} zum Arbeiten, aus Häusern ${Zt(15)}`,
		appeal: (e, t) => `Wohnwert ${Vt(e)} daneben, bis ${l(t, qt)} weit${e < 0 ? ": Häuser fernhalten" : ": Häuser mögen das"}`,
		upkeep: "Unterhalt: Taler pro Minute, solange das Gebäude steht (ein Viertel, wenn pausiert)",
		option: (e, t) => `${Xe.kind.title(e)}: ${C(e).blurb}${t.workers > 0 ? ` · ${l(t.workers, t.citizens ? K : G)} als Arbeiter, aus Häusern ${Zt(15)}` : ""}${t.range === null ? "" : ` · Läufer reichen ${t.range} Straßenfelder`}${t.appeal ? ` · Wohnwert ${Vt(t.appeal.value)} bis ${l(t.appeal.reach, qt)} weit` : ""} · ${V.rate(t.upkeep)}`,
		parks: {
			title: "Parks",
			help: `Lege Boden an, dann stelle Ausstattung darauf. Boden, der sich berührt, ist ein Park: Je mehr er enthält, desto schöner die Straßen ringsum (${K.other} brauchen ${n.tiers[2].appeal}, ${Gt.other} ${n.tiers[3].appeal}). Ein Ausstattungsstück zählt je ${e.cellsPerProp} Felder; wo Parks sich treffen, zählt der schönste voll.`,
			ground: "Boden · Rechteck ziehen",
			furnishings: "Ausstattung · auf ein Parkfeld klicken",
			beauty: "Schönheit für den Park",
			upkeep: "Unterhalt, Taler pro Minute",
			piece: (e, t, n) => `${e}: ${t} · Schönheit +${Ht(n.beauty)}${n.ground ? " pro Feld" : ""} · ${Ht(n.upkeep)} Taler pro Minute`
		}
	},
	selection: {
		park: "Park",
		ruin: "Ruine",
		home: {
			1: `hier wohnen ${G.other} und erledigen die grobe Arbeit`,
			2: `hier wohnen ${K.other}, erledigen die Facharbeit und zahlen doppelt so viel`,
			3: `hier wohnen ${q.other} und zahlen die besten Steuern`
		},
		aboutRuin: "reiß sie ab, um das Grundstück zu räumen",
		aboutPark: "jedes Feld Boden, das dieses berührt: Lege mehr an oder stelle Ausstattung darauf, um die Straßen ringsum schöner zu machen",
		status: "Status",
		statuses: {
			building: "im Bau",
			idle: "untätig",
			working: "in Betrieb",
			starved: "ohne Nachschub",
			blocked: "blockiert",
			unstaffed: "ohne Arbeiter",
			unconnected: "ohne Straße",
			paused: "pausiert"
		},
		causes: {
			burnt: "abgebrannt",
			collapsed: "eingestürzt",
			derelict: "verfallen"
		},
		parkWorth: (e, t) => `${Vt(e)} bis ${l(t, qt)} weit`,
		whatMakesIt: "was ihn ausmacht",
		whatIsLeft: "was übrig ist",
		pause: "Arbeit pausieren",
		resume: "Arbeit fortsetzen",
		pauseTitle: "Ein pausiertes Gebäude hat keine Arbeiter und zahlt ein Viertel seines Unterhalts",
		closeHome: "Haus schließen",
		reopenHome: "Haus wieder öffnen",
		closeTitle: `Ein geschlossenes Haus steht leer: keine Steuern, und keine Kosten für die Verwaltung ${d(H("townhall"), "gen")}. Öffne es wieder, und ${G.other} ziehen zurück.`,
		remove: "Entfernen"
	},
	upgrade: {
		title: (e, t) => `Ausbau ${m("zu", "dat", H(e, t))}`,
		begin: (e, t) => `${H(e, t).one} bauen`,
		needed: (e) => `jetzt nötig: ${e}`,
		notNeeded: "noch nicht nötig: Der goldene Pfeil zeigt, wann",
		pay: "du zahlst",
		get: "du bekommst",
		now: "jetzt, zum Beginnen",
		price: (e) => i(e),
		short: (e) => `${i(e)} ${e === 1 ? "fehlt" : "fehlen"}`,
		later: "später, angeliefert",
		lacks: (e) => `im Lager fehlen ${e.map((e) => re(e.good, e.count)).join(", ")}: Die Arbeiten warten darauf`,
		fromStore: "aus dem Lager: Die Arbeiten gehen weiter, sobald es eintrifft",
		upkeepAfter: "Unterhalt danach",
		goesOn: "der Betrieb läuft während der Arbeiten weiter, und auf dem Grundstück wächst ein Gerüst"
	},
	charter: {
		by: "von",
		sub: "Wähle das Land, dann lass den Ort bis zu seinem Ziel wachsen, bevor die Amtszeit endet.",
		land: {
			title: "Land",
			note: (e, t) => `${f(E(2))}: ${e}${t}`,
			residents: (e) => `${e} Einwohner`,
			income: (e) => `+${e}/min`,
			tip: (e, t) => `Der Rang ${E(2).one} verlangt ${l(e, Kt)} und Einnahmen von ${l(t, B, "dat")} pro Minute; ${f(E(1))} weniger, ${f(E(3))} mehr`
		},
		term: {
			title: "Amtszeit",
			label: (e) => `${e} min`,
			years: (e, t) => `${e} Jahre zu ${Ht(t)} min`,
			winters: (e) => l(e, k),
			tip: (e, t) => `${e} Minuten bei 1×: ${t} Jahre, mit einem Winter am Ende jedes Jahres nach dem ersten`
		},
		richness: {
			title: "Reichtum",
			coins: (e) => `${V.coins(e)} zum Start`
		},
		reroll: "↻ anderes Land",
		rerollTitle: (e) => `Anderes Land ziehen (dies ist Startwert ${e})`,
		cells: (e) => l(e, qt),
		trees: (e) => l(e, Yt),
		stone: (e) => l(e, a("Fels", "Felsen", "Felsens")),
		ore: (e) => l(e, s("Erzader", "Erzadern")),
		start: "Neu beginnen",
		resume: "Weiterspielen",
		resumeTitle: (e, t) => `Spiele mit dem Ort weiter, der in diesem Browser gespeichert ist: ${e}${t === null ? "" : `, gespeichert ${t}`}`
	},
	reckoning: {
		lost: "die Amtszeit ist verloren · sieh, wie",
		over: (e) => `Amtszeit ${e} ist vorüber · sieh, wie`,
		title: (e, t) => `Amtszeit ${e} ist vorüber: ${t}`,
		verdict: {
			unrooted: "der Ort hat nie Wurzeln geschlagen",
			flourishing: "blühend",
			holding: "standhaft",
			declining: "im Niedergang"
		},
		facts: {
			rank: "Rang",
			minutes: "Minuten im Amt",
			residents: "Einwohner",
			citizens: `${K.other} · ${q.other}`,
			coins: B.other,
			approval: "Zustimmung",
			crown: "Krone erfüllt · verpasst",
			score: "Punkte"
		},
		legend: "— Einwohner (gestrichelt: nächster Rang) · Taler · - - Zustimmung · schattiert: Winter",
		next: "Nächste Amtszeit",
		nextTitle: (e) => `Bleib weitere ${e} Minuten im Amt: derselbe Ort, neue Winter, und die Forderungen der Krone fangen wieder klein an`,
		retire: "Abtreten: einen neuen Ort gründen",
		found: "Einen neuen Ort gründen",
		look: "Den Ort ansehen",
		share: "Den Ort teilen",
		shareTitle: "Ein Bild des Ortes mit seinem Urteil, oder ein Link, den jeder öffnen kann"
	},
	card: {
		lost: (e) => v(e),
		over: (e, t, n) => `${v(f(E(e)))}: Amtszeit ${t} ist vorüber, ${n}`,
		playing: (e, t, n) => `${v(f(E(e)))} · Jahr ${t} · Amtszeit ${n}`,
		land: (e, t, n) => `${v(tn(e, t))} · ${n}-Minuten-Amtszeit`,
		residents: "Einwohner",
		citizens: K.other,
		coins: B.other,
		approval: "Zustimmung"
	},
	share: {
		title: "den Ort teilen",
		sub: "Poste das Bild, wo du willst, oder erstelle einen Link: Wer ihn öffnet, sieht diesen Ort laufen, von dort aus, wo du jetzt hinschaust, und kann von hier aus weiterspielen.",
		sharePicture: "Bild teilen",
		savePicture: "Bild speichern",
		makeLink: "Link erstellen",
		making: "Link wird erstellt…",
		again: "Link erneut versuchen",
		shareLink: "Link teilen",
		copyLink: "Link kopieren",
		open: "Öffnen",
		noPicture: "Das Bild konnte nicht erstellt werden",
		offered: {
			shared: () => "Geteilt",
			notShared: () => "Nicht geteilt",
			saved: (e) => `Bild gespeichert als ${e.name}`,
			copied: () => "Link kopiert",
			link: (e) => e.url
		},
		failed: {
			unreachable: (e) => e.sending ? "Der Server war nicht erreichbar, um den Ort zu teilen" : "Der Server war für diesen Ort nicht erreichbar",
			notFound: () => "Unter diesem Link ist kein Ort geteilt (geteilte Orte bleiben sechs Monate)",
			refused: (e) => `${e.sending ? "Der Ort konnte nicht geteilt werden" : "Dieser Ort konnte nicht geöffnet werden"}: ${e.error ?? `der Server antwortete ${e.status}`}`,
			unpacked: () => "Der Ort konnte nicht verpackt werden"
		},
		notShared: "Der Ort konnte nicht geteilt werden",
		notOpened: "Dieser Ort konnte nicht geöffnet werden"
	},
	visit: {
		shared: "ein geteilter Ort",
		play: "Von hier weiterspielen",
		playTitle: "Mach diesen Ort zu deinem: bauen, regieren, und er speichert sich in diesem Browser selbst",
		yours: "Der Ort gehört dir: Er speichert sich beim Spielen selbst",
		own: "Gründe deinen eigenen"
	},
	save: {
		notReady: "Nicht bereit",
		saved: "Gespeichert",
		title: (e) => `${tn(e.size, e.land)} · Jahr ${e.year} · ${e.minutes} min gespielt`,
		untitled: "ein Ort",
		earlier: "ein früherer Spielstand",
		loaded: (e) => `Geladen: ${e}`,
		loadedAuto: (e) => `Automatischer Spielstand geladen: ${e}`,
		trouble: {
			nothingSaved: (e) => e.auto ? "Noch kein automatischer Spielstand" : "Noch nichts gespeichert",
			unreadable: () => "Der Spielstand konnte nicht gelesen werden",
			wrongVersion: (e) => e.older ? "Dieser Spielstand stammt aus einer älteren Version des Spiels" : "Dieser Spielstand stammt aus einer neueren Version des Spiels",
			rejected: (e) => `Der Spielstand passt nicht zu diesem Spiel: ${e.reason}`,
			storageFailed: (e) => `Speichern fehlgeschlagen: ${e.reason}`,
			unsaveable: (e) => `Der Ort konnte nicht gespeichert werden: ${e.reason}`
		}
	},
	signup: {
		label: "Neue Spiele von Typeonce Games",
		moment: {
			lead: "Frühling im Jahr 3.",
			text: "Der Ort hat seinen ersten Winter überstanden."
		},
		headline: "Spiele das nächste Typeonce-Spiel als Erstes",
		body: "Inkline Town ist von Typeonce Games. Hinterlasse deine E-Mail-Adresse, und das nächste kostenlose Spiel erreicht dich am Tag seines Erscheinens.",
		email: "E-Mail-Adresse",
		placeholder: "du@beispiel.de",
		submit: "Neue Spiele erhalten",
		keep: "Weiterspielen",
		outcome: {
			ok: "Sieh in deinem Posteingang nach, um zu bestätigen.",
			invalid_email: "Diese Adresse sieht nicht richtig aus.",
			rate_limited: "Zu viele Versuche. Warte eine Minute und versuche es erneut.",
			unavailable: "Das hat nicht geklappt. Versuche es erneut."
		}
	},
	loading: "der Ort wird gezeichnet…",
	fatal: {
		start: (e) => `Der Ort konnte nicht starten: ${e}`,
		frame: (e) => `Ungültiges Frame-Delta: ${e}`,
		stopped: "Der Ort hat nach einem Systemfehler angehalten.",
		loop: (e) => `Ungültige Fixed-Loop-Option: ${e}`
	}
}, an = {
	select: {
		label: "Auswahl",
		title: "Auswahl: Wähle ein Gebäude oder Haus, um zu sehen, was es tut"
	},
	road: {
		label: "Straße",
		title: "Straße: Ziehe, um eine anzulegen"
	},
	pave: {
		label: "Pflaster",
		title: "Pflaster: Ziehe entlang einer Straße, um sie zu pflastern"
	},
	homes: {
		label: "Häuser",
		title: "Häuser: Ziehe entlang einer Straße, um eine Reihe anzulegen"
	},
	build: {
		label: "Bauen",
		title: "Öffne das Baumenü"
	},
	bulldoze: {
		label: "Abriss",
		title: "Abriss: Entferne, was auf einem Feld steht"
	},
	town: {
		label: "Ort",
		title: "Öffne das Fenster des Ortes: Ziele, Steuern und Handel"
	},
	speed: {
		label: "Tempo",
		title: "Lass die Zeit schneller laufen: 1×, 2×, 4×"
	},
	pause: {
		label: "Pause",
		title: "Halte den Ort an, oder lass ihn weiterlaufen"
	}
}, on = {
	select: "Klicke auf ein Gebäude oder Haus, um zu sehen, was es tut · Ziehen verschiebt · Mausrad zoomt",
	road: `Ziehe, um eine Straße anzulegen · ${i(2)} pro Feld`,
	pave: `Ziehe entlang einer Straße, um sie zu pflastern: Träger und Läufer gehen darauf ${Ne(t)}× so schnell, und die Häuser daneben mögen das · ${i(ce.coins)} und ${re("stone", ce.stone)} pro Feld`,
	homes: `Ziehe, um eine Reihe Häuser entlang einer Straße anzulegen · ${z(n.cost)} pro Haus`,
	build: "Wähle ein Gebäude, dann klicke, um es zu platzieren · Esc zum Beenden",
	bulldoze: "Klicke auf ein Gebäude, ein Haus, eine Straße, einen Baum oder einen Acker, um es zu entfernen"
}, sn = {
	appeal: {
		label: "Wohnwert",
		chip: "Wohnwertkarte",
		title: "Färbe die Karte nach dem Wohnwert"
	},
	workers: {
		label: "Arbeiter",
		chip: "Arbeiterkarte",
		title: "Färbe die Karte nach den Arbeitern"
	},
	fire: {
		label: "Feuer",
		chip: "Brandkarte",
		title: "Färbe die Karte nach der Brandgefahr"
	},
	health: {
		label: "Gesundheit",
		chip: "Gesundheitskarte",
		title: "Färbe die Karte nach der Krankheitsgefahr"
	},
	order: {
		label: "Ordnung",
		chip: "Ordnungskarte",
		title: "Färbe die Karte nach der Gefahr von Diebstahl"
	},
	condition: {
		label: "Zustand",
		chip: "Zustandskarte",
		title: "Färbe die Karte nach dem Zustand der Gebäude"
	}
}, cn = o("Haus", "Häuser"), Y = o("Feld", "Felder"), ln = o("Straßenfeld", "Straßenfelder"), un = a("Bewohner", "Bewohner"), dn = a("Läufer", "Läufer"), fn = a("Maurer", "Maurer"), pn = a("Feuerwehrmann", "Feuerwehrleute"), X = (e, t = 0) => C(e, t).noun, Z = (e, t = 0) => X(e, t).one, mn = te("town"), hn = "im Fenster „Ort“", gn = (e) => `${Ne(Math.round(e * 10) / 10)} s`, Q = (e, t = ln) => `im Umkreis von ${l(e, t, "dat")}`, $ = (e, t = "nom") => c(T[e], t, T[e].many), _n = (e, t, n) => T[e].many ? n : t, vn = X("builder"), yn = X("firewatch"), bn = X("healer"), xn = X("watchhouse"), Sn = X("townhall"), Cn = `der Brandwächter ${f(yn, "gen")}`, wn = `der Bader ${f(bn, "gen")}`, Tn = `der Büttel ${f(xn, "gen")}`, En = `${f(vn)} bessert aus, wenn ${g(vn, fn)} vorbeikommt`, Dn = {
	kind: (e) => Z(e.kind, e.level),
	homes: () => "schöne Häuser daneben",
	water: () => "Wasser",
	woods: () => "Wald",
	paved: () => "Pflaster",
	ruin: () => "Ruine",
	worn: () => "ein verfallenes Haus",
	park: () => "Park"
}, On = (e, t = 2) => e.filter((e) => e.value < 0).slice(0, t).map((e) => `${oe(Dn, e.label)} ${b(e.value)}`).join(", "), kn = {
	source: Dn,
	against: On,
	short: (e, t) => {
		let n = On(e.parts);
		return `${b(e.desirability)} hier, ${t} nötig${n ? `: ${n}` : ""}`;
	},
	advice: (e) => e ? `rücke Gewerbe weg, oder setze einen Park, ${P("chapel", "acc")} oder Pflaster dazu` : `ein Park, ${P("chapel")} oder eine gepflasterte Straße daneben`
}, An = `der Läufer ${d(X("market"), "gen")}`, jn = {
	food: `${An} kam länger nicht vorbei`,
	bread: `${An} kam länger nicht mit ${$("bread", "dat")} vorbei`,
	cloth: `${An} kam länger nicht mit ${$("cloth", "dat")} vorbei`,
	faith: `der Läufer ${d(X("chapel"), "gen")} kam länger nicht vorbei`,
	furniture: `${An} kam länger nicht mit ${$("furniture", "dat")} vorbei`
}, Mn = {
	food: {
		why: "der Ort hat keine Nahrung im Lager",
		fix: `baue ${P("fishery", "acc")} am Wasser, das geht am schnellsten`
	},
	bread: {
		why: `der Ort hat ${p(T.bread, "acc", T.bread.many)}`,
		fix: `baue ${P("bakery", "acc")}; ${rt("wheat")} ${P("farm", "gen")} ${_n("wheat", "geht", "gehen")} zu ${P("mill", "dat")}, ${rt("flour")} daraus zu ${P("bakery", "dat")}`
	},
	cloth: {
		why: `der Ort hat ${p(T.cloth, "acc", T.cloth.many)}`,
		fix: `baue ${P("weaver", "acc")}; ${h(X("weaver"))} webt ${rt("wool", "acc")} ${P("sheep", "gen")}`
	},
	furniture: {
		why: `der Ort hat ${p(T.furniture, "acc", T.furniture.many)}`,
		fix: `baue ${P("carpenter", "acc")}; ${h(X("carpenter"))} macht ${I("furniture", "acc")} aus ${I("planks", "dat")}`
	}
}, Nn = (e) => `${$(e)} ${_n(e, "wird", "werden")} hier nicht geliefert`, Pn = {
	fire: "Brand",
	health: "Krankheit",
	order: "Diebstahl"
}, Fn = {
	noWalker: (e) => e.service === "market" ? {
		why: `kein Läufer ${d(X("market"), "gen")} erreicht diese Straße`,
		fix: `baue ${P("market", "acc")}; ${g(X("market"), dn)} geht ${e.range} Straßenfelder weit, der ${nt("townhall")} ${e.hallRange}`
	} : {
		why: `kein Läufer ${d(X("chapel"), "gen")} erreicht diese Straße`,
		fix: `baue ${P("chapel", "acc")}; ${g(X("chapel"), dn)} geht ${e.range} Straßenfelder weit`
	},
	tooPoor: (e) => ({
		why: `${Nn(e.need)}: nur an Straßen ab ${e.needed}, und diese hat ${b(e.desirability)}`,
		fix: "hebe die Straße (siehe Straße)"
	}),
	noneInTown: (e) => Mn[e.need],
	notLately: (e) => ({ why: jn[e.need] }),
	unkept: (e) => ({
		why: `nicht im Griff: ${e.high.map((e) => Pn[e]).join(", ")}`,
		fix: `${P("firewatch")}, ${P("healer")} und ${P("watchhouse")} müssen alle hier vorbeikommen`
	})
}, In = {
	stone: p(T.stone, "nom", T.stone.many),
	ore: p(T.ore, "nom", T.ore.many),
	field: "keine reifen Äcker"
}, Ln = {
	unconnected: () => ({
		label: "keine Straße",
		why: "braucht eine Straße an der Mitte einer Seite",
		fix: "lege eine Straße an eine Seite"
	}),
	noWorkersNear: (e) => ({
		label: "keine Arbeiter",
		why: `keine ${e.crew === "citizens" ? `${S[2].home.other} (oder ${S[1].home.other})` : S[1].home.other} ${Q(15)}`,
		fix: "lege Häuser näher an, oder eine Straße zu Häusern in der Nähe"
	}),
	workersTaken: () => ({
		label: "keine Arbeiter",
		why: "alle in der Nähe haben schon Arbeit",
		fix: `lege mehr Häuser ${Q(15)} an`
	}),
	full: () => ({
		label: "voll",
		why: "kein Platz für die Erzeugnisse",
		fix: `baue ${P("warehouse", "acc")} in der Nähe, oder verkaufe den Überschuss im Fenster ${mn}`
	}),
	paused: () => ({
		label: "pausiert",
		why: "keine Arbeiter, ein Viertel des Unterhalts",
		fix: "setze die Arbeit unten fort"
	}),
	fishedOut: (e) => ({
		label: p(T.fish, "nom", T.fish.many),
		why: `das Wasser in Reichweite ist leergefischt; jedes Stück ruht ${e.seconds} s nach einem Fang`,
		fix: `gib ${h(X("fishery"), "dat")} ein längeres eigenes Ufer, oder baue weniger ${$e("fishery")} an diesem Wasser`
	}),
	noWater: (e) => ({
		label: "kein Wasser",
		why: `kein Wasser ${Q(e.radius, Y)}`,
		fix: "baue am Ufer neu"
	}),
	workedOut: (e) => ({
		label: "erschöpft",
		why: `die abgebauten Wände in Reichweite geben nur ab und zu noch ${$(e.source, "acc")} her`,
		fix: `baue an frischem Fels neu, oder kaufe ${I(e.source, "acc")} im Fenster ${mn}`
	}),
	growing: (e) => ({
		label: "wartet",
		why: e.source === "tree" ? "die Bäume in Reichweite wachsen noch" : "die Äcker in Reichweite reifen noch"
	}),
	noTrees: (e) => ({
		label: "keine Bäume",
		why: `keine ausgewachsenen Bäume ${Q(e.radius, Y)}`,
		fix: `baue ${P("forester", "acc")} in der Nähe; ${h(X("forester"))} forstet auf`
	}),
	noSource: (e) => ({
		label: In[e.source],
		why: `${In[e.source]} ${Q(e.radius, Y)}`,
		fix: "baue näher daran neu"
	}),
	noInput: (e) => ({
		label: p(T[e.good], "nom", T[e.good].many),
		why: `wartet auf ${$(e.good, "acc")}`,
		fix: e.maker ? `baue ${P(e.maker, "acc")}, oder kaufe ${I(e.good, "acc")} im Fenster ${mn}` : `kaufe ${I(e.good, "acc")} im Fenster ${mn}`
	}),
	nothingToHandOut: () => ({
		label: "nichts zu verteilen",
		why: `weder ${$("fish")} noch ${$("bread")} noch ${$("cloth")} hier`,
		fix: "fülle das Lager auf, der Nachschub kommt von dort"
	}),
	noPlanks: () => ({
		label: p(T.planks, "nom", T.planks.many),
		why: "nichts zum Ausbessern",
		fix: `baue ${P("sawmill", "acc")}`
	}),
	waiting: () => ({
		label: "wartet",
		why: "wartet"
	}),
	onFire: () => ({
		label: "brennt!",
		why: "die Belegschaft ist geflohen",
		fix: `die Feuerwehrleute ${P("firewatch", "gen")} löschen Brände`
	})
}, Rn = {
	output: (e) => ({
		label: T[e.good].name,
		value: `${e.from} → ${e.to} pro Minute (ein Arbeitsgang alle ${gn(e.secondsFrom)} → ${gn(e.secondsTo)})`
	}),
	workers: (e) => ({
		label: "Arbeiter",
		value: `${e.from} → ${e.to}`
	}),
	holds: (e) => ({
		label: "fasst",
		value: `${e.from} → ${e.to} je Ware`
	}),
	carriers: (e) => ({
		label: "Träger",
		value: `${e.from} → ${e.to}`
	}),
	firefighters: (e) => ({
		label: pn.other,
		value: `${e.from} → ${e.to}`
	}),
	reach: (e) => ({
		label: "Läufer reicht",
		value: `${e.from} → ${e.to} Straßenfelder`
	}),
	calls: (e) => ({
		label: "ein Läufer alle",
		value: `${gn(e.from)} → ${gn(e.to)}`
	}),
	deep: () => ({ label: "bricht abgebauten Fels in vollem Tempo, nicht zu einem Drittel" }),
	admin: (e) => ({
		label: "Verwaltung",
		value: `${y(e.from)} → ${y(e.to)} weniger`
	}),
	appeal: (e) => ({
		label: "Wohnwert ringsum",
		value: `${e.from === null ? "0" : b(e.from)} → ${b(e.to)}`,
		...e.reach === null ? {} : { note: `bis ${l(e.reach, Y)} weit` }
	}),
	upkeep: (e) => ({
		label: "Unterhalt",
		value: `${e.from} → ${ne(e.to)}`
	})
}, zn = {
	nextRank: "der nächste Rang verlangt es",
	shelvesFull: "die Regale sind voll",
	rockWorked: "der Fels ist abgebaut",
	millsWait: `${et("mill")} warten auf ${I("wheat", "acc")}`,
	breadShort: `Häuser bleiben ohne ${I("bread", "acc")}, obwohl der Betrieb auf Hochtouren läuft`,
	unreached: "Häuser liegen jenseits aller Läufer mit Nahrung",
	beyondPriest: "Häuser liegen außer Reichweite des Priesters",
	fireRisk: "die Häuser ringsum sind stark brandgefährdet"
}, Bn = {
	change: Rn,
	line: (e) => `${[e.label, ...e.value === void 0 ? [] : [e.value]].join(" ")}${e.note === void 0 ? "" : `, ${e.note}`}`,
	price: (e) => {
		let t = z({
			coins: 0,
			materials: e.materials
		});
		return `${i(e.coins)} sofort${t ? ` · Träger bringen ${t}` : ""}`;
	},
	short: (e) => `${i(e)} ${e === 1 ? "fehlt" : "fehlen"}`,
	wanted: zn,
	hint: (e) => `${zn[e.reason]}: ${v(N(e.kind, "nom", e.level))} kann ${f(X(e.kind, e.level + 1))} werden. ${r("Tippe", "Klicke")} darauf (unter dem goldenen Pfeil), um zu beginnen`,
	path: (e, t) => `${Z(e, t)} → ${Z(e, t + 1)}`,
	underWay: "im Gange: Träger bringen die Baustoffe",
	begin: "klicke, um zu beginnen: Der Betrieb läuft so lange weiter",
	pick: (e) => `Ausbau: wähle ${f(X(e), "acc")} · Esc zum Beenden`,
	pickOne: "Wähle ein Gebäude zum Ausbauen",
	already: (e) => `${v(d(X(e)))} wird schon ausgebaut`,
	becoming: (e, t) => `wird ${f(X(e, t))}`,
	built: "gebaut",
	stillBring: (e) => `Träger bringen noch ${e}; der Betrieb läuft weiter`,
	allIn: "alle Baustoffe sind da; die Bauleute verbauen sie, und der Betrieb läuft weiter"
}, Vn = {
	tree: "keine Bäume",
	stone: "keine hellen Steinfelsen",
	ore: "keine dunklen Erzfelsen",
	water: "kein Wasser"
}, Hn = {
	problem: {
		noRoad: () => "braucht eine Straße an der Mitte einer Seite",
		nothingNear: (e) => `${Vn[e.source]} ${Q(e.radius, Y)}`
	},
	refused: (e, t) => `${Z(e)}: ${t}`
}, Un = {
	appeal: {
		title: "Wohnwert",
		keys: {
			townhouses: `${n.tiers[3].appeal}+: ${S[3].home.other}`,
			citizens: `${n.tiers[2].appeal}+: ${S[2].people.other}`,
			settlers: `0 bis 4: nur ${S[1].people.other}`,
			fewer: "unter 0: weniger Leute, weniger Steuern",
			squalid: `${b(n.squalid)} oder weniger: elend`
		},
		note: `Jeder Punkt zählt: ${v(f(S[1].home))} beherbergt für jeden Punkt unter 0 weniger Leute und zahlt weniger, darüber zahlt ${h(S[1].home)} mehr. Gewerbe hält Häuser fern; Parks (je mehr sie enthalten, desto weiter reichen sie), ${f(X("chapel"))}, ${f(X("market"))} und gepflasterte Straßen ziehen sie an.`
	},
	workers: {
		title: "Arbeiter",
		keys: {
			staffed: "voll besetzt",
			short: "zu wenige Arbeiter",
			none: "keine Arbeiter",
			settlers: S[1].home.other,
			citizens: S[2].home.other
		},
		note: "Einwohner gehen höchstens 15 Straßenfelder weit zur Arbeit. Wähle eine Arbeitsstätte, um ihre Reichweite und die Häuser darin zu sehen."
	},
	fire: {
		title: "Feuer",
		keys: {
			good: "bewacht",
			fair: "steigend",
			bad: "gefährdet oder brennend"
		},
		note: `Auch Gebäude nehmen die Farbe an. ${v(Cn)} setzt die Gefahr jedes Hauses und jeder Werkstatt an seinem Weg zurück; Zinnoberrot heißt: über die Hälfte, es bleibt also noch Zeit. Holzhütten, Öfen, Essen und Gedränge erhöhen sie.`
	},
	health: {
		title: "Gesundheit",
		keys: {
			good: "besucht",
			fair: "steigend",
			bad: "gefährdet oder krank"
		},
		note: `${v(wn)} setzt die Gefahr zurück und heilt die Kranken. Hunger, Gedränge, Elend, Steinstaub und stehendes Wasser erhöhen sie.`
	},
	order: {
		title: "Ordnung",
		keys: {
			good: "in Ordnung",
			fair: "steigend",
			bad: "Diebe unterwegs"
		},
		note: `${v(Tn)} hält Ordnung. Geringe Zustimmung, Elend und Häuser, die nicht voll sind, erhöhen die Gefahr; erst kommt Diebstahl, dann verfällt das Haus.`
	},
	condition: {
		title: "Zustand",
		keys: {
			good: "gepflegt",
			fair: "braucht Ausbesserung",
			bad: "verfallen: halbes Tempo"
		},
		note: `${v(f(vn))} bessert mit ${$("planks", "dat")} und ${$("stone", "dat")} aus, woran ${g(vn, fn)} vorbeikommt. Bei null stürzt das Gebäude ein.`
	}
}, Wn = (e, t) => `Wohnwert ${b(e)} bis ${l(t, Y)} weit`, Gn = {
	burnt: "abgebrannt",
	collapsed: "eingestürzt",
	derelict: "verfallen"
}, Kn = {
	status: {
		building: "im Bau",
		idle: "untätig",
		working: "in Betrieb",
		starved: "ohne Nachschub",
		blocked: "blockiert",
		unstaffed: "ohne Arbeiter",
		unconnected: "ohne Straße",
		paused: "pausiert"
	},
	street: kn,
	cause: Fn,
	causeLine: (e) => e.fix === void 0 ? e.why : `${e.why}: ${e.fix}`,
	problem: Ln,
	problemLine: (e) => `${e.label}: ${e.why}`,
	upgrade: Bn,
	place: Hn,
	legend: Un,
	risk: {
		ok: "ok",
		some: (e) => y(e),
		high: (e) => `hoch, ${y(e)}`
	},
	salvage: (e) => {
		let t = kt(e.salvage);
		return `${e.cancelled ? "abbrechen" : "abreißen"}${t ? `: ${t}` : ""}`;
	},
	mood: {
		base: "Grundstimmung im Ort",
		needs: "erfüllte Bedürfnisse",
		taxes: "Steuern jetzt",
		grudge: "Groll über frühere Steuern",
		debt: "unbezahlte Löhne",
		crown: "Unmut der Krone",
		winter: "ein Hungerwinter"
	},
	goal: {
		text: {
			residents: (e) => `${e} Einwohner`,
			citizens: (e) => `${y(e)} davon ${S[2].people.other}`,
			burghers: (e) => `${y(e)} davon ${S[3].people.other}`,
			approval: (e) => `Zustimmung ${e} oder mehr`,
			income: (e) => `${e} Taler pro Minute, schuldenfrei`,
			hall: (e) => f(X("townhall", e))
		},
		value: {
			residents: (e) => `${e}`,
			citizens: (e) => y(e),
			burghers: (e) => y(e),
			approval: (e) => `${e}`,
			income: (e) => `${e}`,
			hall: (e, t) => e >= t ? "gebaut" : "noch nicht"
		}
	},
	alerts: {
		fire: (e, t) => `${e} in Flammen: ${t ? `die Feuerwehrleute ${nt("firewatch")} sind unterwegs` : `baue ${P("firewatch", "acc")} in der Nähe; ${g(yn, pn, "nom", !0)} löschen Brände`}`,
		sick: (e, t) => `${l(e, cn)} krank, mit halb so vielen Bewohnern: ${t ? `${P("healer")} in Reichweite der Straße heilt die Kranken` : `baue ${P("healer", "acc")} zwischen den Häusern`}`,
		idle: (e) => `untätig: ${e.map((e) => `${N(e.kind)} braucht ${I(e.good, "acc")}${e.n > 1 ? ` ×${e.n}` : ""}`).join(", ")}. Stelle mehr davon her, oder kaufe im Fenster ${mn} zu`,
		remote: (e) => `keine Arbeiter für ${e.map((e) => `${N(e.kind, "acc")}${e.n > 1 ? ` ×${e.n}` : ""}`).join(", ")}: lege ${te("homes")} ${Q(15)} an, oder eine Straße zu Häusern in der Nähe`,
		hungry: `keine Nahrung im Lager, also hungern die Häuser und zahlen keine Steuern: baue noch ${P("fishery", "acc")}, oder kaufe ${I("fish", "acc")} im Fenster ${mn}`
	},
	building: {
		beingBuilt: "im Bau",
		waitingFor: "wartet auf",
		carriersBring: `Träger holen sie aus dem Lager: Kaufe, was dem Ort fehlt, ${hn}`,
		builders: "Bauleute",
		atWork: "bei der Arbeit",
		workers: "Arbeiter",
		staffed: (e, t) => `${e} von ${t}`,
		nobodyNear: (e) => `keine ${S[e === "citizens" ? 2 : 1].people.other} wohnen ${Q(15)}: lege Häuser näher an`,
		allTaken: `alle in der Nähe haben Arbeit: lege mehr Häuser ${Q(15)} an`,
		apprentices: `${S[1].people.other} vertreten die ${S[2].people.other}, im Dreivierteltempo`,
		makes: "stellt her",
		recipe: (e, t) => e ? `${ie(e)} → ${ie(t)}` : T[t].name,
		walkersOut: "Läufer unterwegs",
		handedOut: "verteilt, letzte Minute",
		handedTo: (e) => `an ${l(e, cn, "acc")} auf den Runden`,
		nothing: "nichts",
		nobodyNeeded: "kein Haus auf den Runden brauchte, was der Läufer dabeihatte",
		shelf: "jetzt im Regal",
		holds: "fasst",
		tools: T.tools.name,
		none: Ce(T.tools, T.tools.many),
		noTools: `halbes Tempo, bis Nachschub kommt: ${f(X("smithy"))} stellt ${h(T.tools, "acc", T.tools.many)} her, oder kaufe ${h(T.tools, "acc", T.tools.many)} ${hn}`,
		upkeep: "Unterhalt",
		upkeepValue: (e) => ne(e),
		condition: "Zustand",
		runDown: `halbes Tempo und Einsturzgefahr: ${f(vn)} bessert aus`,
		wearing: En,
		fireRisk: "Brandgefahr",
		fireCure: `${Cn} senkt sie im Vorbeigehen`,
		appeal: "Wohnwert ringsum",
		work: "bei der Arbeit",
		running: "Betrieb",
		help: {
			upkeep: "Unterhalt wird jede Minute gezahlt, solange das Gebäude steht, ein Viertel davon während einer Pause.",
			condition: `Alles nutzt sich ab; ${f(vn)} bessert aus.`,
			hot: "Ein Ofen oder eine Esse: Brandgefahr für das Gebäude selbst und für Häuser im Umkreis von 2 Feldern.",
			appeal: (e, t) => `Das Gebäude verändert, wie schön die Straßen bis ${l(e, Y)} weit sind${t ? ": Häuser in der Nähe beherbergen weniger Leute und zahlen weniger" : ""}.`
		}
	},
	house: {
		household: "Haushalt",
		beingBuilt: "im Bau",
		builders: "Bauleute",
		waitingPlank: `wartet auf ${f(T.planks, "acc")}`,
		closed: "geschlossen",
		empty: "leer",
		closedNote: `keine Steuern und keine Kosten für ${d(Sn, "acc")}: wieder öffnen, und ${S[1].people.other} ziehen zurück`,
		fewer: {
			sick: "halb so viele während der Krankheit",
			disapproval: "weniger, solange der Ort mit dem Bürgermeister unzufrieden ist",
			street: (e) => `weniger an einer armen Straße: ${e}`,
			taxed: (e) => `weniger bei Steuern von ${y(e)}: Manche ziehen weg`,
			needs: "weniger, bis jedes Bedürfnis erfüllt ist"
		},
		onFire: "brennt",
		fled: "alle sind geflohen",
		sick: "krank",
		halved: "halb so viele",
		sickNote: `vergeht in einer Minute, oder wenn ${wn} kommt`,
		residents: "Bewohner",
		living: (e, t) => `${e} von ${t}`,
		pays: "zahlt",
		paying: (e) => ne(e),
		hungry: "hungrig",
		hungryNote: "hungrig: keine Nahrung, keine Steuern",
		could: (e) => `${ne(e)} mit allen Bedürfnissen erfüllt`,
		worksAt: "arbeitet bei",
		workplace: (e) => Z(e),
		nothingNearby: "nichts in der Nähe",
		needs: "Bedürfnisse",
		met: "✓",
		missing: "fehlt",
		forTier: (e) => `für ${S[e].people.other}`,
		street: "Straße",
		streetOf: (e, t) => `${b(e)} von ${t}`,
		desirability: (e) => b(e),
		services: "Dienste",
		rebuilding: "Umbau",
		rebuilt: "fertig ✓",
		shortOf: (e) => `dem Ort fehlen ${[...e.coins > 0 ? [i(e.coins)] : [], ...Object.entries(e.materials).map(([e, t]) => re(e, t))].join(", ")}`,
		waitsForStore: `bleibt auf der jetzigen Stufe, bis das Lager genug hat: selbst herstellen, oder im Fenster ${mn} kaufen`,
		rebuiltAlready: "schon umgebaut: steigt kostenlos wieder auf",
		readyFor: (e) => `bereit für ${S[e].people.other}`,
		readyNote: "wächst, sobald der nächste Bewohner einzieht, und zahlt dann den Umbau",
		safety: "Gefahren und Verschleiß",
		risks: "Gefahren",
		allLow: "alle gering",
		riskOf: {
			fire: "Brandgefahr",
			health: "Krankheitsgefahr",
			order: "Diebstahlgefahr"
		},
		cure: {
			fire: `${Cn} senkt sie`,
			health: `${wn} senkt sie`,
			order: `${Tn} senkt sie`
		},
		robbed: "bestohlen",
		times: (e) => `${e}×`,
		condition: "Zustand",
		runDown: `zieht die Straße herab und kann einstürzen: ${f(vn)} bessert aus`,
		wearing: En,
		needsHelp: {
			1: `Rot: jetzt nötig. Gelb: nötig, um ${f(S[2].home)} zu werden, ${u(S[2].home)} doppelt so viel fasst und zahlt. Schon Brot allein lässt ${f(S[1].home, "acc")} die Hälfte mehr zahlen. Läufer bringen die Bedürfnisse über die Straße; die Straße ist, wie schön die Lage ist (Wohnwert ${n.tiers[2].appeal} für ${S[2].people.other}).`,
			2: `Rot: jetzt nötig, sonst ziehen wieder ${S[1].people.other} ein. Gelb: nötig, um ${f(S[3].home)} zu werden, an einer Straße mit Wohnwert ${n.tiers[3].appeal}, an der ${f(yn)}, ${f(bn)} und ${f(xn)} alle vorbeikommen.`,
			3: `Rot: jetzt nötig, sonst ziehen wieder ${S[2].people.other} ein.`
		},
		safetyHelp: "In jedem Haus steigt die Gefahr von Brand, Krankheit und Diebstahl langsam; ein Läufer des passenden Dienstes senkt sie im Vorbeigehen.",
		summary: (e) => l(e, un)
	},
	park: {
		worth: Wn,
		part: {
			ground: (e) => e.capped ? "Boden (mehr zählt nicht)" : "Boden",
			ways: (e) => e.count === 1 ? "Zugang von der Straße" : "Zugänge von der Straße",
			prop: (e) => j[e.prop].noun.one
		},
		size: "Größe",
		sizeOf: (e, t) => `${l(e, Y)} · Schönheit ${Ne(t)}`,
		madeOf: "besteht aus",
		parts: (e) => e.map((e) => `${e.label} ${Ne(e.value)}`).join(", ") || "noch nichts",
		streets: "die Straßen ringsum",
		ways: "Zugänge von der Straße",
		waysIn: (e) => `${e}${e > 2 ? " (2 zählen)" : ""}`,
		none: "keine",
		noWays: `lege ${f(A.path.noun, "acc")} oder ${f(A.square.noun, "acc")} bis an eine Straße: je +1,5, zwei zählen`,
		furnishings: "Ausstattung, die zählt",
		furnished: (e, t) => `${e} von ${t}`,
		crowded: (e) => `${e} zu viel: Ein Stück zählt je 2 Parkfelder, also lege mehr Boden an`,
		nicerWith: "schöner mit",
		missing: (e) => e.map((e) => j[e].noun.one).join(", "),
		upkeep: "Unterhalt",
		upkeepValue: (e) => ne(e)
	},
	ruin: {
		cause: Gn,
		happened: "was geschah",
		what: {
			burnt: "abgebrannt",
			collapsed: "eingestürzt, weil niemand ausbesserte",
			derelict: "nach den Diebstählen verfallen"
		},
		appeal: "Wohnwert ringsum",
		untilCleared: "bis sie geräumt ist: reiß sie ab"
	},
	tooltip: {
		building: (e) => `${Z(e.kind, e.level)} · ${e.state}${e.works ? ` · wird ${f(X(e.kind, e.works.level))}, ${y(e.works.percent)} gebaut` : ""}`,
		bulldozeBuilding: (e, t, n) => `${Z(e, t)} · ${n}`,
		hallStays: `${d(Sn)} bleibt`,
		bulldozeHome: (e, t) => `${S[e].home.one} · ${t}`,
		homeClosed: (e) => `${S[e].home.one} · geschlossen`,
		home: (e) => `${S[e.tier].home.one} · ${l(e.residents, un)} · Wohnwert ${e.desirability}${e.burning ? " · brennt!" : e.sick ? " · krank" : ""}`,
		ruin: (e) => `Ruine · ${Gn[e]} · abreißen zum Räumen`,
		park: (e, t) => `Park · ${"prop" in e ? j[e.prop].noun.one : A[e.ground].noun.one}${t ? ` · ${l(t.cells, Y)} · ${Wn(t.value, t.reach)}` : ""}`,
		placeLocked: (e, t) => `${Z(e)} · ${oe(Rt, t)}`,
		placeNoRoom: (e) => `${Z(e)} · hier ist kein Platz`,
		placeProblem: (e, t) => `${Z(e)} · ${t}`,
		placeCost: (e, t) => `${Z(e)} · ${z(t)}`,
		pave: (e) => `Pflaster · ${i(e.coins)} und ${re("stone", e.stone)} pro Feld · schnelleres Gehen`,
		desirability: (e) => `Wohnwert ${e}`,
		cancel: "hier loslassen zum Abbrechen",
		homesWorth: (e) => e > 0 ? ` · ${ne(e, !0)}, sobald versorgt` : " · Unterhalt über den Steuern: feinere Häuser zahlen besser",
		homes: (e, t) => `Häuser · ${z(e)} pro Haus${t ?? " · an einer Straße anlegen"}`,
		road: (e) => `Straße · ${i(e)} pro Feld`,
		roadStroke: (e, t) => `${l(e, ln)} · ${z(t)}`,
		homesStroke: (e, t, n) => `${l(e, cn)} · ${z(t)}${n}`,
		paveStroke: (e, t) => `${l(e, Y)} pflastern · ${z(t)}`,
		groundStroke: (e, t, n) => `${A[e].noun.one} · ${l(t, Y)} · ${z(n)}`,
		ground: (e, t, n) => `${A[e].noun.one} · ${z(t)}${n === null ? "" : ` · Park ${b(n)} Wohnwert`}`,
		prop: (e, t, n) => `${j[e].noun.one} · ${z(t)}${n ? ` · Park ${b(n.value)} Wohnwert${n.before === null ? "" : ` (jetzt ${b(n.before)})`}` : ""}${n?.crowded ? " · zu voll" : ""}`,
		propNeedsPark: (e) => `${j[e].noun.one} · lege zuerst Parkboden an`,
		removeProp: (e) => `${d(j[e].noun, "acc")} entfernen`,
		removeGround: (e) => `${d(A[e].noun, "acc")} entfernen`,
		workedFace: (e) => `abgebaute ${e ? "Erzwand" : "Steinwand"} · abreißen zum Räumen`,
		rock: (e, t) => `${T[e ? "ore" : "stone"].name} · noch ${t}`,
		walkersReach: (e) => `die Läufer reichen ${e} Straßenfelder ab der Tür`,
		workersFrom: `die Arbeiter kommen aus Häusern ${Q(15)}`,
		residentsWalk: `Einwohner gehen ${Q(15)} zur Arbeit`
	}
}, qn = {
	locale: "de",
	format: {
		signed: b,
		grouping: Pe,
		and: je,
		or: Me
	},
	...Xe,
	cost: z,
	salvage: kt,
	amount: V,
	chronicle: Pt,
	ended: Ft,
	notice: Bt,
	lock: Rt,
	needsRank: zt,
	commands: an,
	toolbar: on,
	mapViews: sn,
	guide: Dt,
	view: Kn,
	page: rn
};
export { qn as de };
