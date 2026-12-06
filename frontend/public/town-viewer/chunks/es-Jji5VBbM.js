import { K as e, R as t, U as n, a as r, b as ee, i as te, l as i, n as a, o as ne, r as o, s as re, t as ie, u as ae, z as oe } from "./wording-Dqho1CJ2.js";
// inkline/src/i18n/es/grammar.ts
var se = new Intl.PluralRules("es"), ce = new Intl.ListFormat("es", { type: "conjunction" }), le = new Intl.ListFormat("es", { type: "disjunction" }), ue = new Intl.NumberFormat("es"), de = new Intl.NumberFormat("es", { maximumFractionDigits: 1 }), s = (e, t) => ({
	one: e,
	other: t,
	gender: "m",
	stressedA: !1
}), c = (e, t) => ({
	one: e,
	other: t,
	gender: "f",
	stressedA: !1
}), fe = (e, t) => se.select(e) === "one" ? t.one : t.other, l = (e, t) => `${e} ${fe(e, t)}`, u = (e, t) => `${e} ${t}`, d = (e, t = !1) => e.gender === "f" ? t ? "las" : e.stressedA ? "el" : "la" : t ? "los" : "el", pe = (e) => e.gender === "f" && !e.stressedA ? "una" : "un", f = (e) => u(d(e), e.one), p = (e) => u(d(e, !0), e.other), m = (e) => u(pe(e), e.one), me = (e, t) => t === "el" && e === "de" ? "del" : t === "el" && e === "a" ? "al" : t === "el" && e === "junto a" ? "junto al" : t === "el" && e === "cerca de" ? "cerca del" : `${e} ${t}`, he = (e, t, n = !1) => me(e, d(t, n)), h = (e, t) => u(he(e, t), t.one), ge = (e, t) => u(he(e, t, !0), t.other), g = (e, t, n) => e.gender === "f" ? n : t, _e = [
	"",
	"",
	"dos",
	"tres",
	"cuatro",
	"cinco",
	"seis",
	"siete",
	"ocho",
	"nueve",
	"diez"
], ve = (e) => e >= 2 && e <= 10 ? _e[e] : `${e}`, ye = (e, t) => e === 0 ? `${t.gender === "f" && !t.stressedA ? "ninguna" : "ningún"} ${t.one}` : e === 1 ? m(t) : `${ve(e)} ${fe(e, t)}`, _ = (e) => e.charAt(0).toLocaleUpperCase("es") + e.slice(1), be = (e) => ce.format(e), xe = (e) => le.format(e), v = (e) => de.format(e), Se = (e) => ue.format(e), y = (e) => `${e > 0 ? "+" : e < 0 ? "−" : ""}${Math.abs(e)}`, b = (e, t) => ({
	noun: e,
	blurb: t
}), Ce = {
	townhall: [
		b(s("ayuntamiento", "ayuntamientos"), "el corazón del pueblo: almacén, impuestos y un repartidor con provisiones"),
		b(c("casa gremial", "casas gremiales"), "el ayuntamiento con torre de reloj: guarda el doble, envía más porteadores, su repartidor llega más lejos y gobierna el pueblo con una décima parte menos"),
		b(s("palacio municipal", "palacios municipales"), "una sede con cúpula para la ciudad: guarda más que ninguno, envía más porteadores que ninguno, llega más lejos y gobierna la ciudad con una quinta parte menos")
	],
	warehouse: [b(s("almacén", "almacenes"), "guarda mercancías más cerca de donde se producen y se usan"), b(s("depósito", "depósitos"), "un patio de carga y una grúa: guarda más del doble y envía dos porteadores más")],
	granary: [b(s("granero", "graneros"), "guarda comida, y conserva el pescado y el pan cinco veces más tiempo")],
	lumberjack: [b(c("cabaña de leñador", "cabañas de leñador"), "tala los árboles crecidos de los alrededores para sacar madera")],
	forester: [b(s("vivero", "viveros"), "planta árboles en el terreno libre de los alrededores")],
	quarry: [b(c("cantera", "canteras"), "corta piedra de las rocas cercanas"), b(s("taller de cantería", "talleres de cantería"), "una grúa y un cobertizo de cantero: sigue cortando la roca agotada a pleno ritmo, no a un tercio; un vecino más polvoriento")],
	mine: [b(c("mina", "minas"), "extrae mineral de un yacimiento cercano")],
	fishery: [b(c("pesquería", "pesquerías"), "pesca; necesita su propio tramo de agua a dos casillas como mucho")],
	smokehouse: [b(s("ahumadero", "ahumaderos"), "ahúma el pescado, que así aguanta todo el invierno")],
	sawmill: [b(s("aserradero", "aserraderos"), "sierra la madera en tablas")],
	smithy: [b(c("herrería", "herrerías"), "forja el mineral en herramientas")],
	farm: [b(c("granja", "granjas"), "siembra los campos de alrededor y cosecha el trigo"), b(c("hacienda", "haciendas"), "un granero y un palomar: una tercera mano siega los mismos campos una vez y media más rápido")],
	mill: [b(s("molino", "molinos"), "muele el trigo en harina")],
	bakery: [b(c("panadería", "panaderías"), "hornea la harina en pan"), b(c("panificadora", "panificadoras"), "un segundo horno y un tercer panadero: pan cada cuatro segundos en lugar de seis")],
	sheep: [b(s("corral de ovejas", "corrales de ovejas"), "esquila las ovejas para sacar lana")],
	weaver: [b(s("telar", "telares"), "teje la lana en tela")],
	carpenter: [b(c("carpintería", "carpinterías"), "hace muebles con tablas, para las casas de los burgueses")],
	market: [b(s("mercado", "mercados"), "un repartidor lleva pescado, pan, tela y muebles a las casas por las que pasa"), b(s("mercado cubierto", "mercados cubiertos"), "una lonja cubierta: su repartidor llega más lejos, más a menudo, y la calle de alrededor es más bonita")],
	chapel: [b(c("capilla", "capillas"), "un cura lleva la fe a las casas por las que pasa"), b(c("iglesia", "iglesias"), "una iglesia con campanario: su cura llega más lejos, más a menudo, y las calles de alrededor son las más bonitas")],
	firewatch: [b(s("puesto de bomberos", "puestos de bomberos"), "un vigilante revisa que no haya fuego en las casas y talleres de su camino; los bomberos acuden a cualquier incendio"), b(s("cuartel de bomberos", "cuarteles de bomberos"), "una torre con campana y una bomba de agua: el vigilante llega más lejos, más a menudo, y acuden cuatro bomberos en lugar de dos")],
	healer: [b(s("dispensario", "dispensarios"), "un médico visita las casas de su camino y cura a los enfermos")],
	hospital: [b(s("hospital", "hospitales"), "los médicos pasan más a menudo y llegan más lejos")],
	watchhouse: [b(s("cuerpo de guardia", "cuerpos de guardia"), "un alguacil recorre las calles y mantiene el orden en las casas de su camino")],
	builder: [b(s("taller de obras", "talleres de obras"), "un albañil repara las casas y los edificios de su camino, con tablas y piedra")]
}, x = (e, t = 0) => {
	let n = Ce[e];
	return n[Math.max(0, Math.min(t, n.length - 1))] ?? n[0];
}, we = (e) => ({
	...e,
	name: e.other,
	counted: !0
}), S = (e) => ({
	...e,
	name: e.one,
	counted: !1
}), C = {
	wood: S(c("madera", "madera")),
	planks: we(c("tabla", "tablas")),
	stone: S(c("piedra", "piedra")),
	ore: S(s("mineral", "mineral")),
	tools: we(c("herramienta", "herramientas")),
	fish: S(s("pescado", "pescado")),
	smoked: S(s("pescado ahumado", "pescado ahumado")),
	wheat: S(s("trigo", "trigo")),
	flour: S(c("harina", "harina")),
	bread: S(s("pan", "pan")),
	wool: S(c("lana", "lana")),
	cloth: S(c("tela", "tela")),
	furniture: we(s("mueble", "muebles"))
}, Te = (e, t) => {
	let n = C[e];
	return n.counted ? `${t} ${t === 1 ? n.one : n.other}` : `${t} de ${n.name}`;
}, w = {
	1: {
		people: s("colono", "colonos"),
		home: c("choza de colonos", "chozas de colonos")
	},
	2: {
		people: s("ciudadano", "ciudadanos"),
		home: c("casa de ciudadanos", "casas de ciudadanos")
	},
	3: {
		people: s("burgués", "burgueses"),
		home: c("casa burguesa", "casas burguesas")
	}
}, Ee = [
	s("caserío", "caseríos"),
	c("aldea", "aldeas"),
	c("villa", "villas"),
	c("ciudad", "ciudades")
], T = (e) => Ee[Math.max(0, Math.min(e, Ee.length - 1))] ?? Ee[0], De = {
	small: "pequeña",
	medium: "mediana",
	large: "grande"
}, Oe = {
	rich: {
		name: "rica",
		blurb: "bosques espesos, piedra y mineral de sobra, dos lagos, el tesoro lleno"
	},
	fair: {
		name: "regular",
		blurb: "bastante de todo, si no se desperdicia"
	},
	harsh: {
		name: "pobre",
		blurb: "bosques ralos, poca piedra, un solo yacimiento de mineral, un solo lago"
	}
}, E = {
	mild: "suave",
	normal: "normal",
	hard: "duro"
}, D = {
	lawn: b(s("césped", "céspedes"), "hierba sobre la que trazar un parque"),
	flowers: b(s("parterre", "parterres"), "arriates plantados: más bonitos que el césped"),
	path: b(s("sendero de grava", "senderos de grava"), "un paseo a través del parque"),
	square: b(c("plazoleta empedrada", "plazoletas empedradas"), "adoquines de piedra, para que se alce una estatua o una fuente")
}, O = {
	lamp: b(s("farol", "faroles"), "un farol de hierro junto al paseo"),
	fountain: b(c("fuente", "fuentes"), "una pila de piedra con agua fresca"),
	statue: b(c("estatua", "estatuas"), "un fundador de piedra, el orgullo del parque")
}, ke = {
	food: "comida",
	bread: "pan",
	cloth: "tela",
	faith: "fe",
	furniture: "muebles"
}, Ae = {
	townhall: "del Ayuntamiento",
	warehouse: "del Almacén",
	granary: "del Granero",
	lumberjack: "de los Leñadores",
	forester: "del Vivero",
	quarry: "de la Cantera",
	mine: "de la Mina",
	fishery: "de los Pescadores",
	smokehouse: "del Ahumadero",
	sawmill: "del Aserradero",
	smithy: "de los Herreros",
	farm: "de la Granja",
	mill: "del Molino",
	bakery: "de los Panaderos",
	sheep: "de los Pastores",
	weaver: "de los Tejedores",
	market: "del Mercado",
	chapel: "de la Capilla",
	firewatch: "de los Bomberos",
	healer: "de los Médicos",
	hospital: "del Hospital",
	watchhouse: "de la Guardia",
	builder: "de los Albañiles",
	carpenter: "de los Carpinteros"
}, je = [
	c("Calle", "Calles"),
	s("Callejón", "Callejones"),
	s("Paseo", "Paseos"),
	s("Camino", "Caminos"),
	c("Cuesta", "Cuestas"),
	s("Pasaje", "Pasajes")
], Me = c("Plaza", "Plazas"), Ne = "las afueras del pueblo", Pe = (e) => e.kind === "townhall" ? Me : je[e.way % je.length], Fe = (e) => e === null ? Ne : `${Pe(e).one} ${Ae[e.kind]}`, Ie = (e) => e === null ? `en ${Ne}` : `en ${u(d(Pe(e)), Fe(e))}`, Le = (e) => e === null ? `de ${Ne}` : u(he("de", Pe(e)), Fe(e)), k = {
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
	size: (e) => De[e],
	land: {
		name: (e) => Oe[e].name,
		blurb: (e) => Oe[e].blurb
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
	need: (e) => ke[e],
	place: Fe
}, Re = (e, t = 0) => re(e, x(e, t).noun.one), ze = (e, t = 0) => re(e, x(e, t).noun.other), A = (e, t = 0) => u(d(x(e, t).noun), Re(e, t)), Be = (e, t = 0) => u(d(x(e, t).noun, !0), ze(e, t)), j = (e, t = 0) => u(pe(x(e, t).noun), Re(e, t)), Ve = (e, t = 0) => u(g(x(e, t).noun, "otro", "otra"), Re(e, t)), M = (e, t, n = 0) => u(he(e, x(t, n).noun), Re(t, n)), He = (e) => ({
	word: C[e],
	many: C[e].counted
}), N = (e) => ne(e), P = (e) => u(d(He(e).word, He(e).many), N(e)), Ue = (e, t) => u(he(e, He(t).word, He(t).many), N(t)), We = (e, t) => C[e].counted ? `${t} ${ne(e, t === 1 ? C[e].one : C[e].other)}` : `${t} de ${N(e)}`, F = te, Ge = ae, Ke = r("toca", "haz clic en"), qe = r("Toca", "Haz clic en"), I = (e, t, n) => C[e].counted ? n : t, L = (e) => C[e].counted ? g(C[e], "los", "las") : g(C[e], "lo", "la"), Je = (e) => `${_(P(e))} ${I(e, "se está acabando", "se están acabando")}`, R = "en pie", z = (e) => T(e).one, Ye = f(x("townhall").noun), Xe = `Con ${F("speed")} el tiempo corre más rápido.`, Ze = {
	founding: "Fundación",
	standing: "Mantenerlo en pie",
	citizens: "Atraer ciudadanos",
	governing: "Gobernar"
}, Qe = {
	homes: {
		action: `Elige ${F("homes")} y arrastra a lo largo del camino gris que rodea ${Ye}${r(", y luego toca Colocar", "")}.`,
		why: `${_(p(w[1].people))} se mudan a las casas que tocan un camino, y cada casa paga impuestos: los ingresos del pueblo.`,
		goal: `una casa ${R}`
	},
	road: {
		action: `Elige ${F("road")} y traza un camino desde el ${h("de", x("townhall").noun)} hacia el agua.`,
		why: `Todo edificio necesita un camino que toque el centro de uno de sus lados, o nadie puede llegar a él. Luego viene ${A("fishery")}, que necesita agua cerca.`,
		goal: "un camino a dos casillas del agua"
	},
	fishery: {
		action: `${qe} ${Re("fishery")} y luego elige un sitio en ese camino, con el agua a dos casillas como mucho.`,
		why: `${_(p(w[1].people))} comen ${N("fish")}. El pueblo empieza con un poco, y en el almacén ${P("fish")} ${I("fish", "se echa", "se echan")} a perder.`,
		goal: `${j("fishery")} ${R}`
	},
	look: {
		action: `Elige ${F("select")} y ${Ke} ${A("fishery")} para abrir su panel.`,
		why: "Un edificio necesita trabajadores de casas a 15 casillas de camino como mucho; su panel dice cuántos tiene y qué lo frena. El contador de empleos de arriba los suma todos.",
		goal: "abrir el panel de un edificio"
	},
	lumberjack: {
		action: `Construye ${j("lumberjack")} en un camino junto a los árboles.`,
		why: `${Je("planks")}, y cada casa y cada edificio ${L("planks")} necesita. ${_(Ue("de", "wood"))} ${I("planks", "sale", "salen")} ${P("planks")}.`,
		goal: `${j("lumberjack")} ${R}`
	},
	sawmill: {
		action: `Construye ${j("sawmill")} en un camino cerca ${M("de", "lumberjack")}.`,
		why: `Las mercancías van en cadena: ${A("lumberjack")} tala ${N("wood")}, y ${A("sawmill")} ${L("wood")} convierte en ${N("planks")}. Los porteadores llevan las mercancías de uno a otro por los caminos.`,
		goal: `${j("sawmill")} ${R}`
	},
	term: {
		action: `Abre el panel ${F("town")} y lee los objetivos de arriba.`,
		why: `Cumplirlos hace subir al pueblo de ${z(0)} a ${z(1)}, ${z(2)} y ${z(3)}, cada vez con una recompensa de la corona. Con ${F("pause")} paras el reloj cuando necesites pensar.`,
		goal: "abrir el panel del pueblo"
	},
	grow: {
		action: "Traza más caminos y casas hasta que haya diez casas en pie.",
		why: `Más gente paga más impuestos, y desbloquea edificios nuevos en ${F("build")}. La guía pide un edificio solo cuando el pueblo lo necesita.`,
		goal: `10 casas ${R}`
	},
	quarry: {
		action: `Construye ${j("quarry")} en un camino junto a las rocas claras.`,
		why: `${Je("stone")}, y los talleres que piden ${p(w[2].people)} también ${L("stone")} necesitan. Las rocas oscuras son ${N("ore")}, para más adelante.`,
		goal: `${j("quarry")} ${R}`
	},
	cloth: {
		action: `Construye ${j("sheep")} y ${j("weaver")}, en caminos cercanos entre sí.`,
		why: `Una casa pasa a ser ${m(w[2].home)} con ${N("bread")}, ${N("cloth")} y fe. ${_(A("sheep"))} esquila ${N("wool")}, y ${A("weaver")} ${L("wool")} convierte en ${N("cloth")}.`,
		goal: `${j("sheep")} y ${j("weaver")} ${R}`
	},
	chapel: {
		action: `Construye ${j("chapel")} en un camino entre las casas.`,
		why: `La fe es la segunda necesidad. El cura ${M("de", "chapel")} la lleva a las casas por las que pasa, y ${A("chapel")} hace más agradable vivir en su calle.`,
		goal: `${j("chapel")} ${R}`
	},
	wheat: {
		action: `Construye ${j("farm")} y ${j("mill")}.`,
		why: `${_(P("bread"))} es la tercera necesidad, y la cadena más larga: ${A("farm")} cultiva ${N("wheat")}, y ${A("mill")} ${L("wheat")} convierte en ${N("flour")}.`,
		goal: `${j("farm")} y ${j("mill")} ${R}`
	},
	bakery: {
		action: `Construye ${j("bakery")} cerca ${M("de", "mill")}.`,
		why: `Hornea ${P("flour")} ${M("de", "mill")} para hacer ${N("bread")}. Hasta ${m(w[1].home)} con ${N("bread")} en la mesa paga la mitad más.`,
		goal: `${j("bakery")} ${R}`
	},
	citizens: {
		action: `Elige ${F("select")} y ${Ke} una casa para ver qué le falta todavía para alojar ${w[2].people.other}.`,
		why: `Con ${N("bread")}, ${N("cloth")}, fe y una calle de atractivo 5, una casa crece en cuanto el almacén paga ${P("planks")} y ${P("stone")}. Su panel dice qué falta.`,
		goal: `la primera casa con ${w[2].people.other}`
	},
	goals: {
		action: `Abre el panel ${F("town")} para ver cuánto falta para los objetivos.`,
		why: `Han llegado ${d(w[2].people, !0)} ${g(w[2].people, "primeros", "primeras")} ${w[2].people.other}, y cada rango pide una parte mayor de ellos.`,
		goal: "abrir el panel del pueblo"
	},
	ranks: {
		action: `Cumple todos los objetivos del panel ${F("town")} para subir el rango del pueblo.`,
		why: `Mantenlos dos minutos y el pueblo sube, hasta llegar a ${z(3)}. El rango de ${z(2)} abre las mejoras ${M("de", "market")} y ${M("de", "chapel")}. La guía te avisa cuando algo te necesita.`,
		goal: `llegar a ser ${m(T(3))}`
	},
	crown: {
		action: "Envía a la corona lo que pide, con el botón «enviar» de su petición, arriba.",
		why: "Paga en monedas. Una petición sin respuesta es una multa, y tres seguidas sin responder acaban con tu mandato.",
		goal: "enviar las mercancías"
	},
	winter: {
		action: `Construye ${j("granary")} o ${j("smokehouse")} antes de que llegue el invierno.`,
		why: `En invierno la pesca va más lenta, las casas comen más y en el almacén ${P("fish")} ${I("fish", "se echa", "se echan")} a perder. ${_(j("granary"))} ${L("fish")} conserva cinco veces más tiempo, y ${P("smoked")} ${I("smoked", "aguanta", "aguantan")} todo el invierno.`,
		goal: `${j("granary")} o ${j("smokehouse")} ${R}`
	},
	tools: {
		action: `En el panel ${F("town")}, en mercancías y comercio, pon ${P("tools")} en comprar.`,
		why: `Los talleres gastan ${P("tools")}, y solo ${j("smithy")} ${L("tools")} fabrica: se abre con 10 ${w[2].people.other}.`,
		goal: `comprar ${N("tools")}, o ${j("smithy")} ${R}`
	},
	forester: {
		action: `Construye ${j("forester")} junto ${M("a", "lumberjack")}.`,
		why: `${_(A("lumberjack"))} se está quedando sin árboles, y ${j("forester")} le planta otros nuevos.`,
		goal: `${j("forester")} ${R}`
	},
	firewatch: {
		action: `Construye ${j("firewatch")} en un camino entre las casas.`,
		why: `Las casas de madera prenden fuego, y un incendio salta a las vecinas. Su vigilante mantiene bajo el riesgo, y sus bomberos apagan los incendios. El ${Ge("fire")} muestra el riesgo.`,
		goal: `${j("firewatch")} ${R}`
	},
	builder: {
		action: `Construye ${j("builder")} cerca de los edificios desgastados.`,
		why: `Un edificio deteriorado trabaja a medio ritmo y puede derrumbarse. Su albañil repara lo que encuentra a su paso, con ${N("planks")} y ${N("stone")}. El ${Ge("condition")} muestra cómo están.`,
		goal: `${j("builder")} ${R}`
	},
	market: {
		action: `Construye ${j("market")} entre las casas más alejadas ${h("de", x("townhall").noun)}.`,
		why: `Algunas casas quedan fuera del alcance del repartidor ${h("de", x("townhall").noun)}, que solo llega a 20 casillas de camino, y se quedan sin comida. El de ${j("market")} la lleva más lejos.`,
		goal: `${j("market")} ${R}`
	},
	markethall: {
		action: `${qe} ${A("market")} (la flecha dorada encima) y empieza ${A("market", 1)} desde su panel.`,
		why: `Algunas casas quedan fuera del alcance de todo repartidor de comida. El de ${j("market", 1)} llega más lejos y más a menudo, sin pagar el mantenimiento de dos ${ze("market")}.`,
		goal: `${j("market", 1)} ${R}`
	},
	street: {
		action: `Sube la calle de esta casa a atractivo 5: añade cerca ${j("chapel")}, ${j("market")} o un parque, y aleja los talleres.`,
		why: `Tiene ${N("bread")}, ${N("cloth")} y fe, pero ${p(w[2].people)} solo viven en una calle decente. El ${Ge("appeal")} lo muestra calle a calle.`,
		goal: `${w[2].people.other} en una casa de una calle bonita`
	},
	carpenter: {
		action: `Construye ${j("carpenter")}: hace ${N("furniture")} con ${N("planks")}.`,
		why: `${_(p(w[3].people))} viven en ${w[3].home.other}, y ${m(w[3].home)} pide ${N("furniture")}: dos piezas para llegar a serlo, y de vez en cuando una nueva ${M("de", "market")} para seguir siéndolo. Son las casas que más pagan y más gente alojan.`,
		goal: `${j("carpenter")} ${R}`
	},
	healer: {
		action: `Construye ${j("healer")} en un camino entre las casas.`,
		why: `La enfermedad se extiende, y una casa con enfermos aloja a la mitad de la gente. El médico ${M("de", "healer")} visita las casas y las cura. El ${Ge("health")} muestra el riesgo.`,
		goal: `${j("healer")} ${R}`
	},
	watchhouse: {
		action: `Construye ${j("watchhouse")} en un camino entre las casas.`,
		why: `Calles pobres, casas medio vacías y poca aprobación atraen ladrones. Su alguacil recorre las calles y mantiene el orden. El ${Ge("order")} muestra el riesgo.`,
		goal: `${j("watchhouse")} ${R}`
	},
	trade: {
		action: `En el panel ${F("town")}, en mercancías y comercio, vende una mercancía que se acumule, o compra una que escasee.`,
		why: "El pueblo no comercia nada hasta que se lo digas, y las mercancías que sobran son monedas por ganar.",
		goal: "vender o comprar algo"
	},
	taxes: {
		action: `Sube un poco los impuestos en el panel ${F("town")}.`,
		why: "El pueblo está contento pero pierde monedas, y la aprobación aguanta impuestos más altos. Por encima del 125% queda un rencor que dura.",
		goal: "cambiar un tipo de impuesto"
	},
	smithy: {
		action: `Construye ${j("mine")} junto a las rocas oscuras con vetas de óxido, y ${j("smithy")}.`,
		why: `${Je("tools")}, y todos los talleres ${L("tools")} gastan. ${_(A("mine"))} extrae ${N("ore")}, y ${A("smithy")} ${L("ore")} convierte en ${N("tools")}.`,
		goal: `${j("mine")} y ${j("smithy")} ${R}`
	}
}, $e = {
	homesNoPlanks: () => `Las casas esperan ${P("planks")}, y en el almacén no queda nada.`,
	homesRising: () => `Los albañiles llevan ${P("planks")} del almacén a las casas nuevas, y ${p(w[1].people)} se mudan en cuanto una está en pie. ${Xe}`,
	siteNoPlanks: () => `En el almacén no ${I("planks", "queda", "quedan")} ${N("planks")}, así que la obra espera: vende algo en el panel ${F("town")}, o compra allí ${P("planks")}.`,
	siteRising: () => `De momento es una obra: los porteadores traen ${P("planks")} y ${P("stone")} del almacén, y luego los albañiles la levantan. ${Xe}`,
	homesLaid: () => "Hay diez casas trazadas: los albañiles las están levantando."
}, et = {
	residents: (e) => `${_(A(e.kind))} se abre con ${e.needs} habitantes (ahora ${e.now}): pon más ${F("homes")} y que no les falte comida.`,
	citizens: (e) => `${_(A(e.kind))} se abre con ${e.needs} ${w[2].people.other} (ahora ${e.now}).`,
	coins: (e) => `Ahorra: ${A(e.kind)} cuesta ${e.cost} monedas (ahora ${e.now}). Las casas pagan impuestos cada minuto.`
}, tt = (e, t) => `cuando ${P(e)} ${I(e, "baje", "bajen")} de ${t.below} (ahora ${t.now})`, nt = {
	chapters: Ze,
	steps: Qe,
	waiting: $e,
	locked: et,
	upcoming: {
		lumberjack: (e) => `Después: ${j("lumberjack")} y ${j("sawmill")}, ${tt("planks", e)}.`,
		sawmill: (e) => `Después: ${j("sawmill")}, ${tt("planks", e)}.`,
		quarry: (e) => `Después: ${j("quarry")}, ${tt("stone", e)}.`
	}
}, rt = (e) => Object.entries(e).filter(([, e]) => e > 0), B = (e) => [...e.coins > 0 ? [o(e.coins)] : [], ...rt(e.materials).map(([e, t]) => a(e, t))].join(" · "), it = (e) => {
	let t = rt(e.back).map(([e, t]) => a(e, t)).join(", ");
	return [...e.fee === 0 ? [] : [o(-e.fee, !0)], ...t ? [`recuperas ${t}`] : []].join(" · ");
}, at = c("moneda", "monedas"), ot = (e, t) => t ? y(e) : `${e}`, V = {
	coins: (e, t = !1) => `${ot(e, t)} ${fe(Math.abs(e), at)}`,
	rate: (e, t = !1) => `${ot(e, t)} ${fe(Math.abs(e), at)} por minuto`,
	good: (e, t) => C[e].counted ? `${t} ${fe(t, C[e])}` : `${t} de ${C[e].name}`,
	perMinute: "/min"
}, st = c("casa", "casas"), ct = s("edificio", "edificios"), lt = {
	founded: (e) => `Fundado en una tierra ${De[e.size]} y ${Oe[e.land].name}, por un mandato de ${e.term} minutos.`,
	nextTerm: (e) => `Mandato ${e.term}: el alcalde sigue en el cargo otros ${e.minutes} minutos.`,
	residents: (e) => `${e.mark} habitantes.`,
	treasuryEmpty: () => "El tesoro está vacío: los salarios quedan sin pagar.",
	uproar: () => "El pueblo está alborotado.",
	bankrupt: () => "Bancarrota: la corona le ha quitado el tesoro al alcalde.",
	revolt: () => "Revuelta: el pueblo ha echado al alcalde.",
	abandoned: () => "Abandono: la gente se ha ido del pueblo.",
	dismissed: (e) => `Destitución: la corona ha sustituido a un alcalde que dejó sin respuesta ${e.patience} de sus peticiones.`,
	termOver: (e) => `El mandato ${e.term} ha terminado; ${f(T(e.rank))} sigue en pie.`,
	goalsMet: (e) => `Todos los objetivos de ${m(T(e.rank))} están cumplidos: al pueblo solo le queda mantenerlos.`,
	rankReached: (e) => `El pueblo es ahora ${m(T(e.rank))}: la corona envía ${e.reward} monedas.`,
	crownAsks: (e) => `La corona pide ${We(e.good, e.amount)} en un plazo de ${v(e.minutes)} minutos, a cambio de ${e.reward} monedas.`,
	crownUnanswered: (e) => `La corona pidió ${We(e.good, e.amount)} y no hubo respuesta: una multa de ${e.fine} monedas.`,
	crownSent: (e) => `La corona ha recibido ${We(e.good, e.amount)}: ${e.reward} monedas de recompensa.`,
	winter: (e) => `Un invierno ${E[e.severity]}, año ${e.year}: los campos descansan y ${p(x("fishery").noun)} pescan al ${e.fishing}%${e.heating ? "; las casas encienden fuego para calentarse" : ""}.`,
	spring: (e) => `Primavera del año ${e.year}.`,
	winterComing: (e) => `El invierno llega dentro de un minuto, y el almanaque dice que será ${E[e.severity]}: ${e.larder} de comida en el almacén; el pueblo come ${e.eats} por minuto.`,
	fire: (e) => `¡Incendio ${Ie(e.place)}!`,
	fireOver: (e) => {
		let t = [...e.homes > 0 ? [ye(e.homes, st)] : [], ...e.buildings > 0 ? [ye(e.buildings, ct)] : []];
		return `Incendio ${Ie(e.place)}: ${t.length > 0 ? `el fuego ha destruido ${be(t)}` : "apagado"}.`;
	},
	sickness: (e) => `Enfermedad ${Ie(e.place)}: un médico puede curarla.`,
	theftCoins: (e) => `${_(Ie(e.place))}, unos ladrones se han llevado ${e.coins} monedas.`,
	theftGoods: (e) => `${_(Ie(e.place))}, unos ladrones se han llevado ${N(e.good)}.`,
	derelict: (e) => `Una casa ${Le(e.place)} se quedó vacía tras los robos, y ha quedado abandonada.`,
	collapsed: (e) => e.kind === null ? `Una casa ${Le(e.place)} se ha derrumbado: nadie la reparó.` : `${_(A(e.kind))} ${Le(e.place)} se ha derrumbado: nadie ${g(x(e.kind).noun, "lo", "la")} reparó.`,
	rotted: (e) => `${e.rotted === 1 ? "Se ha echado a perder un pescado o un pan" : `Se han echado a perder ${ve(e.rotted)} entre pescados y panes`} en el almacén en este minuto: ${e.made === null ? `${j("granary")} conserva ${N("fish")} y ${N("bread")} cinco veces más tiempo, y ${P("smoked")} no se estropea` : `el pueblo produce unos ${e.made} de comida por minuto y come ${e.eaten}: menos ${ze("fishery")}, ${j("smokehouse")} o vender ${N("fish")} evitaría el desperdicio`}.`,
	lastRock: (e) => e.ore ? `Se ha agotado ${P("ore")} a cielo abierto: los frentes ya trabajados aún dan un poco, despacio. Los mercaderes venden ${N("ore")} y ${N("tools")}.` : `Se ha agotado ${P("stone")} a cielo abierto: los frentes ya trabajados aún dan un poco, despacio. Los mercaderes venden ${N("stone")}.`,
	worksBegin: (e) => `Empiezan las obras ${M("en", e.kind, e.level - 1)}: será ${m(x(e.kind, e.level).noun)}.`,
	upgraded: (e) => `${_(A(e.kind, e.level - 1))} es ahora ${m(x(e.kind, e.level).noun)}.`,
	legacy: (e) => e.text
}, ut = {
	bankrupt: "bancarrota",
	revolt: "revuelta",
	abandoned: "abandono",
	dismissed: "destitución",
	over: "el mandato ha terminado"
}, dt = {
	residents: (e) => `se necesitan ${e.needs} habitantes (el pueblo tiene ${e.has})`,
	citizens: (e) => `se necesitan ${e.needs} ciudadanos (el pueblo tiene ${e.has})`
}, ft = (e) => `el pueblo tiene que ser ${m(T(e))}`, pt = {
	locked: (e) => `${k.kind.title(e.kind)}: ${ie(dt, e.lock)}`,
	pieceLocked: (e) => `${_(O[e.prop].noun.one)}: hace falta un pueblo más grande`,
	noRoom: () => "Aquí no hay espacio",
	short: (e) => e.of === "coins" ? "No hay suficientes monedas" : `No hay ${C[e.of].counted ? "suficientes" : "suficiente"} ${C[e.of].name}`,
	parkFirst: () => "Primero pon terreno de parque",
	rockUnworked: () => "Primero agota la roca: solo se puede despejar un frente ya trabajado",
	hallStays: () => `${_(f(x("townhall").noun))} no se derriba`,
	salvageFee: (e) => `Derribar cuesta ${o(e.fee)}`,
	pulledDown: (e) => `${e.cancelled ? "Obra cancelada" : "Derribo"} · ${it(e.salvage)}${e.lost > 0 ? ` (${e.lost} no ${e.lost === 1 ? "cupo" : "cupieron"} en el almacén)` : ""}`,
	crownSent: (e) => `Envío hecho · ${o(e.reward, !0)}`,
	upgradeBlocked: (e) => `${k.kind.title(e.kind, e.level)}: ${ft(e.rank)}`,
	worksBegun: (e) => `${k.kind.title(e.kind, e.level)} · ${o(-e.coins, !0)} · los porteadores traen ${B({
		coins: 0,
		materials: e.materials
	})}`
}, mt = (e) => `${e > 0 ? "+" : ""}${e}`, H = (e, t = 0) => x(e, t).noun, ht = (e) => C[e].counted ? p(C[e]) : f(C[e]), U = (e) => C[e].counted ? g(C[e], "los", "las") : g(C[e], "lo", "la"), W = (e, t, n) => C[e].counted ? n : t, gt = (e, t) => `${t ? "Aún no hay" : "No hay"} ${C[e].counted ? "suficientes" : "suficiente"} ${C[e].name}`, G = w[1].people, K = w[2].people, q = w[3].people, J = w[1].home, _t = w[2].home, vt = w[3].home, yt = s("invierno", "inviernos"), bt = c("casilla", "casillas"), xt = (e) => e === 1 ? "1 petición sin respuesta" : `${e} peticiones seguidas sin respuesta`, St = (e) => e === 1 ? "falta" : "faltan", Ct = "Colocar", Y = (e, t) => ({
	lead: e,
	text: t
}), wt = (e, t, n, r) => ({
	title: e,
	text: t,
	saveThen: n,
	without: r
}), Tt = (e, t) => `tierra ${De[e]} y ${Oe[t].name}`, Et = {
	chips: {
		goTo: (e) => `Ir ${h("a", H(e))}`,
		place: (e) => `Construye ${m(H(e))}`,
		build: (e) => `Construye ${m(H(e))}: ${x(e).blurb}`
	},
	ago: {
		now: "ahora mismo",
		minutes: (e) => `hace ${e} min`,
		hours: (e) => `hace ${e} h`,
		yesterday: "ayer",
		days: (e) => `hace ${e} días`
	},
	common: {
		close: "Cerrar",
		closeEsc: "Cerrar (Esc)",
		cancel: "Cancelar",
		whatThisMeans: "Qué significa",
		showWhere: "Muéstrame dónde",
		dismiss: "Descartar",
		coins: "monedas"
	},
	map: {
		place: (e) => {
			let t = H(e);
			return r(`Toca un sitio para ${f(t)}, y tócalo otra vez para ${g(t, "construirlo", "construirla")}`, `Haz clic para colocar ${m(t)} · Esc para terminar`);
		},
		layGround: (e) => {
			let t = D[e].noun;
			return r(`Arrastra un rectángulo para poner ${f(t)}, y luego toca ${Ct}`, `Arrastra un rectángulo para poner ${f(t)} · Esc para terminar`);
		},
		furnish: (e) => {
			let t = O[e].noun;
			return r(`Toca una casilla de parque para ${f(t)}, y tócala otra vez para ${g(t, "ponerlo", "ponerla")}`, `Haz clic en una casilla de parque para poner ${m(t)} · Esc para terminar`);
		},
		tapAgain: {
			remove: "toca otra vez para derribar",
			build: "toca otra vez para construir aquí"
		},
		overlays: "Vistas del mapa",
		stroke: {
			build: Ct,
			cancel: "Cancelar"
		}
	},
	toolbar: {
		town: {
			label: "pueblo",
			title: "Los objetivos, las cifras, los impuestos y el comercio del pueblo (T)"
		},
		more: "Compartir, la guía, guardar, cargar, pueblo nuevo",
		pause: "Pausa el pueblo, o ponlo en marcha otra vez (espacio)",
		runAt: (e, t) => `Pon el pueblo a ${e} (${t})`,
		cycle: "Cambia la velocidad: 1×, 2×, 4×",
		run: "Pon en marcha el pueblo",
		pauseNow: "Pausa el pueblo",
		runAtLast: (e) => `Pon el pueblo a ${e}×`
	},
	mapViews: {
		title: "vistas del mapa",
		help: "Colorea el mapa según una de estas, para ver dónde le va bien o mal al pueblo. Pulsa otra vez la tecla (o haz clic) para ocultarla.",
		show: (e, t) => `Muestra la vista «${e}» sobre el mapa (${t}); otra vez para ocultarla`
	},
	system: {
		share: {
			label: "compartir",
			tip: "Comparte una imagen del pueblo, o un enlace que cualquiera puede abrir para verlo y seguir jugando"
		},
		guide: {
			label: "guía",
			tip: "Activa o desactiva la guía: le dice a quien empieza qué hacer a continuación, y por qué",
			turnOn: "Vuelve a activar la guía: un próximo paso que dar, y por qué, arriba del todo en las noticias",
			turnOff: "Desactiva la guía"
		},
		language: {
			label: "idioma",
			tip: "Elige el idioma en el que se lee el pueblo"
		},
		save: {
			label: "guardar",
			tip: "Guarda el pueblo en este navegador (también se guarda solo cada dos minutos)"
		},
		load: {
			label: "cargar",
			tip: "Carga la última partida guardada: la tuya o la automática, la que sea más reciente"
		},
		newTown: {
			label: "pueblo nuevo",
			tip: "Funda un pueblo nuevo en una tierra nueva"
		},
		recentre: {
			label: "centrar",
			tip: "Vuelve al ángulo y al centro del principio"
		},
		leave: {
			load: wt("¿cargar la última partida guardada?", "El pueblo tal como está ahora se sustituye por la última partida guardada (la tuya o la automática).", "Guardar y luego cargar", "Cargar sin guardar"),
			newTown: wt("¿fundar un pueblo nuevo?", "Este pueblo se pierde para siempre si no se guarda antes.", "Guardar y luego elegir tierra nueva", "Elegir tierra nueva sin guardar"),
			stay: "Seguir jugando"
		}
	},
	camera: {
		label: "Cámara del mapa",
		pan: {
			label: "Mover",
			title: "Arrastra para moverte; las herramientas de camino, empedrar, casas y terreno de parque construyen al arrastrar"
		},
		rotate: {
			label: "Girar",
			title: "Arrastra para girar en lugar de colocar. Arrastrar con el botón derecho también gira, y Q y E giran un octavo."
		},
		zoomOut: "Alejar",
		zoom: "Zoom de la cámara",
		zoomIn: "Acercar",
		reset: {
			label: "Restablecer la cámara",
			title: "Ángulo y centro del principio (Inicio)"
		}
	},
	language: {
		current: (e) => `${e} (en uso)`,
		notKept: "Este navegador no ha guardado la elección, así que el idioma se queda como está"
	},
	credit: {
		typeonce: "Typeonce Games: más juegos del autor de Inkline Town",
		ritmo: "ritmo en GitHub: el runtime ECS con el que está hecho Inkline Town",
		madeWith: "Hecho con",
		madeBy: "Hecho por Typeonce",
		newTab: (e) => `${e} (se abre en una pestaña nueva)`
	},
	hud: {
		goods: {
			wood: `${p(H("lumberjack"))} ${U("wood")} talan; ${m(H("sawmill"))} ${U("wood")} convierte en ${C.planks.name}`,
			planks: `el material de casas y edificios: ${m(H("sawmill"))} ${U("planks")} saca ${h("de", C.wood)}`,
			stone: `para construir y empedrar: ${p(H("quarry"))} ${U("stone")} cortan de las rocas, que se agotan`,
			ore: `solo para ${C.tools.name}: cuando el pueblo tiene 10 ${K.other}, ${m(H("mine"))} ${U("ore")} extrae de los yacimientos rojizos, y ${m(H("smithy"))} ${U("ore")} convierte en ${C.tools.name}`,
			tools: `para construir, y los talleres gastan ${g(C.tools, "uno", "una")} cada 50 o 60 trabajos: ${m(H("smithy"))} ${U("tools")} forja, o se pueden comprar`,
			fish: `comida para ${G.other}: ${p(H("fishery"))} ${U("fish")} pescan junto al agua; ${W("fish", "se echa", "se echan")} a perder en unos tres minutos`,
			smoked: `${C.fish.name} que aguanta todo el invierno: ${m(H("smokehouse"))} ${U("fish")} ahúma`,
			wheat: `${p(H("farm"))} ${U("wheat")} cultivan; ${m(H("mill"))} ${U("wheat")} convierte en ${C.flour.name} (no en invierno)`,
			flour: `sale ${h("de", H("mill"))}; ${m(H("bakery"))} ${U("flour")} hornea para hacer ${C.bread.name}`,
			bread: `comida que necesitan ${p(K)}, y ${m(J)} con ${C.bread.name} paga la mitad más: ${W("bread", "se echa", "se echan")} a perder en unos cinco minutos`,
			wool: `${p(H("sheep"))} ${U("wool")} esquilan; ${m(H("weaver"))} ${U("wool")} convierte en ${C.cloth.name}`,
			cloth: `${ge("a", K)} ${W("cloth", "les hace", "les hacen")} falta: solo ${W("cloth", "llega", "llegan")} a calles con atractivo 5 o más`,
			furniture: `${ge("a", q)} ${W("furniture", "les hace", "les hacen")} falta en sus ${vt.other}: ${m(H("carpenter"))} ${U("furniture")} hace con ${C.planks.name}; solo ${W("furniture", "llega", "llegan")} a calles lo bastante bonitas para ${p(vt)}`
		},
		good: (e, t) => `${e}: ${t}`,
		goodFlow: (e) => `Último minuto: producción ${e.made}, consumo ${e.used}${e.traded === 0 ? "" : `, ${e.traded > 0 ? "compras" : "ventas"} ${Math.abs(e.traded)}`}. ${e.stock} en el almacén, ${e.elsewhere} por el pueblo (en talleres y mercados, y de camino).`,
		stock: "Las mercancías del almacén del pueblo, y hacia dónde va cada una · haz clic para ver qué produce y usa el pueblo",
		goodsChip: "Las mercancías del almacén",
		folk: "Abre las cifras, los objetivos y las palancas del pueblo (T)",
		treasury: {
			plain: "Monedas en el tesoro, y lo que gana (o pierde) por minuto al ritmo actual · haz clic para ver el último minuto del pueblo",
			counted: (e) => `Monedas en el tesoro · haz clic para ver el último minuto del pueblo\nÚltimo minuto: ${y(e.change)} (ingresos ${e.made}, gastos ${e.used}${e.traded === 0 ? "" : `, comercio ${y(e.traded)}`})\nAl ritmo actual: ${y(e.net)}/min (impuestos, comercio, mantenimiento, administración)`
		},
		clock: {
			paused: "en pausa",
			year: (e, t) => `año ${e} · ${t}`,
			winter: (e, t) => `${yt.one} ${E[e]} · queda ${t}`,
			winterIn: (e, t) => `${yt.one} en ${e} (${E[t]})`,
			noMoreWinters: "sin más inviernos",
			title: (e) => `${e.winter ? "Invierno: los campos descansan, la pesca va lenta y las casas comen más rápido" : "Tiempo que queda de mandato"}\nEl almanaque: ${e.coming === null ? "el próximo invierno queda fuera del mandato" : `el próximo invierno será ${E[e.coming]}`}; el siguiente, ${e.after === null ? "fuera del mandato" : E[e.after]}.\n${_(E.mild)}: pesca al ${e.fishing.mild}%. ${_(E.normal)}: ${e.fishing.normal}%. ${_(E.hard)}: la mitad más largo, pesca al ${e.fishing.hard}%, y las casas que se calientan corren riesgo de incendio.`
		},
		approval: "aprobación",
		settlers: G.other,
		citizens: K.other,
		burghers: (e) => l(e, q),
		jobs: {
			short: (e) => `${St(e)} ${e} · clic`,
			filled: "pleno empleo",
			filledTitle: "Trabajadores ocupados sobre trabajadores necesarios: cada lugar de trabajo tiene su plantilla. Los habitantes caminan como mucho 15 casillas de camino hasta el trabajo.",
			shortTitle: (e, t) => `Trabajadores ocupados sobre trabajadores necesarios. ${e > 1 ? `A ${e} lugares de trabajo les faltan` : "A un lugar de trabajo le faltan"} trabajadores: ${t.map((e) => `${e.title} ${e.assigned}/${e.needed}${e.nobodyNear ? " (no hay casas a no más de 15 casillas de camino)" : ""}`).join(", ")}. Haz clic para visitarlos uno a uno.`
		},
		flow: {
			counting: "Contando las mercancías del pueblo: las primeras cifras llegan en medio minuto…",
			made: {
				label: "hecho",
				title: "Producido por talleres y recolectores en el último minuto"
			},
			used: {
				label: "usado",
				title: "Comido, transformado, usado para construir, echado a perder o enviado fuera en el último minuto"
			},
			traded: {
				label: "comercio",
				title: "Comprado (+) o vendido (−) en el último minuto"
			},
			storage: {
				label: "almacén",
				title: `${_(h("en", H("townhall")))}, ${ge("en", H("warehouse"))} y ${ge("en", H("granary"))}`
			},
			about: {
				label: "en ruta",
				title: `En talleres y ${H("market").other}, en las cestas de los repartidores y en las cajas de los porteadores`
			}
		},
		crown: {
			asks: (e, t) => `la corona pide ${t}: ${e}`,
			inStore: (e) => `${e} en el almacén`,
			terms: (e, t, n) => `${e} · vence en ${t} · ${n}`,
			reward: (e) => V.coins(e, !0),
			send: "enviar",
			sendTitle: (e, t, n) => `Envía ${Te(e, t)} a la corona a cambio de ${V.coins(n)}`,
			notEnough: (e) => `${gt(e, !0)} en el almacén`
		},
		warnings: {
			bankruptIn: (e) => Y("En deuda:", `bancarrota en ${e} si el tesoro no se recupera`),
			debt: Y("En deuda:", "los salarios quedan sin pagar"),
			revoltIn: (e) => Y("Alboroto:", `el pueblo echa al alcalde en ${e}`),
			restless: Y("Inquietud:", "la aprobación baja hacia la revuelta"),
			emptying: Y("Se vacía:", "la gente se está yendo del pueblo"),
			patience: (e) => Y("La paciencia de la corona:", `${xt(e)}; una más y el alcalde queda destituido`),
			rises: (e, t) => Y("Todos los objetivos cumplidos:", `el pueblo será ${m(T(e))} en ${t}`)
		}
	},
	ticker: {
		bulb: "La guía, y lo que hay que mirar ahora",
		tucked: "La guía está en la bombilla de arriba a la derecha",
		guideOff: "Guía desactivada · vuelve a activarla abajo a la derecha",
		ago: {
			now: "ahora mismo",
			seconds: (e) => `hace ${e} s`,
			minutes: (e) => `hace ${e} min`
		},
		guide: (e) => `guía · ${e}`,
		step: (e, t) => `paso ${e} de ${t}`,
		firstSteps: "Los primeros pasos de un pueblo nuevo",
		hide: "ocultar guía",
		hideTitle: "Desactiva la guía (el botón de la guía, abajo a la derecha, la vuelve a activar)",
		doneWhen: (e) => `meta: ${e}`,
		skip: "Saltar este paso",
		tuck: "Ocultar: la guía se queda en la bombilla de arriba a la derecha",
		now: "ahora",
		lately: "reciente"
	},
	town: {
		title: "pueblo",
		sub: (e) => `${Tt(e.size, e.land)} · ${m(T(e.rank))} · mandato ${e.term}, ${e.minutes} minutos`,
		seed: (e) => `semilla ${e}`,
		goals: {
			title: "objetivos",
			help: `El pueblo sube de ${T(0).one} a ${T(1).one}, ${T(2).one} y ${T(3).one}. Cumple a la vez todos los objetivos del rango siguiente y mantenlos dos minutos: la corona envía una recompensa, y el juego sigue. Un rango nunca se pierde.`,
			top: (e) => `${_(m(T(e)))}, el rango más alto: ${g(T(e), "mantenlo", "mantenla")} en pie, mandato tras mandato.`,
			holding: (e, t) => `Todos cumplidos: mantenlos ${t} más y ${f(T(e))} será ${m(T(e + 1))}.`,
			toward: (e) => `${_(m(T(e)))} por ahora: con esto llegará a ser ${m(T(e + 1))}.`
		},
		approval: {
			title: "aprobación",
			help: "Las casas alojan a más habitantes cuando la aprobación es alta y a menos cuando es baja. A −50 durante dos minutos, el pueblo echa al alcalde.",
			heading: "ahora → hacia"
		},
		treasury: {
			title: "tesoro",
			help: `Monedas por minuto. Los impuestos solo vienen de casas con comida, en proporción a las necesidades que tienen cubiertas. La administración se calcula por casa y crece más rápido que el pueblo: en un pueblo grande, ${g(J, "otro", "otra")} ${J.one} cuesta más o menos lo que paga, mientras que ${m(_t)} o ${m(vt)} aloja a dos o tres veces más gente por el mismo coste. Tres minutos en deuda y el pueblo está en bancarrota.`,
			taxes: "impuestos",
			supplied: "si todas las casas estuvieran abastecidas",
			trade: "comercio",
			upkeep: "mantenimiento",
			admin: "administración",
			net: "por minuto",
			netCoins: (e) => V.coins(e, !0),
			leftOnTable: (e) => `${V.rate(e)} desaprovechadas: una casa con hambre no paga nada, ${m(J)} con ${C.bread.name} paga la mitad más, una calle bonita una cuarta parte más`
		},
		taxes: {
			title: "tipos de impuesto",
			help: `Los impuestos bajos suben la aprobación, los altos la bajan, según cuántos habitantes hay de cada clase. Por encima del 100% algunos habitantes además se van, ${p(G)} antes que ${p(K)}, así que un tipo más alto no siempre recauda más: bajo cada tipo está lo que pagarían las casas en cada escalón una vez asentadas. Por encima del ${ee.grudge.above}% el pueblo guarda además un rencor que dura más que el tipo: bajar los impuestos al final no borra un mandato entero de apretar.`,
			slider: "Arrastra para fijar el tipo; doble clic para el 100% habitual",
			effect: (e, t) => `${e === 0 ? "el tipo habitual" : `${y(e)} de aprobación`}${t ? " · mientras siga tan alto crece un rencor, que se desvanece despacio" : ""}`,
			outlook: (e, t) => `impuestos por minuto, una vez asentados: ${e.map((e) => `${e.rate}% ${e.taxes}`).join(" · ")} · el máximo al ${t}%`,
			outlookTitle: "Impuestos por minuto de todas las casas si el tipo se quedara ahí y las casas se asentaran: por encima del 100% los habitantes se van, y la aprobación sigue al tipo"
		},
		people: {
			title: "habitantes",
			settlers: G.other,
			citizens: K.other,
			burghers: `de ellos, ${q.other}`,
			homes: "casas",
			jobs: "empleos cubiertos",
			jobsOf: (e, t) => `${e} de ${t}`,
			staffed: "cada lugar de trabajo tiene su plantilla",
			short: (e, t, n) => `${e} con falta de trabajadores: ${t.map((e) => `${e.title} ${e.assigned}/${e.needed}${e.nobodyNear ? " (nadie a su alcance)" : ""}`).join(", ")}${n ? ", …" : ""} · haz clic en el contador de empleos para visitarlos`
		},
		needs: {
			title: "casas abastecidas",
			help: `Una casa con hambre no paga impuestos. ${_(ge("a", G))} les hace falta comida (${C.fish.name}, ${C.smoked.name} o ${C.bread.name}) de ${m(H("market"))}, y ${m(J)} que además tiene ${C.bread.name} paga la mitad más; una visita da a una casa un pescado o un pan por cada cuatro habitantes, así que ${m(_t)} come el doble que ${m(J)} y ${m(vt)} el triple; ${K.other} y ${q.other} necesitan ${C.bread.name}, ${C.cloth.name} y fe, y ${p(q)} además ${C.furniture.name} de ${m(H("carpenter"))}. ${_(ht("cloth"))} solo ${W("cloth", "llega", "llegan")} a calles con atractivo 5 o más, ${ht("furniture")} a calles de 12 o más. ${_(ht("fish"))} se echa a perder en unos tres minutos y ${ht("bread")} en cinco; ${m(H("granary"))} los conserva cinco veces más tiempo.`,
			larder: "comida en el almacén",
			eaten: "comido · podrido en el último minuto",
			trouble: "casas con enfermos · en llamas"
		},
		crown: {
			title: "la corona",
			help: "Enviar lo que pide la corona da monedas. Una petición sin respuesta es una multa, y el pueblo recuerda el desaire durante un tiempo; demasiadas seguidas sin respuesta y la corona destituye al alcalde.",
			tally: "atendidas · sin respuesta",
			wants: (e, t, n) => `Quiere ${e} · quedan ${t} · ${n}`,
			what: (e, t) => Te(e, t),
			reward: (e) => V.coins(e, !0),
			next: (e, t) => `Próxima petición en ${e} · ${t} seguidas sin respuesta acaban con el mandato`
		},
		trade: {
			title: "mercancías y comercio",
			help: "Los mercaderes pasan cada pocos segundos. Arrastra el control de una mercancía a la izquierda para vender lo que pase de lo que guarda el pueblo, a la derecha para comprar hasta esa cantidad (a la mitad más de precio): cuanto más lejos, más en cada visita; en el centro ni se vende ni se compra. Los precios bajan cuando el pueblo vende y suben, tres veces más rápido, cuando compra; un precio caro tarda en calmarse, así que comprar cubre una falta, pero un pueblo que come comida comprada paga más cada minuto.",
			keep: "guardar en el almacén",
			keepTitle: "Cuánto guarda el pueblo de cada mercancía: solo vende por encima de esto, y solo compra hasta esto",
			keepNote: "de cada mercancía: se vende solo por encima, se compra solo hasta aquí",
			deal: (e) => `Arrastra a la izquierda para vender ${ht(e)}, a la derecha para comprar${U(e)}; cuanto más lejos, más cada vez que pasan los mercaderes. Doble clic para dejar de comerciar con ${g(C[e], C[e].counted ? "ellos" : "él", C[e].counted ? "ellas" : "ella")}.`,
			none: "sin comercio",
			sell: (e) => `vende ≤${e}/min`,
			buy: (e) => `compra ≤${e}/min`,
			price: (e, t) => `${v(e)}m${t === null ? "" : ` (${t}%)`}`,
			asks: "lo que piden los mercaderes por una unidad",
			pays: "lo que pagan los mercaderes por una unidad"
		},
		chronicle: "crónica"
	},
	build: {
		title: "construir",
		sub: r("Elige uno y toca el mapa donde va", "Elige uno y haz clic en el mapa · Esc para terminar"),
		categories: {
			storage: "almacenes",
			gathering: "recolección",
			crafts: "oficios",
			food: "comida",
			services: "servicios"
		},
		cost: "coste",
		does: "hace",
		needsResidents: (e) => `se necesitan ${e} habitantes`,
		needsCitizens: (e) => `se necesitan ${e} ${K.other}`,
		recipe: (e) => `${e.input ? `convierte ${Te(e.input, e.inputs)} en ${Te(e.output, e.batch)}` : `produce ${Te(e.output, e.batch)}`} cada ${v(e.seconds)} s`,
		serves: (e) => `sus recorridos atienden a las casas a no más de ${e} casillas de camino de su puerta`,
		holds: (e, t) => `guarda hasta ${e} de cada mercancía${t === null ? "" : `, y conserva la comida ${t} veces más tiempo`}`,
		crew: (e, t) => `${l(e, w[t].people)} para trabajar allí, de casas a no más de 15 casillas de camino`,
		appeal: (e, t) => `atractivo ${mt(e)} al lado, hasta ${l(t, bt)}${e < 0 ? ": mantén lejos las casas" : ": a las casas les gusta"}`,
		upkeep: "mantenimiento: monedas por minuto mientras sigue en pie (un cuarto en pausa)",
		option: (e, t) => `${k.kind.title(e)}: ${x(e).blurb}${t.workers > 0 ? ` · ${l(t.workers, t.citizens ? K : G)} trabajando, de casas a no más de 15 casillas de camino` : ""}${t.range === null ? "" : ` · sus recorridos llegan a ${t.range} casillas de camino`}${t.appeal ? ` · atractivo ${mt(t.appeal.value)} hasta ${l(t.appeal.reach, bt)}` : ""} · ${V.rate(t.upkeep)}`,
		parks: {
			title: "parques",
			help: `Pon terreno y luego coloca adornos encima. El terreno que se toca es un solo parque: cuanto más tiene, más bonitas son las calles de alrededor (${p(K)} necesitan ${n.tiers[2].appeal}; ${p(vt)}, ${n.tiers[3].appeal}). Cuenta un adorno por cada ${e.cellsPerProp} casillas; donde se juntan parques, el más bonito cuenta entero.`,
			ground: "terreno · arrastra un rectángulo",
			furnishings: "adornos · haz clic en una casilla de parque",
			beauty: "belleza que añade a su parque",
			upkeep: "mantenimiento, monedas por minuto",
			piece: (e, t, n) => `${e}: ${t} · belleza +${v(n.beauty)}${n.ground ? " por casilla" : ""} · ${v(n.upkeep)} monedas por minuto`
		}
	},
	selection: {
		park: "parque",
		ruin: "ruina",
		home: {
			1: `aquí viven ${p(G)}, que hacen el trabajo duro`,
			2: `aquí viven ${p(K)}, que hacen el trabajo de oficio y pagan el doble`,
			3: `aquí viven ${p(q)}, que pagan los mejores impuestos`
		},
		aboutRuin: "derríbala para despejar el solar",
		aboutPark: "cada casilla de terreno que toca esta: pon más, o coloca adornos, para que las calles de alrededor sean más bonitas",
		status: "estado",
		statuses: {
			building: "en obras",
			idle: "en reposo",
			working: "trabajando",
			starved: "sin suministros",
			blocked: "sin salida",
			unstaffed: "sin trabajadores",
			unconnected: "sin camino",
			paused: "en pausa"
		},
		causes: {
			burnt: "quemada",
			collapsed: "derrumbada",
			derelict: "abandonada"
		},
		parkWorth: (e, t) => `${mt(e)} hasta ${l(t, bt)}`,
		whatMakesIt: "de qué está hecho",
		whatIsLeft: "qué queda",
		pause: "Pausar el trabajo",
		resume: "Reanudar el trabajo",
		pauseTitle: "Un edificio en pausa no tiene trabajadores y paga un cuarto de su mantenimiento",
		closeHome: "Cerrar la casa",
		reopenHome: "Reabrir la casa",
		closeTitle: `Una casa cerrada se queda vacía: sin impuestos, y sin coste para la administración ${h("de", H("townhall"))}. Reábrela y ${p(G)} vuelven.`,
		remove: "Quitar"
	},
	upgrade: {
		title: (e, t) => `mejora a ${H(e, t).one}`,
		begin: (e, t) => `Empezar ${f(H(e, t))}`,
		needed: (e) => `hace falta ya: ${e}`,
		notNeeded: "aún no hace falta: la flecha dorada indica cuándo",
		pay: "pagas",
		get: "obtienes",
		now: "ahora, para empezar",
		price: (e) => o(e),
		short: (e) => `${St(e)} ${o(e)}`,
		later: "después, traído",
		lacks: (e) => `al almacén le ${St(e.reduce((e, t) => e + t.count, 0))} ${e.map((e) => a(e.good, e.count)).join(", ")}: las obras esperan`,
		fromStore: "del almacén: las obras avanzan a medida que llegan",
		upkeepAfter: "mantenimiento después",
		goesOn: "sigue trabajando mientras duran las obras, y los andamios se alzan dentro de su solar"
	},
	charter: {
		by: "de",
		sub: "Elige la tierra, y haz crecer el pueblo hasta su objetivo antes de que acabe el mandato.",
		land: {
			title: "tierra",
			note: (e, t) => `${m(T(2))} con ${e}${t}`,
			residents: (e) => `${e} habitantes`,
			income: (e) => `+${e}/min`,
			tip: (e, t) => `El rango de ${T(2).one} pide ${e} habitantes y unos ingresos de ${V.rate(t)}; ${m(T(1))} menos, ${m(T(3))} más`
		},
		term: {
			title: "mandato",
			label: (e) => `${e} min`,
			years: (e, t) => `${e} años de ${v(t)} min`,
			winters: (e) => l(e, yt),
			tip: (e, t) => `${e} minutos a 1×: ${t} años, con un invierno al final de cada uno después del primero`
		},
		richness: {
			title: "riqueza",
			coins: (e) => `${V.coins(e)} para empezar`
		},
		reroll: "↻ otra tierra",
		rerollTitle: (e) => `Saca otra tierra (esta es la semilla ${e})`,
		cells: (e) => l(e, bt),
		trees: (e) => `${e} árboles`,
		stone: (e) => l(e, c("roca", "rocas")),
		ore: (e) => l(e, c("veta", "vetas")),
		start: "Nueva partida",
		resume: "Continuar partida",
		resumeTitle: (e, t) => `Sigue con el pueblo guardado en este navegador: ${e}${t === null ? "" : `, guardado ${t}`}`
	},
	reckoning: {
		lost: "el mandato se ha perdido · mira cómo",
		over: (e) => `el mandato ${e} ha terminado · mira cómo`,
		title: (e, t) => `el mandato ${e} ha terminado: ${t}`,
		verdict: {
			unrooted: "el pueblo nunca echó raíces",
			flourishing: "en auge",
			holding: "resistiendo",
			declining: "en declive"
		},
		facts: {
			rank: "rango",
			minutes: "minutos en el cargo",
			residents: "habitantes",
			citizens: `${K.other} · ${q.other}`,
			coins: "monedas",
			approval: "aprobación",
			crown: "corona: atendidas · no",
			score: "puntuación"
		},
		legend: "— habitantes (discontinua: el próximo rango) · monedas · - - aprobación · sombreado: inviernos",
		next: "Siguiente mandato",
		nextTitle: (e) => `Sigue en el cargo otros ${e} minutos: el mismo pueblo, inviernos nuevos, y las peticiones de la corona vuelven a empezar pequeñas`,
		retire: "Retirarse: fundar un pueblo nuevo",
		found: "Fundar un pueblo nuevo",
		look: "Mirar el pueblo",
		share: "Compartir el pueblo",
		shareTitle: "Una imagen del pueblo y su veredicto, o un enlace que cualquiera puede abrir"
	},
	card: {
		lost: (e) => _(e),
		over: (e, t, n) => `${_(m(T(e)))}: el mandato ${t} ha terminado, ${n}`,
		playing: (e, t, n) => `${_(m(T(e)))} · año ${t} · mandato ${n}`,
		land: (e, t, n) => `${_(Tt(e, t))} · mandato de ${n} minutos`,
		residents: "habitantes",
		citizens: K.other,
		coins: "monedas",
		approval: "aprobación"
	},
	share: {
		title: "compartir el pueblo",
		sub: "Publica la imagen donde quieras, o crea un enlace: quien lo abra verá este pueblo en marcha, desde donde lo miras ahora, y podrá seguir jugando desde aquí.",
		sharePicture: "Compartir la imagen",
		savePicture: "Guardar la imagen",
		makeLink: "Crear un enlace",
		making: "Creando un enlace…",
		again: "Reintentar el enlace",
		shareLink: "Compartir el enlace",
		copyLink: "Copiar el enlace",
		open: "Abrir",
		noPicture: "No se ha podido crear la imagen",
		offered: {
			shared: () => "Compartido",
			notShared: () => "No compartido",
			saved: (e) => `Imagen guardada como ${e.name}`,
			copied: () => "Enlace copiado",
			link: (e) => e.url
		},
		failed: {
			unreachable: (e) => e.sending ? "No se ha podido conectar con el servidor para compartir el pueblo" : "No se ha podido conectar con el servidor para ese pueblo",
			notFound: () => "No hay ningún pueblo compartido con ese enlace (los pueblos compartidos se guardan seis meses)",
			refused: (e) => `${e.sending ? "No se ha podido compartir el pueblo" : "No se ha podido abrir ese pueblo"}: ${e.error ?? `el servidor ha respondido ${e.status}`}`,
			unpacked: () => "No se ha podido empaquetar el pueblo"
		},
		notShared: "No se ha podido compartir el pueblo",
		notOpened: "No se ha podido abrir ese pueblo"
	},
	visit: {
		shared: "un pueblo compartido",
		play: "Jugar desde aquí",
		playTitle: "Haz tuyo este pueblo: construye, gobierna, y se guarda solo en este navegador",
		yours: "El pueblo es tuyo: se guarda solo mientras juegas",
		own: "Funda el tuyo"
	},
	save: {
		notReady: "Aún no está listo",
		saved: "Guardado",
		title: (e) => `${Tt(e.size, e.land)} · año ${e.year} · ${e.minutes} min de juego`,
		untitled: "un pueblo",
		earlier: "una partida anterior",
		loaded: (e) => `Cargado: ${e}`,
		loadedAuto: (e) => `Cargado el guardado automático: ${e}`,
		trouble: {
			nothingSaved: (e) => e.auto ? "Aún no hay guardado automático" : "Aún no hay nada guardado",
			unreadable: () => "No se ha podido leer la partida guardada",
			wrongVersion: (e) => e.older ? "Esa partida es de una versión más antigua del juego" : "Esa partida es de una versión más nueva del juego",
			rejected: (e) => `La partida no encaja con este juego: ${e.reason}`,
			storageFailed: (e) => `No se ha podido guardar: ${e.reason}`,
			unsaveable: (e) => `No se ha podido guardar el pueblo: ${e.reason}`
		}
	},
	signup: {
		label: "Juegos nuevos de Typeonce Games",
		moment: {
			lead: "Primavera del año 3.",
			text: "El pueblo ha superado su primer invierno."
		},
		headline: "Juega antes que nadie al próximo juego de Typeonce",
		body: "Inkline Town es obra de Typeonce Games. Deja tu correo y el próximo juego gratuito te llegará el día que salga.",
		email: "Correo electrónico",
		placeholder: "tu@ejemplo.com",
		submit: "Recibir juegos nuevos",
		keep: "Seguir jugando",
		outcome: {
			ok: "Revisa tu correo para confirmar.",
			invalid_email: "Esa dirección no parece correcta.",
			rate_limited: "Demasiados intentos. Espera un minuto y vuelve a intentarlo.",
			unavailable: "No ha funcionado. Vuelve a intentarlo."
		}
	},
	loading: "dibujando el pueblo…",
	fatal: {
		start: (e) => `El pueblo no ha podido arrancar: ${e}`,
		frame: (e) => `Delta de fotograma no válido: ${e}`,
		stopped: "El pueblo se ha detenido tras un fallo del sistema.",
		loop: (e) => `Opción del bucle de paso fijo no válida: ${e}`
	}
}, Dt = {
	select: {
		label: "mirar",
		title: "Mirar: escoge un edificio o una casa para ver qué hace"
	},
	road: {
		label: "camino",
		title: "Camino: arrastra para trazar uno"
	},
	pave: {
		label: "empedrar",
		title: "Empedrar: arrastra a lo largo de un camino para empedrarlo"
	},
	homes: {
		label: "casas",
		title: "Casas: arrastra a lo largo de un camino para poner una hilera"
	},
	build: {
		label: "construir",
		title: "Abre el menú de construcción"
	},
	bulldoze: {
		label: "derribar",
		title: "Derribar: quita lo que haya en una casilla"
	},
	town: {
		label: "pueblo",
		title: "Abre el panel del pueblo: objetivos, impuestos y comercio"
	},
	speed: {
		label: "velocidad",
		title: "Haz que el tiempo corra más rápido: 1×, 2×, 4×"
	},
	pause: {
		label: "pausa",
		title: "Pausa el pueblo, o ponlo en marcha otra vez"
	}
}, Ot = {
	select: "Haz clic en un edificio o una casa para ver qué hace · arrastra para moverte · rueda para el zoom",
	road: `Arrastra para trazar un camino · ${o(2)} por casilla`,
	pave: `Arrastra a lo largo de un camino para empedrarlo: porteadores y repartidores van ${v(t)}× más rápido por él, y a las casas de al lado les gusta · ${o(oe.coins)} y ${a("stone", oe.stone)} por casilla`,
	homes: `Arrastra para poner una hilera de casas a lo largo de un camino · ${B(n.cost)} cada una`,
	build: "Elige un edificio y luego haz clic para colocarlo · Esc para terminar",
	bulldoze: "Haz clic en un edificio, una casa, un camino, un árbol o un campo para quitarlo"
}, kt = {
	appeal: {
		label: "atractivo",
		chip: "mapa de atractivo",
		title: "Colorea el mapa según el atractivo"
	},
	workers: {
		label: "trabajadores",
		chip: "mapa de trabajadores",
		title: "Colorea el mapa según los trabajadores"
	},
	fire: {
		label: "incendios",
		chip: "mapa de incendios",
		title: "Colorea el mapa según el riesgo de incendio"
	},
	health: {
		label: "salud",
		chip: "mapa de salud",
		title: "Colorea el mapa según el riesgo para la salud"
	},
	order: {
		label: "orden",
		chip: "mapa de orden",
		title: "Colorea el mapa según el riesgo de robos"
	},
	condition: {
		label: "estado",
		chip: "mapa de estado",
		title: "Colorea el mapa según el estado de los edificios"
	}
}, At = c("casa", "casas"), jt = c("casilla", "casillas"), Mt = c("casilla de camino", "casillas de camino"), Nt = s("habitante", "habitantes"), X = (e, t = 0) => x(e, t).noun, Z = (e, t = 0) => X(e, t).one, Q = te("town"), Pt = (e) => u(d(C[e], C[e].counted), C[e].name), Ft = (e, t, n) => C[e].counted ? n : t, It = (e) => `${v(Math.round(e * 10) / 10)} s`, Lt = h("de", X("builder")), Rt = m(X("builder")), zt = m(X("firewatch")), Bt = m(X("healer")), Vt = m(X("watchhouse")), Ht = `${Rt} hace las reparaciones`, $ = "a no más de 15 casillas de camino", Ut = {
	kind: (e) => Z(e.kind, e.level),
	homes: () => "casas bonitas al lado",
	water: () => "agua",
	woods: () => "bosque",
	paved: () => "calle empedrada",
	ruin: () => "ruina",
	worn: () => "una casa deteriorada",
	park: () => "parque"
}, Wt = (e, t = 2) => e.filter((e) => e.value < 0).slice(0, t).map((e) => `${ie(Ut, e.label)} ${y(e.value)}`).join(", "), Gt = {
	source: Ut,
	against: Wt,
	short: (e, t) => {
		let n = Wt(e.parts);
		return `${y(e.desirability)} aquí, hacen falta ${t}${n ? `: ${n}` : ""}`;
	},
	advice: (e) => e ? `aleja la industria, o añade un parque, ${j("chapel")} o empedrado` : `un parque, ${j("chapel")} o una calle empedrada al lado`
}, Kt = `el repartidor ${h("de", X("market"))}`, qt = {
	food: `${Kt} no ha pasado últimamente`,
	bread: `${Kt} no ha pasado con ${C.bread.name} últimamente`,
	cloth: `${Kt} no ha pasado con ${C.cloth.name} últimamente`,
	faith: `el cura ${h("de", X("chapel"))} no ha pasado últimamente`,
	furniture: `${Kt} no ha pasado con ${C.furniture.name} últimamente`
}, Jt = {
	food: {
		why: "el pueblo no tiene comida en el almacén",
		fix: `construye ${j("fishery")} junto al agua: es lo más rápido`
	},
	bread: {
		why: `el pueblo no tiene ${C.bread.name}`,
		fix: `construye ${j("bakery")}: ${P("wheat")} ${M("de", "farm")} va ${M("a", "mill")}, y ${P("flour")} ${M("a", "bakery")}`
	},
	cloth: {
		why: `el pueblo no tiene ${C.cloth.name}`,
		fix: `construye ${j("weaver")}: teje ${P("wool")} ${M("de", "sheep")}`
	},
	furniture: {
		why: `el pueblo no tiene ${C.furniture.name}`,
		fix: `construye ${j("carpenter")}: hace ${N("furniture")} con ${N("planks")}`
	}
}, Yt = {
	cloth: `${Pt("cloth")} no ${Ft("cloth", "llega", "llegan")} aquí`,
	furniture: `${Pt("furniture")} no ${Ft("furniture", "llega", "llegan")} aquí`
}, Xt = {
	fire: "incendio",
	health: "salud",
	order: "orden"
}, Zt = {
	noWalker: (e) => e.service === "market" ? {
		why: `ningún repartidor ${h("de", X("market"))} llega a esta calle`,
		fix: `construye ${j("market")}: su repartidor recorre ${e.range} casillas de camino; el ${M("de", "townhall")}, ${e.hallRange}`
	} : {
		why: `ningún cura ${h("de", X("chapel"))} llega a esta calle`,
		fix: `construye ${j("chapel")}: su cura recorre ${e.range} casillas de camino`
	},
	tooPoor: (e) => ({
		why: `${Yt[e.need]}: solo a una calle de ${e.needed} o más, y esta está en ${y(e.desirability)}`,
		fix: "mejora la calle (ver calle)"
	}),
	noneInTown: (e) => Jt[e.need],
	notLately: (e) => ({ why: qt[e.need] }),
	unkept: (e) => ({
		why: `riesgos sin controlar: ${e.high.map((e) => Xt[e]).join(", ")}`,
		fix: `${j("firewatch")}, ${j("healer")} y ${j("watchhouse")} tienen que pasar por aquí`
	})
}, Qt = {
	stone: {
		label: "sin piedra",
		none: "no hay piedra"
	},
	ore: {
		label: "sin mineral",
		none: "no hay mineral"
	},
	field: {
		label: "sin campos maduros",
		none: "no hay campos maduros"
	}
}, $t = {
	unconnected: () => ({
		label: "sin camino",
		why: "necesita un camino en el centro de uno de sus lados",
		fix: "traza un camino a lo largo de uno de sus lados"
	}),
	noWorkersNear: (e) => ({
		label: "sin trabajadores",
		why: `no hay ${e.crew === "citizens" ? `${w[2].home.other} (ni ${w[1].home.other})` : w[1].home.other} ${$}`,
		fix: "pon casas más cerca, o un camino hasta casas cercanas"
	}),
	workersTaken: () => ({
		label: "sin trabajadores",
		why: "todos los de cerca ya tienen trabajo",
		fix: `pon más casas ${$}`
	}),
	full: () => ({
		label: "sin espacio",
		why: "no hay adónde llevar lo que produce",
		fix: `construye ${j("warehouse")} cerca, o vende lo que sobra en el panel ${Q}`
	}),
	paused: () => ({
		label: "en pausa",
		why: "sin trabajadores, un cuarto del mantenimiento",
		fix: "reanuda el trabajo aquí abajo"
	}),
	fishedOut: (e) => ({
		label: "sin pescado",
		why: `el agua a su alcance está agotada: cada tramo descansa ${e.seconds} s tras una captura`,
		fix: `dale una orilla propia más larga, o pon menos ${ze("fishery")} en esta agua`
	}),
	noWater: (e) => ({
		label: "sin agua",
		why: `no hay agua en un radio de ${e.radius} casillas`,
		fix: "vuelve a construir en la orilla"
	}),
	workedOut: (e) => ({
		label: "roca agotada",
		why: `los frentes trabajados a su alcance dan un poco de ${C[e.source].name} de vez en cuando`,
		fix: `construye junto a roca sin explotar, o compra ${N(e.source)} en el panel ${Q}`
	}),
	growing: (e) => ({
		label: "esperando",
		why: `${e.source === "tree" ? "los árboles" : "los campos"} a su alcance aún están creciendo`
	}),
	noTrees: (e) => ({
		label: "sin árboles",
		why: `no hay árboles crecidos en un radio de ${e.radius} casillas`,
		fix: `construye ${j("forester")} cerca: replanta`
	}),
	noSource: (e) => ({
		label: Qt[e.source].label,
		why: `${Qt[e.source].none} en un radio de ${e.radius} casillas`,
		fix: "vuelve a construir más cerca"
	}),
	noInput: (e) => ({
		label: `sin ${C[e.good].name}`,
		why: `esperando ${Pt(e.good)}`,
		fix: e.maker ? `construye ${j(e.maker)}, o compra ${N(e.good)} en el panel ${Q}` : `compra ${N(e.good)} en el panel ${Q}`
	}),
	nothingToHandOut: () => ({
		label: "nada que repartir",
		why: "aquí no hay pescado, pan ni tela",
		fix: "llena el almacén: se abastece de él"
	}),
	noPlanks: () => ({
		label: "sin tablas",
		why: "no hay con qué reparar",
		fix: `construye ${j("sawmill")}`
	}),
	waiting: () => ({
		label: "esperando",
		why: "esperando"
	}),
	onFire: () => ({
		label: "¡en llamas!",
		why: "los trabajadores han huido",
		fix: `los bomberos de ${j("firewatch")} apagan los incendios`
	})
}, en = {
	output: (e) => ({
		label: C[e.good].name,
		value: `${e.from} → ${e.to} por minuto (un trabajo cada ${It(e.secondsFrom)} → ${It(e.secondsTo)})`
	}),
	workers: (e) => ({
		label: "trabajadores",
		value: `${e.from} → ${e.to}`
	}),
	holds: (e) => ({
		label: "guarda",
		value: `${e.from} → ${e.to} de cada mercancía`
	}),
	carriers: (e) => ({
		label: "porteadores",
		value: `${e.from} → ${e.to}`
	}),
	firefighters: (e) => ({
		label: "bomberos",
		value: `${e.from} → ${e.to}`
	}),
	reach: (e) => ({
		label: "alcance del recorrido",
		value: `${e.from} → ${e.to} casillas de camino`
	}),
	calls: (e) => ({
		label: "un recorrido cada",
		value: `${It(e.from)} → ${It(e.to)}`
	}),
	deep: () => ({ label: "corta la roca agotada a pleno ritmo, no a un tercio" }),
	admin: (e) => ({
		label: "administración",
		value: `${e.from}% → ${e.to}% menos`
	}),
	appeal: (e) => ({
		label: "atractivo cercano",
		value: `${e.from === null ? "0" : y(e.from)} → ${y(e.to)}`,
		...e.reach === null ? {} : { note: `hasta ${e.reach} casillas` }
	}),
	upkeep: (e) => ({
		label: "mantenimiento",
		value: `${e.from} → ${i(e.to)}`
	})
}, tn = {
	nextRank: "el próximo rango lo pide",
	shelvesFull: "tiene los estantes llenos",
	rockWorked: "ha agotado su roca",
	millsWait: `${Be("mill")} esperan ${P("wheat")}`,
	breadShort: `las casas se quedan sin ${N("bread")} mientras trabaja a pleno ritmo`,
	unreached: "hay casas a las que no llega ningún repartidor de comida",
	beyondPriest: "hay casas a las que no llega su cura",
	fireRisk: "las casas de sus calles corren un alto riesgo de incendio"
}, nn = {
	change: en,
	line: (e) => `${[e.label, ...e.value === void 0 ? [] : [e.value]].join(" ")}${e.note === void 0 ? "" : `, ${e.note}`}`,
	price: (e) => {
		let t = B({
			coins: 0,
			materials: e.materials
		});
		return `${o(e.coins)} ahora${t ? ` · los porteadores traen ${t}` : ""}`;
	},
	short: (e) => `${e === 1 ? "falta" : "faltan"} ${o(e)}`,
	wanted: tn,
	hint: (e) => `${tn[e.reason]}: ${A(e.kind, e.level)} puede convertirse en ${m(X(e.kind, e.level + 1))}. ${r("Toca", "Haz clic en")} el edificio, bajo su flecha dorada, para empezar`,
	path: (e, t) => `${Z(e, t)} → ${Z(e, t + 1)}`,
	underWay: "en marcha: los porteadores están trayendo los materiales",
	begin: "haz clic para empezar: mientras tanto sigue trabajando",
	pick: (e) => `mejorar: elige ${m(X(e))} · Esc para terminar`,
	pickOne: "Elige un edificio que mejorar",
	already: (e) => `${_(f(X(e)))} ya se está mejorando`,
	becoming: (e, t) => `convirtiéndose en ${m(X(e, t))}`,
	built: "avance",
	stillBring: (e) => `los porteadores aún tienen que traer ${e}; mientras tanto sigue trabajando`,
	allIn: "ya han llegado todos los materiales; los albañiles los están colocando, y mientras tanto sigue trabajando"
}, rn = {
	tree: "no hay árboles",
	stone: "no hay rocas claras de piedra",
	ore: "no hay rocas oscuras de mineral",
	water: "no hay agua"
}, an = {
	problem: {
		noRoad: () => "necesita un camino en el centro de un lado",
		nothingNear: (e) => `${rn[e.source]} en un radio de ${e.radius} casillas`
	},
	refused: (e, t) => `${_(Z(e))}: ${t}`
}, on = {
	appeal: {
		title: "atractivo",
		keys: {
			townhouses: `${n.tiers[3].appeal}+: ${w[3].home.other}`,
			citizens: `${n.tiers[2].appeal}+: ${w[2].people.other}`,
			settlers: `de 0 a 4: solo ${w[1].people.other}`,
			fewer: "bajo 0: menos gente, menos impuestos",
			squalid: `${y(n.squalid)} o menos: miseria`
		},
		note: `Cada punto cuenta: una choza aloja a menos gente y paga menos por cada punto bajo 0, y paga más por encima. La industria aleja las casas; los parques (cuanto más tienen, más lejos llegan), ${m(X("chapel"))}, ${m(X("market"))} y las calles empedradas las atraen.`
	},
	workers: {
		title: "trabajadores",
		keys: {
			staffed: "plantilla completa",
			short: "faltan trabajadores",
			none: "sin trabajadores",
			settlers: w[1].home.other,
			citizens: w[2].home.other
		},
		note: "Los habitantes caminan como mucho 15 casillas de camino hasta el trabajo. Elige un lugar de trabajo para ver su alcance y las casas que quedan dentro."
	},
	fire: {
		title: "incendios",
		keys: {
			good: "bajo control",
			fair: "en aumento",
			bad: "en riesgo, o en llamas"
		},
		note: `Los edificios también toman el color. El vigilante de ${zt} pone a cero el riesgo de cada casa y taller de su camino; el bermellón indica más de la mitad, así que aún hay tiempo. Las casas de madera, los hornos, las forjas y el hacinamiento lo hacen subir.`
	},
	health: {
		title: "salud",
		keys: {
			good: "visita reciente",
			fair: "en aumento",
			bad: "en riesgo, o con enfermos"
		},
		note: `El médico de ${Bt} pone a cero el riesgo y cura a los enfermos. El hambre, el hacinamiento, la miseria, el polvo de cantera y el agua estancada lo hacen subir.`
	},
	order: {
		title: "orden",
		keys: {
			good: "en orden",
			fair: "en aumento",
			bad: "hay ladrones"
		},
		note: `El alguacil de ${Vt} mantiene el orden. La poca aprobación, la miseria y las casas a medio llenar lo hacen subir; primero llegan los robos, luego la casa queda abandonada.`
	},
	condition: {
		title: "estado",
		keys: {
			good: "en buen estado",
			fair: "necesita reparación",
			bad: "deterioro: medio ritmo"
		},
		note: `El albañil ${Lt} repara con tablas y piedra lo que encuentra a su paso. Cuando el estado llega a cero, se derrumba.`
	}
}, sn = (e, t) => `atractivo ${y(e)} hasta ${t} casillas`, cn = {
	burnt: "quemada",
	collapsed: "derrumbada",
	derelict: "abandonada"
}, ln = {
	status: {
		building: "en obras",
		idle: "en reposo",
		working: "trabajando",
		starved: "sin suministros",
		blocked: "sin salida",
		unstaffed: "sin trabajadores",
		unconnected: "sin camino",
		paused: "en pausa"
	},
	street: Gt,
	cause: Zt,
	causeLine: (e) => e.fix === void 0 ? e.why : `${e.why}: ${e.fix}`,
	problem: $t,
	problemLine: (e) => `${e.label}: ${e.why}`,
	upgrade: nn,
	place: an,
	legend: on,
	risk: {
		ok: "bien",
		some: (e) => `${e}%`,
		high: (e) => `alto, ${e}%`
	},
	salvage: (e) => {
		let t = it(e.salvage);
		return `${e.cancelled ? "cancelar" : "derribar"}${t ? `: ${t}` : ""}`;
	},
	mood: {
		base: "ánimo del pueblo",
		needs: "necesidades cubiertas",
		taxes: "impuestos actuales",
		grudge: "rencor por impuestos pasados",
		debt: "salarios sin pagar",
		crown: "el disgusto de la corona",
		winter: "un invierno de hambre"
	},
	goal: {
		text: {
			residents: (e) => `${e} habitantes`,
			citizens: (e) => `${e}% de ${w[2].people.other}`,
			burghers: (e) => `${e}% de ${w[3].people.other}`,
			approval: (e) => `aprobación de ${e} o más`,
			income: (e) => `${e} monedas por minuto, sin deudas`,
			hall: (e) => m(X("townhall", e))
		},
		value: {
			residents: (e) => `${e}`,
			citizens: (e) => `${e}%`,
			burghers: (e) => `${e}%`,
			approval: (e) => `${e}`,
			income: (e) => `${e}`,
			hall: (e, t) => e >= t ? "sí" : "aún no"
		}
	},
	alerts: {
		fire: (e, t) => `${e} en llamas: ${t ? `los bomberos ${M("de", "firewatch")} ya van de camino` : `construye ${j("firewatch")} cerca: sus bomberos apagan los incendios`}`,
		sick: (e, t) => `${l(e, At)} con enfermos, que ${e === 1 ? "aloja" : "alojan"} a la mitad de la gente: ${t ? `${j("healer")} al alcance de su camino los cura` : `construye ${j("healer")} entre las casas`}`,
		idle: (e) => `sin suministros: ${e.map((e) => `${A(e.kind)} necesita ${N(e.good)}${e.n > 1 ? ` ×${e.n}` : ""}`).join(", ")}. Produce más de lo que falta, o cómpralo en el panel ${Q}`,
		remote: (e) => `sin trabajadores para ${e.map((e) => `${A(e.kind)}${e.n > 1 ? ` ×${e.n}` : ""}`).join(", ")}: pon ${te("homes")} ${$} de allí, o un camino hasta casas cercanas`,
		hungry: `no hay comida en el almacén, así que las casas pasan hambre y no pagan impuestos: construye ${Ve("fishery")}, o compra ${N("fish")} en el panel ${Q}`
	},
	building: {
		beingBuilt: "en obras",
		waitingFor: "esperando",
		carriersBring: "los porteadores los traen del almacén: compra en el panel del pueblo lo que le falte al pueblo",
		builders: "albañiles",
		atWork: "trabajando",
		workers: "trabajadores",
		staffed: (e, t) => `${e} de ${t}`,
		nobodyNear: (e) => `no vive ningún ${w[e === "citizens" ? 2 : 1].people.one} ${$}: pon casas más cerca`,
		allTaken: `todos los de cerca tienen trabajo: pon más casas ${$}`,
		apprentices: `${p(w[1].people)} sustituyen a ${p(w[2].people)}, a tres cuartos de ritmo`,
		makes: "produce",
		recipe: (e, t) => e ? `${ne(e)} → ${ne(t)}` : C[t].name,
		walkersOut: "recorridos en marcha",
		handedOut: "repartido, último minuto",
		handedTo: (e) => `a ${l(e, At)} en sus recorridos`,
		nothing: "nada",
		nobodyNeeded: "ninguna casa de sus recorridos necesitaba lo que llevaba",
		shelf: "en los estantes ahora",
		holds: "guarda",
		tools: C.tools.name,
		none: g(C.tools, "ninguno", "ninguna"),
		noTools: `medio ritmo hasta que llegue ${g(C.tools, "uno", "una")}: ${m(X("smithy"))} ${g(C.tools, "los", "las")} hace, o ${g(C.tools, "cómpralos", "cómpralas")} en el panel del pueblo`,
		upkeep: "mantenimiento",
		upkeepValue: (e) => i(e),
		condition: "estado",
		runDown: `medio ritmo, y puede derrumbarse: ${Ht}`,
		wearing: `${Ht} cuando pasa su albañil`,
		fireRisk: "riesgo de incendio",
		fireCure: `el vigilante de ${zt} lo baja al pasar`,
		appeal: "atractivo cercano",
		work: "trabajo",
		running: "funcionamiento",
		help: {
			upkeep: "El mantenimiento se paga cada minuto que el edificio sigue en pie, un cuarto mientras está en pausa.",
			condition: `Todo se desgasta; ${Ht}.`,
			hot: "Un horno o una forja: un riesgo de incendio para sí mismo y para las casas a 2 casillas.",
			appeal: (e, t) => `Cambia lo agradables que son las calles hasta ${e} casillas${t ? ": las casas cercanas alojan a menos gente y pagan menos" : ""}.`
		}
	},
	house: {
		household: "hogar",
		beingBuilt: "en obras",
		builders: "albañiles",
		waitingPlank: "esperando su tabla",
		closed: "cerrada",
		empty: "vacía",
		closedNote: `no paga impuestos ni le cuesta nada ${h("a", X("townhall"))}: reábrela y ${p(w[1].people)} vuelven`,
		fewer: {
			sick: "la mitad mientras haya enfermos",
			disapproval: "menos mientras el pueblo desapruebe a su alcalde",
			street: (e) => `menos en una calle pobre: ${e}`,
			taxed: (e) => `menos con impuestos al ${e}%: algunos se van`,
			needs: "menos hasta que se cubran todas las necesidades"
		},
		onFire: "en llamas",
		fled: "todos han huido",
		sick: "con enfermos",
		halved: "la mitad",
		sickNote: `se pasa en un minuto, o cuando llega el médico de ${Bt}`,
		residents: "habitantes",
		living: (e, t) => `${e} de ${t}`,
		pays: "paga",
		paying: (e) => i(e),
		hungry: "con hambre",
		hungryNote: "con hambre: sin comida, sin impuestos",
		could: (e) => `${i(e)} con todas las necesidades cubiertas`,
		worksAt: "trabaja en",
		workplace: (e) => Z(e),
		nothingNearby: "nada cerca",
		needs: "necesidades",
		met: "✓",
		missing: "falta",
		forTier: (e) => `para ${w[e].people.other}`,
		street: "calle",
		streetOf: (e, t) => `${y(e)} de ${t}`,
		desirability: (e) => y(e),
		services: "servicios",
		rebuilding: "reconstrucción",
		rebuilt: "hecha ✓",
		shortOf: (e) => `al pueblo le faltan ${[...e.coins > 0 ? [o(e.coins)] : [], ...Object.entries(e.materials).map(([e, t]) => a(e, t))].join(", ")}`,
		waitsForStore: `se queda en su nivel hasta que el almacén tenga lo que hace falta: prodúcelo, o cómpralo en el panel ${Q}`,
		rebuiltAlready: "ya reconstruida: vuelve a subir sin coste",
		readyFor: (e) => `lista para ${w[e].people.other}`,
		readyNote: "crece cuando llega el próximo habitante, y entonces paga su reconstrucción",
		safety: "riesgos y desgaste",
		risks: "riesgos",
		allLow: "todos bajos",
		riskOf: {
			fire: "riesgo de incendio",
			health: "riesgo para la salud",
			order: "riesgo de robo"
		},
		cure: {
			fire: `lo baja el vigilante de ${zt}`,
			health: `lo baja el médico de ${Bt}`,
			order: `lo baja el alguacil de ${Vt}`
		},
		robbed: "robada",
		times: (e) => `${e}×`,
		condition: "estado",
		runDown: `hunde la calle y puede derrumbarse: ${Ht}`,
		wearing: `${Ht} cuando pasa su albañil`,
		needsHelp: {
			1: `Rojo: lo necesita ya. Ámbar: lo necesita para convertirse en ${m(w[2].home)}, que aloja y paga el doble. Solo con pan una choza ya paga la mitad más. Los repartidores llevan las necesidades por el camino; la calle es lo agradable que es el sitio (atractivo ${n.tiers[2].appeal} para ${w[2].people.other}).`,
			2: `Rojo: lo necesita ya, o vuelve a ser de ${w[1].people.other}. Ámbar: lo necesita para convertirse en ${m(w[3].home)}, en una calle de ${n.tiers[3].appeal} atendida por ${zt}, ${Bt} y ${Vt}.`,
			3: `Rojo: lo necesita ya, o vuelve a ser de ${w[2].people.other}.`
		},
		safetyHelp: "En cada casa el riesgo de incendio, enfermedad y robo sube poco a poco; lo baja al pasar quien sale del servicio correspondiente.",
		summary: (e) => l(e, Nt)
	},
	park: {
		worth: sn,
		part: {
			ground: (e) => e.capped ? "terreno (todo lo que cuenta)" : "terreno",
			ways: (e) => e.count === 1 ? "entrada desde la calle" : "entradas desde la calle",
			prop: (e) => O[e.prop].noun.one
		},
		size: "tamaño",
		sizeOf: (e, t) => `${l(e, jt)} · belleza ${v(t)}`,
		madeOf: "hecho de",
		parts: (e) => e.map((e) => `${e.label} ${v(e.value)}`).join(", ") || "nada todavía",
		streets: "las calles de alrededor",
		ways: "entradas desde la calle",
		waysIn: (e) => `${e}${e > 2 ? " (cuentan 2)" : ""}`,
		none: "ninguna",
		noWays: `traza ${m(D.path.noun)} o ${m(D.square.noun)} hasta un camino: +1,5 cada uno, cuentan dos`,
		furnishings: "adornos que cuentan",
		furnished: (e, t) => `${e} de ${t}`,
		crowded: (e) => `${e} de más: cuenta uno por cada 2 casillas de parque, así que pon más terreno`,
		nicerWith: "más bonito con",
		missing: (e) => e.map((e) => O[e].noun.one).join(", "),
		upkeep: "mantenimiento",
		upkeepValue: (e) => i(e)
	},
	ruin: {
		cause: cn,
		happened: "qué pasó",
		what: {
			burnt: "un incendio",
			collapsed: "un derrumbe, por falta de reparaciones",
			derelict: "el abandono, tras los robos"
		},
		appeal: "atractivo cercano",
		untilCleared: "hasta que se despeje: derríbala"
	},
	tooltip: {
		building: (e) => `${Z(e.kind, e.level)} · ${e.state}${e.works ? ` · convirtiéndose en ${m(X(e.kind, e.works.level))}, al ${e.works.percent}%` : ""}`,
		bulldozeBuilding: (e, t, n) => `${Z(e, t)} · ${n}`,
		hallStays: `${f(X("townhall"))} no se derriba`,
		bulldozeHome: (e, t) => `${w[e].home.one} · ${t}`,
		homeClosed: (e) => `${w[e].home.one} · ${g(w[e].home, "cerrado", "cerrada")}`,
		home: (e) => `${w[e.tier].home.one} · ${l(e.residents, Nt)} · atractivo ${e.desirability}${e.burning ? " · ¡en llamas!" : e.sick ? " · con enfermos" : ""}`,
		ruin: (e) => `ruina · ${cn[e]} · derríbala para despejar`,
		park: (e, t) => `parque · ${"prop" in e ? O[e.prop].noun.one : D[e.ground].noun.one}${t ? ` · ${l(t.cells, jt)} · ${sn(t.value, t.reach)}` : ""}`,
		placeLocked: (e, t) => `${Z(e)} · ${ie(dt, t)}`,
		placeNoRoom: (e) => `${Z(e)} · aquí no hay espacio`,
		placeProblem: (e, t) => `${Z(e)} · ${t}`,
		placeCost: (e, t) => `${Z(e)} · ${B(t)}`,
		pave: (e) => `empedrar · ${o(e.coins)} y ${a("stone", e.stone)} por casilla · se camina más rápido`,
		desirability: (e) => `atractivo ${e}`,
		cancel: "suelta aquí para cancelar",
		homesWorth: (e) => e > 0 ? ` · ${i(e, !0)} en cuanto llegue la comida` : " · el mantenimiento supera los impuestos: las casas mejores pagan más",
		homes: (e, t) => `casas · ${B(e)} cada una${t ?? " · ponlas junto a un camino"}`,
		road: (e) => `camino · ${o(e)} por casilla`,
		roadStroke: (e, t) => `${l(e, Mt)} · ${B(t)}`,
		homesStroke: (e, t, n) => `${l(e, At)} · ${B(t)}${n}`,
		paveStroke: (e, t) => `empedrar ${l(e, jt)} · ${B(t)}`,
		groundStroke: (e, t, n) => `${D[e].noun.one} · ${l(t, jt)} · ${B(n)}`,
		ground: (e, t, n) => `${D[e].noun.one} · ${B(t)}${n === null ? "" : ` · parque con ${y(n)} de atractivo`}`,
		prop: (e, t, n) => `${O[e].noun.one} · ${B(t)}${n ? ` · parque con ${y(n.value)} de atractivo${n.before === null ? "" : ` (ahora ${y(n.before)})`}` : ""}${n?.crowded ? " · demasiado lleno" : ""}`,
		propNeedsPark: (e) => `${O[e].noun.one} · primero pon terreno de parque`,
		removeProp: (e) => `quitar ${f(O[e].noun)}`,
		removeGround: (e) => `quitar ${f(D[e].noun)}`,
		workedFace: (e) => `frente trabajado de ${C[e ? "ore" : "stone"].name} · derríbalo para despejarlo`,
		rock: (e, t) => `${C[e ? "ore" : "stone"].name} · ${t === 1 ? "queda" : "quedan"} ${t}`,
		walkersReach: (e) => `sus recorridos llegan a ${e} casillas de camino desde la puerta`,
		workersFrom: `sus trabajadores vienen de casas ${$}`,
		residentsWalk: `los habitantes van al trabajo ${$}`
	}
}, un = {
	locale: "es",
	format: {
		signed: y,
		grouping: Se,
		and: be,
		or: xe
	},
	...k,
	cost: B,
	salvage: it,
	amount: V,
	chronicle: lt,
	ended: ut,
	notice: pt,
	lock: dt,
	needsRank: ft,
	commands: Dt,
	toolbar: Ot,
	mapViews: kt,
	guide: nt,
	view: ln,
	page: Et
};
export { un as es };
