import { K as e, R as t, U as n, a as r, b as ee, i as te, l as ne, n as re, o as ie, r as i, s as ae, t as oe, u as se, z as ce } from "./wording-Dqho1CJ2.js";
// inkline/src/i18n/fr/grammar.ts
var le = new Intl.PluralRules("fr"), ue = new Intl.ListFormat("fr", { type: "conjunction" }), de = new Intl.ListFormat("fr", { type: "disjunction" }), fe = new Intl.NumberFormat("fr"), pe = new Intl.NumberFormat("fr", { maximumFractionDigits: 1 }), me = /^[aeiouyàâäéèêëîïôöùûüœæh]/i, he = (e, t, n) => ({
	one: e,
	other: t,
	gender: n,
	elides: me.test(e)
}), a = (e, t = `${e}s`) => he(e, t, "m"), o = (e, t = `${e}s`) => he(e, t, "f"), ge = (e) => ({
	...e,
	elides: !1
}), s = (e, t) => le.select(e) === "one" ? t.one : t.other, c = (e, t) => `${e} ${s(e, t)}`, l = (e, t) => e.endsWith("'") ? `${e}${t}` : `${e} ${t}`, u = (e, t = !1) => t ? "les" : e.elides ? "l'" : e.gender === "f" ? "la" : "le", _e = (e, t = !1) => t ? "des" : e.gender === "f" ? "une" : "un", ve = (e, t = !1) => t ? "des" : e.elides ? "de l'" : e.gender === "f" ? "de la" : "du", ye = (e) => e.elides ? "d'" : "de", d = (e) => l(u(e), e.one), f = (e) => l(u(e, !0), e.other), p = (e) => l(_e(e), e.one), be = (e, t = !1) => l(ve(e, t), t ? e.other : e.one), m = (e, t = !1) => l(ye(e), t ? e.other : e.one), xe = (e, t) => t === "le" ? e === "de" ? "du" : "au" : t === "les" ? e === "de" ? "des" : "aux" : `${e} ${t}`, Se = (e, t, n = !1) => xe(e, u(t, n)), h = (e, t) => l(Se(e, t), t.one), Ce = (e, t) => l(Se(e, t, !0), t.other), we = (e) => l("d'", p(e)), g = (e, t, n) => e.gender === "f" ? n : t, Te = [
	"zéro",
	"un",
	"deux",
	"trois",
	"quatre",
	"cinq",
	"six",
	"sept",
	"huit",
	"neuf",
	"dix"
], Ee = (e) => Te[e] ?? `${e}`, De = (e, t) => e === 0 ? `${g(t, "aucun", "aucune")} ${t.one}` : e === 1 ? p(t) : `${Ee(e)} ${s(e, t)}`, _ = (e) => e.charAt(0).toLocaleUpperCase("fr") + e.slice(1), Oe = (e) => ue.format(e), ke = (e) => de.format(e), Ae = (e) => pe.format(e), je = (e) => fe.format(e), v = (e) => `${e > 0 ? "+" : e < 0 ? "−" : ""}${Math.abs(e)}`, y = (e) => `${e} %`, b = (e, t) => ({
	noun: e,
	blurb: t
}), Me = {
	townhall: [
		b(o("mairie"), "le cœur de la ville : réserve, impôts, et un colporteur avec des vivres"),
		b(o("maison des guildes", "maisons des guildes"), "la mairie et sa tour à horloge : elle contient deux fois plus, envoie plus de porteurs, son colporteur va plus loin, et elle gère la ville pour un dixième de moins"),
		b(a("hôtel de ville", "hôtels de ville"), "le siège à coupole de la cité : il contient le plus, envoie le plus de porteurs, va le plus loin, et gère la cité pour un cinquième de moins")
	],
	warehouse: [b(a("entrepôt"), "stocke les marchandises plus près de là où on les fait et les utilise"), b(a("dépôt"), "une cour de chargement et un palan : il contient plus du double, et envoie deux porteurs de plus")],
	granary: [b(a("grenier"), "stocke la nourriture, et garde le poisson et le pain cinq fois plus longtemps")],
	lumberjack: [b(o("cabane de bûcheron", "cabanes de bûcheron"), "son bûcheron abat les arbres adultes alentour pour en tirer du bois")],
	forester: [b(o("maison forestière", "maisons forestières"), "son forestier plante des arbres sur le terrain libre alentour")],
	quarry: [b(o("carrière"), "taille la pierre dans les rochers alentour"), b(o("grande carrière", "grandes carrières"), "un treuil et une loge de tailleur : elle continue de tailler la roche épuisée à plein régime, et non au tiers ; un voisin plus poussiéreux")],
	mine: [b(o("mine"), "extrait le minerai d'un gisement alentour")],
	fishery: [b(o("pêcherie"), "pêche du poisson ; il lui faut son propre bout d'eau, à deux cases au plus")],
	smokehouse: [b(a("fumoir"), "fume le poisson, qui se garde alors tout l'hiver")],
	sawmill: [b(o("scierie"), "scie le bois en planches")],
	smithy: [b(o("forge"), "forge des outils avec le minerai")],
	farm: [b(o("ferme"), "sème les champs autour d'elle et récolte le blé"), b(a("domaine"), "une grange et un pigeonnier : une troisième paire de bras moissonne les mêmes champs moitié plus vite")],
	mill: [b(a("moulin"), "moud le blé en farine")],
	bakery: [b(a("four"), "cuit la farine en pain"), b(o("boulangerie"), "un second four et un troisième boulanger : du pain toutes les quatre secondes au lieu de six")],
	sheep: [b(o("bergerie"), "tond les moutons pour leur laine")],
	weaver: [b(a("atelier de tissage", "ateliers de tissage"), "tisse la laine en tissu")],
	carpenter: [b(o("menuiserie"), "fait des meubles avec des planches, pour les maisons bourgeoises")],
	market: [b(a("marché"), "un colporteur porte poisson, pain, tissu et meubles aux maisons sur son passage"), b(ge(o("halle")), "un marché couvert : son colporteur va plus loin, plus souvent, et la rue alentour est plus belle")],
	chapel: [b(o("chapelle"), "un prêtre apporte la foi aux maisons sur son passage"), b(o("église"), "une église avec un clocher : son prêtre va plus loin, plus souvent, et les rues alentour sont les plus belles")],
	firewatch: [b(o("tour de guet", "tours de guet"), "un guetteur surveille le feu dans les maisons et les ateliers sur son chemin ; les pompiers accourent à chaque incendie"), b(o("caserne de pompiers", "casernes de pompiers"), "un beffroi et une pompe : son guetteur va plus loin, plus souvent, et quatre pompiers accourent au lieu de deux")],
	healer: [b(o("infirmerie"), "un médecin visite les maisons sur son chemin et soigne les malades")],
	hospital: [b(a("hôpital", "hôpitaux"), "les médecins passent plus souvent et vont plus loin")],
	watchhouse: [b(a("corps de garde", "corps de garde"), "un sergent parcourt les rues et maintient l'ordre dans les maisons sur son chemin")],
	builder: [b(a("atelier de maçon", "ateliers de maçon"), "un maçon répare les maisons et les bâtiments sur son chemin, avec des planches et de la pierre")]
}, x = (e, t = 0) => {
	let n = Me[e];
	return n[Math.max(0, Math.min(t, n.length - 1))] ?? n[0];
}, Ne = (e) => ({
	...e,
	name: e.other,
	counted: !0,
	measure: null
}), S = (e, t = null) => ({
	...e,
	name: e.one,
	counted: !1,
	measure: t
}), C = {
	wood: S(a("bois", "bois"), a("rondin")),
	planks: Ne(o("planche")),
	stone: S(o("pierre"), a("bloc")),
	ore: S(a("minerai"), o("charge")),
	tools: Ne(a("outil")),
	fish: S(a("poisson")),
	smoked: S(a("poisson fumé", "poissons fumés")),
	wheat: S(a("blé"), o("gerbe")),
	flour: S(o("farine"), a("sac")),
	bread: S(a("pain")),
	wool: S(o("laine"), a("ballot")),
	cloth: S(a("tissu"), a("rouleau", "rouleaux")),
	furniture: Ne(a("meuble"))
}, Pe = (e, t) => {
	let n = C[e];
	return n.measure === null ? `${t}` : `${t} ${s(t, n.measure)} ${n.elides ? "d'" : "de"}`;
}, Fe = (e, t) => {
	let n = C[e];
	return n.measure === null ? `${t} ${s(t, n)}` : `${t} ${s(t, n.measure)} ${m(n)}`;
}, w = {
	1: {
		people: a("colon"),
		home: o("chaumière")
	},
	2: {
		people: a("citoyen"),
		home: o("maison de citoyens", "maisons de citoyens")
	},
	3: {
		people: a("bourgeois", "bourgeois"),
		home: o("maison bourgeoise", "maisons bourgeoises")
	}
}, Ie = [
	ge(a("hameau", "hameaux")),
	a("village"),
	a("bourg"),
	o("cité")
], T = (e) => Ie[Math.max(0, Math.min(e, Ie.length - 1))] ?? Ie[0], Le = {
	small: "petite",
	medium: "moyenne",
	large: "grande"
}, Re = {
	rich: {
		name: "riche",
		blurb: "des forêts profondes, de la pierre et du minerai en abondance, deux lacs, un trésor plein"
	},
	fair: {
		name: "passable",
		blurb: "assez de tout, si rien n'est gaspillé"
	},
	harsh: {
		name: "ingrate",
		blurb: "des bois clairsemés, peu de pierre, un seul gisement de minerai, un seul lac"
	}
}, E = {
	mild: "doux",
	normal: "normal",
	hard: "rude"
}, D = {
	lawn: b(a("gazon"), "de l'herbe où dessiner un parc"),
	flowers: b(a("parterre de fleurs", "parterres de fleurs"), "des bordures fleuries : plus jolies que le gazon"),
	path: b(o("allée de gravier", "allées de gravier"), "une promenade à travers le parc"),
	square: b(o("place pavée", "places pavées"), "des pavés de pierre, pour y dresser une statue ou une fontaine")
}, O = {
	lamp: b(a("réverbère"), "un réverbère en fer le long de la promenade"),
	fountain: b(o("fontaine"), "un bassin de pierre plein d'eau fraîche"),
	statue: b(o("statue"), "un fondateur de pierre, la fierté du parc")
}, ze = {
	food: "nourriture",
	bread: "pain",
	cloth: "tissu",
	faith: "foi",
	furniture: "meubles"
}, Be = {
	townhall: "de la Mairie",
	warehouse: "de l'Entrepôt",
	granary: "du Grenier",
	lumberjack: "des Bûcherons",
	forester: "de la Forêt",
	quarry: "de la Carrière",
	mine: "de la Mine",
	fishery: "des Pêcheurs",
	smokehouse: "du Fumoir",
	sawmill: "de la Scierie",
	smithy: "des Forgerons",
	farm: "de la Ferme",
	mill: "du Moulin",
	bakery: "des Boulangers",
	sheep: "des Bergers",
	weaver: "des Tisserands",
	market: "du Marché",
	chapel: "de la Chapelle",
	firewatch: "du Guet",
	healer: "des Guérisseurs",
	hospital: "de l'Hôpital",
	watchhouse: "de la Garde",
	builder: "des Maçons",
	carpenter: "des Menuisiers"
}, Ve = [
	{
		name: "rue",
		at: "dans la rue"
	},
	{
		name: "ruelle",
		at: "dans la ruelle"
	},
	{
		name: "chemin",
		at: "sur le chemin"
	},
	{
		name: "allée",
		at: "dans l'allée"
	},
	{
		name: "passage",
		at: "dans le passage"
	},
	{
		name: "impasse",
		at: "dans l'impasse"
	}
], He = {
	name: "place",
	at: "sur la place"
}, Ue = (e) => e.kind === "townhall" ? He : Ve[e.way % Ve.length] ?? Ve[0], We = (e) => e === null ? "les abords de la ville" : `${Ue(e).name} ${Be[e.kind]}`, k = (e) => e === null ? "aux abords de la ville" : `${Ue(e).at} ${Be[e.kind]}`, Ge = {
	kind: {
		title: (e, t = 0) => _(x(e, t).noun.one),
		name: (e, t = 0) => x(e, t).noun.one,
		blurb: (e, t = 0) => x(e, t).blurb
	},
	good: { name: (e) => C[e].name },
	tier: {
		people: (e) => w[e].people.other,
		home: (e) => w[e].home.one
	},
	rank: (e) => T(e).one,
	size: (e) => Le[e],
	land: {
		name: (e) => Re[e].name,
		blurb: (e) => Re[e].blurb
	},
	winter: (e) => E[e],
	ground: {
		title: (e) => _(D[e].noun.one),
		name: (e) => D[e].noun.one,
		blurb: (e) => D[e].blurb
	},
	prop: {
		title: (e) => _(O[e].noun.one),
		name: (e) => O[e].noun.one,
		blurb: (e) => O[e].blurb
	},
	need: (e) => ze[e],
	place: We
}, Ke = (e, t) => x(e, t).noun, qe = (e, t = 0) => ae(e, Ke(e, t).one), Je = (e, t = 0) => ae(e, Ke(e, t).other), A = (e, t = 0) => l(u(Ke(e, t)), qe(e, t)), Ye = (e, t = 0) => l(u(Ke(e, t), !0), Je(e, t)), j = (e, t = 0) => l(_e(Ke(e, t)), qe(e, t)), M = (e, t, n = 0) => l(Se(e, Ke(t, n)), qe(t, n)), Xe = (e, t = 0) => l(ye(Ke(e, t)), Je(e, t)), N = (e) => ({
	word: C[e],
	many: C[e].counted
}), Ze = (e) => ie(e), P = (e) => l(u(N(e).word, N(e).many), Ze(e)), Qe = (e, t) => l(Se(e, N(t).word, N(t).many), Ze(t)), F = (e) => l(ve(N(e).word, N(e).many), Ze(e)), $e = (e) => l(ye(N(e).word), Ze(e)), et = (e, t) => {
	let n = C[e];
	return n.measure === null ? `${t} ${ie(e, s(t, n))}` : l(Pe(e, t), Ze(e));
}, I = te, tt = se, nt = r("touchez", "cliquez"), rt = r("Touchez", "Cliquez"), L = (e, t, n) => C[e].counted ? n : t, it = (e) => C[e].counted ? "les" : g(C[e], "le", "la"), at = (e) => `${_(P(e))} ${L(e, "se fait rare", "se font rares")}`, R = "il y a", ot = (e) => g(x(e).noun, "il", "elle"), st = x("townhall").noun, ct = o("pièce"), z = (e) => T(e), lt = `${I("speed")} fait passer le temps plus vite.`, ut = {
	founding: "Fondation",
	standing: "Tenir debout",
	citizens: "Accueillir des citoyens",
	governing: "Gouverner"
}, dt = {
	homes: {
		action: `Prenez ${I("homes")} et faites glisser le long de la route grise autour ${h("de", st)}${r(", puis touchez Bâtir", "")}.`,
		why: "Les colons s'installent dans les maisons qui touchent une route, et chaque maison paie des impôts : le revenu de la ville.",
		goal: "il y a une maison"
	},
	road: {
		action: `Prenez ${I("road")} et tracez une route depuis celle ${h("de", st)} vers l'eau.`,
		why: `Tout bâtiment a besoin d'une route qui touche le milieu d'un de ses côtés, sinon personne ne l'atteint. ${_(A("fishery"))} vient ensuite, et il lui faut de l'eau tout près.`,
		goal: "une route arrive à deux cases de l'eau"
	},
	fishery: {
		action: `${rt} ${qe("fishery")}, puis placez-${g(x("fishery").noun, "le", "la")} sur cette route, à deux cases de l'eau au plus.`,
		why: `Les colons mangent ${F("fish")}. La ville en a un peu au départ, et ${P("fish")} ${L("fish", "pourrit", "pourrissent")} en réserve.`,
		goal: `${R} ${j("fishery")}`
	},
	look: {
		action: `Avec ${I("select")}, ${nt} ${A("fishery")} pour ouvrir son panneau.`,
		why: "Un bâtiment a besoin de travailleurs venus de maisons à 15 cases de route au plus ; son panneau dit combien il en a, et ce qui le freine. Le compteur d'emplois, en haut, les additionne tous.",
		goal: "vous ouvrez le panneau d'un bâtiment"
	},
	lumberjack: {
		action: `Construisez ${j("lumberjack")} sur une route près des arbres.`,
		why: `${at("planks")}, et chaque maison, chaque bâtiment en coûte. ${_(P("planks"))} ${L("planks", "vient", "viennent")} ${Qe("de", "wood")}.`,
		goal: `${R} ${j("lumberjack")}`
	},
	sawmill: {
		action: `Construisez ${j("sawmill")} sur une route près ${M("de", "lumberjack")}.`,
		why: `Les marchandises se font en chaîne : ${A("lumberjack")} fournit ${P("wood")}, et ${A("sawmill")} en fait ${F("planks")}. Les porteurs les transportent de l'un à l'autre par les routes.`,
		goal: `${R} ${j("sawmill")}`
	},
	term: {
		action: `Ouvrez le panneau ${I("town")} et lisez les objectifs tout en haut.`,
		why: `Les atteindre fait passer la ville ${m(z(0))} en ${z(1).one}, puis en ${z(2).one} et en ${z(3).one}, chaque fois avec une récompense de la couronne. ${I("pause")} arrête l'horloge quand vous avez besoin de réfléchir.`,
		goal: "vous ouvrez le panneau de la ville"
	},
	grow: {
		action: "Tracez d'autres routes et d'autres maisons jusqu'à en avoir dix.",
		why: `Plus d'habitants paient plus d'impôts, et débloquent de nouveaux bâtiments dans ${I("build")}. Le guide ne demande un bâtiment que lorsque la ville en a besoin.`,
		goal: `${R} 10 maisons`
	},
	quarry: {
		action: `Construisez ${j("quarry")} sur une route près des rochers pâles.`,
		why: `${at("stone")}, et les ateliers dont les citoyens ont besoin en coûtent. Les rochers sombres sont ${F("ore")}, pour plus tard.`,
		goal: `${R} ${j("quarry")}`
	},
	cloth: {
		action: `Construisez ${j("sheep")} et ${j("weaver")}, sur des routes proches l'une de l'autre.`,
		why: `Une maison devient ${p(w[2].home)} avec ${F("bread")}, ${F("cloth")} et la foi. ${_(A("sheep"))} donne ${P("wool")}, et ${A("weaver")} en fait ${F("cloth")}.`,
		goal: `${R} ${j("sheep")} et ${j("weaver")}`
	},
	chapel: {
		action: `Construisez ${j("chapel")} sur une route parmi les maisons.`,
		why: `La foi est le deuxième besoin. Le prêtre ${M("de", "chapel")} l'apporte aux maisons sur son passage, et ${A("chapel")} rend sa rue plus agréable à vivre.`,
		goal: `${R} ${j("chapel")}`
	},
	wheat: {
		action: `Construisez ${j("farm")} et ${j("mill")}.`,
		why: `${_(P("bread"))} ${L("bread", "est", "sont")} le troisième besoin, et la plus longue chaîne : ${A("farm")} cultive ${P("wheat")}, et ${A("mill")} en fait ${F("flour")}.`,
		goal: `${R} ${j("farm")} et ${j("mill")}`
	},
	bakery: {
		action: `Construisez ${j("bakery")} près ${M("de", "mill")}.`,
		why: `${_(ot("bakery"))} cuit ${P("flour")} ${M("de", "mill")} en ${Ze("bread")}. Même ${p(w[1].home)} avec ${F("bread")} sur la table paie moitié plus.`,
		goal: `${R} ${j("bakery")}`
	},
	citizens: {
		action: `Avec ${I("select")}, ${nt} une maison pour voir ce qui lui manque encore pour loger des citoyens.`,
		why: `Avec ${F("bread")}, ${F("cloth")}, la foi et une rue d'attrait 5, une maison s'agrandit dès que la réserve fournit ${P("planks")} et ${P("stone")} nécessaires. Son panneau dit ce qui manque.`,
		goal: "la première maison loge des citoyens"
	},
	goals: {
		action: `Ouvrez le panneau ${I("town")} pour voir où en sont les objectifs.`,
		why: "Les premiers citoyens sont arrivés, et chaque rang en demande une plus grande part.",
		goal: "vous ouvrez le panneau de la ville"
	},
	ranks: {
		action: `Atteignez tous les objectifs du panneau ${I("town")} pour élever le rang de la ville.`,
		why: `Tenez-les deux minutes et la ville monte, jusqu'à devenir ${p(z(3))}. Le rang de ${z(2).one} ouvre les agrandissements ${M("de", "market")} et ${M("de", "chapel")}. Le guide se manifeste quand on a besoin de vous.`,
		goal: `la ville est ${p(z(3))}`
	},
	crown: {
		action: "Envoyez à la couronne ce qu'elle demande, avec le bouton « envoyer » de sa demande, en haut.",
		why: "Elle paie en pièces. Une demande sans réponse coûte une amende, et trois manquées d'affilée mettent fin à votre mandat.",
		goal: "les marchandises sont envoyées"
	},
	winter: {
		action: `Construisez ${j("granary")} ou ${j("smokehouse")} avant que l'hiver arrive.`,
		why: `En hiver la pêche ralentit, les maisons mangent plus, et ${P("fish")} ${L("fish", "pourrit", "pourrissent")} en réserve. ${_(j("granary"))} ${it("fish")} garde cinq fois plus longtemps, et ${P("smoked")} ${L("smoked", "se garde", "se gardent")} tout l'hiver.`,
		goal: `${R} ${j("granary")} ou ${j("smokehouse")}`
	},
	tools: {
		action: `Dans le panneau ${I("town")}, sous marchandises et commerce, mettez ${P("tools")} à l'achat.`,
		why: `Les ateliers usent ${P("tools")}, et il n'y a qu'${j("smithy")} pour en refaire ; ${ot("smithy")} ouvre à 10 citoyens.`,
		goal: `la ville achète ${F("tools")}, ou qu'${R} ${j("smithy")}`
	},
	forester: {
		action: `Construisez ${j("forester")} à côté ${M("de", "lumberjack")}.`,
		why: `${_(A("lumberjack"))} manque d'arbres, et ${j("forester")} lui en replante.`,
		goal: `${R} ${j("forester")}`
	},
	firewatch: {
		action: `Construisez ${j("firewatch")} sur une route parmi les maisons.`,
		why: `${_(f(w[1].home))} en bois prennent feu, et le feu gagne le voisinage. Son guetteur tient le risque bas, et ses pompiers éteignent les incendies. La ${tt("fire")} montre le risque.`,
		goal: `${R} ${j("firewatch")}`
	},
	builder: {
		action: `Construisez ${j("builder")} près des bâtiments usés.`,
		why: `Un bâtiment délabré travaille à mi-régime et peut s'effondrer. Son maçon répare ce qu'il croise, avec ${F("planks")} et ${F("stone")}. La ${tt("condition")} montre où ils en sont.`,
		goal: `${R} ${j("builder")}`
	},
	market: {
		action: `Construisez ${j("market")} parmi les maisons les plus loin ${h("de", st)}.`,
		why: `Certaines maisons sont hors de portée du colporteur ${h("de", st)}, qui ne va qu'à 20 cases de route, et restent sans nourriture. Le colporteur ${l("d'", j("market"))} la porte plus loin.`,
		goal: `${R} ${j("market")}`
	},
	markethall: {
		action: `${rt} ${A("market")} (la flèche dorée au-dessus) et lancez ${A("market", 1)} depuis son panneau.`,
		why: `Certaines maisons sont hors de portée de tout colporteur. Celui ${l("d'", j("market", 1))} va plus loin et plus souvent, sans l'entretien ${l("d'", g(x("market").noun, "un second", "une seconde"))} ${qe("market")}.`,
		goal: `${R} ${j("market", 1)}`
	},
	street: {
		action: `Portez la rue de cette maison à un attrait de 5 : ajoutez ${j("chapel")}, ${j("market")} ou un parc tout près, et éloignez les ateliers.`,
		why: `Elle a ${F("bread")}, ${F("cloth")} et la foi, mais les citoyens ne vivent que dans une rue convenable. La ${tt("appeal")} montre l'attrait rue par rue.`,
		goal: "une maison dans une belle rue loge des citoyens"
	},
	carpenter: {
		action: `Construisez ${j("carpenter")} : ${ot("carpenter")} fait ${F("furniture")} avec ${F("planks")}.`,
		why: `${_(f(w[3].people))} vivent dans ${be(w[3].home, !0)}, qui veulent ${F("furniture")} : il en faut deux pour qu'une maison le devienne, puis un apport ${M("de", "market")} de temps en temps pour qu'elle le reste. Ce sont elles qui paient et logent le plus.`,
		goal: `${R} ${j("carpenter")}`
	},
	healer: {
		action: `Construisez ${j("healer")} sur une route parmi les maisons.`,
		why: `La maladie se répand, et une maison malade loge moitié moins de monde. Le médecin ${M("de", "healer")} visite les maisons et les soigne. La ${tt("health")} montre le risque.`,
		goal: `${R} ${j("healer")}`
	},
	watchhouse: {
		action: `Construisez ${j("watchhouse")} sur une route parmi les maisons.`,
		why: `Les rues pauvres, les maisons à moitié vides et un faible soutien attirent les voleurs. Son sergent parcourt les rues et maintient l'ordre. La ${tt("order")} montre le risque.`,
		goal: `${R} ${j("watchhouse")}`
	},
	trade: {
		action: `Dans le panneau ${I("town")}, sous marchandises et commerce, vendez une marchandise qui s'entasse, ou achetez-en une qui manque.`,
		why: "La ville ne commerce rien tant que vous ne le lui dites pas, et les surplus sont des pièces qui n'attendent que vous.",
		goal: "la ville vend ou achète quelque chose"
	},
	taxes: {
		action: `Montez un peu les impôts dans le panneau ${I("town")}.`,
		why: "La ville est contente mais perd des pièces, et son soutien peut porter des impôts plus lourds. Au-delà de 125 %, la rancune s'installe pour longtemps.",
		goal: "un taux d'imposition change"
	},
	smithy: {
		action: `Construisez ${j("mine")} près des rochers sombres veinés de rouille, et ${j("smithy")}.`,
		why: `${at("tools")}, et chaque atelier en use. ${_(A("mine"))} extrait ${P("ore")}, et ${A("smithy")} en fait ${F("tools")}.`,
		goal: `${R} ${j("mine")} et ${j("smithy")}`
	}
}, ft = {
	homesNoPlanks: () => `Les maisons attendent ${F("planks")}, et la réserve n'en a pas.`,
	homesRising: () => `Les ouvriers portent ${P("planks")} de la réserve aux nouvelles maisons, et les colons emménagent dès qu'une maison est bâtie. ${lt}`,
	siteNoPlanks: () => `La réserve n'a plus ${$e("planks")}, alors le chantier attend : vendez quelque chose dans le panneau ${I("town")}, ou achetez-y ${F("planks")}.`,
	siteRising: () => `C'est un chantier pour l'instant : les porteurs apportent ${P("planks")} et ${P("stone")} de la réserve, puis les ouvriers montent le bâtiment. ${lt}`,
	homesLaid: () => "Dix maisons sont tracées : les ouvriers les bâtissent."
}, pt = {
	residents: (e) => `${_(A(e.kind))} ouvre à ${e.needs} habitants (actuellement ${e.now}) : posez d'autres ${I("homes")} et nourrissez-les.`,
	citizens: (e) => `${_(A(e.kind))} ouvre à ${e.needs} citoyens (actuellement ${e.now}).`,
	coins: (e) => `Économisez : ${A(e.kind)} coûte ${c(e.cost, ct)} (actuellement ${e.now}). Les maisons paient des impôts chaque minute.`
}, mt = (e, t) => `quand ${P(e)} ${L(e, "passe", "passent")} sous ${t.below} (actuellement ${t.now})`, ht = {
	chapters: ut,
	steps: dt,
	waiting: ft,
	locked: pt,
	upcoming: {
		lumberjack: (e) => `Ensuite : ${j("lumberjack")} et ${j("sawmill")}, ${mt("planks", e)}.`,
		sawmill: (e) => `Ensuite : ${j("sawmill")}, ${mt("planks", e)}.`,
		quarry: (e) => `Ensuite : ${j("quarry")}, ${mt("stone", e)}.`
	}
}, gt = (e) => Object.entries(e).filter(([, e]) => e > 0), B = (e) => [...e.coins > 0 ? [i(e.coins)] : [], ...gt(e.materials).map(([e, t]) => re(e, t))].join(" · "), _t = (e) => {
	let t = gt(e.back).map(([e, t]) => re(e, t)).join(", ");
	return [...e.fee === 0 ? [] : [i(-e.fee, !0)], ...t ? [`en retour ${t}`] : []].join(" · ");
}, vt = o("pièce"), yt = (e, t) => t ? v(e) : `${e}`, V = {
	coins: (e, t = !1) => `${yt(e, t)} ${s(Math.abs(e), vt)}`,
	rate: (e, t = !1) => `${yt(e, t)} ${s(Math.abs(e), vt)} par minute`,
	good: (e, t) => Fe(e, t),
	perMinute: "/min"
}, bt = o("maison"), xt = a("bâtiment"), St = o("minute"), Ct = o("ration"), wt = {
	founded: (e) => `Ville fondée sur une terre ${Le[e.size]} et ${Re[e.land].name}, pour un mandat de ${c(e.term, St)}.`,
	nextTerm: (e) => `Mandat ${e.term} : le maire reste en fonction ${c(e.minutes, St)} de plus.`,
	residents: (e) => `${e.mark} habitants.`,
	treasuryEmpty: () => "Le trésor est vide : les salaires ne sont plus payés.",
	uproar: () => "La ville gronde.",
	bankrupt: () => "Faillite : la couronne a retiré le trésor des mains du maire.",
	revolt: () => "Révolte : la ville a chassé le maire.",
	abandoned: () => "Abandon : les habitants ont quitté la ville.",
	dismissed: (e) => `Destitution : la couronne a remplacé un maire qui a laissé ${e.patience} de ses demandes sans réponse.`,
	termOver: (e) => `Le mandat ${e.term} est terminé ; ${d(T(e.rank))} tient bon.`,
	goalsMet: (e) => `Tous les objectifs ${we(T(e.rank))} sont atteints : il ne reste à la ville qu'à les tenir.`,
	rankReached: (e) => `La ville est désormais ${p(T(e.rank))} : la couronne envoie ${c(e.reward, vt)}.`,
	crownAsks: (e) => `La couronne demande ${et(e.good, e.amount)} d'ici ${Ae(e.minutes)} ${s(e.minutes, St)}, contre ${c(e.reward, vt)}.`,
	crownUnanswered: (e) => `La couronne demandait ${et(e.good, e.amount)} : sans réponse, c'est une amende de ${c(e.fine, vt)}.`,
	crownSent: (e) => `La couronne a reçu ${et(e.good, e.amount)}, contre ${c(e.reward, vt)}.`,
	winter: (e) => `Hiver ${E[e.severity]}, an ${e.year} : les champs dorment et ${f(x("fishery").noun)} ne prennent que ${e.fishing} %${e.heating ? " ; les maisons font du feu pour se chauffer" : ""}.`,
	spring: (e) => `Printemps de l'an ${e.year}.`,
	winterComing: (e) => `L'hiver arrive dans une minute, et l'almanach le prédit ${E[e.severity]} : ${c(e.larder, Ct)} en réserve ; la ville en mange ${e.eats} par minute.`,
	fire: (e) => `Incendie ${k(e.place)} !`,
	fireOver: (e) => {
		let t = [...e.homes > 0 ? [De(e.homes, bt)] : [], ...e.buildings > 0 ? [De(e.buildings, xt)] : []];
		return `Incendie ${k(e.place)} : ${t.length > 0 ? `le feu a détruit ${Oe(t)}` : "il est éteint"}.`;
	},
	sickness: (e) => `Maladie ${k(e.place)} : un médecin peut la guérir.`,
	theftCoins: (e) => `${_(k(e.place))}, des voleurs ont emporté ${c(e.coins, vt)}.`,
	theftGoods: (e) => `${_(k(e.place))}, des voleurs ont emporté ${F(e.good)}.`,
	derelict: (e) => `Une maison ${k(e.place)}, vide après ses vols, est laissée à l'abandon.`,
	collapsed: (e) => {
		if (e.kind === null) return `Une maison ${k(e.place)} s'est effondrée : personne ne l'avait réparée.`;
		let t = x(e.kind).noun;
		return `${_(A(e.kind))} ${k(e.place)} s'est ${g(t, "effondré", "effondrée")} : personne ne l'avait ${g(t, "réparé", "réparée")}.`;
	},
	rotted: (e) => `${e.rotted === 1 ? "Un poisson ou un pain a pourri" : `${_(Ee(e.rotted))} poissons et pains ont pourri`} en réserve cette minute : ${e.made === null ? `${j("granary")} garde ${P("fish")} et ${P("bread")} cinq fois plus longtemps, et ${P("smoked")} ne pourrit pas` : `la ville produit environ ${c(e.made, Ct)} par minute et en mange ${e.eaten} : moins ${Xe("fishery")}, ${j("smokehouse")} ou vendre ${F("fish")} mettrait fin au gaspillage`}.`,
	lastRock: (e) => e.ore ? `Plus ${$e("ore")} à ciel ouvert : les fronts déjà taillés en donnent encore un peu, lentement. Les marchands vendent ${F("ore")} et ${F("tools")}.` : `Plus ${$e("stone")} à ciel ouvert : les fronts déjà taillés en donnent encore un peu, lentement. Les marchands vendent ${F("stone")}.`,
	worksBegin: (e) => `Début des travaux sur ${A(e.kind, e.level - 1)} : ${g(x(e.kind, e.level - 1).noun, "il", "elle")} deviendra ${p(x(e.kind, e.level).noun)}.`,
	upgraded: (e) => `${_(A(e.kind, e.level - 1))} est désormais ${p(x(e.kind, e.level).noun)}.`,
	legacy: (e) => e.text
}, Tt = {
	bankrupt: "faillite",
	revolt: "révolte",
	abandoned: "abandon",
	dismissed: "destitution",
	over: "le mandat est terminé"
}, Et = {
	residents: (e) => `il faut ${e.needs} habitants (la ville en a ${e.has})`,
	citizens: (e) => `il faut ${e.needs} citoyens (la ville en a ${e.has})`
}, Dt = (e) => `la ville doit être ${p(T(e))}`, Ot = {
	locked: (e) => `${Ge.kind.title(e.kind)} : ${oe(Et, e.lock)}`,
	pieceLocked: (e) => `${_(O[e.prop].noun.one)} : il faut une ville plus grande`,
	noRoom: () => "Pas de place ici",
	short: (e) => e.of === "coins" ? "Pas assez de pièces" : `Pas assez ${m(C[e.of], C[e.of].counted)}`,
	parkFirst: () => "Posez d'abord le terrain du parc",
	rockUnworked: () => "Extrayez d'abord toute la roche : seul un front taillé peut être dégagé",
	hallStays: () => `${_(d(x("townhall").noun))} reste`,
	salvageFee: (e) => `Démolir coûte ${i(e.fee)}`,
	pulledDown: (e) => `${e.cancelled ? "Annulé" : "Démoli"} · ${_t(e.salvage)}${e.lost > 0 ? ` (${e.lost} sans place en réserve)` : ""}`,
	crownSent: (e) => `Envoyé · ${i(e.reward, !0)}`,
	upgradeBlocked: (e) => `${Ge.kind.title(e.kind, e.level)} : ${Dt(e.rank)}`,
	worksBegun: (e) => `${Ge.kind.title(e.kind, e.level)} · ${i(-e.coins, !0)} · les porteurs apportent ${B({
		coins: 0,
		materials: e.materials
	})}`
}, kt = (e) => `${e > 0 ? "+" : ""}${e}`, At = (e) => `${e}`.replace(".", ","), H = (e, t = 0) => x(e, t).noun, jt = (e) => l(u(C[e], C[e].counted), C[e].name), Mt = (e, t) => C[t].counted ? Ce(e, C[t]) : h(e, C[t]), Nt = (e) => be(C[e], C[e].counted), Pt = (e) => m(C[e], C[e].counted), U = (e, t) => C[e].counted ? `les ${t}` : l(/^[aeiouyéèêh]/i.test(t) ? "l'" : g(C[e], "le", "la"), t), Ft = (e) => C[e].counted ? "les" : g(C[e], "le", "la"), It = (e) => C[e].counted ? g(C[e], "ils", "elles") : g(C[e], "il", "elle"), Lt = (e, t) => `${t}${g(C[e], "", "e")}${C[e].counted ? "s" : ""}`, W = (e, t, n) => C[e].counted ? n : t, G = w[1].people, K = w[2].people, q = w[3].people, J = w[1].home, Rt = w[2].home, zt = w[3].home, Bt = a("hiver"), Vt = o("demande manquée", "demandes manquées"), Ht = o("case"), Ut = o("pièce"), Wt = H("townhall"), Gt = "à 15 cases de route au plus", Kt = "Bâtir", Y = (e, t) => ({
	lead: e,
	text: t
}), qt = (e, t, n, r) => ({
	title: e,
	text: t,
	saveThen: n,
	without: r
}), Jt = (e, t) => `terre ${Le[e]} et ${Re[t].name}`, Yt = {
	chips: {
		goTo: (e) => `Aller ${h("à", H(e))}`,
		place: (e) => `Construire ${p(H(e))}`,
		build: (e) => `Construire ${p(H(e))} : ${x(e).blurb}`
	},
	ago: {
		now: "à l'instant",
		minutes: (e) => `il y a ${e} min`,
		hours: (e) => `il y a ${e} h`,
		yesterday: "hier",
		days: (e) => `il y a ${e} jours`
	},
	common: {
		close: "Fermer",
		closeEsc: "Fermer (Échap)",
		cancel: "Annuler",
		whatThisMeans: "Ce que cela veut dire",
		showWhere: "Me montrer où",
		dismiss: "Ignorer",
		coins: "pièces"
	},
	map: {
		place: (e) => {
			let t = H(e);
			return r(`Touchez un endroit pour ${d(t)}, puis touchez-le à nouveau pour bâtir`, `Cliquez pour placer ${p(t)} · Échap pour arrêter`);
		},
		layGround: (e) => {
			let t = D[e].noun;
			return r(`Tracez un rectangle pour poser ${d(t)}, puis touchez ${Kt}`, `Tracez un rectangle pour poser ${d(t)} · Échap pour arrêter`);
		},
		furnish: (e) => {
			let t = O[e].noun;
			return r(`Touchez une case de parc pour ${d(t)}, puis touchez-la à nouveau pour l'installer`, `Cliquez sur une case de parc pour installer ${p(t)} · Échap pour arrêter`);
		},
		tapAgain: {
			remove: "touchez à nouveau pour enlever",
			build: "touchez à nouveau pour bâtir ici"
		},
		overlays: "Vues de la carte",
		stroke: {
			build: Kt,
			cancel: "Annuler"
		}
	},
	toolbar: {
		town: {
			label: "ville",
			title: "Objectifs, chiffres, impôts et commerce de la ville (T)"
		},
		more: "Partager, le guide, sauvegarder, charger, nouvelle ville",
		pause: "Mettre la ville en pause, ou la relancer (espace)",
		runAt: (e, t) => `Faire tourner la ville à ${e} (${t})`,
		cycle: "Changer de vitesse : 1×, 2×, 4×",
		run: "Relancer la ville",
		pauseNow: "Mettre la ville en pause",
		runAtLast: (e) => `Faire tourner la ville à ${e}×`
	},
	mapViews: {
		title: "vues de la carte",
		help: "Colorez la carte selon l'une d'elles, pour voir où la ville va bien ou mal. Appuyez à nouveau sur la touche (ou cliquez) pour la masquer.",
		show: (e, t) => `Afficher la vue « ${e} » sur la carte (${t}) ; encore une fois pour la masquer`
	},
	system: {
		share: {
			label: "partager",
			tip: "Partager une image de la ville, ou un lien que tout le monde peut ouvrir pour la regarder et continuer à jouer"
		},
		guide: {
			label: "guide",
			tip: "Activer ou couper le guide : il dit à un nouveau maire quoi faire ensuite, et pourquoi",
			turnOn: "Réactiver le guide : la prochaine étape, et pourquoi, en haut du fil",
			turnOff: "Couper le guide"
		},
		language: {
			label: "langue",
			tip: "Choisir la langue du jeu"
		},
		save: {
			label: "sauver",
			tip: "Sauvegarder la ville dans ce navigateur (elle se sauvegarde aussi toute seule toutes les deux minutes)"
		},
		load: {
			label: "charger",
			tip: "Charger la dernière sauvegarde : la vôtre ou l'automatique, la plus récente des deux"
		},
		newTown: {
			label: "fonder",
			tip: "Fonder une nouvelle ville sur une nouvelle terre"
		},
		recentre: {
			label: "recentrer",
			tip: "Revenir à l'angle et au centre de départ"
		},
		leave: {
			load: qt("charger la dernière sauvegarde ?", "La ville telle qu'elle est sera remplacée par la dernière sauvegarde (la vôtre ou l'automatique).", "Sauvegarder, puis charger", "Charger sans sauvegarder"),
			newTown: qt("fonder une nouvelle ville ?", "Cette ville sera perdue pour de bon, à moins de la sauvegarder d'abord.", "Sauvegarder, puis choisir une terre", "Choisir une terre sans sauvegarder"),
			stay: "Continuer à jouer"
		}
	},
	camera: {
		label: "Caméra de la carte",
		pan: {
			label: "Déplacer",
			title: "Faites glisser pour vous déplacer ; les outils route, paver, maisons et terrain de parc tracent en glissant"
		},
		rotate: {
			label: "Pivoter",
			title: "Faites glisser pour faire pivoter au lieu de placer. Glisser avec le bouton droit fait aussi pivoter, et Q et E tournent d'un huitième."
		},
		zoomOut: "Dézoomer",
		zoom: "Zoom de la caméra",
		zoomIn: "Zoomer",
		reset: {
			label: "Réinitialiser la caméra",
			title: "Angle et centre de départ (Début)"
		}
	},
	language: {
		current: (e) => `${e} (en cours)`,
		notKept: "Ce navigateur n'a pas gardé le choix, donc la langue reste la même"
	},
	credit: {
		typeonce: "Typeonce Games : d'autres jeux de l'auteur d'Inkline Town",
		ritmo: "ritmo sur GitHub : le runtime ECS avec lequel Inkline Town est fait",
		madeWith: "Fait avec",
		madeBy: "Fait par Typeonce",
		newTab: (e) => `${e} (s'ouvre dans un nouvel onglet)`
	},
	hud: {
		goods: {
			wood: `les bûcherons ${U("wood", "abattent")} ; ${p(H("sawmill"))} ${U("wood", "scie")} en ${C.planks.name}`,
			planks: `ce dont on bâtit maisons et bâtiments : ${p(H("sawmill"))} ${U("planks", "tire")} ${Mt("de", "wood")}`,
			stone: `pour bâtir et paver : ${f(H("quarry"))} ${U("stone", "taillent")} dans les rochers, qui s'épuisent`,
			ore: `seulement pour ${jt("tools")} : dès que la ville a 10 ${K.other}, ${p(H("mine"))} ${U("ore", "extrait")} des gisements couleur rouille, et ${p(H("smithy"))} en fait ${Nt("tools")}`,
			tools: `pour bâtir, et les ateliers en usent ${g(C.tools, "un", "une")} tous les 50 ou 60 travaux : ${p(H("smithy"))} en fait, ou achetez-${Ft("tools")}`,
			fish: `nourriture des ${G.other} : ${f(H("fishery"))} ${U("fish", "pêchent")} au bord de l'eau ; ${It("fish")} ${W("fish", "pourrit", "pourrissent")} en trois minutes environ`,
			smoked: `${C.fish.name} qui se garde tout l'hiver : ${p(H("smokehouse"))} ${U("fish", "fume")}`,
			wheat: `${f(H("farm"))} ${U("wheat", "cultivent")} ; ${p(H("mill"))} ${U("wheat", "moud")} en ${C.flour.name} (pas en hiver)`,
			flour: `${W("flour", "vient", "viennent")} ${h("de", H("mill"))} ; ${p(H("bakery"))} ${U("flour", "cuit")} en ${C.bread.name}`,
			bread: `nourriture dont ${f(K)} ont besoin, et ${p(J)} avec ${Nt("bread")} paie moitié plus : ${It("bread")} ${W("bread", "pourrit", "pourrissent")} en cinq minutes environ`,
			wool: `les bergers ${U("wool", "tondent")} ; ${p(H("weaver"))} ${U("wool", "tisse")} en ${C.cloth.name}`,
			cloth: `${f(K)} en ont besoin : ${It("cloth")} ${W("cloth", "n'est", "ne sont")} ${Lt("cloth", "apporté")} que dans les rues d'attrait 5 ou plus`,
			furniture: `${f(q)} en ont besoin dans leurs ${zt.other} : ${p(H("carpenter"))} ${U("furniture", "fait")} avec ${Nt("planks")} ; ${It("furniture")} ${W("furniture", "n'est", "ne sont")} ${Lt("furniture", "apporté")} que dans les rues assez belles pour ${f(zt)}`
		},
		good: (e, t) => `${e} : ${t}`,
		goodFlow: (e) => `Dernière minute : production ${e.made}, consommation ${e.used}${e.traded === 0 ? "" : `, ${e.traded > 0 ? "achats" : "ventes"} ${Math.abs(e.traded)}`}. ${e.stock} en réserve, ${e.elsewhere} en ville (dans les ateliers et les marchés, et en chemin).`,
		stock: "Les marchandises en réserve, et dans quel sens va chacune · cliquez pour voir ce que la ville produit et consomme",
		goodsChip: "Les marchandises en réserve",
		folk: "Ouvrir les chiffres, les objectifs et les leviers de la ville (T)",
		treasury: {
			plain: "Pièces au trésor, et ce qu'il gagne (ou perd) par minute au rythme actuel · cliquez pour la dernière minute de la ville",
			counted: (e) => `Pièces au trésor · cliquez pour la dernière minute de la ville\nDernière minute : ${v(e.change)} (recettes ${e.made}, dépenses ${e.used}${e.traded === 0 ? "" : `, commerce ${v(e.traded)}`})\nAu rythme actuel : ${v(e.net)}/min (impôts, commerce, entretien, administration)`
		},
		clock: {
			paused: "en pause",
			year: (e, t) => `an ${e} · ${t}`,
			winter: (e, t) => `${Bt.one} ${E[e]} · fin dans ${t}`,
			winterIn: (e, t) => `${Bt.one} dans ${e} (${E[t]})`,
			noMoreWinters: "plus d'hiver ce mandat",
			title: (e) => `${e.winter ? "Hiver : les champs dorment, la pêche est lente et les maisons mangent plus vite" : "Temps restant du mandat"}\nL'almanach : le prochain hiver sera ${e.coming === null ? "au-delà du mandat" : E[e.coming]}, le suivant ${e.after === null ? "au-delà du mandat" : E[e.after]}.\n${_(E.mild)} : pêche à ${y(e.fishing.mild)}. ${_(E.normal)} : ${y(e.fishing.normal)}. ${_(E.hard)} : moitié plus long, pêche à ${y(e.fishing.hard)}, et les maisons qui se chauffent risquent le feu.`
		},
		approval: "soutien",
		settlers: G.other,
		citizens: K.other,
		burghers: (e) => c(e, q),
		jobs: {
			short: (e) => `${c(e, a("manquant"))} · cliquez`,
			filled: "postes pourvus",
			filledTitle: "Travailleurs à l'ouvrage sur travailleurs requis : chaque lieu de travail a son équipe. Les habitants marchent au plus 15 cases de route pour aller travailler.",
			shortTitle: (e, t) => `Travailleurs à l'ouvrage sur travailleurs requis. ${e > 1 ? `${e} lieux de travail manquent` : "Un lieu de travail manque"} de bras : ${t.map((e) => `${e.title} ${e.assigned}/${e.needed}${e.nobodyNear ? ` (aucune maison ${Gt})` : ""}`).join(", ")}. Cliquez pour les visiter tour à tour.`
		},
		flow: {
			counting: "On compte les marchandises de la ville : les premiers chiffres arrivent dans une demi-minute…",
			made: {
				label: "produit",
				title: "Produit par les ateliers et les exploitations pendant la dernière minute"
			},
			used: {
				label: "utilisé",
				title: "Mangé, transformé, utilisé pour bâtir, pourri ou envoyé pendant la dernière minute"
			},
			traded: {
				label: "échangé",
				title: "Acheté (+) ou vendu (−) pendant la dernière minute"
			},
			storage: {
				label: "réserve",
				title: `Dans ${d(Wt)}, ${f(H("warehouse"))} et ${f(H("granary"))}`
			},
			about: {
				label: "en ville",
				title: `Dans les ateliers et ${f(H("market"))}, les paniers des colporteurs et les caisses des porteurs`
			}
		},
		crown: {
			asks: (e, t) => `${t} pour la couronne : ${e}`,
			inStore: (e) => `${e} en stock`,
			terms: (e, t, n) => `${e} · reste ${t} · ${n}`,
			reward: (e) => V.coins(e, !0),
			send: "envoyer",
			sendTitle: (e, t, n) => `Envoyer ${Fe(e, t)} à la couronne contre ${V.coins(n)}`,
			notEnough: (e) => `Pas encore assez ${Pt(e)} en réserve`
		},
		warnings: {
			bankruptIn: (e) => Y("Dettes :", `faillite dans ${e} si le trésor ne se redresse pas`),
			debt: Y("Dettes :", "les salaires ne sont plus payés"),
			revoltIn: (e) => Y("Colère :", `la ville chasse le maire dans ${e}`),
			restless: Y("Agitation :", "le soutien glisse vers la révolte"),
			emptying: Y("Exode :", "les habitants quittent la ville"),
			patience: (e) => Y("La patience de la couronne :", `${c(e, Vt)} d'affilée ; une de plus et le maire est destitué`),
			rises: (e, t) => Y("Tous les objectifs atteints :", `la ville devient ${p(T(e))} dans ${t}`)
		}
	},
	ticker: {
		bulb: "Le guide, et ce qui demande votre attention",
		tucked: "Le guide est dans l'ampoule en haut à droite",
		guideOff: "Guide coupé · réactivez-le en bas à droite",
		ago: {
			now: "à l'instant",
			seconds: (e) => `il y a ${e} s`,
			minutes: (e) => `il y a ${e} min`
		},
		guide: (e) => `guide · ${e}`,
		step: (e, t) => `étape ${e} sur ${t}`,
		firstSteps: "Les premiers pas d'une nouvelle ville",
		hide: "couper",
		hideTitle: "Couper le guide (le bouton du guide, en bas à droite, le réactive)",
		doneWhen: (e) => `fait quand ${e}`,
		skip: "Passer cette étape",
		tuck: "Masquer : le guide reste dans l'ampoule en haut à droite",
		now: "maintenant",
		lately: "récemment"
	},
	town: {
		title: "ville",
		sub: (e) => `${Jt(e.size, e.land)} · ${p(T(e.rank))} · mandat ${e.term}, ${e.minutes} minutes`,
		seed: (e) => `graine ${e}`,
		goals: {
			title: "objectifs",
			help: `La ville grandit ${m(T(0))} en ${T(1).one}, puis en ${T(2).one} et en ${T(3).one}. Atteignez à la fois tous les objectifs du rang suivant et tenez-les deux minutes : la couronne envoie une récompense, et la partie continue. Un rang ne se perd jamais.`,
			top: (e) => `${_(p(T(e)))}, le plus haut rang : ${g(T(e), "maintenez-le", "maintenez-la")} debout, mandat après mandat.`,
			holding: (e, t) => `Tous atteints : tenez-les encore ${t} et ${d(T(e))} devient ${p(T(e + 1))}.`,
			toward: (e) => `${_(p(T(e)))} pour l'instant : ceux-ci en font ${p(T(e + 1))}.`
		},
		approval: {
			title: "soutien",
			help: "Les maisons logent plus d'habitants quand le soutien est haut, et moins quand il est bas. À −50 pendant deux minutes, la ville chasse le maire.",
			heading: "actuel → visé"
		},
		treasury: {
			title: "trésor",
			help: `Pièces par minute. Les impôts ne viennent que des maisons nourries, à proportion des besoins satisfaits. L'administration se compte par maison et croît plus vite que la ville : dans une grande ville, ${g(J, "un autre", "une autre")} ${J.one} coûte à peu près ce qu'${g(J, "il", "elle")} rapporte, alors qu'${p(Rt)} ou ${p(zt)} loge deux ou trois fois plus de monde pour le même coût. Trois minutes de dettes et la ville fait faillite.`,
			taxes: "impôts",
			supplied: "si toutes les maisons étaient fournies",
			trade: "commerce",
			upkeep: "entretien",
			admin: "administration",
			net: "par minute",
			netCoins: (e) => V.coins(e, !0),
			leftOnTable: (e) => `${V.rate(e)} de manque à gagner : une maison affamée ne paie rien, ${p(J)} avec ${Nt("bread")} paie moitié plus, une belle rue un quart de plus`
		},
		taxes: {
			title: "taux d'imposition",
			help: `Des impôts plus bas font monter le soutien, des impôts plus hauts le font baisser, selon le nombre d'habitants de chaque rang. Au-delà de 100 % certains habitants s'en vont aussi, ${f(G)} avant ${f(K)}, donc un taux plus haut ne rapporte pas toujours plus : sous chaque taux figure ce que paieraient les maisons à chaque palier, une fois installées. Au-delà de ${y(ee.grudge.above)}, la ville garde aussi une rancune qui survit au taux : baisser les impôts à la fin n'efface pas un mandat passé à pressurer.`,
			slider: "Faites glisser pour fixer le taux ; double-cliquez pour revenir aux 100 % habituels",
			effect: (e, t) => `${e === 0 ? "le taux habituel" : `${v(e)} de soutien`}${t ? " · une rancune grandit tant qu'il reste aussi haut, et s'efface lentement" : ""}`,
			outlook: (e, t) => `impôts par minute, une fois stabilisés : ${e.map((e) => `${y(e.rate)} ${e.taxes}`).join(" · ")} · au plus haut à ${y(t)}`,
			outlookTitle: "Impôts par minute de toutes les maisons si ce taux restait en place et que les maisons s'y faisaient : les habitants partent au-delà de 100 %, et le soutien suit le taux"
		},
		people: {
			title: "habitants",
			settlers: G.other,
			citizens: K.other,
			burghers: `dont ${q.other}`,
			homes: "maisons",
			jobs: "postes pourvus",
			jobsOf: (e, t) => `${e} sur ${t}`,
			staffed: "chaque lieu de travail a son équipe",
			short: (e, t, n) => `${e} à court de bras : ${t.map((e) => `${e.title} ${e.assigned}/${e.needed}${e.nobodyNear ? " (personne à portée)" : ""}`).join(", ")}${n ? ", …" : ""} · cliquez sur le compteur d'emplois pour les visiter`
		},
		needs: {
			title: "maisons fournies",
			help: `Une maison affamée ne paie pas d'impôts. ${_(f(G))} ont besoin de nourriture (${C.fish.name}, ${C.smoked.name} ou ${C.bread.name}) venue ${we(H("market"))}, et ${p(J)} qui a aussi ${Nt("bread")} paie moitié plus ; une visite donne à une maison un poisson ou un pain pour quatre habitants, si bien qu'${p(Rt)} mange deux fois plus qu'${p(J)}, et ${p(zt)} trois fois plus ; ${f(K)} et ${f(q)} ont besoin ${Pt("bread")}, ${Pt("cloth")} et de foi, et ${f(q)} en plus ${Nt("furniture")} ${we(H("carpenter"))}. ${_(jt("cloth"))} ${W("cloth", "n'est", "ne sont")} ${Lt("cloth", "apporté")} que dans les rues d'attrait 5 ou plus, ${jt("furniture")} dans celles de 12 ou plus. ${_(jt("fish"))} ${W("fish", "pourrit", "pourrissent")} en trois minutes environ et ${jt("bread")} en cinq ; ${p(H("granary"))} les garde cinq fois plus longtemps.`,
			larder: "nourriture en réserve",
			eaten: "mangé · pourri en 1 min",
			trouble: "maisons malades · en feu"
		},
		crown: {
			title: "la couronne",
			help: "Envoyer ce que la couronne demande rapporte des pièces. Une demande manquée coûte une amende, et la ville se souvient un moment de l'affront ; trop de demandes manquées d'affilée, et la couronne destitue le maire.",
			tally: "demandes honorées · manquées",
			wants: (e, t, n) => `Veut ${e} · reste ${t} · ${n}`,
			what: (e, t) => Fe(e, t),
			reward: (e) => V.coins(e, !0),
			next: (e, t) => `Prochaine demande dans ${e} · ${t} manquées d'affilée mettent fin au mandat`
		},
		trade: {
			title: "marchandises et commerce",
			help: "Les marchands passent toutes les quelques secondes. Faites glisser le curseur d'une marchandise à gauche pour la vendre au-delà de ce que la ville garde, à droite pour l'acheter jusqu'à ce niveau (au prix majoré de moitié) ; plus loin, plus à chaque passage ; au milieu, ni vente ni achat. Les prix baissent quand la ville vend et montent, trois fois plus vite, quand elle achète ; un prix élevé ne se calme que lentement, alors acheter comble un manque, mais une ville nourrie d'achats paie plus cher chaque minute.",
			keep: "garder en réserve",
			keepTitle: "Ce que la ville garde de chaque marchandise : elle ne vend qu'au-delà, et n'achète que jusque-là",
			keepNote: "de chaque marchandise : vendu seulement au-delà, acheté seulement jusque-là",
			deal: (e) => `Faites glisser à gauche pour vendre ${jt(e)}, à droite pour ${U(e, "acheter")} ; plus loin, plus à chaque passage des marchands. Double-cliquez pour arrêter d'en faire commerce.`,
			none: "neutre",
			sell: (e) => `vente ≤${e}/min`,
			buy: (e) => `achat ≤${e}/min`,
			price: (e, t) => `${At(e)} p${t === null ? "" : ` (${y(t)})`}`,
			asks: "ce que les marchands en demandent, à l'unité",
			pays: "ce que les marchands en paient, à l'unité"
		},
		chronicle: "chronique"
	},
	build: {
		title: "bâtir",
		sub: r("Choisissez-en un, puis touchez la carte là où il va", "Choisissez-en un, puis cliquez sur la carte · Échap pour arrêter"),
		categories: {
			storage: "stockage",
			gathering: "récolte",
			crafts: "ateliers",
			food: "nourriture",
			services: "services"
		},
		cost: "coût",
		does: "rôle",
		needsResidents: (e) => `il faut ${e} habitants`,
		needsCitizens: (e) => `il faut ${e} ${K.other}`,
		recipe: (e) => `${e.input ? `transforme ${Fe(e.input, e.inputs)} en ${Fe(e.output, e.batch)}` : `produit ${Fe(e.output, e.batch)}`} toutes les ${At(e.seconds)} s`,
		serves: (e) => `ses tournées desservent les maisons jusqu'à ${e} cases de route de sa porte`,
		holds: (e, t) => `contient jusqu'à ${e} de chaque marchandise${t === null ? "" : `, et garde la nourriture ${t} fois plus longtemps`}`,
		crew: (e, t) => `${c(e, w[t].people)} pour y travailler, depuis des maisons ${Gt}`,
		appeal: (e, t) => `attrait ${kt(e)} à côté, jusqu'à ${c(t, Ht)}${e < 0 ? " : tenez les maisons à l'écart" : " : les maisons l'apprécient"}`,
		upkeep: "entretien : pièces par minute tant que le bâtiment est debout (un quart en pause)",
		option: (e, t) => `${Ge.kind.title(e)} : ${x(e).blurb}${t.workers > 0 ? ` · ${c(t.workers, t.citizens ? K : G)} au travail, ${Gt}` : ""}${t.range === null ? "" : ` · tournées jusqu'à ${t.range} cases de route`}${t.appeal ? ` · attrait ${kt(t.appeal.value)} jusqu'à ${c(t.appeal.reach, Ht)}` : ""} · ${V.rate(t.upkeep)}`,
		parks: {
			title: "parcs",
			help: `Posez du terrain, puis installez-y du décor. Le terrain qui se touche forme un seul parc : plus il est garni, plus les rues alentour sont belles (il faut ${n.tiers[2].appeal} ${Ce("à", K)}, ${n.tiers[3].appeal} ${Ce("à", zt)}). Un élément de décor compte pour ${e.cellsPerProp} cases ; là où des parcs se rejoignent, le plus beau compte en entier.`,
			ground: "terrain · tracez un rectangle",
			furnishings: "décor · cliquez sur une case de parc",
			beauty: "beauté ajoutée à son parc",
			upkeep: "entretien, pièces par minute",
			piece: (e, t, n) => `${e} : ${t} · beauté +${At(n.beauty)}${n.ground ? " la case" : ""} · ${At(n.upkeep)} ${s(n.upkeep, Ut)} par minute`
		}
	},
	selection: {
		park: "parc",
		ruin: "ruine",
		home: {
			1: `ici vivent ${f(G)}, qui font les gros travaux`,
			2: `ici vivent ${f(K)}, qui font le travail qualifié et paient deux fois plus`,
			3: `ici vivent ${f(q)}, qui paient les meilleurs impôts`
		},
		aboutRuin: "rasez-la pour dégager le terrain",
		aboutPark: "toutes les cases de terrain qui touchent celle-ci : posez-en d'autres, ou installez-y du décor, pour embellir les rues alentour",
		status: "état",
		statuses: {
			building: "en chantier",
			idle: "au repos",
			working: "au travail",
			starved: "en manque",
			blocked: "sans débouché",
			unstaffed: "sans travailleurs",
			unconnected: "sans route",
			paused: "en pause"
		},
		causes: {
			burnt: "brûlée",
			collapsed: "effondrée",
			derelict: "abandonnée"
		},
		parkWorth: (e, t) => `${kt(e)} jusqu'à ${c(t, Ht)}`,
		whatMakesIt: "ce qui le compose",
		whatIsLeft: "ce qui reste",
		pause: "Arrêter le travail",
		resume: "Reprendre le travail",
		pauseTitle: "Un bâtiment en pause n'a pas de travailleurs et paie un quart de son entretien",
		closeHome: "Fermer la maison",
		reopenHome: "Rouvrir la maison",
		closeTitle: `Une maison fermée reste vide : pas d'impôts, et aucun coût pour l'administration ${h("de", Wt)}. Rouvrez-la et ${f(G)} reviennent.`,
		remove: "Enlever"
	},
	upgrade: {
		title: (e, t) => `agrandissement en ${H(e, t).one}`,
		begin: (e, t) => `Bâtir ${d(H(e, t))}`,
		needed: (e) => `nécessaire maintenant : ${e}`,
		notNeeded: "pas encore nécessaire : la flèche dorée dira quand",
		pay: "vous payez",
		get: "vous obtenez",
		now: "maintenant, pour commencer",
		price: (e) => i(e),
		short: (e) => `il manque ${i(e)}`,
		later: "plus tard, livré",
		lacks: (e) => `il manque à la réserve ${e.map((e) => re(e.good, e.count)).join(", ")} : les travaux les attendent`,
		fromStore: "de la réserve : les travaux avancent au fil des livraisons",
		upkeepAfter: "entretien après",
		goesOn: "le bâtiment continue de travailler pendant les travaux, et des échafaudages montent sur sa parcelle"
	},
	charter: {
		by: "par",
		sub: "Choisissez la terre, puis faites grandir la ville jusqu'à son objectif avant la fin du mandat.",
		land: {
			title: "terre",
			note: (e, t) => `${p(T(2))} à ${e}${t}`,
			residents: (e) => `${e} habitants`,
			income: (e) => `+${e}/min`,
			tip: (e, t) => `Le rang de ${T(2).one} demande ${e} habitants et un revenu de ${V.rate(t)} ; ${p(T(1))} moins, ${p(T(3))} plus`
		},
		term: {
			title: "mandat",
			label: (e) => `${e} min`,
			years: (e, t) => `${e} ans de ${At(t)} min`,
			winters: (e) => c(e, Bt),
			tip: (e, t) => `${e} minutes à 1× : ${t} ans, un hiver à la fin de chacun après le premier`
		},
		richness: {
			title: "richesse",
			coins: (e) => `${V.coins(e)} au départ`
		},
		reroll: "↻ autre terre",
		rerollTitle: (e) => `Tirer une autre terre (c'est la graine ${e})`,
		cells: (e) => c(e, Ht),
		trees: (e) => c(e, a("arbre")),
		stone: (e) => c(e, a("rocher")),
		ore: (e) => c(e, a("filon")),
		start: "Fonder la ville",
		resume: "Reprendre la ville",
		resumeTitle: (e, t) => `Reprendre la ville sauvegardée dans ce navigateur : ${e}${t === null ? "" : `, sauvegardée ${t}`}`
	},
	reckoning: {
		lost: "le mandat est perdu · voir comment",
		over: (e) => `le mandat ${e} est terminé · voir comment`,
		title: (e, t) => `le mandat ${e} est terminé : ${t}`,
		verdict: {
			unrooted: "la ville n'a jamais pris racine",
			flourishing: "prospère",
			holding: "stable",
			declining: "en déclin"
		},
		facts: {
			rank: "rang",
			minutes: "minutes en fonction",
			residents: "habitants",
			citizens: `${K.other} · ${q.other}`,
			coins: "pièces",
			approval: "soutien",
			crown: "couronne ✓ · ✗",
			score: "score"
		},
		legend: "— habitants (tirets : le prochain rang) · pièces · - - soutien · ombré : hivers",
		next: "Mandat suivant",
		nextTitle: (e) => `Rester en fonction ${e} minutes de plus : la même ville, de nouveaux hivers, et les demandes de la couronne repartent petites`,
		retire: "Se retirer : fonder une nouvelle ville",
		found: "Fonder une nouvelle ville",
		look: "Regarder la ville",
		share: "Partager la ville",
		shareTitle: "Une image de la ville et de son verdict, ou un lien que tout le monde peut ouvrir"
	},
	card: {
		lost: (e) => _(e),
		over: (e, t, n) => `${_(p(T(e)))} : mandat ${t} terminé, ${n}`,
		playing: (e, t, n) => `${_(p(T(e)))} · an ${t} · mandat ${n}`,
		land: (e, t, n) => `${_(Jt(e, t))} · mandat de ${n} minutes`,
		residents: "habitants",
		citizens: K.other,
		coins: "pièces",
		approval: "soutien"
	},
	share: {
		title: "partager la ville",
		sub: "Publiez l'image où vous voulez, ou créez un lien : qui l'ouvre voit cette ville tourner, depuis là où vous la regardez, et peut continuer à jouer à partir d'ici.",
		sharePicture: "Partager l'image",
		savePicture: "Enregistrer l'image",
		makeLink: "Créer un lien",
		making: "Création du lien…",
		again: "Réessayer le lien",
		shareLink: "Partager le lien",
		copyLink: "Copier le lien",
		open: "Ouvrir",
		noPicture: "L'image n'a pas pu être créée",
		offered: {
			shared: () => "Partagé",
			notShared: () => "Non partagé",
			saved: (e) => `Image enregistrée sous ${e.name}`,
			copied: () => "Lien copié",
			link: (e) => e.url
		},
		failed: {
			unreachable: (e) => e.sending ? "Impossible de joindre le serveur pour partager la ville" : "Impossible de joindre le serveur pour cette ville",
			notFound: () => "Aucune ville n'est partagée sous ce lien (les partages sont gardés six mois)",
			refused: (e) => `${e.sending ? "Impossible de partager la ville" : "Impossible d'ouvrir cette ville"} : ${e.error ?? `le serveur a répondu ${e.status}`}`,
			unpacked: () => "La ville n'a pas pu être empaquetée"
		},
		notShared: "Impossible de partager la ville",
		notOpened: "Impossible d'ouvrir cette ville"
	},
	visit: {
		shared: "une ville partagée",
		play: "Jouer à partir d'ici",
		playTitle: "Faire vôtre cette ville : bâtissez, gouvernez, et elle se sauvegarde dans ce navigateur",
		yours: "La ville est à vous : elle se sauvegarde au fil du jeu",
		own: "Fonder la vôtre"
	},
	save: {
		notReady: "Pas prêt",
		saved: "Sauvegardé",
		title: (e) => `${Jt(e.size, e.land)} · an ${e.year} · ${e.minutes} min de jeu`,
		untitled: "une ville",
		earlier: "une sauvegarde plus ancienne",
		loaded: (e) => `Chargé : ${e}`,
		loadedAuto: (e) => `Sauvegarde automatique chargée : ${e}`,
		trouble: {
			nothingSaved: (e) => e.auto ? "Pas encore de sauvegarde automatique" : "Rien de sauvegardé pour l'instant",
			unreadable: () => "La sauvegarde est illisible",
			wrongVersion: (e) => e.older ? "Cette sauvegarde vient d'une version plus ancienne du jeu" : "Cette sauvegarde vient d'une version plus récente du jeu",
			rejected: (e) => `La sauvegarde ne correspond pas à ce jeu : ${e.reason}`,
			storageFailed: (e) => `Sauvegarde impossible : ${e.reason}`,
			unsaveable: (e) => `Impossible de sauvegarder la ville : ${e.reason}`
		}
	},
	signup: {
		label: "Les nouveaux jeux de Typeonce Games",
		moment: {
			lead: "Printemps de l'an 3.",
			text: "La ville a passé son premier hiver."
		},
		headline: "Jouez en premier au prochain jeu Typeonce",
		body: "Inkline Town est fait par Typeonce Games. Laissez votre e-mail et le prochain jeu gratuit vous parvient le jour de sa sortie.",
		email: "Adresse e-mail",
		placeholder: "vous@exemple.fr",
		submit: "Recevoir les nouveaux jeux",
		keep: "Continuer à jouer",
		outcome: {
			ok: "Vérifiez votre boîte de réception pour confirmer.",
			invalid_email: "Cette adresse ne semble pas correcte.",
			rate_limited: "Trop d'essais. Attendez une minute et réessayez.",
			unavailable: "Ça n'a pas marché. Réessayez."
		}
	},
	loading: "on dessine la ville…",
	fatal: {
		start: (e) => `La ville n'a pas pu démarrer : ${e}`,
		frame: (e) => `Delta d'image invalide : ${e}`,
		stopped: "La ville s'est arrêtée après une panne du système.",
		loop: (e) => `Option de boucle fixe invalide : ${e}`
	}
}, Xt = {
	select: {
		label: "choisir",
		title: "Choisir : désignez un bâtiment ou une maison pour voir son rôle"
	},
	road: {
		label: "route",
		title: "Route : faites glisser pour en tracer une"
	},
	pave: {
		label: "paver",
		title: "Paver : faites glisser le long d'une route pour la paver"
	},
	homes: {
		label: "maisons",
		title: "Maisons : faites glisser le long d'une route pour en poser une rangée"
	},
	build: {
		label: "bâtir",
		title: "Ouvrir le menu de construction"
	},
	bulldoze: {
		label: "raser",
		title: "Raser : enlever ce qui se trouve sur une case"
	},
	town: {
		label: "ville",
		title: "Ouvrir le panneau de la ville : objectifs, impôts et commerce"
	},
	speed: {
		label: "vitesse",
		title: "Faire passer le temps plus vite : 1×, 2×, 4×"
	},
	pause: {
		label: "pause",
		title: "Mettre la ville en pause, ou la relancer"
	}
}, Zt = {
	select: "Cliquez sur un bâtiment ou une maison pour voir son rôle · faites glisser pour vous déplacer · molette pour zoomer",
	road: `Faites glisser pour tracer une route · ${i(2)} la case`,
	pave: `Faites glisser le long d'une route pour la paver : on y marche ${Ae(t)}× plus vite, et les maisons voisines l'apprécient · ${i(ce.coins)} et ${re("stone", ce.stone)} la case`,
	homes: `Faites glisser pour poser une rangée de maisons le long d'une route · ${B(n.cost)} chacune`,
	build: "Choisissez un bâtiment, puis cliquez pour le placer · Échap pour arrêter",
	bulldoze: "Cliquez sur un bâtiment, une maison, une route, un arbre ou un champ pour l'enlever"
}, Qt = {
	appeal: {
		label: "attrait",
		chip: "carte de l'attrait",
		title: "Colorer la carte selon l'attrait"
	},
	workers: {
		label: "travailleurs",
		chip: "carte des travailleurs",
		title: "Colorer la carte selon les travailleurs"
	},
	fire: {
		label: "incendie",
		chip: "carte des incendies",
		title: "Colorer la carte selon le risque d'incendie"
	},
	health: {
		label: "santé",
		chip: "carte de la santé",
		title: "Colorer la carte selon le risque pour la santé"
	},
	order: {
		label: "ordre",
		chip: "carte de l'ordre",
		title: "Colorer la carte selon le risque de vol"
	},
	condition: {
		label: "état",
		chip: "carte de l'état",
		title: "Colorer la carte selon l'état des bâtiments"
	}
}, $t = o("maison"), X = o("case"), en = o("case de route", "cases de route"), tn = a("habitant"), Z = (e, t = 0) => x(e, t).noun, Q = (e, t = 0) => Z(e, t).one, nn = (e) => g(Z(e), "il", "elle"), rn = te("town"), an = (e) => l(u(C[e], C[e].counted), C[e].name), on = (e) => be(C[e], C[e].counted), sn = (e) => m(C[e], C[e].counted), cn = (e, t, n) => C[e].counted ? n : t, ln = (e) => `${Ae(Math.round(e * 10) / 10)} s`, $ = (e, t = en) => `à ${c(e, t)} au plus`, un = p(Z("builder")), dn = Z("townhall"), fn = we(Z("firewatch")), pn = we(Z("healer")), mn = we(Z("watchhouse")), hn = {
	kind: (e) => Q(e.kind, e.level),
	homes: () => "belles maisons voisines",
	water: () => "eau",
	woods: () => "bois",
	paved: () => "rue pavée",
	ruin: () => "ruine",
	worn: () => "une maison délabrée",
	park: () => "parc"
}, gn = (e, t = 2) => e.filter((e) => e.value < 0).slice(0, t).map((e) => `${oe(hn, e.label)} ${v(e.value)}`).join(", "), _n = {
	source: hn,
	against: gn,
	short: (e, t) => {
		let n = gn(e.parts);
		return `${v(e.desirability)} ici, il faut ${t}${n ? ` : ${n}` : ""}`;
	},
	advice: (e) => e ? `éloignez l'industrie, ou ajoutez un parc, ${j("chapel")} ou des pavés` : `un parc, ${j("chapel")} ou une rue pavée à côté`
}, vn = `le colporteur ${h("de", Z("market"))}`, yn = {
	food: `${vn} n'est pas passé récemment`,
	bread: `${vn} n'est pas passé récemment avec ${on("bread")}`,
	cloth: `${vn} n'est pas passé récemment avec ${on("cloth")}`,
	faith: `le prêtre ${h("de", Z("chapel"))} n'est pas passé récemment`,
	furniture: `${vn} n'est pas passé récemment avec ${on("furniture")}`
}, bn = {
	food: {
		why: "la ville n'a pas de nourriture en réserve",
		fix: `construisez ${j("fishery")} au bord de l'eau : c'est le plus rapide`
	},
	bread: {
		why: `la ville n'a pas ${sn("bread")}`,
		fix: `construisez ${j("bakery")} : ${P("wheat")} ${M("de", "farm")} ${cn("wheat", "va", "vont")} ${M("à", "mill")}, et ${P("flour")} ${M("à", "bakery")}`
	},
	cloth: {
		why: `la ville n'a pas ${sn("cloth")}`,
		fix: `construisez ${j("weaver")} : ${nn("weaver")} tisse ${P("wool")} ${M("de", "sheep")}`
	},
	furniture: {
		why: `la ville n'a pas ${sn("furniture")}`,
		fix: `construisez ${j("carpenter")} : ${nn("carpenter")} fait ${F("furniture")} avec ${F("planks")}`
	}
}, xn = {
	fire: "incendie",
	health: "santé",
	order: "ordre"
}, Sn = {
	noWalker: (e) => e.service === "market" ? {
		why: `aucun colporteur ${h("de", Z("market"))} n'atteint cette rue`,
		fix: `construisez ${j("market")} : son colporteur fait ${e.range} cases de route, celui ${M("de", "townhall")} ${e.hallRange}`
	} : {
		why: `aucun prêtre ${h("de", Z("chapel"))} n'atteint cette rue`,
		fix: `construisez ${j("chapel")} : son prêtre fait ${e.range} cases de route`
	},
	tooPoor: (e) => ({
		why: `${an(e.need)} ${cn(e.need, "n'arrive", "n'arrivent")} pas ici : seulement dans une rue d'au moins ${e.needed}, et celle-ci est à ${v(e.desirability)}`,
		fix: "améliorez la rue (voir rue)"
	}),
	noneInTown: (e) => bn[e.need],
	notLately: (e) => ({ why: yn[e.need] }),
	unkept: (e) => ({
		why: `risques mal tenus : ${e.high.map((e) => xn[e]).join(", ")}`,
		fix: `${j("firewatch")}, ${j("healer")} et ${j("watchhouse")} doivent tous passer ici`
	})
}, Cn = {
	stone: {
		label: `sans ${C.stone.name}`,
		none: `pas ${sn("stone")}`
	},
	ore: {
		label: `sans ${C.ore.name}`,
		none: `pas ${sn("ore")}`
	},
	field: {
		label: "sans champs mûrs",
		none: "aucun champ mûr"
	}
}, wn = {
	unconnected: () => ({
		label: "sans route",
		why: "il lui faut une route au milieu d'un de ses côtés",
		fix: "tracez une route le long d'un de ses côtés"
	}),
	noWorkersNear: (e) => {
		let t = e.crew === "citizens" ? w[2].home : w[1].home;
		return {
			label: "sans travailleurs",
			why: `${g(t, "aucun", "aucune")} ${t.one}${e.crew === "citizens" ? ` (ni ${w[1].home.one})` : ""} ${$(15)}`,
			fix: "posez des maisons plus près, ou une route vers les maisons voisines"
		};
	},
	workersTaken: () => ({
		label: "sans travailleurs",
		why: "tous ceux d'alentour ont déjà un emploi",
		fix: `posez d'autres maisons ${$(15)}`
	}),
	full: () => ({
		label: "stock plein",
		why: "nulle part où porter ce qui est produit",
		fix: `construisez ${j("warehouse")} à proximité, ou vendez le surplus dans le panneau ${rn}`
	}),
	paused: () => ({
		label: "en pause",
		why: "pas de travailleurs, un quart de l'entretien",
		fix: "reprenez le travail ci-dessous"
	}),
	fishedOut: (e) => ({
		label: `sans ${C.fish.name}`,
		why: `l'eau à portée est épuisée : chaque bout se repose ${ln(e.seconds)} après une prise`,
		fix: `une rive plus longue, sans partage, ou moins ${Xe("fishery")} sur cette eau`
	}),
	noWater: (e) => ({
		label: "sans eau",
		why: `pas d'eau ${$(e.radius, X)}`,
		fix: "reconstruisez au bord de l'eau"
	}),
	workedOut: (e) => ({
		label: "roche épuisée",
		why: `les fronts taillés à portée donnent un peu ${sn(e.source)} de temps en temps`,
		fix: `construisez près d'une roche intacte, ou achetez ${F(e.source)} dans le panneau ${rn}`
	}),
	growing: (e) => ({
		label: "en attente",
		why: `${e.source === "tree" ? "les arbres" : "les champs"} à portée poussent encore`
	}),
	noTrees: (e) => ({
		label: "sans arbres",
		why: `aucun arbre adulte ${$(e.radius, X)}`,
		fix: `construisez ${j("forester")} à proximité : ${nn("forester")} replante`
	}),
	noSource: (e) => ({
		label: Cn[e.source].label,
		why: `${Cn[e.source].none} ${$(e.radius, X)}`,
		fix: "reconstruisez plus près"
	}),
	noInput: (e) => ({
		label: `sans ${C[e.good].name}`,
		why: `en attente ${sn(e.good)}`,
		fix: e.maker ? `construisez ${j(e.maker)}, ou achetez ${F(e.good)} dans le panneau ${rn}` : `achetez ${F(e.good)} dans le panneau ${rn}`
	}),
	nothingToHandOut: () => ({
		label: "rien à distribuer",
		why: "ni poisson, ni pain, ni tissu ici",
		fix: "remplissez la réserve : c'est d'elle que viennent les marchandises"
	}),
	noPlanks: () => ({
		label: `sans ${C.planks.name}`,
		why: "rien pour réparer",
		fix: `construisez ${j("sawmill")}`
	}),
	waiting: () => ({
		label: "en attente",
		why: "en attente"
	}),
	onFire: () => ({
		label: "en feu !",
		why: "ses ouvriers ont fui",
		fix: `les pompiers ${l("d'", j("firewatch"))} éteignent les incendies`
	})
}, Tn = {
	output: (e) => ({
		label: C[e.good].name,
		value: `${e.from} → ${e.to} par minute (un travail toutes les ${ln(e.secondsFrom)} → ${ln(e.secondsTo)})`
	}),
	workers: (e) => ({
		label: "travailleurs",
		value: `${e.from} → ${e.to}`
	}),
	holds: (e) => ({
		label: "contient",
		value: `${e.from} → ${e.to} par marchandise`
	}),
	carriers: (e) => ({
		label: "porteurs",
		value: `${e.from} → ${e.to}`
	}),
	firefighters: (e) => ({
		label: "pompiers",
		value: `${e.from} → ${e.to}`
	}),
	reach: (e) => ({
		label: "portée",
		value: `${e.from} → ${e.to} cases de route`
	}),
	calls: (e) => ({
		label: "une tournée toutes les",
		value: `${ln(e.from)} → ${ln(e.to)}`
	}),
	deep: () => ({ label: "taille la roche épuisée à plein régime, et non au tiers" }),
	admin: (e) => ({
		label: "administration",
		value: `${y(e.from)} → ${y(e.to)} de moins`
	}),
	appeal: (e) => ({
		label: "attrait alentour",
		value: `${e.from === null ? "0" : v(e.from)} → ${v(e.to)}`,
		...e.reach === null ? {} : { note: `jusqu'à ${c(e.reach, X)}` }
	}),
	upkeep: (e) => ({
		label: "entretien",
		value: `${e.from} → ${ne(e.to)}`
	})
}, En = {
	nextRank: "le prochain rang l'exige",
	shelvesFull: "ses rayons sont pleins",
	rockWorked: "sa roche est épuisée",
	millsWait: `${Ye("mill")} attendent ${F("wheat")}`,
	breadShort: `les maisons manquent ${$e("bread")} alors qu'on y travaille à plein`,
	unreached: "des maisons sont hors de portée de tout colporteur",
	beyondPriest: "des maisons sont hors de portée de son prêtre",
	fireRisk: "les maisons de ses rues courent un grand risque d'incendie"
}, Dn = {
	change: Tn,
	line: (e) => `${[e.label, ...e.value === void 0 ? [] : [e.value]].join(" ")}${e.note === void 0 ? "" : `, ${e.note}`}`,
	price: (e) => {
		let t = B({
			coins: 0,
			materials: e.materials
		});
		return `${i(e.coins)} tout de suite${t ? ` · les porteurs apportent ${t}` : ""}`;
	},
	short: (e) => `il manque ${i(e)}`,
	wanted: En,
	hint: (e) => `${En[e.reason]} : ${A(e.kind, e.level)} peut devenir ${p(Z(e.kind, e.level + 1))}. ${r("Touchez", "Cliquez")} le bâtiment, sous sa flèche dorée, pour commencer`,
	path: (e, t) => `${Q(e, t)} → ${Q(e, t + 1)}`,
	underWay: "en cours : les porteurs apportent les matériaux",
	begin: "cliquez pour commencer : le travail continue en attendant",
	pick: (e) => `agrandir : choisissez ${p(Z(e))} · Échap pour arrêter`,
	pickOne: "Choisissez un bâtiment à agrandir",
	already: (e) => `${_(d(Z(e)))} est déjà en cours d'agrandissement`,
	becoming: (e, t) => `devient ${p(Z(e, t))}`,
	built: "avancement",
	stillBring: (e) => `les porteurs doivent encore apporter ${e} ; le travail continue en attendant`,
	allIn: "tous les matériaux sont là ; les ouvriers les mettent en œuvre, et le travail continue en attendant"
}, On = {
	tree: "aucun arbre",
	stone: "aucun rocher de pierre pâle",
	ore: "aucun rocher sombre de minerai",
	water: "pas d'eau"
}, kn = {
	problem: {
		noRoad: () => "il faut une route au milieu d'un côté",
		nothingNear: (e) => `${On[e.source]} ${$(e.radius, X)}`
	},
	refused: (e, t) => `${_(Q(e))} : ${t}`
}, An = {
	appeal: {
		title: "attrait",
		keys: {
			townhouses: `${n.tiers[3].appeal}+ : ${w[3].home.other}`,
			citizens: `${n.tiers[2].appeal}+ : ${w[2].people.other}`,
			settlers: `de 0 à 4 : ${w[1].people.other} seulement`,
			fewer: "sous 0 : moins d'habitants, moins d'impôts",
			squalid: `${v(n.squalid)} ou moins : insalubre`
		},
		note: `Chaque point compte : ${p(w[1].home)} loge moins et paie moins pour chaque point sous 0, et paie plus au-dessus. L'industrie repousse les maisons ; les parcs (plus ils sont garnis, plus ils portent loin), ${p(Z("chapel"))}, ${p(Z("market"))} et les rues pavées les attirent.`
	},
	workers: {
		title: "travailleurs",
		keys: {
			staffed: "au complet",
			short: "manque de bras",
			none: "sans travailleurs",
			settlers: w[1].home.other,
			citizens: w[2].home.other
		},
		note: "Les habitants marchent au plus 15 cases de route pour aller travailler. Choisissez un lieu de travail pour voir sa portée et les maisons qu'elle couvre."
	},
	fire: {
		title: "incendie",
		keys: {
			good: "sous surveillance",
			fair: "en hausse",
			bad: "en danger, ou en feu"
		},
		note: `Les bâtiments prennent aussi la couleur. Le guetteur ${fn} remet à zéro le risque de chaque maison et atelier sur son chemin ; le vermillon veut dire plus de la moitié, il reste donc du temps. ${_(f(w[1].home))} en bois, les fours, les forges et l'entassement le font monter.`
	},
	health: {
		title: "santé",
		keys: {
			good: "visite récente",
			fair: "en hausse",
			bad: "en danger, ou malade"
		},
		note: `Le médecin ${pn} remet le risque à zéro et soigne les malades. La faim, l'entassement, l'insalubrité, la poussière des carrières et l'eau stagnante le font monter.`
	},
	order: {
		title: "ordre",
		keys: {
			good: "en ordre",
			fair: "en hausse",
			bad: "voleurs en maraude"
		},
		note: `Le sergent ${mn} maintient l'ordre. Un faible soutien, l'insalubrité et les maisons pas pleines le font monter ; d'abord le vol, puis la maison est laissée à l'abandon.`
	},
	condition: {
		title: "état",
		keys: {
			good: "en bon état",
			fair: "à réparer",
			bad: "en mauvais état : mi-régime"
		},
		note: `${_(un)} répare avec des planches et de la pierre ce que son maçon croise. À zéro, tout s'effondre.`
	}
}, jn = (e, t) => `attrait ${v(e)} jusqu'à ${c(t, X)}`, Mn = {
	burnt: "brûlée",
	collapsed: "effondrée",
	derelict: "abandonnée"
}, Nn = a("malade"), Pn = a("qui loge", "qui logent"), Fn = {
	status: {
		building: "en chantier",
		idle: "au repos",
		working: "au travail",
		starved: "en manque",
		blocked: "sans débouché",
		unstaffed: "sans travailleurs",
		unconnected: "sans route",
		paused: "en pause"
	},
	street: _n,
	cause: Sn,
	causeLine: (e) => e.fix === void 0 ? e.why : `${e.why} : ${e.fix}`,
	problem: wn,
	problemLine: (e) => `${e.label} : ${e.why}`,
	upgrade: Dn,
	place: kn,
	legend: An,
	risk: {
		ok: "bas",
		some: (e) => y(e),
		high: (e) => `élevé, ${y(e)}`
	},
	salvage: (e) => {
		let t = _t(e.salvage);
		return `${e.cancelled ? "annuler" : "démolir"}${t ? ` : ${t}` : ""}`;
	},
	mood: {
		base: "humeur de la ville",
		needs: "besoins satisfaits",
		taxes: "impôts actuels",
		grudge: "rancune pour les impôts passés",
		debt: "salaires impayés",
		crown: "mécontentement de la couronne",
		winter: "un hiver de disette"
	},
	goal: {
		text: {
			residents: (e) => `${e} habitants`,
			citizens: (e) => `${y(e)} de ${w[2].people.other}`,
			burghers: (e) => `${y(e)} de ${w[3].people.other}`,
			approval: (e) => `soutien d'au moins ${e}`,
			income: (e) => `${e} pièces par minute, sans dette`,
			hall: (e) => p(Z("townhall", e))
		},
		value: {
			residents: (e) => `${e}`,
			citizens: (e) => y(e),
			burghers: (e) => y(e),
			approval: (e) => `${e}`,
			income: (e) => `${e}`,
			hall: (e, t) => e >= t ? "oui" : "pas encore"
		}
	},
	alerts: {
		fire: (e, t) => `${e} en feu : ${t ? `les pompiers ${M("de", "firewatch")} arrivent` : `construisez ${j("firewatch")} à proximité : ses pompiers éteignent les incendies`}`,
		sick: (e, t) => `${c(e, $t)} ${s(e, Nn)}, ${s(e, Pn)} moitié moins de monde : ${t ? `${j("healer")} à portée soigne les malades` : `construisez ${j("healer")} parmi les maisons`}`,
		idle: (e) => `au repos : ${e.map((e) => `${A(e.kind)} attend ${F(e.good)}${e.n > 1 ? ` ×${e.n}` : ""}`).join(", ")}. Produisez-en davantage, ou achetez-en dans le panneau ${rn}`,
		remote: (e) => `aucun travailleur pour ${e.map((e) => `${A(e.kind)}${e.n > 1 ? ` ×${e.n}` : ""}`).join(", ")} : posez des ${te("homes")} ${$(15)}, ou une route vers les maisons voisines`,
		hungry: `pas de nourriture en réserve, alors les maisons ont faim et ne paient pas d'impôts : construisez ${g(Z("fishery"), "un autre", "une autre")} ${qe("fishery")}, ou achetez ${F("fish")} dans le panneau ${rn}`
	},
	building: {
		beingBuilt: "en chantier",
		waitingFor: "en attente de",
		carriersBring: "les porteurs les apportent de la réserve : achetez ce qui manque dans le panneau de la ville",
		builders: "ouvriers",
		atWork: "au travail",
		workers: "travailleurs",
		staffed: (e, t) => `${e} sur ${t}`,
		nobodyNear: (e) => {
			let t = w[e === "citizens" ? 2 : 1].people;
			return `${g(t, "aucun", "aucune")} ${t.one} n'habite ${$(15)} : posez des maisons plus près`;
		},
		allTaken: `tous ceux d'alentour ont un emploi : posez d'autres maisons ${$(15)}`,
		apprentices: "des colons remplacent les citoyens, aux trois quarts du rythme",
		makes: "produit",
		recipe: (e, t) => e ? `${ie(e)} → ${ie(t)}` : C[t].name,
		walkersOut: "en tournée",
		handedOut: "distribué, dernière minute",
		handedTo: (e) => `à ${c(e, $t)} sur ses tournées`,
		nothing: "rien",
		nobodyNeeded: "aucune maison sur ses tournées n'avait besoin de ce qu'elles apportaient",
		shelf: "en rayon",
		holds: "contient",
		tools: C.tools.name,
		none: g(C.tools, "aucun", "aucune"),
		noTools: `mi-régime jusqu'à ce qu'il en arrive ${g(C.tools, "un", "une")} : ${p(Z("smithy"))} en fait, ou achetez-en dans le panneau de la ville`,
		upkeep: "entretien",
		upkeepValue: (e) => ne(e),
		condition: "état",
		runDown: `mi-régime, et risque de s'effondrer : ${un} s'en charge`,
		wearing: `${un} s'en charge quand son maçon passe`,
		fireRisk: "risque d'incendie",
		fireCure: `le guetteur ${fn} le fait baisser en passant`,
		appeal: "attrait alentour",
		work: "au travail",
		running: "fonctionnement",
		help: {
			upkeep: "L'entretien se paie chaque minute tant que le bâtiment est debout, un quart en pause.",
			condition: `Tout s'use ; ${un} répare.`,
			hot: "Un four ou une forge : un risque d'incendie sur place et pour les maisons à 2 cases ou moins.",
			appeal: (e, t) => `Le bâtiment change l'agrément des rues jusqu'à ${c(e, X)}${t ? " : les maisons proches logent moins de monde et paient moins" : ""}.`
		}
	},
	house: {
		household: "foyer",
		beingBuilt: "en chantier",
		builders: "ouvriers",
		waitingPlank: `en attente ${we(C.planks)}`,
		closed: "fermée",
		empty: "vide",
		closedNote: `elle ne paie pas d'impôts et ne coûte rien ${h("à", dn)} : rouvrez-la et les colons reviennent`,
		fewer: {
			sick: "moitié moins tant qu'elle est malade",
			disapproval: "moins tant que la ville désapprouve son maire",
			street: (e) => `moins dans une rue pauvre : ${e}`,
			taxed: (e) => `moins avec des impôts à ${y(e)} : certains s'en vont`,
			needs: "moins tant que tous les besoins ne sont pas satisfaits"
		},
		onFire: "en feu",
		fled: "tout le monde a fui",
		sick: "malade",
		halved: "moitié moins",
		sickNote: `ça passe en une minute, ou à la visite du médecin ${pn}`,
		residents: "habitants",
		living: (e, t) => `${e} sur ${t}`,
		pays: "paie",
		paying: (e) => ne(e),
		hungry: "affamée",
		hungryNote: "affamée : sans nourriture, pas d'impôts",
		could: (e) => `${ne(e)} avec tous les besoins satisfaits`,
		worksAt: "lieu de travail",
		workplace: (e) => Q(e),
		nothingNearby: "rien à proximité",
		needs: "besoins",
		met: "✓",
		missing: "manque",
		forTier: (e) => `pour ${f(w[e].people)}`,
		street: "rue",
		streetOf: (e, t) => `${v(e)} sur ${t}`,
		desirability: (e) => v(e),
		services: "services",
		rebuilding: "reconstruction",
		rebuilt: "faite ✓",
		shortOf: (e) => `il manque à la ville ${[...e.coins > 0 ? [i(e.coins)] : [], ...Object.entries(e.materials).map(([e, t]) => re(e, t))].join(", ")}`,
		waitsForStore: `elle reste à son niveau jusqu'à ce que la réserve l'ait : produisez-le, ou achetez-le dans le panneau ${rn}`,
		rebuiltAlready: "déjà reconstruite : elle remonte gratuitement",
		readyFor: (e) => `prête pour ${f(w[e].people)}`,
		readyNote: "elle grandit à l'arrivée du prochain habitant, et paie alors sa reconstruction",
		safety: "risques et usure",
		risks: "risques",
		allLow: "tous bas",
		riskOf: {
			fire: "risque d'incendie",
			health: "risque sanitaire",
			order: "risque de vol"
		},
		cure: {
			fire: `le guetteur ${fn} le fait baisser`,
			health: `le médecin ${pn} le fait baisser`,
			order: `le sergent ${mn} le fait baisser`
		},
		robbed: "cambriolée",
		times: (e) => `${e}×`,
		condition: "état",
		runDown: `elle tire la rue vers le bas et risque de s'effondrer : ${un} s'en charge`,
		wearing: `${un} s'en charge quand son maçon passe`,
		needsHelp: {
			1: `Rouge : il lui faut ceci maintenant. Ambre : il lui faut ceci pour devenir ${p(w[2].home)}, qui loge et paie deux fois plus. ${_(d(C.bread))} ${g(C.bread, "seul", "seule")} fait déjà payer ${p(w[1].home)} moitié plus. Les tournées apportent les besoins le long de la route ; la rue, c'est l'agrément du lieu (attrait ${n.tiers[2].appeal} pour ${f(w[2].people)}).`,
			2: `Rouge : il lui faut ceci maintenant, sinon elle redevient ${p(w[1].home)}. Ambre : il lui faut ceci pour devenir ${p(w[3].home)}, dans une rue d'attrait ${n.tiers[3].appeal} où passent ${p(Z("firewatch"))}, ${p(Z("healer"))} et ${p(Z("watchhouse"))}.`,
			3: `Rouge : il lui faut ceci maintenant, sinon elle redevient ${p(w[2].home)}.`
		},
		safetyHelp: "Le risque d'incendie, de maladie et de vol de chaque maison monte lentement ; la tournée du service correspondant le fait baisser en passant.",
		summary: (e) => c(e, tn)
	},
	park: {
		worth: jn,
		part: {
			ground: (e) => e.capped ? "terrain (plafonné)" : "terrain",
			ways: (e) => e.count === 1 ? "entrée depuis la rue" : "entrées depuis la rue",
			prop: (e) => O[e.prop].noun.one
		},
		size: "taille",
		sizeOf: (e, t) => `${c(e, X)} · beauté ${Ae(t)}`,
		madeOf: "composé de",
		parts: (e) => e.map((e) => `${e.label} ${Ae(e.value)}`).join(", ") || "rien pour l'instant",
		streets: "les rues alentour",
		ways: "entrées depuis la rue",
		waysIn: (e) => `${e}${e > 2 ? " (2 comptent)" : ""}`,
		none: "aucune",
		noWays: `posez ${p(D.path.noun)} ou ${p(D.square.noun)} jusqu'à une route : +1,5 par entrée, deux comptent`,
		furnishings: "décor qui compte",
		furnished: (e, t) => `${e} sur ${t}`,
		crowded: (e) => `${e} de trop : un élément compte pour 2 cases de parc, alors posez plus de terrain`,
		nicerWith: "plus beau avec",
		missing: (e) => e.map((e) => O[e].noun.one).join(", "),
		upkeep: "entretien",
		upkeepValue: (e) => ne(e)
	},
	ruin: {
		cause: Mn,
		happened: "ce qui s'est passé",
		what: {
			burnt: "un incendie",
			collapsed: "un effondrement, faute d'entretien",
			derelict: "l'abandon, après les vols"
		},
		appeal: "attrait alentour",
		untilCleared: "jusqu'à son déblaiement : rasez-la"
	},
	tooltip: {
		building: (e) => `${Q(e.kind, e.level)} · ${e.state}${e.works ? ` · devient ${p(Z(e.kind, e.works.level))}, travaux à ${y(e.works.percent)}` : ""}`,
		bulldozeBuilding: (e, t, n) => `${Q(e, t)} · ${n}`,
		hallStays: `${d(dn)} reste`,
		bulldozeHome: (e, t) => `${w[e].home.one} · ${t}`,
		homeClosed: (e) => `${w[e].home.one} · ${g(w[e].home, "fermé", "fermée")}`,
		home: (e) => `${w[e.tier].home.one} · ${c(e.residents, tn)} · attrait ${e.desirability}${e.burning ? " · en feu !" : e.sick ? " · malade" : ""}`,
		ruin: (e) => `ruine · ${Mn[e]} · rasez pour déblayer`,
		park: (e, t) => `parc · ${"prop" in e ? O[e.prop].noun.one : D[e.ground].noun.one}${t ? ` · ${c(t.cells, X)} · ${jn(t.value, t.reach)}` : ""}`,
		placeLocked: (e, t) => `${Q(e)} · ${oe(Et, t)}`,
		placeNoRoom: (e) => `${Q(e)} · pas de place ici`,
		placeProblem: (e, t) => `${Q(e)} · ${t}`,
		placeCost: (e, t) => `${Q(e)} · ${B(t)}`,
		pave: (e) => `paver · ${i(e.coins)} et ${re("stone", e.stone)} la case · on marche plus vite`,
		desirability: (e) => `attrait ${e}`,
		cancel: "relâchez ici pour annuler",
		homesWorth: (e) => e > 0 ? ` · ${ne(e, !0)} une fois la nourriture arrivée` : " · l'entretien dépasse les impôts : les belles maisons paient mieux",
		homes: (e, t) => `maisons · ${B(e)} chacune${t ?? " · posez-les le long d'une route"}`,
		road: (e) => `route · ${i(e)} la case`,
		roadStroke: (e, t) => `${c(e, en)} · ${B(t)}`,
		homesStroke: (e, t, n) => `${c(e, $t)} · ${B(t)}${n}`,
		paveStroke: (e, t) => `paver ${c(e, X)} · ${B(t)}`,
		groundStroke: (e, t, n) => `${D[e].noun.one} · ${c(t, X)} · ${B(n)}`,
		ground: (e, t, n) => `${D[e].noun.one} · ${B(t)}${n === null ? "" : ` · parc ${v(n)} d'attrait`}`,
		prop: (e, t, n) => `${O[e].noun.one} · ${B(t)}${n ? ` · parc ${v(n.value)} d'attrait${n.before === null ? "" : ` (actuellement ${v(n.before)})`}` : ""}${n?.crowded ? " · trop chargé" : ""}`,
		propNeedsPark: (e) => `${O[e].noun.one} · posez d'abord le terrain du parc`,
		removeProp: (e) => `enlever ${d(O[e].noun)}`,
		removeGround: (e) => `enlever ${d(D[e].noun)}`,
		workedFace: (e) => `front taillé ${m(C[e ? "ore" : "stone"])} · rasez pour le dégager`,
		rock: (e, t) => `${C[e ? "ore" : "stone"].name} · encore ${t}`,
		walkersReach: (e) => `ses tournées vont à ${e} cases de route de la porte`,
		workersFrom: `ses travailleurs viennent des maisons ${$(15)}`,
		residentsWalk: `les habitants vont travailler ${$(15)}`
	}
}, In = {
	locale: "fr",
	format: {
		signed: v,
		grouping: je,
		and: Oe,
		or: ke
	},
	...Ge,
	cost: B,
	salvage: _t,
	amount: V,
	chronicle: wt,
	ended: Tt,
	notice: Ot,
	lock: Et,
	needsRank: Dt,
	commands: Xt,
	toolbar: Zt,
	mapViews: Qt,
	guide: ht,
	view: Fn,
	page: Yt
};
export { In as fr };
