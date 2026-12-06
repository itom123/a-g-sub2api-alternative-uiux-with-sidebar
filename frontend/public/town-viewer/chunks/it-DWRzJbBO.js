import { K as e, R as t, U as n, a as r, b as ee, i as te, l as i, n as a, o as ne, r as o, s as re, t as ie, u as ae, z as oe } from "./wording-Dqho1CJ2.js";
// inkline/src/i18n/it/grammar.ts
var se = new Intl.PluralRules("it"), ce = new Intl.ListFormat("it", { type: "conjunction" }), le = new Intl.ListFormat("it", { type: "disjunction" }), ue = new Intl.NumberFormat("it"), s = (e, t) => ({
	one: e,
	other: t,
	gender: "m"
}), c = (e, t) => ({
	one: e,
	other: t,
	gender: "f"
}), de = (e, t) => se.select(e) === "one" ? t.one : t.other, l = (e, t) => `${e} ${de(e, t)}`, fe = /^[aeiouàèéìòù]/i, pe = /^(s[^aeiouàèéìòù]|z|gn|ps|pn|x|y)/i, u = (e, t) => e.endsWith("'") ? `${e}${t}` : `${e} ${t}`, me = (e, t, n) => t === "f" ? n ? "le" : fe.test(e) ? "l'" : "la" : n ? fe.test(e) || pe.test(e) ? "gli" : "i" : fe.test(e) ? "l'" : pe.test(e) ? "lo" : "il", he = (e, t) => t === "f" ? fe.test(e) ? "un'" : "una" : pe.test(e) ? "uno" : "un", d = (e) => u(m(e), e.one), f = (e) => u(m(e, !0), e.other), p = (e) => u(ge(e), e.one), m = (e, t = !1) => me(t ? e.other : e.one, e.gender, t), ge = (e) => he(e.one, e.gender), _e = {
	di: "de",
	a: "a",
	da: "da",
	in: "ne",
	su: "su"
}, ve = (e, t) => {
	let n = _e[e];
	switch (t) {
		case "il": return `${n}l`;
		case "i": return `${n}i`;
		case "gli": return `${n}gli`;
		default: return `${n}l${t}`;
	}
}, ye = (e, t, n = !1) => ve(e, m(t, n)), h = (e, t) => u(ye(e, t), t.one), g = (e, t) => u(ye(e, t, !0), t.other), _ = (e, t, n) => e.gender === "f" ? n : t, be = [
	"nessun",
	"un",
	"due",
	"tre",
	"quattro",
	"cinque",
	"sei",
	"sette",
	"otto",
	"nove",
	"dieci"
], xe = (e) => be[e] ?? `${e}`, Se = (e, t) => e === 1 ? p(t) : `${xe(e)} ${de(e, t)}`, v = (e) => e.charAt(0).toLocaleUpperCase("it") + e.slice(1), Ce = (e) => ce.format(e), we = (e) => le.format(e), Te = new Intl.NumberFormat("it", { maximumFractionDigits: 1 }), Ee = (e) => Te.format(e), De = (e) => ue.format(e), y = (e) => `${e > 0 ? "+" : e < 0 ? "−" : ""}${Math.abs(e)}`, b = (e, t) => ({
	noun: e,
	blurb: t
}), Oe = {
	townhall: [
		b(s("municipio", "municipi"), "il cuore del paese: magazzino, tasse e un ambulante con le provviste"),
		b(s("palazzo delle gilde", "palazzi delle gilde"), "il municipio con una torre dell'orologio: contiene il doppio, manda più portatori, il suo ambulante va più lontano e amministra il paese con un decimo in meno"),
		b(s("palazzo di città", "palazzi di città"), "una sede a cupola per la città: contiene più di tutti, manda più portatori di tutti, arriva più lontano e amministra la città con un quinto in meno")
	],
	warehouse: [b(s("magazzino", "magazzini"), "conserva le merci più vicino a dove si producono e si usano"), b(s("deposito", "depositi"), "un piazzale di carico e un argano: contiene più del doppio e manda altri due portatori")],
	granary: [b(s("granaio", "granai"), "conserva il cibo, e fa durare pesce e pane cinque volte più a lungo")],
	lumberjack: [b(s("taglialegna", "taglialegna"), "abbatte gli alberi cresciuti lì vicino per farne legname")],
	forester: [b(s("guardaboschi", "guardaboschi"), "pianta alberi sul terreno libero lì vicino")],
	quarry: [b(c("cava", "cave"), "taglia la pietra dalle rocce lì vicino"), b(c("bottega dello scalpellino", "botteghe dello scalpellino"), "una gru e la baracca di uno scalpellino: continua a tagliare la roccia esaurita a pieno ritmo, non a un terzo; un vicino più polveroso")],
	mine: [b(c("miniera", "miniere"), "estrae il minerale da un giacimento lì vicino")],
	fishery: [b(c("peschiera", "peschiere"), "pesca; le serve un tratto d'acqua tutto suo entro due caselle")],
	smokehouse: [b(s("affumicatoio", "affumicatoi"), "affumica il pesce, che così dura tutto l'inverno")],
	sawmill: [b(c("segheria", "segherie"), "sega il legname in tavole")],
	smithy: [b(c("fucina", "fucine"), "forgia il minerale in attrezzi")],
	farm: [b(c("fattoria", "fattorie"), "semina i campi intorno e raccoglie il grano"), b(c("tenuta", "tenute"), "un fienile e una colombaia: un terzo bracciante miete gli stessi campi una volta e mezza più in fretta")],
	mill: [b(s("mulino", "mulini"), "macina il grano in farina")],
	bakery: [b(s("forno", "forni"), "cuoce la farina in pane"), b(s("panificio", "panifici"), "un secondo forno e un terzo fornaio: pane ogni quattro secondi invece di sei")],
	sheep: [b(s("ovile", "ovili"), "tosa le pecore per la lana")],
	weaver: [b(c("tessitoria", "tessitorie"), "tesse la lana in stoffa")],
	carpenter: [b(c("falegnameria", "falegnamerie"), "fa mobili con le tavole, per le palazzine dei borghesi")],
	market: [b(s("mercato", "mercati"), "un ambulante porta pesce, pane, stoffa e mobili alle case davanti a cui passa"), b(s("mercato coperto", "mercati coperti"), "una loggia coperta: il suo ambulante va più lontano, più spesso, e la via intorno è più bella")],
	chapel: [b(c("cappella", "cappelle"), "un ambulante porta la fede alle case davanti a cui passa"), b(c("chiesa", "chiese"), "una chiesa con il campanile: il suo prete va più lontano, più spesso, e le vie intorno sono le più belle")],
	firewatch: [b(c("guardia del fuoco", "guardie del fuoco"), "una vedetta controlla che case e botteghe lungo la via non prendano fuoco; i pompieri corrono a ogni incendio"), b(c("caserma dei pompieri", "caserme dei pompieri"), "una torre con la campana e una pompa: la vedetta va più lontano, più spesso, e corrono quattro pompieri invece di due")],
	healer: [b(c("infermeria", "infermerie"), "un medico visita le case lungo la via e cura i malati")],
	hospital: [b(s("ospedale", "ospedali"), "i medici passano più spesso e vanno più lontano")],
	watchhouse: [b(s("posto di guardia", "posti di guardia"), "un gendarme percorre le vie e mantiene l'ordine nelle case lungo il cammino")],
	builder: [b(c("bottega del muratore", "botteghe del muratore"), "un muratore ripara le case e gli edifici lungo la via, con tavole e pietra")]
}, x = (e, t = 0) => {
	let n = Oe[e];
	return n[Math.max(0, Math.min(t, n.length - 1))] ?? n[0];
}, ke = (e) => ({
	...e,
	name: e.other,
	counted: !0
}), S = (e) => ({
	...e,
	name: e.one,
	counted: !1
}), C = {
	wood: S(s("legname", "legname")),
	planks: ke(c("tavola", "tavole")),
	stone: S(c("pietra", "pietra")),
	ore: S(s("minerale", "minerale")),
	tools: ke(s("attrezzo", "attrezzi")),
	fish: S(s("pesce", "pesce")),
	smoked: S(s("pesce affumicato", "pesce affumicato")),
	wheat: S(s("grano", "grano")),
	flour: S(c("farina", "farina")),
	bread: S(s("pane", "pane")),
	wool: S(c("lana", "lana")),
	cloth: S(c("stoffa", "stoffa")),
	furniture: ke(s("mobile", "mobili"))
}, w = (e, t) => {
	let n = C[e];
	return n.counted ? `${t} ${t === 1 ? n.one : n.other}` : `${t} di ${n.name}`;
}, T = {
	1: {
		people: s("colono", "coloni"),
		home: c("capanna dei coloni", "capanne dei coloni")
	},
	2: {
		people: s("cittadino", "cittadini"),
		home: c("casa dei cittadini", "case dei cittadini")
	},
	3: {
		people: s("borghese", "borghesi"),
		home: c("palazzina", "palazzine")
	}
}, Ae = [
	c("borgata", "borgate"),
	s("villaggio", "villaggi"),
	c("cittadina", "cittadine"),
	c("città", "città")
], E = (e) => Ae[Math.max(0, Math.min(e, Ae.length - 1))] ?? Ae[0], je = {
	small: "piccola",
	medium: "media",
	large: "grande"
}, Me = {
	rich: {
		name: "ricca",
		blurb: "boschi fitti, pietra e minerale in abbondanza, due laghi, il tesoro pieno"
	},
	fair: {
		name: "discreta",
		blurb: "abbastanza di tutto, se non lo si spreca"
	},
	harsh: {
		name: "aspra",
		blurb: "boschi radi, poca pietra, un solo giacimento di minerale, un solo lago"
	}
}, D = {
	mild: "mite",
	normal: "normale",
	hard: "rigido"
}, O = {
	lawn: b(s("prato", "prati"), "erba su cui disporre un parco"),
	flowers: b(c("aiuola", "aiuole"), "bordure fiorite: più belle del prato"),
	path: b(s("vialetto di ghiaia", "vialetti di ghiaia"), "una passeggiata attraverso il parco"),
	square: b(c("piazzetta lastricata", "piazzette lastricate"), "selciato di pietra, su cui posare una statua o una fontana")
}, k = {
	lamp: b(s("lampione", "lampioni"), "un lampione di ferro lungo la passeggiata"),
	fountain: b(c("fontana", "fontane"), "una vasca di pietra con acqua fresca"),
	statue: b(c("statua", "statue"), "un fondatore di pietra, l'orgoglio del parco")
}, Ne = {
	food: "cibo",
	bread: "pane",
	cloth: "stoffa",
	faith: "fede",
	furniture: "mobili"
}, Pe = {
	townhall: "del Municipio",
	warehouse: "del Magazzino",
	granary: "del Granaio",
	lumberjack: "dei Taglialegna",
	forester: "del Bosco",
	quarry: "della Cava",
	mine: "della Miniera",
	fishery: "dei Pescatori",
	smokehouse: "dell'Affumicatoio",
	sawmill: "della Segheria",
	smithy: "dei Fabbri",
	farm: "della Fattoria",
	mill: "del Mulino",
	bakery: "dei Fornai",
	sheep: "dei Pastori",
	weaver: "dei Tessitori",
	market: "del Mercato",
	chapel: "della Cappella",
	firewatch: "della Guardia",
	healer: "dei Medici",
	hospital: "dell'Ospedale",
	watchhouse: "della Ronda",
	builder: "dei Muratori",
	carpenter: "dei Falegnami"
}, Fe = [
	"Via",
	"Vicolo",
	"Corso",
	"Contrada",
	"Salita",
	"Strada"
], Ie = (e) => e === null ? "i margini del paese" : `${e.kind === "townhall" ? "Piazza" : Fe[e.way % Fe.length]} ${Pe[e.kind]}`, A = (e) => e === null ? "ai margini del paese" : `in ${Ie(e)}`, Le = {
	kind: {
		title: (e, t = 0) => v(x(e, t).noun.one),
		name: (e, t = 0) => x(e, t).noun.one,
		blurb: (e, t = 0) => x(e, t).blurb
	},
	good: { name: (e) => C[e].name },
	tier: {
		people: (e) => T[e].people.other,
		home: (e) => T[e].home.one
	},
	rank: (e) => E(e).one,
	size: (e) => je[e],
	land: {
		name: (e) => Me[e].name,
		blurb: (e) => Me[e].blurb
	},
	winter: (e) => D[e],
	ground: {
		title: (e) => v(O[e].noun.one),
		name: (e) => O[e].noun.one,
		blurb: (e) => O[e].blurb
	},
	prop: {
		title: (e) => v(k[e].noun.one),
		name: (e) => k[e].noun.one,
		blurb: (e) => k[e].blurb
	},
	need: (e) => Ne[e],
	place: Ie
}, Re = (e, t = 0) => re(e, x(e, t).noun.one), ze = (e, t = 0) => re(e, x(e, t).noun.other), j = (e, t = 0) => u(m(x(e, t).noun), Re(e, t)), Be = (e, t = 0) => u(m(x(e, t).noun, !0), ze(e, t)), M = (e, t = 0) => u(ge(x(e, t).noun), Re(e, t)), N = (e, t, n = 0) => u(ye(e, x(t, n).noun), Re(t, n)), Ve = (e) => ({
	word: C[e],
	many: C[e].counted
}), P = (e) => ne(e), F = (e) => u(m(Ve(e).word, Ve(e).many), P(e)), He = (e, t) => u(ye(e, Ve(t).word, Ve(t).many), P(t)), Ue = (e, t) => C[e].counted ? `${t} ${ne(e, t === 1 ? C[e].one : C[e].other)}` : `${t} di ${P(e)}`, I = te, We = ae, Ge = r("tocca", "clicca"), Ke = r("Tocca", "Clicca"), qe = (e, t, n) => C[e].counted ? n : t, Je = (e) => `${v(F(e))} ${qe(e, "scarseggia", "scarseggiano")}`, L = "è in piedi", Ye = "sono in piedi", R = (e) => E(e).one, Xe = `Con ${I("speed")} il tempo scorre più in fretta.`, Ze = {
	founding: "Fondazione",
	standing: "Tenerlo in piedi",
	citizens: "Far crescere i cittadini",
	governing: "Governo"
}, Qe = {
	homes: {
		action: `Scegli ${I("homes")} e trascina lungo la strada grigia intorno al municipio${r(", poi tocca Posa", "")}.`,
		why: "I coloni vanno ad abitare nelle case che toccano una strada, e ogni casa paga le tasse: le entrate del paese.",
		goal: `una casa ${L}`
	},
	road: {
		action: `Scegli ${I("road")} e traccia una strada da quella del municipio verso l'acqua.`,
		why: `A ogni edificio serve una strada che tocchi il centro di un suo lato, o nessuno può raggiungerlo. Poi viene ${j("fishery")}, che vuole l'acqua vicina.`,
		goal: "una strada arriva a due caselle dall'acqua"
	},
	fishery: {
		action: `${Ke} ${Re("fishery")}, poi scegli un punto su quella strada, con l'acqua a non più di due caselle.`,
		why: `I coloni mangiano ${P("fish")}. Il paese ne ha un poco all'inizio, e in magazzino ${F("fish")} va a male.`,
		goal: `${M("fishery")} ${L}`
	},
	look: {
		action: `Scegli ${I("select")} e ${Ge} ${j("fishery")} per aprire il suo pannello.`,
		why: "A un edificio servono lavoratori dalle case entro 15 caselle di strada; il suo pannello dice quanti ne ha e che cosa lo frena. Il contatore dei posti di lavoro in alto li somma tutti.",
		goal: "apri il pannello di un edificio"
	},
	lumberjack: {
		action: `Costruisci ${M("lumberjack")} su una strada accanto agli alberi.`,
		why: `${Je("planks")}, e ogni casa e ogni edificio ne costa. ${v(He("da", "wood"))} nascono ${F("planks")}.`,
		goal: `${M("lumberjack")} ${L}`
	},
	sawmill: {
		action: `Costruisci ${M("sawmill")} su una strada vicino ${N("a", "lumberjack")}.`,
		why: `Le merci nascono in catena: ${j("lumberjack")} taglia ${F("wood")}, e ${j("sawmill")} ne fa ${P("planks")}. I portatori trasportano le merci tra i due lungo le strade.`,
		goal: `${M("sawmill")} ${L}`
	},
	term: {
		action: `Apri il pannello ${I("town")} e leggi gli obiettivi in cima.`,
		why: `Raggiungerli fa salire il paese da ${R(0)} a ${R(1)}, ${R(2)} e ${R(3)}, ogni volta con una ricompensa della corona. Con ${I("pause")} fermi l'orologio quando ti serve pensare.`,
		goal: "apri il pannello del paese"
	},
	grow: {
		action: "Traccia altre strade e altre case finché non ci sono dieci case in piedi.",
		why: `Più gente paga più tasse, e sblocca nuovi edifici in ${I("build")}. La guida chiede un edificio solo quando al paese serve.`,
		goal: `10 case ${Ye}`
	},
	quarry: {
		action: `Costruisci ${M("quarry")} su una strada accanto alle rocce chiare.`,
		why: `${Je("stone")}, e le botteghe che servono ai cittadini ne costano. Le rocce scure sono ${P("ore")}, per dopo.`,
		goal: `${M("quarry")} ${L}`
	},
	cloth: {
		action: `Costruisci ${M("sheep")} e ${M("weaver")}, su strade vicine tra loro.`,
		why: `Una casa diventa ${p(T[2].home)} con ${P("bread")}, ${P("cloth")} e fede. ${v(j("sheep"))} dà ${F("wool")}, e ${j("weaver")} ne fa ${P("cloth")}.`,
		goal: `${M("sheep")} e ${M("weaver")} ${Ye}`
	},
	chapel: {
		action: `Costruisci ${M("chapel")} su una strada tra le case.`,
		why: `La fede è il secondo bisogno. Il prete ${N("di", "chapel")} la porta alle case davanti a cui passa, e ${j("chapel")} rende più bella la sua via.`,
		goal: `${M("chapel")} ${L}`
	},
	wheat: {
		action: `Costruisci ${M("farm")} e ${M("mill")}.`,
		why: `${v(F("bread"))} è il terzo bisogno, e la catena più lunga: ${j("farm")} coltiva ${F("wheat")}, e ${j("mill")} ne fa ${P("flour")}.`,
		goal: `${M("farm")} e ${M("mill")} ${Ye}`
	},
	bakery: {
		action: `Costruisci ${M("bakery")} vicino ${N("a", "mill")}.`,
		why: `Con ${F("flour")} ${N("di", "mill")} fa ${F("bread")}. Anche ${p(T[1].home)} con ${F("bread")} in tavola paga la metà in più.`,
		goal: `${M("bakery")} ${L}`
	},
	citizens: {
		action: `Scegli ${I("select")} e ${Ge} una casa per vedere che cosa le manca ancora per ospitare cittadini.`,
		why: `Con ${P("bread")}, ${P("cloth")}, fede e una via di attrattiva 5, una casa cresce appena il magazzino ne paga ${F("planks")} e ${F("stone")}. Il suo pannello elenca che cosa manca.`,
		goal: "la prima casa ospita cittadini"
	},
	goals: {
		action: `Apri il pannello ${I("town")} per vedere quanto manca agli obiettivi.`,
		why: "I primi cittadini sono arrivati, e ogni rango ne chiede una quota più grande.",
		goal: "apri il pannello del paese"
	},
	ranks: {
		action: `Raggiungi ogni obiettivo nel pannello ${I("town")} per far salire di rango il paese.`,
		why: `Mantienili per due minuti e il paese sale, fino a diventare ${R(3)}. Il rango di ${R(2)} apre gli ampliamenti ${N("di", "market")} e ${N("di", "chapel")}. La guida si fa sentire quando qualcosa ha bisogno di te.`,
		goal: `il paese è ${p(E(3))}`
	},
	crown: {
		action: "Manda alla corona ciò che chiede, con il pulsante «invia» sulla sua richiesta in alto.",
		why: "Paga in monete. Una richiesta senza risposta è una multa, e tre mancate di fila chiudono il tuo mandato.",
		goal: "le merci sono inviate"
	},
	winter: {
		action: `Costruisci ${M("granary")} o ${M("smokehouse")} prima che arrivi l'inverno.`,
		why: `D'inverno la pesca rallenta, le case mangiano di più, e in magazzino ${F("fish")} va a male. Con ${M("granary")} dura cinque volte di più, e ${F("smoked")} dura tutto l'inverno.`,
		goal: `${M("granary")} o ${M("smokehouse")} ${L}`
	},
	tools: {
		action: `Nel pannello ${I("town")}, sotto merci e commercio, imposta ${F("tools")} su compra.`,
		why: `Le botteghe consumano ${F("tools")}, e solo ${M("smithy")} ne produce: apre a 10 cittadini.`,
		goal: `il paese compra ${P("tools")}, o ${M("smithy")} ${L}`
	},
	forester: {
		action: `Costruisci ${M("forester")} accanto ${N("a", "lumberjack")}.`,
		why: `${v(j("lumberjack"))} sta finendo gli alberi, e ${M("forester")} gliene pianta di nuovi.`,
		goal: `${M("forester")} ${L}`
	},
	firewatch: {
		action: `Costruisci ${M("firewatch")} su una strada tra le case.`,
		why: `Le capanne di legno prendono fuoco, e un incendio passa ai vicini. La sua vedetta tiene basso il rischio, e i suoi pompieri spengono gli incendi. La ${We("fire")} mostra il rischio.`,
		goal: `${M("firewatch")} ${L}`
	},
	builder: {
		action: `Costruisci ${M("builder")} vicino agli edifici malandati.`,
		why: `Un edificio malandato lavora a metà ritmo e può crollare. Il suo muratore ripara ciò che incontra, con ${P("planks")} e ${P("stone")}. La ${We("condition")} mostra come stanno gli edifici.`,
		goal: `${M("builder")} ${L}`
	},
	market: {
		action: `Costruisci ${M("market")} tra le case più lontane dal municipio.`,
		why: `Alcune case sono fuori dalla portata dell'ambulante del municipio, che arriva solo a 20 caselle di strada, e restano senza cibo. L'ambulante di ${M("market")} lo porta più lontano.`,
		goal: `${M("market")} ${L}`
	},
	markethall: {
		action: `${Ke} ${j("market")} (la freccia d'oro sopra) e dal suo pannello avvia ${j("market", 1)}.`,
		why: `Alcune case sono fuori dalla portata di ogni ambulante del cibo. L'ambulante di ${M("market", 1)} va più lontano e più spesso, senza pagare il mantenimento di due ${ze("market")}.`,
		goal: `${M("market", 1)} ${L}`
	},
	street: {
		action: `Porta la via di questa casa ad attrattiva 5: aggiungi lì vicino ${M("chapel")}, ${M("market")} o un parco, e tieni lontane le botteghe.`,
		why: `Ha ${P("bread")}, ${P("cloth")} e fede, ma i cittadini vivono solo in una via decorosa. La ${We("appeal")} la mostra via per via.`,
		goal: "una casa in una bella via ospita cittadini"
	},
	carpenter: {
		action: `Costruisci ${M("carpenter")}: fa ${P("furniture")} con ${F("planks")}.`,
		why: `${v(f(T[3].people))} vivono ${g("in", T[3].home)}, e a ${p(T[3].home)} servono ${P("furniture")}: due pezzi perché una casa lo diventi, e ogni tanto uno nuovo ${N("da", "market")} perché lo resti. Sono le case che pagano di più e ospitano più gente.`,
		goal: `${M("carpenter")} ${L}`
	},
	healer: {
		action: `Costruisci ${M("healer")} su una strada tra le case.`,
		why: `La malattia si diffonde, e una casa malata ospita la metà della gente. Il medico ${N("di", "healer")} visita le case e le cura. La ${We("health")} mostra il rischio.`,
		goal: `${M("healer")} ${L}`
	},
	watchhouse: {
		action: `Costruisci ${M("watchhouse")} su una strada tra le case.`,
		why: `Vie povere, case mezze vuote e poco consenso attirano i ladri. Il suo gendarme percorre le vie e mantiene l'ordine. La ${We("order")} mostra il rischio.`,
		goal: `${M("watchhouse")} ${L}`
	},
	trade: {
		action: `Nel pannello ${I("town")}, sotto merci e commercio, vendi una merce che si accumula, o comprane una che scarseggia.`,
		why: "Il paese non commercia nulla finché non glielo dici, e le merci in più sono monete che aspettano.",
		goal: "il paese vende o compra qualcosa"
	},
	taxes: {
		action: `Alza un poco le tasse nel pannello ${I("town")}.`,
		why: "Il paese è contento ma perde monete, e il consenso regge tasse più alte. Sopra il 125% resta un rancore che dura.",
		goal: "un'aliquota delle tasse cambia"
	},
	smithy: {
		action: `Costruisci ${M("mine")} accanto alle rocce scure venate di ruggine, e ${M("smithy")}.`,
		why: `${Je("tools")}, e ogni bottega ne consuma. ${v(j("mine"))} estrae ${F("ore")}, e ${j("smithy")} ne fa ${P("tools")}.`,
		goal: `${M("mine")} e ${M("smithy")} ${Ye}`
	}
}, $e = {
	homesNoPlanks: () => `Le case aspettano ${F("planks")}, e il magazzino non ne ha.`,
	homesRising: () => `I muratori portano ${F("planks")} dal magazzino alle nuove case, e i coloni arrivano appena una è in piedi. ${Xe}`,
	siteNoPlanks: () => `Il magazzino non ha più ${P("planks")}, e il cantiere aspetta: vendi qualcosa nel pannello ${I("town")}, o compra lì ${F("planks")}.`,
	siteRising: () => `Per ora è un cantiere: i portatori portano lì ${F("planks")} e ${F("stone")} dal magazzino, poi i muratori lo tirano su. ${Xe}`,
	homesLaid: () => "Dieci case sono tracciate: i muratori le stanno tirando su."
}, et = {
	residents: (e) => `${v(j(e.kind))} apre a ${e.needs} abitanti (ora ${e.now}): traccia altre ${I("homes")} e non lasciarle senza cibo.`,
	citizens: (e) => `${v(j(e.kind))} apre a ${e.needs} cittadini (ora ${e.now}).`,
	coins: (e) => `Metti da parte: ${j(e.kind)} costa ${e.cost} monete (ora ${e.now}). Le case pagano le tasse ogni minuto.`
}, tt = (e, t) => `quando ${F(e)} ${qe(e, "scende", "scendono")} sotto ${t.below} (ora ${t.now})`, nt = {
	chapters: Ze,
	steps: Qe,
	waiting: $e,
	locked: et,
	upcoming: {
		lumberjack: (e) => `Poi: ${M("lumberjack")} e ${M("sawmill")}, ${tt("planks", e)}.`,
		sawmill: (e) => `Poi: ${M("sawmill")}, ${tt("planks", e)}.`,
		quarry: (e) => `Poi: ${M("quarry")}, ${tt("stone", e)}.`
	}
}, rt = (e) => Object.entries(e).filter(([, e]) => e > 0), z = (e) => [...e.coins > 0 ? [o(e.coins)] : [], ...rt(e.materials).map(([e, t]) => a(e, t))].join(" · "), it = (e) => {
	let t = rt(e.back).map(([e, t]) => a(e, t)).join(", ");
	return [...e.fee === 0 ? [] : [o(-e.fee, !0)], ...t ? [`di ritorno ${t}`] : []].join(" · ");
}, at = c("moneta", "monete"), ot = (e, t) => t ? y(e) : `${e}`, B = {
	coins: (e, t = !1) => `${ot(e, t)} ${de(Math.abs(e), at)}`,
	rate: (e, t = !1) => `${ot(e, t)} ${de(Math.abs(e), at)} al minuto`,
	good: (e, t) => w(e, t),
	perMinute: "/min"
}, st = c("casa", "case"), ct = s("edificio", "edifici"), lt = {
	founded: (e) => `Fondato su una terra ${je[e.size]} e ${Me[e.land].name}, per un mandato di ${e.term} minuti.`,
	nextTerm: (e) => `Mandato ${e.term}: il sindaco resta in carica per altri ${e.minutes} minuti.`,
	residents: (e) => `${e.mark} abitanti.`,
	treasuryEmpty: () => "Il tesoro è vuoto: i salari non vengono pagati.",
	uproar: () => "Il paese è in tumulto.",
	bankrupt: () => "Bancarotta: la corona ha tolto il tesoro dalle mani del sindaco.",
	revolt: () => "Rivolta: il paese ha cacciato il sindaco.",
	abandoned: () => "Abbandono: la gente ha lasciato il paese.",
	dismissed: (e) => `Destituzione: la corona ha sostituito un sindaco che ha lasciato senza risposta ${e.patience} delle sue richieste.`,
	termOver: (e) => `Il mandato ${e.term} è finito; ${d(E(e.rank))} resta in piedi.`,
	goalsMet: (e) => `Ogni obiettivo di ${p(E(e.rank))} è raggiunto: al paese basta mantenerli.`,
	rankReached: (e) => `Il paese è ora ${p(E(e.rank))}: la corona manda ${e.reward} monete.`,
	crownAsks: (e) => `La corona chiede ${Ue(e.good, e.amount)} entro ${Ee(e.minutes)} minuti, per ${e.reward} monete.`,
	crownUnanswered: (e) => `La richiesta della corona di ${Ue(e.good, e.amount)} è rimasta senza risposta: una multa di ${e.fine} monete.`,
	crownSent: (e) => `La corona ha ricevuto ${Ue(e.good, e.amount)}: ${e.reward} monete di ricompensa.`,
	winter: (e) => `Un inverno ${D[e.severity]}, anno ${e.year}: i campi riposano e le peschiere pescano il ${e.fishing}%${e.heating ? "; le case accendono il fuoco per scaldarsi" : ""}.`,
	spring: (e) => `Primavera dell'anno ${e.year}.`,
	winterComing: (e) => `L'inverno arriva tra un minuto, e l'almanacco dice che sarà ${D[e.severity]}: ${e.larder} di cibo in magazzino; il paese ne mangia ${e.eats} al minuto.`,
	fire: (e) => `Incendio ${A(e.place)}!`,
	fireOver: (e) => {
		let t = [...e.homes > 0 ? [Se(e.homes, st)] : [], ...e.buildings > 0 ? [Se(e.buildings, ct)] : []];
		return `Incendio ${A(e.place)}: ${t.length > 0 ? `il fuoco ha distrutto ${Ce(t)}` : "spento"}.`;
	},
	sickness: (e) => `Malattia ${A(e.place)}: un medico può curarla.`,
	theftCoins: (e) => `I ladri ${A(e.place)} sono fuggiti con ${e.coins} monete.`,
	theftGoods: (e) => `I ladri ${A(e.place)} hanno rubato ${F(e.good)}.`,
	derelict: (e) => `Una casa ${A(e.place)} è rimasta vuota dopo i furti, ed è lasciata in abbandono.`,
	collapsed: (e) => {
		if (e.kind === null) return `Una casa ${A(e.place)} è crollata: nessuno l'ha riparata.`;
		let t = x(e.kind).noun;
		return `${v(j(e.kind))} ${A(e.place)} è ${_(t, "crollato", "crollata")}: nessuno l'ha ${_(t, "riparato", "riparata")}.`;
	},
	rotted: (e) => `${e.rotted === 1 ? "Un pesce o una pagnotta è andato a male" : `${v(xe(e.rotted))} tra pesci e pagnotte sono andati a male`} in magazzino in questo minuto: ${e.made === null ? `${M("granary")} fa durare ${F("fish")} e ${F("bread")} cinque volte più a lungo, e ${F("smoked")} non va a male` : `il paese produce circa ${e.made} di cibo al minuto e ne mangia ${e.eaten}: meno ${ze("fishery")}, ${M("smokehouse")}, o vendere ${F("fish")} eviterebbero lo spreco`}.`,
	lastRock: (e) => e.ore ? `L'ultimo ${P("ore")} a cielo aperto è stato estratto: le pareti già scavate ne danno ancora un poco, lentamente. I mercanti vendono ${P("ore")} e ${P("tools")}.` : `L'ultima ${P("stone")} a cielo aperto è stata cavata: le pareti già scavate ne danno ancora un poco, lentamente. I mercanti vendono ${P("stone")}.`,
	worksBegin: (e) => `Iniziano i lavori ${N("su", e.kind, e.level - 1)}: diventerà ${p(x(e.kind, e.level).noun)}.`,
	upgraded: (e) => `${v(j(e.kind, e.level - 1))} è ora ${p(x(e.kind, e.level).noun)}.`,
	legacy: (e) => e.text
}, ut = {
	bankrupt: "bancarotta",
	revolt: "rivolta",
	abandoned: "abbandono",
	dismissed: "destituzione",
	over: "il mandato è finito"
}, dt = {
	residents: (e) => `servono ${e.needs} abitanti (il paese ne ha ${e.has})`,
	citizens: (e) => `servono ${e.needs} cittadini (il paese ne ha ${e.has})`
}, ft = (e) => `il paese deve essere ${p(E(e))}`, pt = {
	locked: (e) => `${Le.kind.title(e.kind)}: ${ie(dt, e.lock)}`,
	pieceLocked: (e) => `${v(k[e.prop].noun.one)}: serve un paese più grande`,
	noRoom: () => "Qui non c'è posto",
	short: (e) => e.of === "coins" ? "Non ci sono abbastanza monete" : C[e.of].counted ? `Non ci sono abbastanza ${C[e.of].name}` : `Non c'è abbastanza ${C[e.of].name}`,
	parkFirst: () => "Prima stendi il terreno del parco",
	rockUnworked: () => "Prima va cavata fino in fondo: si può sgombrare solo una parete già scavata",
	hallStays: () => "Il municipio resta",
	salvageFee: (e) => `Demolire costa ${o(e.fee)}`,
	pulledDown: (e) => `${e.cancelled ? "Annullato" : "Demolito"} · ${it(e.salvage)}${e.lost > 0 ? ` (${e.lost} non ${e.lost === 1 ? "ha" : "hanno"} trovato posto in magazzino)` : ""}`,
	crownSent: (e) => `Inviato · ${o(e.reward, !0)}`,
	upgradeBlocked: (e) => `${Le.kind.title(e.kind, e.level)}: ${ft(e.rank)}`,
	worksBegun: (e) => `${Le.kind.title(e.kind, e.level)} · ${o(-e.coins, !0)} · i portatori portano ${z({
		coins: 0,
		materials: e.materials
	})}`
}, mt = (e) => `${e > 0 ? "+" : ""}${e}`, ht = (e) => `${e}`.replace(".", ","), V = (e, t = 0) => x(e, t).noun, H = (e) => C[e].counted ? f(C[e]) : d(C[e]), gt = (e, t) => C[t].counted ? g(e, C[t]) : h(e, C[t]), U = (e) => C[e].counted ? _(C[e], "li", "le") : _(C[e], "lo", "la"), _t = (e, t) => `${t}${C[e].counted ? _(C[e], "i", "e") : _(C[e], "o", "a")}`, W = (e, t, n) => C[e].counted ? n : t, vt = (e, t) => `${C[e].counted ? `Non ci sono${t ? " ancora" : ""}` : `Non c'è${t ? " ancora" : ""}`} abbastanza ${C[e].name}`, G = T[1].people, K = T[2].people, q = T[3].people, J = T[1].home, yt = T[2].home, bt = T[3].home, xt = s("inverno", "inverni"), St = c("richiesta mancata", "richieste mancate"), Ct = c("casella", "caselle"), wt = (e) => e === 1 ? "manca" : "mancano", Tt = "Posa", Y = (e, t) => ({
	lead: e,
	text: t
}), Et = (e, t, n, r) => ({
	title: e,
	text: t,
	saveThen: n,
	without: r
}), Dt = (e, t) => `terra ${je[e]} e ${Me[t].name}`, Ot = {
	chips: {
		goTo: (e) => `Vai ${h("a", V(e))}`,
		place: (e) => `Costruisci ${p(V(e))}`,
		build: (e) => `Costruisci ${p(V(e))}: ${x(e).blurb}`
	},
	ago: {
		now: "proprio ora",
		minutes: (e) => `${e} min fa`,
		hours: (e) => `${e} h fa`,
		yesterday: "ieri",
		days: (e) => `${e} giorni fa`
	},
	common: {
		close: "Chiudi",
		closeEsc: "Chiudi (Esc)",
		cancel: "Annulla",
		whatThisMeans: "Che cosa significa",
		showWhere: "Mostrami dove",
		dismiss: "Ignora",
		coins: "monete"
	},
	map: {
		place: (e) => {
			let t = V(e);
			return r(`Tocca un punto per ${d(t)}, poi toccalo di nuovo per ${_(t, "costruirlo", "costruirla")}`, `Clicca per posare ${p(t)} · Esc per smettere`);
		},
		layGround: (e) => {
			let t = O[e].noun;
			return r(`Trascina un rettangolo per stendere ${d(t)}, poi tocca ${Tt}`, `Trascina un rettangolo per stendere ${d(t)} · Esc per smettere`);
		},
		furnish: (e) => {
			let t = k[e].noun;
			return r(`Tocca una casella di parco per ${d(t)}, poi toccala di nuovo per ${_(t, "posarlo", "posarla")}`, `Clicca una casella di parco per posare ${p(t)} · Esc per smettere`);
		},
		tapAgain: {
			remove: "tocca di nuovo per demolire",
			build: "tocca di nuovo per costruire qui"
		},
		overlays: "Viste della mappa",
		stroke: {
			build: Tt,
			cancel: "Annulla"
		}
	},
	toolbar: {
		town: {
			label: "paese",
			title: "Obiettivi, numeri, tasse e commercio del paese (T)"
		},
		more: "Condividi, la guida, salva, carica, nuovo paese",
		pause: "Metti in pausa il paese, o fallo ripartire (spazio)",
		runAt: (e, t) => `Fai andare il paese a ${e} (${t})`,
		cycle: "Cambia velocità: 1×, 2×, 4×",
		run: "Fai ripartire il paese",
		pauseNow: "Metti in pausa il paese",
		runAtLast: (e) => `Fai andare il paese a ${e}×`
	},
	mapViews: {
		title: "viste della mappa",
		help: "Colora la mappa secondo una di queste, per vedere dove il paese va bene o male. Premi di nuovo il tasto (o clicca) per nasconderla.",
		show: (e, t) => `Mostra sulla mappa la vista «${e}» (${t}); di nuovo per nasconderla`
	},
	system: {
		share: {
			label: "condividi",
			tip: "Condividi un'immagine del paese, o un link che chiunque può aprire per guardarlo e continuare a giocare"
		},
		guide: {
			label: "guida",
			tip: "Accendi o spegni la guida: dice a un nuovo sindaco che cosa fare dopo, e perché",
			turnOn: "Riaccendi la guida: il prossimo passo da fare, e perché, in cima al notiziario",
			turnOff: "Spegni la guida"
		},
		language: {
			label: "lingua",
			tip: "Scegli la lingua in cui si legge il paese"
		},
		save: {
			label: "salva",
			tip: "Salva il paese in questo browser (si salva anche da solo ogni due minuti)"
		},
		load: {
			label: "carica",
			tip: "Carica l'ultimo salvataggio: il tuo o quello automatico, il più recente dei due"
		},
		newTown: {
			label: "nuovo paese",
			tip: "Fonda un nuovo paese su una nuova terra"
		},
		recentre: {
			label: "ricentra",
			tip: "Torna all'angolo e al centro di partenza"
		},
		leave: {
			load: Et("caricare l'ultimo salvataggio?", "Il paese com'è ora viene sostituito dall'ultimo salvataggio (il tuo o quello automatico).", "Salva, poi carica", "Carica senza salvare"),
			newTown: Et("fondare un nuovo paese?", "Questo paese è perso per sempre, a meno di salvarlo prima.", "Salva, poi scegli una nuova terra", "Scegli una nuova terra senza salvare"),
			stay: "Continua a giocare"
		}
	},
	camera: {
		label: "Visuale della mappa",
		pan: {
			label: "Sposta",
			title: "Trascina per spostarti; gli strumenti strada, selciato, case e terreno del parco trascinano per costruire"
		},
		rotate: {
			label: "Ruota",
			title: "Trascina per ruotare invece di posare. Anche il trascinamento con il tasto destro ruota, e Q ed E girano di un ottavo."
		},
		zoomOut: "Riduci lo zoom",
		zoom: "Zoom della visuale",
		zoomIn: "Aumenta lo zoom",
		reset: {
			label: "Ripristina la visuale",
			title: "Angolo e centro di partenza (Home)"
		}
	},
	language: {
		current: (e) => `${e} (in uso)`,
		notKept: "Questo browser non ha conservato la scelta, quindi la lingua resta com'è"
	},
	credit: {
		typeonce: "Typeonce Games: altri giochi dall'autore di Inkline Town",
		ritmo: "ritmo su GitHub: il runtime ECS con cui è fatto Inkline Town",
		madeWith: "Fatto con",
		madeBy: "Fatto da Typeonce",
		newTab: (e) => `${e} (si apre in una nuova scheda)`
	},
	hud: {
		goods: {
			wood: `${f(V("lumberjack"))} ${U("wood")} abbattono; ${p(V("sawmill"))} ${U("wood")} sega in ${C.planks.name}`,
			planks: `ciò con cui si costruiscono case ed edifici: ${p(V("sawmill"))} ${U("planks")} ricava ${gt("da", "wood")}`,
			stone: `per costruire e lastricare: ${f(V("quarry"))} ${U("stone")} tagliano dalle rocce, che si esauriscono`,
			ore: `solo per ${H("tools")}: quando il paese ha 10 ${K.other}, ${p(V("mine"))} ${U("ore")} estrae dai giacimenti color ruggine, e ${p(V("smithy"))} ${U("ore")} forgia in ${C.tools.name}`,
			tools: `per costruire, e le botteghe ne consumano ${_(C.tools, "uno", "una")} ogni 50 o 60 lavori: ${p(V("smithy"))} ${U("tools")} forgia, oppure compra${U("tools")}`,
			fish: `cibo per ${f(G)}: ${f(V("fishery"))} ${U("fish")} pescano vicino all'acqua; va a male in circa tre minuti`,
			smoked: `${C.fish.name} che dura tutto l'inverno: ${p(V("smokehouse"))} ${U("fish")} affumica`,
			wheat: `${f(V("farm"))} ${U("wheat")} coltivano; ${p(V("mill"))} ${U("wheat")} macina in ${C.flour.name} (non d'inverno)`,
			flour: `viene ${h("da", V("mill"))}; ${p(V("bakery"))} ${U("flour")} cuoce in ${C.bread.name}`,
			bread: `cibo di cui ${f(K)} hanno bisogno, e ${p(J)} con ${H("bread")} paga la metà in più: va a male in circa cinque minuti`,
			wool: `${f(V("sheep"))} ${U("wool")} tosano; ${p(V("weaver"))} ${U("wool")} tesse in ${C.cloth.name}`,
			cloth: `${W("cloth", "serve", "servono")} ${g("a", K)}: ${W("cloth", "viene", "vengono")} ${_t("cloth", "portat")} solo nelle vie con attrattiva 5 o più`,
			furniture: `${W("furniture", "serve", "servono")} ${g("a", q)} nelle loro ${bt.other}: ${p(V("carpenter"))} ${U("furniture")} fa con ${H("planks")}; ${W("furniture", "viene", "vengono")} ${_t("furniture", "portat")} solo nelle vie abbastanza belle per ${f(bt)}`
		},
		good: (e, t) => `${e}: ${t}`,
		goodFlow: (e) => `Ultimo minuto: produzione ${e.made}, consumo ${e.used}${e.traded === 0 ? "" : `, ${e.traded > 0 ? "acquisti" : "vendite"} ${Math.abs(e.traded)}`}. ${e.stock} in magazzino, ${e.elsewhere} in giro per il paese (in botteghe e mercati, e per strada).`,
		stock: "Le merci nel magazzino del paese, e come va ciascuna · clicca per vedere che cosa il paese produce e usa",
		goodsChip: "Le merci in magazzino",
		folk: "Apri i numeri, gli obiettivi e le leve del paese (T)",
		treasury: {
			plain: "Monete nel tesoro, e quanto guadagna (o perde) al minuto al ritmo attuale · clicca per l'ultimo minuto del paese",
			counted: (e) => `Monete nel tesoro · clicca per l'ultimo minuto del paese\nUltimo minuto: ${y(e.change)} (entrate ${e.made}, uscite ${e.used}${e.traded === 0 ? "" : `, commercio ${y(e.traded)}`})\nAl ritmo attuale: ${y(e.net)}/min (tasse, commercio, mantenimento, amministrazione)`
		},
		clock: {
			paused: "in pausa",
			year: (e, t) => `anno ${e} · ${t}`,
			winter: (e, t) => `${xt.one} ${D[e]} · ancora ${t}`,
			winterIn: (e, t) => `${xt.one} tra ${e} (${D[t]})`,
			noMoreWinters: "nessun altro inverno",
			title: (e) => `${e.winter ? "Inverno: i campi riposano, la pesca è lenta e le case mangiano più in fretta" : "Tempo rimasto nel mandato"}\nL'almanacco: il prossimo inverno è ${e.coming === null ? "oltre il mandato" : D[e.coming]}, quello dopo ${e.after === null ? "oltre il mandato" : D[e.after]}.\n${v(D.mild)}: pesca al ${e.fishing.mild}%. ${v(D.normal)}: ${e.fishing.normal}%. ${v(D.hard)}: dura una volta e mezza, pesca al ${e.fishing.hard}%, e le case che si scaldano sono a rischio d'incendio.`
		},
		approval: "consenso",
		settlers: G.other,
		citizens: K.other,
		burghers: (e) => l(e, q),
		jobs: {
			short: (e) => `${wt(e)} ${e} · clicca`,
			filled: "posti coperti",
			filledTitle: "Lavoratori al lavoro su lavoratori richiesti: ogni luogo di lavoro ha la sua squadra. Gli abitanti fanno al massimo 15 caselle di strada per andare al lavoro.",
			shortTitle: (e, t) => `Lavoratori al lavoro su lavoratori richiesti. ${e > 1 ? `A ${e} luoghi di lavoro` : "A un luogo di lavoro"} mancano lavoratori: ${t.map((e) => `${e.title} ${e.assigned}/${e.needed}${e.nobodyNear ? " (nessuna casa entro 15 caselle di strada)" : ""}`).join(", ")}. Clicca per visitarli uno alla volta.`
		},
		flow: {
			counting: "Si contano le merci del paese: i primi numeri arrivano tra mezzo minuto…",
			made: {
				label: "fatto",
				title: "Prodotto da botteghe e raccoglitori nell'ultimo minuto"
			},
			used: {
				label: "usato",
				title: "Mangiato, lavorato, usato per costruire, andato a male o spedito via nell'ultimo minuto"
			},
			traded: {
				label: "scambi",
				title: "Comprato (+) o venduto (−) nell'ultimo minuto"
			},
			storage: {
				label: "magazzino",
				title: `${v(h("in", V("townhall")))}, ${g("in", V("warehouse"))} e ${g("in", V("granary"))}`
			},
			about: {
				label: "in giro",
				title: `Nelle botteghe e ${g("in", V("market"))}, nelle ceste degli ambulanti e nelle casse dei portatori`
			}
		},
		crown: {
			asks: (e, t) => `la corona chiede ${t}: ${e}`,
			inStore: (e) => `${e} in magazzino`,
			terms: (e, t, n) => `${e} · scade tra ${t} · ${n}`,
			reward: (e) => B.coins(e, !0),
			send: "invia",
			sendTitle: (e, t, n) => `Invia ${w(e, t)} alla corona per ${B.coins(n)}`,
			notEnough: (e) => `${vt(e, !0)} in magazzino`
		},
		warnings: {
			bankruptIn: (e) => Y("In debito:", `bancarotta tra ${e} se il tesoro non si riprende`),
			debt: Y("In debito:", "i salari non vengono pagati"),
			revoltIn: (e) => Y("Tumulto:", `il paese caccia il sindaco tra ${e}`),
			restless: Y("Malcontento:", "il consenso scende verso la rivolta"),
			emptying: Y("Si svuota:", "la gente sta lasciando il paese"),
			patience: (e) => Y("La pazienza della corona:", `${l(e, St)} di fila; ancora una e il sindaco è destituito`),
			rises: (e, t) => Y("Ogni obiettivo raggiunto:", `il paese diventa ${p(E(e))} tra ${t}`)
		}
	},
	ticker: {
		bulb: "La guida, e ciò che richiede attenzione ora",
		tucked: "La guida è nella lampadina in alto a destra",
		guideOff: "Guida spenta · riaccendila in basso a destra",
		ago: {
			now: "proprio ora",
			seconds: (e) => `${e} s fa`,
			minutes: (e) => `${e} min fa`
		},
		guide: (e) => `guida · ${e}`,
		step: (e, t) => `passo ${e} di ${t}`,
		firstSteps: "I primi passi di un nuovo paese",
		hide: "spegni guida",
		hideTitle: "Spegni la guida (il pulsante della guida in basso a destra la riaccende)",
		doneWhen: (e) => `fatto quando ${e}`,
		skip: "Salta questo passo",
		tuck: "Nascondi: la guida resta nella lampadina in alto a destra",
		now: "ora",
		lately: "da poco"
	},
	town: {
		title: "paese",
		sub: (e) => `${Dt(e.size, e.land)} · ${p(E(e.rank))} · mandato ${e.term}, ${e.minutes} minuti`,
		seed: (e) => `seme ${e}`,
		goals: {
			title: "obiettivi",
			help: `Il paese cresce da ${E(0).one} a ${E(1).one}, ${E(2).one} e ${E(3).one}. Raggiungi insieme tutti gli obiettivi del rango successivo e mantienili per due minuti: la corona manda una ricompensa, e il gioco continua. Un rango non si perde mai.`,
			top: (e) => `${v(p(E(e)))}, il rango più alto: ${_(E(e), "tienilo", "tienila")} in piedi, mandato dopo mandato.`,
			holding: (e, t) => `Tutti raggiunti: mantienili ancora ${t} e ${d(E(e))} diventa ${p(E(e + 1))}.`,
			toward: (e) => `${v(p(E(e)))} per ora: questi ne fanno ${p(E(e + 1))}.`
		},
		approval: {
			title: "consenso",
			help: "Le case ospitano più abitanti quando il consenso è alto e meno quando è basso. A −50 per due minuti, il paese caccia il sindaco.",
			heading: "ora → verso"
		},
		treasury: {
			title: "tesoro",
			help: `Monete al minuto. Le tasse vengono solo dalle case sfamate, in proporzione ai bisogni che hanno soddisfatto. L'amministrazione si calcola per casa e cresce più in fretta del paese: in un paese grande ${_(J, "un altro", "un'altra")} ${J.one} costa più o meno quanto paga, mentre ${p(yt)} o ${p(bt)} ospita due o tre volte le persone allo stesso costo. Tre minuti in debito e il paese è in bancarotta.`,
			taxes: "tasse",
			supplied: "se ogni casa fosse rifornita",
			trade: "commercio",
			upkeep: "mantenimento",
			admin: "amministrazione",
			net: "al minuto",
			netCoins: (e) => B.coins(e, !0),
			leftOnTable: (e) => `${B.rate(e)} lasciate sul tavolo: una casa affamata non paga nulla, ${p(J)} con ${H("bread")} paga la metà in più, una bella via un quarto in più`
		},
		taxes: {
			title: "aliquote",
			help: `Tasse più basse alzano il consenso, più alte lo abbassano, in proporzione a quanti abitanti ha ogni ceto. Sopra il 100% alcuni abitanti se ne vanno, ${f(G)} prima ${g("di", K)}, quindi un'aliquota più alta non sempre rende di più: sotto ogni aliquota c'è quanto pagherebbero le case a ogni scatto, una volta assestate. Sopra il ${ee.grudge.above}% il paese cova anche un rancore che dura più dell'aliquota: tagliare le tasse alla fine non cancella un mandato passato a spremere.`,
			slider: "Trascina per fissare l'aliquota; doppio clic per il solito 100%",
			effect: (e, t) => `${e === 0 ? "l'aliquota solita" : `${y(e)} consenso`}${t ? " · finché resta così alta cresce un rancore, che svanisce lentamente" : ""}`,
			outlook: (e, t) => `tasse al minuto, a regime: ${e.map((e) => `${e.rate}% ${e.taxes}`).join(" · ")} · il massimo al ${t}%`,
			outlookTitle: "Tasse al minuto da tutte le case se l'aliquota restasse lì e le case si assestassero: sopra il 100% gli abitanti se ne vanno, e il consenso segue l'aliquota"
		},
		people: {
			title: "abitanti",
			settlers: G.other,
			citizens: K.other,
			burghers: `di cui ${q.other}`,
			homes: "case",
			jobs: "posti coperti",
			jobsOf: (e, t) => `${e} di ${t}`,
			staffed: "ogni luogo di lavoro ha la sua squadra",
			short: (e, t, n) => `${e} a corto di lavoratori: ${t.map((e) => `${e.title} ${e.assigned}/${e.needed}${e.nobodyNear ? " (nessuno a portata)" : ""}`).join(", ")}${n ? ", …" : ""} · clicca il contatore dei posti per visitarli`
		},
		needs: {
			title: "case rifornite",
			help: `Una casa affamata non paga tasse. ${v(g("a", G))} serve cibo (${C.fish.name}, ${C.smoked.name} o ${C.bread.name}) da ${p(V("market"))}, e ${p(J)} che ha anche ${H("bread")} paga la metà in più; una visita dà a una casa un pesce o una pagnotta ogni quattro abitanti, così ${p(yt)} mangia il doppio di ${p(J)} e ${p(bt)} il triplo; a ${K.other} e ${q.other} servono ${C.bread.name}, ${C.cloth.name} e fede, e ${g("a", q)} anche ${H("furniture")} di ${p(V("carpenter"))}. ${v(H("cloth"))} ${W("cloth", "arriva", "arrivano")} solo nelle vie con attrattiva 5 o più, ${H("furniture")} solo in quelle con 12 o più. ${v(H("fish"))} va a male in circa tre minuti e ${H("bread")} in cinque; ${p(V("granary"))} li fa durare cinque volte più a lungo.`,
			larder: "cibo in magazzino",
			eaten: "mangiato · andato a male nell'ultimo minuto",
			trouble: "case malate · in fiamme"
		},
		crown: {
			title: "la corona",
			help: "Inviare ciò che la corona chiede frutta monete. Una richiesta mancata è una multa, e il paese ricorda l'affronto per un po'; troppe mancate di fila e la corona destituisce il sindaco.",
			tally: "richieste esaudite · mancate",
			wants: (e, t, n) => `Vuole ${e} · restano ${t} · ${n}`,
			what: (e, t) => w(e, t),
			reward: (e) => B.coins(e, !0),
			next: (e, t) => `Prossima richiesta tra ${e} · ${t} mancate di fila chiudono il mandato`
		},
		trade: {
			title: "merci e commercio",
			help: "I mercanti passano ogni pochi secondi. Trascina il cursore di una merce a sinistra per venderla oltre ciò che il paese tiene, a destra per comprarla fino a quel livello (a una volta e mezza il prezzo): più lo sposti, più ne passa a ogni visita; al centro non si vende né si compra. I prezzi scendono quando il paese vende e salgono, tre volte più in fretta, quando compra; un prezzo caro si calma solo lentamente, così comprare colma un ammanco, ma un paese nutrito di cibo comprato paga di più ogni minuto.",
			keep: "tieni in magazzino",
			keepTitle: "Quanto il paese tiene di ogni merce: vende solo oltre questa soglia, e compra solo fino a questa",
			keepNote: "di ogni merce: si vende solo sopra, si compra solo fino a qui",
			deal: (e) => `Trascina a sinistra per vendere ${H(e)}, a destra per comprar${U(e)}; più lontano, più ne passa a ogni visita dei mercanti. Doppio clic per smettere di commerciar${U(e)}.`,
			none: "non scambia",
			sell: (e) => `vendi ≤${e}/min`,
			buy: (e) => `compra ≤${e}/min`,
			price: (e, t) => `${ht(e)}m${t === null ? "" : ` (${t}%)`}`,
			asks: "quanto chiedono i mercanti per unità",
			pays: "quanto pagano i mercanti per unità"
		},
		chronicle: "cronaca"
	},
	build: {
		title: "costruisci",
		sub: r("Scegline uno, poi tocca la mappa dove va", "Scegline uno, poi clicca la mappa · Esc per smettere"),
		categories: {
			storage: "magazzini",
			gathering: "raccolta",
			crafts: "botteghe",
			food: "cibo",
			services: "servizi"
		},
		cost: "costo",
		does: "fa",
		needsResidents: (e) => `servono ${e} abitanti`,
		needsCitizens: (e) => `servono ${e} ${K.other}`,
		recipe: (e) => `${e.input ? `trasforma ${w(e.input, e.inputs)} in ${w(e.output, e.batch)}` : `produce ${w(e.output, e.batch)}`} ogni ${ht(e.seconds)} s`,
		serves: (e) => `i suoi ambulanti servono le case entro ${e} caselle di strada dalla sua porta`,
		holds: (e, t) => `contiene fino a ${e} di ogni merce${t === null ? "" : `, e fa durare il cibo ${t} volte più a lungo`}`,
		crew: (e, t) => `${l(e, T[t].people)} per lavorarci, da case entro 15 caselle di strada`,
		appeal: (e, t) => `attrattiva ${mt(e)} accanto, fino a ${l(t, Ct)}${e < 0 ? ": tieni lontane le case" : ": alle case piace"}`,
		upkeep: "mantenimento: monete al minuto finché sta in piedi (un quarto quando è in pausa)",
		option: (e, t) => `${Le.kind.title(e)}: ${x(e).blurb}${t.workers > 0 ? ` · ${l(t.workers, t.citizens ? K : G)} al lavoro, da entro 15 caselle di strada` : ""}${t.range === null ? "" : ` · gli ambulanti arrivano a ${t.range} caselle di strada`}${t.appeal ? ` · attrattiva ${mt(t.appeal.value)} fino a ${l(t.appeal.reach, Ct)}` : ""} · ${B.rate(t.upkeep)}`,
		parks: {
			title: "parchi",
			help: `Stendi il terreno, poi posaci sopra gli arredi. Il terreno che si tocca è un solo parco: più ne contiene, più belle sono le vie intorno (${g("a", K)} serve ${n.tiers[2].appeal}, ${g("a", bt)} ${n.tiers[3].appeal}). Conta un arredo ogni ${e.cellsPerProp} caselle; dove i parchi si incontrano, il più bello conta per intero.`,
			ground: "terreno · trascina un rettangolo",
			furnishings: "arredi · clicca una casella di parco",
			beauty: "bellezza che aggiunge al suo parco",
			upkeep: "mantenimento, monete al minuto",
			piece: (e, t, n) => `${e}: ${t} · bellezza +${ht(n.beauty)}${n.ground ? " a casella" : ""} · ${ht(n.upkeep)} monete al minuto`
		}
	},
	selection: {
		park: "parco",
		ruin: "rovina",
		home: {
			1: `qui vivono ${f(G)}, che fanno i lavori pesanti`,
			2: `qui vivono ${f(K)}, che fanno i lavori di mestiere e pagano il doppio`,
			3: `qui vivono ${f(q)}, che pagano le tasse migliori`
		},
		aboutRuin: "demoliscila per liberare il lotto",
		aboutPark: "ogni casella di terreno che tocca questa: stendine altre, o posaci degli arredi, per rendere più belle le vie intorno",
		status: "stato",
		statuses: {
			building: "in costruzione",
			idle: "a riposo",
			working: "al lavoro",
			starved: "senza rifornimenti",
			blocked: "senza sbocco",
			unstaffed: "senza lavoratori",
			unconnected: "senza strada",
			paused: "in pausa"
		},
		causes: {
			burnt: "bruciata",
			collapsed: "crollata",
			derelict: "abbandonata"
		},
		parkWorth: (e, t) => `${mt(e)} fino a ${l(t, Ct)}`,
		whatMakesIt: "di che cosa è fatto",
		whatIsLeft: "che cosa resta",
		pause: "Ferma il lavoro",
		resume: "Riprendi il lavoro",
		pauseTitle: "Un edificio in pausa non ha lavoratori e paga un quarto del mantenimento",
		closeHome: "Chiudi la casa",
		reopenHome: "Riapri la casa",
		closeTitle: `Una casa chiusa resta vuota: niente tasse, e nessun costo per l'amministrazione ${h("di", V("townhall"))}. Riaprila e ${f(G)} tornano.`,
		remove: "Rimuovi"
	},
	upgrade: {
		title: (e, t) => `ampliamento in ${V(e, t).one}`,
		begin: (e, t) => `Avvia ${d(V(e, t))}`,
		needed: (e) => `serve ora: ${e}`,
		notNeeded: "non serve ancora: la freccia dorata indica quando",
		pay: "paghi",
		get: "ottieni",
		now: "ora, per iniziare",
		price: (e) => o(e),
		short: (e) => `${wt(e)} ${o(e)}`,
		later: "poi, in arrivo",
		lacks: (e) => `al magazzino ${wt(e.reduce((e, t) => e + t.count, 0))} ${e.map((e) => a(e.good, e.count)).join(", ")}: i lavori aspettano`,
		fromStore: "dal magazzino: i lavori procedono man mano che arrivano",
		upkeepAfter: "mantenimento dopo",
		goesOn: "continua a lavorare mentre i lavori vanno avanti, e le impalcature salgono dentro il suo lotto"
	},
	charter: {
		by: "di",
		sub: "Scegli la terra, poi fai crescere il paese fino al suo obiettivo prima che finisca il mandato.",
		land: {
			title: "terra",
			note: (e, t) => `${p(E(2))} a ${e}${t}`,
			residents: (e) => `${e} abitanti`,
			income: (e) => `+${e}/min`,
			tip: (e, t) => `Il rango di ${E(2).one} chiede ${e} abitanti e un'entrata di ${B.rate(t)}; ${p(E(1))} meno, ${p(E(3))} di più`
		},
		term: {
			title: "mandato",
			label: (e) => `${e} min`,
			years: (e, t) => `${e} anni da ${ht(t)} min`,
			winters: (e) => l(e, xt),
			tip: (e, t) => `${e} minuti a 1×: ${t} anni, con un inverno alla fine di ciascuno dopo il primo`
		},
		richness: {
			title: "ricchezza",
			coins: (e) => `${B.coins(e)} per iniziare`
		},
		reroll: "↻ altra terra",
		rerollTitle: (e) => `Estrai un'altra terra (questo è il seme ${e})`,
		cells: (e) => l(e, Ct),
		trees: (e) => `${e} alberi`,
		stone: (e) => l(e, c("roccia", "rocce")),
		ore: (e) => l(e, s("filone", "filoni")),
		start: "Fonda il paese",
		resume: "Riprendi il paese",
		resumeTitle: (e, t) => `Riprendi il paese salvato in questo browser: ${e}${t === null ? "" : `, salvato ${t}`}`
	},
	reckoning: {
		lost: "il mandato è perso · guarda come",
		over: (e) => `il mandato ${e} è finito · guarda come`,
		title: (e, t) => `il mandato ${e} è finito: ${t}`,
		verdict: {
			unrooted: "il paese non ha mai messo radici",
			flourishing: "fiorente",
			holding: "tiene duro",
			declining: "in declino"
		},
		facts: {
			rank: "rango",
			minutes: "minuti in carica",
			residents: "abitanti",
			citizens: `${K.other} · ${q.other}`,
			coins: "monete",
			approval: "consenso",
			crown: "corona: fatte · mancate",
			score: "punteggio"
		},
		legend: "— abitanti (tratteggiato: il prossimo rango) · monete · - - consenso · ombreggiato: inverni",
		next: "Prossimo mandato",
		nextTitle: (e) => `Resta in carica per altri ${e} minuti: lo stesso paese, nuovi inverni, e le richieste della corona ripartono piccole`,
		retire: "Ritirati: fonda un nuovo paese",
		found: "Fonda un nuovo paese",
		look: "Guarda il paese",
		share: "Condividi il paese",
		shareTitle: "Un'immagine del paese con il suo verdetto, o un link che chiunque può aprire"
	},
	card: {
		lost: (e) => v(e),
		over: (e, t, n) => `${v(p(E(e)))}: il mandato ${t} è finito, ${n}`,
		playing: (e, t, n) => `${v(p(E(e)))} · anno ${t} · mandato ${n}`,
		land: (e, t, n) => `${v(Dt(e, t))} · mandato di ${n} minuti`,
		residents: "abitanti",
		citizens: K.other,
		coins: "monete",
		approval: "consenso"
	},
	share: {
		title: "condividi il paese",
		sub: "Pubblica l'immagine dove vuoi, o crea un link: chi lo apre vede questo paese in funzione, da dove lo guardi ora, e può continuare a giocare da qui.",
		sharePicture: "Condividi l'immagine",
		savePicture: "Salva l'immagine",
		makeLink: "Crea un link",
		making: "Creo un link…",
		again: "Riprova il link",
		shareLink: "Condividi il link",
		copyLink: "Copia il link",
		open: "Apri",
		noPicture: "Non è stato possibile creare l'immagine",
		offered: {
			shared: () => "Condiviso",
			notShared: () => "Non condiviso",
			saved: (e) => `Immagine salvata come ${e.name}`,
			copied: () => "Link copiato",
			link: (e) => e.url
		},
		failed: {
			unreachable: (e) => e.sending ? "Impossibile raggiungere il server per condividere il paese" : "Impossibile raggiungere il server per quel paese",
			notFound: () => "Nessun paese è condiviso con quel link (le condivisioni si conservano per sei mesi)",
			refused: (e) => `${e.sending ? "Impossibile condividere il paese" : "Impossibile aprire quel paese"}: ${e.error ?? `il server ha risposto ${e.status}`}`,
			unpacked: () => "Non è stato possibile impacchettare il paese"
		},
		notShared: "Impossibile condividere il paese",
		notOpened: "Impossibile aprire quel paese"
	},
	visit: {
		shared: "un paese condiviso",
		play: "Gioca da qui",
		playTitle: "Fai tuo questo paese: costruisci, governa, e si salva da solo in questo browser",
		yours: "Il paese è tuo: si salva da solo mentre giochi",
		own: "Fonda il tuo"
	},
	save: {
		notReady: "Non pronto",
		saved: "Salvato",
		title: (e) => `${Dt(e.size, e.land)} · anno ${e.year} · ${e.minutes} min di gioco`,
		untitled: "un paese",
		earlier: "un salvataggio precedente",
		loaded: (e) => `Caricato: ${e}`,
		loadedAuto: (e) => `Caricato il salvataggio automatico: ${e}`,
		trouble: {
			nothingSaved: (e) => e.auto ? "Ancora nessun salvataggio automatico" : "Ancora nessun salvataggio",
			unreadable: () => "Non è stato possibile leggere il salvataggio",
			wrongVersion: (e) => e.older ? "Quel salvataggio viene da una versione più vecchia del gioco" : "Quel salvataggio viene da una versione più nuova del gioco",
			rejected: (e) => `Il salvataggio non è adatto a questo gioco: ${e.reason}`,
			storageFailed: (e) => `Impossibile salvare: ${e.reason}`,
			unsaveable: (e) => `Impossibile salvare il paese: ${e.reason}`
		}
	},
	signup: {
		label: "Nuovi giochi di Typeonce Games",
		moment: {
			lead: "Primavera dell'anno 3.",
			text: "Il paese ha superato il suo primo inverno."
		},
		headline: "Gioca per primo al prossimo gioco Typeonce",
		body: "Inkline Town è fatto da Typeonce Games. Lascia la tua email e il prossimo gioco gratuito ti arriva il giorno in cui esce.",
		email: "Indirizzo email",
		placeholder: "tu@esempio.it",
		submit: "Ricevi i nuovi giochi",
		keep: "Continua a giocare",
		outcome: {
			ok: "Controlla la posta per confermare.",
			invalid_email: "Questo indirizzo non sembra giusto.",
			rate_limited: "Troppi tentativi. Aspetta un minuto e riprova.",
			unavailable: "Non è andata a buon fine. Riprova."
		}
	},
	loading: "si disegna il paese…",
	fatal: {
		start: (e) => `Il paese non è riuscito a partire: ${e}`,
		frame: (e) => `Delta di frame non valido: ${e}`,
		stopped: "Il paese si è fermato dopo un errore di sistema.",
		loop: (e) => `Opzione del ciclo a passo fisso non valida: ${e}`
	}
}, kt = {
	select: {
		label: "seleziona",
		title: "Seleziona: scegli un edificio o una casa per vedere che cosa fa"
	},
	road: {
		label: "strada",
		title: "Strada: trascina per tracciarne una"
	},
	pave: {
		label: "selciato",
		title: "Selciato: trascina lungo una strada per lastricarla"
	},
	homes: {
		label: "case",
		title: "Case: trascina lungo una strada per disporne una fila"
	},
	build: {
		label: "costruisci",
		title: "Apri il menu delle costruzioni"
	},
	bulldoze: {
		label: "demolisci",
		title: "Demolisci: togli ciò che sta su una casella"
	},
	town: {
		label: "paese",
		title: "Apri il pannello del paese: obiettivi, tasse e commercio"
	},
	speed: {
		label: "velocità",
		title: "Fai scorrere il tempo più in fretta: 1×, 2×, 4×"
	},
	pause: {
		label: "pausa",
		title: "Metti in pausa il paese, o fallo ripartire"
	}
}, At = {
	select: "Clicca un edificio o una casa per vedere che cosa fa · trascina per spostarti · rotella per lo zoom",
	road: `Trascina per tracciare una strada · ${o(2)} a casella`,
	pave: `Trascina lungo una strada per lastricarla: portatori e ambulanti ci vanno ${Ee(t)}× più svelti, e alle case accanto piace · ${o(oe.coins)} e ${a("stone", oe.stone)} a casella`,
	homes: `Trascina per disporre una fila di case lungo una strada · ${z(n.cost)} l'una`,
	build: "Scegli un edificio, poi clicca per posarlo · Esc per smettere",
	bulldoze: "Clicca un edificio, una casa, una strada, un albero o un campo per toglierlo"
}, jt = {
	appeal: {
		label: "attrattiva",
		chip: "mappa dell'attrattiva",
		title: "Colora la mappa secondo l'attrattiva"
	},
	workers: {
		label: "lavoratori",
		chip: "mappa dei lavoratori",
		title: "Colora la mappa secondo i lavoratori"
	},
	fire: {
		label: "incendi",
		chip: "mappa degli incendi",
		title: "Colora la mappa secondo il rischio d'incendio"
	},
	health: {
		label: "salute",
		chip: "mappa della salute",
		title: "Colora la mappa secondo il rischio per la salute"
	},
	order: {
		label: "ordine",
		chip: "mappa dell'ordine",
		title: "Colora la mappa secondo il rischio di furti"
	},
	condition: {
		label: "stato",
		chip: "mappa dello stato",
		title: "Colora la mappa secondo lo stato degli edifici"
	}
}, Mt = c("casa", "case"), Nt = c("casella", "caselle"), Pt = c("casella di strada", "caselle di strada"), Ft = s("abitante", "abitanti"), X = (e, t = 0) => x(e, t).noun, Z = (e, t = 0) => X(e, t).one, Q = te("town"), It = (e) => u(m(C[e], C[e].counted), C[e].name), Lt = (e) => `${Ee(Math.round(e * 10) / 10)} s`, $ = p(X("builder")), Rt = p(X("firewatch")), zt = p(X("healer")), Bt = p(X("watchhouse")), Vt = {
	kind: (e) => Z(e.kind, e.level),
	homes: () => "belle case accanto",
	water: () => "acqua",
	woods: () => "bosco",
	paved: () => "via lastricata",
	ruin: () => "rovina",
	worn: () => "una casa malridotta",
	park: () => "parco"
}, Ht = (e, t = 2) => e.filter((e) => e.value < 0).slice(0, t).map((e) => `${ie(Vt, e.label)} ${y(e.value)}`).join(", "), Ut = {
	source: Vt,
	against: Ht,
	short: (e, t) => {
		let n = Ht(e.parts);
		return `${y(e.desirability)} qui, ne servono ${t}${n ? `: ${n}` : ""}`;
	},
	advice: (e) => e ? `allontana le attività produttive, o aggiungi un parco, ${M("chapel")} o il selciato` : `un parco, ${M("chapel")} o una via lastricata accanto`
}, Wt = `l'ambulante ${h("di", X("market"))}`, Gt = {
	food: `${Wt} non passa da un po'`,
	bread: `${Wt} non passa con ${It("bread")} da un po'`,
	cloth: `${Wt} non passa con ${It("cloth")} da un po'`,
	faith: `il prete ${h("di", X("chapel"))} non passa da un po'`,
	furniture: `${Wt} non passa con ${It("furniture")} da un po'`
}, Kt = {
	food: {
		why: "il paese non ha cibo in magazzino",
		fix: `costruisci ${M("fishery")} vicino all'acqua: è il modo più rapido`
	},
	bread: {
		why: "il paese non ha pane",
		fix: `costruisci ${M("bakery")}: ${F("wheat")} ${N("di", "farm")} va ${N("a", "mill")}, e ${F("flour")} ${N("a", "bakery")}`
	},
	cloth: {
		why: "il paese non ha stoffa",
		fix: `costruisci ${M("weaver")}: tesse ${F("wool")} ${N("di", "sheep")}`
	},
	furniture: {
		why: "il paese non ha mobili",
		fix: `costruisci ${M("carpenter")}: fa ${F("furniture")} con ${F("planks")}`
	}
}, qt = {
	cloth: `${It("cloth")} non arriva qui`,
	furniture: `${It("furniture")} non arrivano qui`
}, Jt = {
	fire: "incendio",
	health: "salute",
	order: "ordine"
}, Yt = {
	noWalker: (e) => e.service === "market" ? {
		why: `nessun ambulante ${h("di", X("market"))} arriva a questa via`,
		fix: `costruisci ${M("market")}: il suo ambulante percorre ${e.range} caselle di strada, quello ${N("di", "townhall")} ${e.hallRange}`
	} : {
		why: `nessun prete ${h("di", X("chapel"))} arriva a questa via`,
		fix: `costruisci ${M("chapel")}: il suo prete percorre ${e.range} caselle di strada`
	},
	tooPoor: (e) => ({
		why: `${qt[e.need]}: solo in una via da ${e.needed} in su, e questa è a ${y(e.desirability)}`,
		fix: "migliora la via (vedi via)"
	}),
	noneInTown: (e) => Kt[e.need],
	notLately: (e) => ({ why: Gt[e.need] }),
	unkept: (e) => ({
		why: `rischi non tenuti a bada: ${e.high.map((e) => Jt[e]).join(", ")}`,
		fix: `${M("firewatch")}, ${M("healer")} e ${M("watchhouse")} devono tutti passare di qui`
	})
}, Xt = {
	stone: {
		label: "senza pietra",
		none: "niente pietra"
	},
	ore: {
		label: "senza minerale",
		none: "niente minerale"
	},
	field: {
		label: "senza campi maturi",
		none: "nessun campo maturo"
	}
}, Zt = {
	unconnected: () => ({
		label: "senza strada",
		why: "serve una strada al centro di uno dei suoi lati",
		fix: "traccia una strada lungo uno dei suoi lati"
	}),
	noWorkersNear: (e) => ({
		label: "senza lavoratori",
		why: `nessuna ${e.crew === "citizens" ? "casa di cittadini (o di coloni)" : "capanna di coloni"} entro 15 caselle di strada`,
		fix: "disponi case più vicino, o una strada verso le case vicine"
	}),
	workersTaken: () => ({
		label: "senza lavoratori",
		why: "tutti quelli vicini hanno già un lavoro",
		fix: "disponi altre case entro 15 caselle di strada"
	}),
	full: () => ({
		label: "tutto pieno",
		why: "non c'è dove portare ciò che produce",
		fix: `costruisci ${M("warehouse")} vicino, o vendi l'eccedenza nel pannello ${Q}`
	}),
	paused: () => ({
		label: "in pausa",
		why: "nessun lavoratore, un quarto del mantenimento",
		fix: "riprendi il lavoro qui sotto"
	}),
	fishedOut: (e) => ({
		label: "senza pesce",
		why: `l'acqua a portata è esaurita: ogni tratto riposa ${e.seconds} s dopo una pescata`,
		fix: `serve una riva più lunga tutta sua, o meno ${ze("fishery")} su quest'acqua`
	}),
	noWater: (e) => ({
		label: "senz'acqua",
		why: `niente acqua entro ${e.radius} caselle`,
		fix: "ricostruisci sulla riva"
	}),
	workedOut: (e) => ({
		label: "roccia esaurita",
		why: `le pareti scavate a portata danno ancora un po' di ${C[e.source].name} ogni tanto`,
		fix: `costruisci accanto a roccia intatta, o compra ${F(e.source)} nel pannello ${Q}`
	}),
	growing: (e) => ({
		label: "in attesa",
		why: `${e.source === "tree" ? "gli alberi" : "i campi"} a portata stanno ancora crescendo`
	}),
	noTrees: (e) => ({
		label: "senza alberi",
		why: `nessun albero cresciuto entro ${e.radius} caselle`,
		fix: `costruisci ${M("forester")} vicino: ripianta`
	}),
	noSource: (e) => ({
		label: Xt[e.source].label,
		why: `${Xt[e.source].none} entro ${e.radius} caselle`,
		fix: "ricostruisci più vicino"
	}),
	noInput: (e) => ({
		label: `senza ${C[e.good].name}`,
		why: `in attesa di ${C[e.good].name}`,
		fix: e.maker ? `costruisci ${M(e.maker)}, o compra ${F(e.good)} nel pannello ${Q}` : `compra ${F(e.good)} nel pannello ${Q}`
	}),
	nothingToHandOut: () => ({
		label: "niente da distribuire",
		why: "qui non c'è pesce, pane né stoffa",
		fix: "riempi il magazzino: si rifornisce da lì"
	}),
	noPlanks: () => ({
		label: "senza tavole",
		why: "niente con cui riparare",
		fix: `costruisci ${M("sawmill")}`
	}),
	waiting: () => ({
		label: "in attesa",
		why: "in attesa"
	}),
	onFire: () => ({
		label: "in fiamme!",
		why: "i lavoratori sono fuggiti",
		fix: `i pompieri di ${M("firewatch")} spengono gli incendi`
	})
}, Qt = {
	output: (e) => ({
		label: C[e.good].name,
		value: `${e.from} → ${e.to} al minuto (un lavoro ogni ${Lt(e.secondsFrom)} → ${Lt(e.secondsTo)})`
	}),
	workers: (e) => ({
		label: "lavoratori",
		value: `${e.from} → ${e.to}`
	}),
	holds: (e) => ({
		label: "contiene",
		value: `${e.from} → ${e.to} per merce`
	}),
	carriers: (e) => ({
		label: "portatori",
		value: `${e.from} → ${e.to}`
	}),
	firefighters: (e) => ({
		label: "pompieri",
		value: `${e.from} → ${e.to}`
	}),
	reach: (e) => ({
		label: "l'ambulante arriva a",
		value: `${e.from} → ${e.to} caselle di strada`
	}),
	calls: (e) => ({
		label: "un ambulante ogni",
		value: `${Lt(e.from)} → ${Lt(e.to)}`
	}),
	deep: () => ({ label: "taglia la roccia esaurita a pieno ritmo, non a un terzo" }),
	admin: (e) => ({
		label: "amministrazione",
		value: `${e.from}% → ${e.to}% in meno`
	}),
	appeal: (e) => ({
		label: "attrattiva intorno",
		value: `${e.from === null ? "0" : y(e.from)} → ${y(e.to)}`,
		...e.reach === null ? {} : { note: `fino a ${e.reach} caselle` }
	}),
	upkeep: (e) => ({
		label: "mantenimento",
		value: `${e.from} → ${i(e.to)}`
	})
}, $t = {
	nextRank: "il prossimo rango lo richiede",
	shelvesFull: "ha gli scaffali pieni",
	rockWorked: "ha esaurito la sua roccia",
	millsWait: `${Be("mill")} aspettano ${F("wheat")}`,
	breadShort: `le case restano senza ${P("bread")} mentre lavora a pieno ritmo`,
	unreached: "ci sono case che nessun ambulante con il cibo raggiunge",
	beyondPriest: "ci sono case che il suo prete non raggiunge",
	fireRisk: "le case delle sue vie corrono un alto rischio d'incendio"
}, en = {
	change: Qt,
	line: (e) => `${[e.label, ...e.value === void 0 ? [] : [e.value]].join(" ")}${e.note === void 0 ? "" : `, ${e.note}`}`,
	price: (e) => {
		let t = z({
			coins: 0,
			materials: e.materials
		});
		return `${o(e.coins)} subito${t ? ` · i portatori portano ${t}` : ""}`;
	},
	short: (e) => `${e === 1 ? "manca" : "mancano"} ${o(e)}`,
	wanted: $t,
	hint: (e) => `${$t[e.reason]}: ${j(e.kind, e.level)} può diventare ${p(X(e.kind, e.level + 1))}. ${r("Tocca", "Clicca")} l'edificio, sotto la freccia dorata, per iniziare`,
	path: (e, t) => `${Z(e, t)} → ${Z(e, t + 1)}`,
	underWay: "in corso: i portatori stanno portando i materiali",
	begin: "clicca per iniziare: nel frattempo continua a lavorare",
	pick: (e) => `amplia: scegli ${p(X(e))} · Esc per smettere`,
	pickOne: "Scegli un edificio da ampliare",
	already: (e) => `${v(d(X(e)))} è già in ampliamento`,
	becoming: (e, t) => `sta diventando ${p(X(e, t))}`,
	built: "avanzamento",
	stillBring: (e) => `i portatori devono ancora portare ${e}; nel frattempo continua a lavorare`,
	allIn: "tutti i materiali sono arrivati; i muratori li stanno mettendo in opera, e nel frattempo continua a lavorare"
}, tn = {
	tree: "nessun albero",
	stone: "nessuna roccia chiara di pietra",
	ore: "nessuna roccia scura di minerale",
	water: "niente acqua"
}, nn = {
	problem: {
		noRoad: () => "serve una strada al centro di un lato",
		nothingNear: (e) => `${tn[e.source]} entro ${e.radius} caselle`
	},
	refused: (e, t) => `${v(Z(e))}: ${t}`
}, rn = {
	appeal: {
		title: "attrattiva",
		keys: {
			townhouses: `${n.tiers[3].appeal}+: ${T[3].home.other}`,
			citizens: `${n.tiers[2].appeal}+: ${T[2].people.other}`,
			settlers: `da 0 a 4: solo ${T[1].people.other}`,
			fewer: "sotto 0: meno gente, meno tasse",
			squalid: `${y(n.squalid)} o meno: squallore`
		},
		note: `Ogni punto conta: una capanna ospita meno gente e paga meno per ogni punto sotto 0, e paga di più sopra. Le attività produttive allontanano le case; i parchi (più cose contengono, più lontano arrivano), ${p(X("chapel"))}, ${p(X("market"))} e le vie lastricate le attirano.`
	},
	workers: {
		title: "lavoratori",
		keys: {
			staffed: "al completo",
			short: "a corto di lavoratori",
			none: "senza lavoratori",
			settlers: "case dei coloni",
			citizens: "case dei cittadini"
		},
		note: "Gli abitanti fanno al massimo 15 caselle di strada per andare al lavoro. Seleziona un luogo di lavoro per vedere fin dove arriva e le case al suo interno."
	},
	fire: {
		title: "incendi",
		keys: {
			good: "sotto controllo",
			fair: "in aumento",
			bad: "a rischio, o in fiamme"
		},
		note: `Anche gli edifici prendono il colore. La vedetta di ${Rt} azzera il rischio di ogni casa e bottega lungo la via; il vermiglio significa oltre la metà, quindi c'è ancora tempo. Capanne di legno, forni, fucine e affollamento fanno salire il rischio.`
	},
	health: {
		title: "salute",
		keys: {
			good: "visita recente",
			fair: "in aumento",
			bad: "a rischio, o con malati"
		},
		note: `Il medico di ${zt} azzera il rischio e cura i malati. Fame, affollamento, squallore, polvere di cava e acqua stagnante fanno salire il rischio.`
	},
	order: {
		title: "ordine",
		keys: {
			good: "in ordine",
			fair: "in aumento",
			bad: "ladri in giro"
		},
		note: `Il gendarme di ${Bt} mantiene l'ordine. Consenso basso, squallore e case non piene fanno salire il rischio; prima i furti, poi la casa viene abbandonata.`
	},
	condition: {
		title: "stato",
		keys: {
			good: "in buono stato",
			fair: "da riparare",
			bad: "in cattivo stato: metà ritmo"
		},
		note: `${v($)} ripara con tavole e pietra ciò davanti a cui passa il suo muratore. Quando lo stato arriva a zero, c'è il crollo.`
	}
}, an = (e, t) => `attrattiva ${y(e)} fino a ${t} caselle`, on = {
	burnt: "bruciata",
	collapsed: "crollata",
	derelict: "abbandonata"
}, sn = {
	status: {
		building: "in costruzione",
		idle: "a riposo",
		working: "al lavoro",
		starved: "senza rifornimenti",
		blocked: "senza sbocco",
		unstaffed: "senza lavoratori",
		unconnected: "senza strada",
		paused: "in pausa"
	},
	street: Ut,
	cause: Yt,
	causeLine: (e) => e.fix === void 0 ? e.why : `${e.why}: ${e.fix}`,
	problem: Zt,
	problemLine: (e) => `${e.label}: ${e.why}`,
	upgrade: en,
	place: nn,
	legend: rn,
	risk: {
		ok: "ok",
		some: (e) => `${e}%`,
		high: (e) => `alto, ${e}%`
	},
	salvage: (e) => {
		let t = it(e.salvage);
		return `${e.cancelled ? "annulla" : "demolisci"}${t ? `: ${t}` : ""}`;
	},
	mood: {
		base: "umore del paese",
		needs: "bisogni soddisfatti",
		taxes: "tasse attuali",
		grudge: "rancore per le tasse passate",
		debt: "salari non pagati",
		crown: "malcontento della corona",
		winter: "un inverno di fame"
	},
	goal: {
		text: {
			residents: (e) => `${e} abitanti`,
			citizens: (e) => `${e}% di ${T[2].people.other}`,
			burghers: (e) => `${e}% di ${T[3].people.other}`,
			approval: (e) => `consenso a ${e} o più`,
			income: (e) => `${e} monete al minuto, senza debiti`,
			hall: (e) => p(X("townhall", e))
		},
		value: {
			residents: (e) => `${e}`,
			citizens: (e) => `${e}%`,
			burghers: (e) => `${e}%`,
			approval: (e) => `${e}`,
			income: (e) => `${e}`,
			hall: (e, t) => e >= t ? "c'è" : "non ancora"
		}
	},
	alerts: {
		fire: (e, t) => `${e} in fiamme: ${t ? `i pompieri ${N("di", "firewatch")} stanno arrivando` : `costruisci ${M("firewatch")} vicino: i suoi pompieri spengono gli incendi`}`,
		sick: (e, t) => `${l(e, Mt)} ${e === 1 ? "malata" : "malate"}, con metà degli abitanti: ${t ? `${M("healer")} a portata della strada guarisce i malati` : `costruisci ${M("healer")} tra le case`}`,
		idle: (e) => `senza rifornimenti: ${e.map((e) => `${j(e.kind)} aspetta ${F(e.good)}${e.n > 1 ? ` ×${e.n}` : ""}`).join(", ")}. Produci di più ciò che manca, o compralo nel pannello ${Q}`,
		remote: (e) => `nessun lavoratore per ${e.map((e) => `${j(e.kind)}${e.n > 1 ? ` ×${e.n}` : ""}`).join(", ")}: disponi ${te("homes")} entro 15 caselle di strada da lì, o una strada verso le case vicine`,
		hungry: `niente cibo in magazzino, così le case patiscono la fame e non pagano tasse: costruisci ${_(X("fishery"), "un altro", "un'altra")} ${Re("fishery")}, o compra ${F("fish")} nel pannello ${Q}`
	},
	building: {
		beingBuilt: "in costruzione",
		waitingFor: "in attesa di",
		carriersBring: "i portatori li portano dal magazzino: compra nel pannello paese ciò che al paese manca",
		builders: "muratori",
		atWork: "al lavoro",
		workers: "lavoratori",
		staffed: (e, t) => `${e} su ${t}`,
		nobodyNear: (e) => `nessun ${T[e === "citizens" ? 2 : 1].people.one} abita entro 15 caselle di strada: disponi case più vicino`,
		allTaken: "tutti quelli vicini hanno un lavoro: disponi altre case entro 15 caselle di strada",
		apprentices: "i coloni sostituiscono i cittadini, a tre quarti del ritmo",
		makes: "produce",
		recipe: (e, t) => e ? `${ne(e)} → ${ne(t)}` : C[t].name,
		walkersOut: "ambulanti in giro",
		handedOut: "distribuito, ultimo minuto",
		handedTo: (e) => `a ${l(e, Mt)} lungo i suoi giri`,
		nothing: "niente",
		nobodyNeeded: "nessuna casa lungo i suoi giri aveva bisogno di ciò che portava",
		shelf: "sugli scaffali ora",
		holds: "contiene",
		tools: "attrezzi",
		none: "nessuno",
		noTools: `metà ritmo finché non ne arriva uno: li fa ${p(X("smithy"))}, o comprali nel pannello paese`,
		upkeep: "mantenimento",
		upkeepValue: (e) => i(e),
		condition: "stato",
		runDown: `metà ritmo, e rischia il crollo: ${$} fa le riparazioni`,
		wearing: `${$} fa le riparazioni quando passa il suo muratore`,
		fireRisk: "rischio d'incendio",
		fireCure: `la vedetta di ${Rt} lo abbassa quando passa`,
		appeal: "attrattiva intorno",
		work: "al lavoro",
		running: "gestione",
		help: {
			upkeep: "Il mantenimento si paga ogni minuto finché l'edificio è in piedi, un quarto mentre è in pausa.",
			condition: `Tutto si consuma; ${$} fa le riparazioni.`,
			hot: "Un forno o una fucina: un rischio d'incendio per sé e per le case entro 2 caselle.",
			appeal: (e, t) => `Cambia quanto sono belle le vie fino a ${e} caselle${t ? ": le case vicine ospitano meno gente e pagano meno" : ""}.`
		}
	},
	house: {
		household: "famiglia",
		beingBuilt: "in costruzione",
		builders: "muratori",
		waitingPlank: "in attesa della sua tavola",
		closed: "chiusa",
		empty: "vuota",
		closedNote: `non paga tasse e non costa nulla ${h("a", X("townhall"))}: riaprila e i coloni tornano`,
		fewer: {
			sick: "la metà finché è malata",
			disapproval: "meno finché il paese disapprova il suo sindaco",
			street: (e) => `meno in una via povera: ${e}`,
			taxed: (e) => `meno con le tasse al ${e}%: qualcuno se ne va`,
			needs: "meno finché ogni bisogno non è soddisfatto"
		},
		onFire: "in fiamme",
		fled: "sono fuggiti tutti",
		sick: "malata",
		halved: "la metà",
		sickNote: `passa in un minuto, o quando arriva il medico di ${zt}`,
		residents: "abitanti",
		living: (e, t) => `${e} su ${t}`,
		pays: "paga",
		paying: (e) => i(e),
		hungry: "affamata",
		hungryNote: "affamata: niente cibo, niente tasse",
		could: (e) => `${i(e)} con ogni bisogno soddisfatto`,
		worksAt: "lavora presso",
		workplace: (e) => Z(e),
		nothingNearby: "niente nei dintorni",
		needs: "bisogni",
		met: "✓",
		missing: "manca",
		forTier: (e) => `per ${f(T[e].people)}`,
		street: "via",
		streetOf: (e, t) => `${y(e)} su ${t}`,
		desirability: (e) => y(e),
		services: "servizi",
		rebuilding: "ricostruzione",
		rebuilt: "fatta ✓",
		shortOf: (e) => `al paese mancano ${[...e.coins > 0 ? [o(e.coins)] : [], ...Object.entries(e.materials).map(([e, t]) => a(e, t))].join(", ")}`,
		waitsForStore: `resta al suo livello finché il magazzino non ha ciò che serve: producilo, o compralo nel pannello ${Q}`,
		rebuiltAlready: "già ricostruita: risale senza spese",
		readyFor: (e) => `pronta per ${f(T[e].people)}`,
		readyNote: "cresce quando arriva il prossimo abitante, e allora paga la sua ricostruzione",
		safety: "rischi e usura",
		risks: "rischi",
		allLow: "tutti bassi",
		riskOf: {
			fire: "rischio d'incendio",
			health: "rischio per la salute",
			order: "rischio di furti"
		},
		cure: {
			fire: `lo abbassa la vedetta di ${Rt}`,
			health: `lo abbassa il medico di ${zt}`,
			order: `lo abbassa il gendarme di ${Bt}`
		},
		robbed: "derubata",
		times: (e) => `${e}×`,
		condition: "stato",
		runDown: `trascina giù la via e rischia il crollo: ${$} fa le riparazioni`,
		wearing: `${$} fa le riparazioni quando passa il suo muratore`,
		needsHelp: {
			1: `Rosso: le serve ora. Ambra: le serve per diventare ${p(T[2].home)}, che ospita e paga il doppio. Già il solo pane fa pagare a una capanna una volta e mezza. Gli ambulanti portano i bisogni lungo la strada; la via è quanto è bello il posto (attrattiva ${n.tiers[2].appeal} per ${f(T[2].people)}).`,
			2: `Rosso: le serve ora, o torna ${g("a", T[1].people)}. Ambra: le serve per diventare ${p(T[3].home)} di ${T[3].people.other}, in una via da ${n.tiers[3].appeal} dove passano ${Rt}, ${zt} e ${Bt}.`,
			3: `Rosso: le serve ora, o torna ${g("a", T[2].people)}.`
		},
		safetyHelp: "In ogni casa il rischio di incendio, malattia e furto sale piano; un ambulante del servizio giusto lo abbassa quando passa.",
		summary: (e) => l(e, Ft)
	},
	park: {
		worth: an,
		part: {
			ground: (e) => e.capped ? "terreno (tutto ciò che conta)" : "terreno",
			ways: (e) => e.count === 1 ? "ingresso dalla strada" : "ingressi dalla strada",
			prop: (e) => k[e.prop].noun.one
		},
		size: "dimensione",
		sizeOf: (e, t) => `${l(e, Nt)} · bellezza ${Ee(t)}`,
		madeOf: "fatto di",
		parts: (e) => e.map((e) => `${e.label} ${Ee(e.value)}`).join(", ") || "ancora niente",
		streets: "le vie intorno",
		ways: "ingressi dalla strada",
		waysIn: (e) => `${e}${e > 2 ? " (ne contano 2)" : ""}`,
		none: "nessuno",
		noWays: `stendi ${p(O.path.noun)} o ${p(O.square.noun)} fino a una strada: +1,5 l'uno, ne contano due`,
		furnishings: "arredi che contano",
		furnished: (e, t) => `${e} su ${t}`,
		crowded: (e) => `${e} di troppo: ne conta uno ogni 2 caselle di parco, quindi stendi altro terreno`,
		nicerWith: "più bello con",
		missing: (e) => e.map((e) => k[e].noun.one).join(", "),
		upkeep: "mantenimento",
		upkeepValue: (e) => i(e)
	},
	ruin: {
		cause: on,
		happened: "che cosa è successo",
		what: {
			burnt: "un incendio",
			collapsed: "un crollo, per mancanza di riparazioni",
			derelict: "l'abbandono, dopo i furti"
		},
		appeal: "attrattiva intorno",
		untilCleared: "finché non viene sgombrata: demoliscila"
	},
	tooltip: {
		building: (e) => `${Z(e.kind, e.level)} · ${e.state}${e.works ? ` · sta diventando ${p(X(e.kind, e.works.level))}, al ${e.works.percent}%` : ""}`,
		bulldozeBuilding: (e, t, n) => `${Z(e, t)} · ${n}`,
		hallStays: `${d(X("townhall"))} resta`,
		bulldozeHome: (e, t) => `${T[e].home.one} · ${t}`,
		homeClosed: (e) => `${T[e].home.one} · ${_(T[e].home, "chiuso", "chiusa")}`,
		home: (e) => `${T[e.tier].home.one} · ${l(e.residents, Ft)} · attrattiva ${e.desirability}${e.burning ? " · in fiamme!" : e.sick ? ` · ${_(T[e.tier].home, "malato", "malata")}` : ""}`,
		ruin: (e) => `rovina · ${on[e]} · demolisci per sgombrare`,
		park: (e, t) => `parco · ${"prop" in e ? k[e.prop].noun.one : O[e.ground].noun.one}${t ? ` · ${l(t.cells, Nt)} · ${an(t.value, t.reach)}` : ""}`,
		placeLocked: (e, t) => `${Z(e)} · ${ie(dt, t)}`,
		placeNoRoom: (e) => `${Z(e)} · qui non c'è posto`,
		placeProblem: (e, t) => `${Z(e)} · ${t}`,
		placeCost: (e, t) => `${Z(e)} · ${z(t)}`,
		pave: (e) => `selciato · ${o(e.coins)} e ${a("stone", e.stone)} a casella · si cammina più svelti`,
		desirability: (e) => `attrattiva ${e}`,
		cancel: "lascia qui per annullare",
		homesWorth: (e) => e > 0 ? ` · ${i(e, !0)} una volta arrivato il cibo` : " · il mantenimento supera le tasse: le case migliori pagano meglio",
		homes: (e, t) => `case · ${z(e)} l'una${t ?? " · disponile lungo una strada"}`,
		road: (e) => `strada · ${o(e)} a casella`,
		roadStroke: (e, t) => `${l(e, Pt)} · ${z(t)}`,
		homesStroke: (e, t, n) => `${l(e, Mt)} · ${z(t)}${n}`,
		paveStroke: (e, t) => `selciato per ${l(e, Nt)} · ${z(t)}`,
		groundStroke: (e, t, n) => `${O[e].noun.one} · ${l(t, Nt)} · ${z(n)}`,
		ground: (e, t, n) => `${O[e].noun.one} · ${z(t)}${n === null ? "" : ` · parco ${y(n)} di attrattiva`}`,
		prop: (e, t, n) => `${k[e].noun.one} · ${z(t)}${n ? ` · parco ${y(n.value)} di attrattiva${n.before === null ? "" : ` (ora ${y(n.before)})`}` : ""}${n?.crowded ? " · troppo affollato" : ""}`,
		propNeedsPark: (e) => `${k[e].noun.one} · prima stendi il terreno del parco`,
		removeProp: (e) => `togli ${d(k[e].noun)}`,
		removeGround: (e) => `togli ${d(O[e].noun)}`,
		workedFace: (e) => `parete scavata di ${C[e ? "ore" : "stone"].name} · demolisci per sgombrarla`,
		rock: (e, t) => `${C[e ? "ore" : "stone"].name} · ${t === 1 ? "ne resta" : "ne restano"} ${t}`,
		walkersReach: (e) => `i suoi ambulanti arrivano a ${e} caselle di strada dalla porta`,
		workersFrom: "i suoi lavoratori vengono dalle case entro 15 caselle di strada",
		residentsWalk: "gli abitanti vanno al lavoro entro 15 caselle di strada"
	}
}, cn = {
	locale: "it",
	format: {
		signed: y,
		grouping: De,
		and: Ce,
		or: we
	},
	...Le,
	cost: z,
	salvage: it,
	amount: B,
	chronicle: lt,
	ended: ut,
	notice: pt,
	lock: dt,
	needsRank: ft,
	commands: kt,
	toolbar: At,
	mapViews: jt,
	guide: nt,
	view: sn,
	page: Ot
};
export { cn as it };
