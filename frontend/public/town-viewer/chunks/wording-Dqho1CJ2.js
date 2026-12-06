// node_modules/.pnpm/@typeonce+ritmo@0.28.0_typescript@7.0.2/node_modules/@typeonce/ritmo/dist/internal/result.js
var e = (e) => ({
	ok: !0,
	value: e
}), t = (e) => ({
	ok: !1,
	error: e
}), n = e, r = t, i = {
	_tag: "SchemaIssues",
	issues: [{ message: "Asynchronous validation is not supported: Ritmo validates synchronously, so use a schema without async checks" }]
}, a = (e, t) => {
	let a = e["~standard"].validate(t);
	return a instanceof Promise ? (a.catch(() => {}), r(i)) : a.issues === void 0 ? n(a.value) : r({
		_tag: "SchemaIssues",
		issues: a.issues
	});
}, o = Symbol("ritmo/DescriptorConstruction"), s = (e) => e[o], c = (e) => {
	let t = e["~encode"];
	return {
		codec: e,
		decode: (t) => a(e, t),
		encode: t === void 0 ? void 0 : (e) => a(t, e)
	};
}, l = (e, t) => ({ "~standard": {
	version: 1,
	vendor: "ritmo",
	validate: (t) => {
		let n = e(t);
		return n.ok ? { value: n.value } : { issues: [{ message: n.error }] };
	},
	jsonSchema: { input: () => t }
} }), u = (e) => typeof e == "object" && !!e && "~standard" in e, d = l((e) => typeof e == "object" && e && !Array.isArray(e) ? n({}) : r("Expected an object"), {
	type: "object",
	properties: {},
	additionalProperties: !1,
	description: "ritmo/Tag"
}), f = (e) => s(e)?.codec === d, p = Symbol("ritmo/DescriptorMeta"), ee = Object.freeze({}), te = (e) => e[p] ?? ee, m = (e) => {
	try {
		return JSON.stringify(e) ?? String(e);
	} catch {
		return String(e);
	}
}, h = (e, t, n) => {
	let r = `${e}: meta.${t}`;
	if (typeof n != "object" || !n || Array.isArray(n)) throw Error(`${r} must be an object with unit, range, or hint, got ${m(n)}`);
	let i = {};
	for (let [e, t] of Object.entries(n)) if (t !== void 0) switch (e) {
		case "unit":
		case "hint":
			if (typeof t != "string" || t.length === 0) throw Error(`${r}.${e} must be a non-empty string, got ${m(t)}`);
			i[e] = t;
			break;
		case "range":
			if (!(Array.isArray(t) && t.length === 2 && typeof t[0] == "number" && typeof t[1] == "number" && Number.isFinite(t[0]) && Number.isFinite(t[1]) && t[0] <= t[1])) throw Error(`${r}.range must be [min, max] with finite numbers and min <= max, got ${m(t)}`);
			i.range = Object.freeze([t[0], t[1]]);
			break;
		default: throw Error(`${r} has an unknown key ${m(e)}: a field's meta has only unit, range, and hint`);
	}
	return Object.freeze(i);
}, g = (e, t) => {
	if (t === void 0) return;
	if (typeof t != "object" || !t || Array.isArray(t)) throw Error(`${e}: meta must be an object keyed by the value's fields, got ${m(t)}`);
	let n = Object.entries(t).filter(([, e]) => e !== void 0);
	if (n.length !== 0) return Object.freeze(Object.fromEntries(n.map(([t, n]) => [t, h(e, t, n)])));
}, _ = (e, t) => {
	let n = g(e.name, t);
	return n === void 0 ? e : {
		...e,
		[p]: n
	};
}, v = "~ritmo/Relation", ne = (e, t, n) => {
	let r = {
		kind: "related",
		relatedName: n,
		relationName: t,
		key: Symbol.for(`ritmo/related/${t}`),
		relationKind: e,
		[v]: { _Pair: (e) => void 0 }
	};
	return {
		relation: {
			kind: "relation",
			name: t,
			relatedName: n,
			key: Symbol.for(`ritmo/relation/${t}`),
			relationKind: e,
			linkedDespawn: e === "hierarchy",
			allowSelf: !1,
			ordered: e === "hierarchy",
			related: r,
			[v]: { _Pair: (e) => void 0 }
		},
		related: r
	};
}, re = (e) => ({
	_tag: "MissingEntity",
	entityId: e
}), ie = (e, t) => ({
	_tag: "MissingRelation",
	entityId: e,
	relation: t
}), ae = (e, t, n) => ({
	_tag: "MissingTargetEntity",
	entityId: e,
	targetId: t,
	relation: n
}), oe = (e, t) => ({
	_tag: "SelfRelationNotAllowed",
	entityId: e,
	relation: t
}), se = (e, t, n) => ({
	_tag: "HierarchyCycle",
	entityId: e,
	targetId: t,
	relation: n
}), ce = (e, t, n) => ({
	_tag: "MissingChildEntity",
	entityId: e,
	childId: t,
	relation: n
}), le = (e, t, n) => ({
	_tag: "DuplicateChild",
	entityId: e,
	childId: t,
	relation: n
}), ue = (e, t, n) => ({
	_tag: "ChildNotRelatedToParent",
	entityId: e,
	childId: t,
	relation: n
}), de = (e, t) => ({
	_tag: "ChildSetMismatch",
	entityId: e,
	relation: t
}), fe = (e, t, n, r, i) => ({
	relation: e,
	operation: t,
	source: n,
	target: r,
	error: i
}), pe = (e, t) => _(t?.immutable === !0 ? {
	...e,
	immutable: !0
} : e, t?.meta), me = (e) => "immutable" in e && e.immutable === !0, y = (e, t) => ({
	kind: e,
	name: t,
	key: Symbol.for(`ritmo/${e}/${t}`)
}), he = (e, t) => ({
	kind: e,
	name: t,
	key: Symbol.for(`ritmo/${e}/${t}`),
	transient: !0
}), b = (e, t, n) => ({
	kind: e,
	name: t,
	key: Symbol.for(`ritmo/${e}/${t}`),
	[o]: c(n)
}), x = (e) => (t, n) => pe(b("component", t, e), n), S = (e) => b("component", e, d), C = (e) => "states" in e, w = (e) => (t, n) => _(b("resource", t, e), n?.meta), T = (e) => ((e, t) => _(he("resource", e), t?.meta)), E = (e) => ((e) => y("event", e)), D = (e) => ((e) => y("service", e)), O = (e) => "transient" in e && e.transient === !0, k = (e) => o in e, A = (e, t) => ne("hierarchy", e, t), j = (e) => {
	let t = e;
	if (!Number.isSafeInteger(t) || t <= 0) throw Error(`Clock.hz needs a positive whole number of steps per second, got ${t}`);
	return {
		kind: "ClockStep",
		hz: t,
		dt: 1 / t
	};
}, M = (e) => ({
	step: 0,
	hz: e.hz,
	dt: 0
}), N = (e, t) => {
	if (typeof t != "object" || !t) return r("a clock value is an object { step, hz, dt }");
	let i = t;
	return i.hz === e.hz ? typeof i.step != "number" || !Number.isSafeInteger(i.step) || i.step < 0 ? r("step must be a whole number of steps, 0 or more") : i.dt !== 0 && i.dt !== e.dt ? r(`dt must be 0 or 1/${e.hz}`) : n({
		step: i.step,
		hz: e.hz,
		dt: i.dt
	}) : r(typeof i.hz == "number" ? `saved at ${i.hz} Hz, this game runs at ${e.hz} Hz` : `hz must be ${e.hz}`);
}, P = (e, t) => w(l((e) => N(t, e), {
	type: "object",
	properties: {
		step: {
			type: "integer",
			minimum: 0
		},
		hz: { const: t.hz },
		dt: { enum: [0, t.dt] }
	},
	required: [
		"step",
		"hz",
		"dt"
	],
	additionalProperties: !1,
	description: "ritmo/Clock.Time"
}))(e), F = (e, t) => {
	let n = e.System, r = e.Schedule, i = e.Condition.or(...t.hold ?? []), a = { clock: e.System.writeResource(t.resource) };
	return r(n(`${t.name}/Hold`, {
		resources: a,
		when: [i]
	}, ({ resources: e }) => {
		let t = e.clock.get();
		t.dt !== 0 && e.clock.set({
			step: t.step,
			hz: t.hz,
			dt: 0
		});
	}), n(t.name, {
		resources: a,
		when: [e.Condition.not(i)]
	}, ({ resources: e }) => {
		let t = e.clock.get();
		e.clock.set({
			step: t.step + 1,
			hz: t.hz,
			dt: 1 / t.hz
		});
	}));
}, I = (e, t) => {
	let n = Math.floor(e * t);
	return (n + .5) / t === e ? n + 1 : Math.round(e * t);
}, L = (e, t) => {
	if (!Number.isFinite(t) || t < 0) return r({
		_tag: "InvalidDuration",
		seconds: t,
		message: "a duration needs a finite, non-negative number of seconds"
	});
	if (t * e < 1 - 1e-9) return r({
		_tag: "InvalidDuration",
		seconds: t,
		message: `${t}s is shorter than one step (1/${e}s)`
	});
	let i = Math.max(1, I(t, e));
	return Number.isSafeInteger(i) ? n(i) : r({
		_tag: "InvalidDuration",
		seconds: t,
		message: "a duration must fit in a safe whole number of steps"
	});
}, R = (e, t) => {
	let n = L(e.hz, t);
	if (!n.ok) throw Error(n.error.message);
	return {
		kind: "ClockDuration",
		steps: n.value,
		hz: e.hz
	};
}, z = (e, t) => {
	let r = L(e.hz, t);
	return r.ok ? n({
		kind: "ClockDuration",
		steps: r.value,
		hz: e.hz
	}) : r;
}, ge = (e, t) => e.dt > 0 && e.step % t.steps === 0, B = j(60), _e = (e) => {
	let t = z(B, e);
	return t.ok ? t.value.steps : 0;
}, ve = (e) => z(B, e / B.hz), ye = (e, t) => {
	let n = ve(t);
	return n.ok && ge(e, n.value);
}, V = [
	"wood",
	"planks",
	"stone",
	"ore",
	"tools",
	"fish",
	"smoked",
	"wheat",
	"flour",
	"bread",
	"wool",
	"cloth",
	"furniture"
], be = {
	wood: {
		color: 9071173,
		price: 1
	},
	planks: {
		color: 13793844,
		price: 3
	},
	stone: {
		color: 9410705,
		price: 2
	},
	ore: {
		color: 5923961,
		price: 3
	},
	tools: {
		color: 4016451,
		price: 10
	},
	fish: {
		color: 3116167,
		price: 2
	},
	smoked: {
		color: 10115898,
		price: 4
	},
	wheat: {
		color: 14069294,
		price: 1
	},
	flour: {
		color: 13218954,
		price: 3
	},
	bread: {
		color: 12866111,
		price: 4
	},
	wool: {
		color: 10988964,
		price: 2
	},
	cloth: {
		color: 9066664,
		price: 6
	},
	furniture: {
		color: 10119999,
		price: 9
	}
}, xe = {
	sells: [],
	reserve: 25
}, H = {
	wood: 0,
	planks: 0,
	stone: 0,
	ore: 0,
	tools: 0,
	fish: 0,
	smoked: 0,
	wheat: 0,
	flour: 0,
	bread: 0,
	wool: 0,
	cloth: 0,
	furniture: 0
}, U = (e) => ({
	...H,
	...e
}), Se = (e) => V.reduce((t, n) => t + e[n], 0), Ce = (e) => {
	let t = { ...H };
	for (let n of V) t[n] = e(n);
	return t;
}, we = [
	"fish",
	"smoked",
	"bread",
	"cloth",
	"furniture"
], Te = [
	"fish",
	"smoked",
	"bread"
], Ee = {
	fish: 180,
	bread: 300
}, De = R(B, 10).steps, Oe = {
	storage: 9066664,
	gathering: 7245622,
	crafts: 13793844,
	food: 14069294,
	services: 4025781
}, ke = [
	"goods",
	"faith",
	"fire",
	"health",
	"order",
	"repair"
], W = [
	"townhall",
	"warehouse",
	"lumberjack",
	"forester",
	"quarry",
	"mine",
	"fishery",
	"sawmill",
	"smithy",
	"farm",
	"mill",
	"bakery",
	"sheep",
	"weaver",
	"market",
	"chapel",
	"granary",
	"smokehouse",
	"firewatch",
	"healer",
	"hospital",
	"watchhouse",
	"builder",
	"carpenter"
], G = (e, t) => t <= 0 ? void 0 : t === 1 ? e.upgrade : t === 2 ? e.upgrade?.next : void 0, Ae = (e, t) => G(e, t + 1), je = (e, t) => {
	let n = e;
	for (let r = 1; r <= t; r++) {
		let t = G(e, r);
		if (!t) break;
		n = {
			...n,
			upkeep: t.upkeep,
			workers: t.workers ?? n.workers,
			...n.recipe && t.seconds ? { recipe: {
				...n.recipe,
				seconds: t.seconds
			} } : {},
			...n.holds && t.cap ? { holds: {
				...n.holds,
				cap: t.cap
			} } : {},
			...t.carriers ? { carriers: t.carriers } : {},
			...n.service && t.service ? { service: {
				...n.service,
				...t.service
			} } : {},
			...t.appeal ? { appeal: t.appeal } : {}
		};
	}
	return n;
}, K = R(B, 1.5).steps, Me = (e, t = { worksTicks: K }) => Math.max(1, e) * t.worksTicks, Ne = (e, t) => G(e, t)?.upkeep ?? e.upkeep, Pe = (e, t) => {
	let n = e.cost.coins, r = { ...e.cost.materials };
	for (let i = 1; i <= t; i++) {
		let t = G(e, i);
		if (!t) break;
		n += t.cost.coins;
		for (let [e, n] of Object.entries(t.cost.materials)) r[e] = (r[e] ?? 0) + n;
	}
	return {
		coins: n,
		materials: r
	};
}, q = {
	residents: 0,
	citizens: 0
}, Fe = {
	sawmill: {
		id: "sawmill",
		category: "crafts",
		size: 2,
		half: 12,
		stories: 1,
		roof: "flat",
		bays: 2,
		window: 6,
		topper: "chimney",
		cost: {
			coins: 100,
			materials: {
				planks: 2,
				stone: 2
			}
		},
		upkeep: 6,
		workers: 2,
		crew: "citizens",
		unlock: q,
		buildable: !0,
		recipe: {
			input: "wood",
			inputs: 1,
			output: "planks",
			batch: 1,
			seconds: 5
		},
		holds: {
			accepts: ["wood", "planks"],
			cap: 8
		},
		carriers: 2,
		wear: 60,
		appeal: {
			value: -4,
			reach: 3
		}
	},
	smithy: {
		id: "smithy",
		category: "crafts",
		size: 2,
		half: 12,
		stories: 1,
		roof: "flat",
		bays: 2,
		window: 6,
		topper: "chimney",
		cost: {
			coins: 250,
			materials: {
				planks: 4,
				stone: 6
			}
		},
		upkeep: 12,
		workers: 3,
		crew: "citizens",
		unlock: {
			residents: 0,
			citizens: 10
		},
		buildable: !0,
		recipe: {
			input: "ore",
			inputs: 1,
			output: "tools",
			batch: 1,
			seconds: 10
		},
		holds: {
			accepts: ["ore", "tools"],
			cap: 8
		},
		carriers: 2,
		hot: !0,
		appeal: {
			value: -8,
			reach: 4
		}
	},
	sheep: {
		id: "sheep",
		category: "crafts",
		size: 3,
		half: 12,
		stories: 1,
		roof: "gable",
		bays: 2,
		window: 4,
		topper: "none",
		cost: {
			coins: 100,
			materials: { planks: 4 }
		},
		upkeep: 5,
		workers: 2,
		crew: "settlers",
		unlock: {
			residents: 40,
			citizens: 0
		},
		buildable: !0,
		recipe: {
			input: null,
			inputs: 0,
			output: "wool",
			batch: 1,
			seconds: 6
		},
		carriers: 2,
		appeal: {
			value: -2,
			reach: 2
		}
	},
	weaver: {
		id: "weaver",
		category: "crafts",
		size: 2,
		half: 12,
		stories: 1,
		roof: "flat",
		bays: 2,
		window: 6,
		topper: "none",
		cost: {
			coins: 150,
			materials: {
				planks: 4,
				stone: 2,
				tools: 1
			}
		},
		upkeep: 8,
		workers: 2,
		crew: "citizens",
		unlock: {
			residents: 40,
			citizens: 0
		},
		buildable: !0,
		recipe: {
			input: "wool",
			inputs: 1,
			output: "cloth",
			batch: 1,
			seconds: 6
		},
		holds: {
			accepts: ["wool", "cloth"],
			cap: 8
		},
		carriers: 2,
		wear: 60,
		appeal: {
			value: -2,
			reach: 2
		}
	},
	carpenter: {
		id: "carpenter",
		category: "crafts",
		size: 2,
		half: 12,
		stories: 1,
		roof: "gable",
		bays: 2,
		window: 4,
		topper: "chimney",
		cost: {
			coins: 160,
			materials: {
				planks: 4,
				stone: 2,
				tools: 1
			}
		},
		upkeep: 8,
		workers: 2,
		crew: "citizens",
		unlock: {
			residents: 0,
			citizens: 20
		},
		buildable: !0,
		recipe: {
			input: "planks",
			inputs: 2,
			output: "furniture",
			batch: 1,
			seconds: 8
		},
		holds: {
			accepts: ["planks", "furniture"],
			cap: 8
		},
		carriers: 2,
		wear: 60,
		appeal: {
			value: -2,
			reach: 2
		}
	}
}, Ie = {
	fishery: {
		id: "fishery",
		category: "food",
		size: 2,
		half: 10,
		stories: 1,
		roof: "gable",
		bays: 2,
		window: 4,
		topper: "none",
		cost: {
			coins: 60,
			materials: { planks: 3 }
		},
		upkeep: 5,
		workers: 2,
		crew: "settlers",
		unlock: q,
		buildable: !0,
		recipe: {
			input: null,
			inputs: 0,
			output: "fish",
			batch: 1,
			seconds: 4
		},
		gathers: {
			source: "water",
			radius: 2
		},
		carriers: 2,
		appeal: {
			value: -2,
			reach: 2
		}
	},
	smokehouse: {
		id: "smokehouse",
		category: "food",
		size: 2,
		half: 10,
		stories: 1,
		roof: "gable",
		bays: 2,
		window: 4,
		topper: "chimney",
		cost: {
			coins: 90,
			materials: {
				planks: 4,
				stone: 1
			}
		},
		upkeep: 4,
		workers: 2,
		crew: "settlers",
		unlock: {
			residents: 20,
			citizens: 0
		},
		buildable: !0,
		recipe: {
			input: "fish",
			inputs: 1,
			output: "smoked",
			batch: 1,
			seconds: 5
		},
		holds: {
			accepts: ["fish", "smoked"],
			cap: 8
		},
		carriers: 2,
		wear: 60,
		hot: !0,
		appeal: {
			value: -4,
			reach: 3
		}
	},
	farm: {
		id: "farm",
		category: "food",
		size: 3,
		half: 12,
		stories: 1,
		roof: "gable",
		bays: 2,
		window: 4,
		topper: "none",
		cost: {
			coins: 120,
			materials: { planks: 4 }
		},
		upkeep: 5,
		workers: 2,
		crew: "settlers",
		unlock: {
			residents: 60,
			citizens: 0
		},
		buildable: !0,
		recipe: {
			input: null,
			inputs: 0,
			output: "wheat",
			batch: 1,
			seconds: 4
		},
		gathers: {
			source: "field",
			radius: 2
		},
		plants: {
			what: "field",
			radius: 2,
			seconds: 3,
			max: 8
		},
		carriers: 2,
		appeal: {
			value: -2,
			reach: 2
		},
		upgrade: {
			rank: 2,
			cost: {
				coins: 250,
				materials: {
					planks: 8,
					stone: 6,
					tools: 1
				}
			},
			upkeep: 7,
			workers: 3,
			seconds: 2.5
		}
	},
	mill: {
		id: "mill",
		category: "food",
		size: 2,
		half: 8,
		stories: 2,
		roof: "flat",
		bays: 2,
		window: 4,
		topper: "sails",
		cost: {
			coins: 150,
			materials: {
				planks: 6,
				stone: 2,
				tools: 1
			}
		},
		upkeep: 8,
		workers: 2,
		crew: "citizens",
		unlock: {
			residents: 60,
			citizens: 0
		},
		buildable: !0,
		recipe: {
			input: "wheat",
			inputs: 1,
			output: "flour",
			batch: 1,
			seconds: 6
		},
		holds: {
			accepts: ["wheat", "flour"],
			cap: 8
		},
		carriers: 2,
		wear: 60,
		appeal: {
			value: -4,
			reach: 3
		}
	},
	bakery: {
		id: "bakery",
		category: "food",
		size: 2,
		half: 12,
		stories: 1,
		roof: "flat",
		bays: 2,
		window: 6,
		topper: "chimney",
		cost: {
			coins: 150,
			materials: {
				planks: 4,
				stone: 4,
				tools: 1
			}
		},
		upkeep: 8,
		workers: 2,
		crew: "citizens",
		unlock: {
			residents: 60,
			citizens: 0
		},
		buildable: !0,
		recipe: {
			input: "flour",
			inputs: 1,
			output: "bread",
			batch: 2,
			seconds: 6
		},
		holds: {
			accepts: ["flour", "bread"],
			cap: 8
		},
		carriers: 2,
		wear: 60,
		hot: !0,
		appeal: {
			value: -4,
			reach: 3
		},
		upgrade: {
			rank: 2,
			cost: {
				coins: 300,
				materials: {
					planks: 6,
					stone: 10,
					tools: 2
				}
			},
			upkeep: 13,
			workers: 3,
			seconds: 4
		}
	}
}, Le = {
	lumberjack: {
		id: "lumberjack",
		category: "gathering",
		size: 2,
		half: 10,
		stories: 1,
		roof: "gable",
		bays: 2,
		window: 4,
		topper: "none",
		cost: {
			coins: 50,
			materials: { planks: 2 }
		},
		upkeep: 3,
		workers: 2,
		crew: "settlers",
		unlock: q,
		buildable: !0,
		recipe: {
			input: null,
			inputs: 0,
			output: "wood",
			batch: 1,
			seconds: 6
		},
		gathers: {
			source: "tree",
			radius: 4
		},
		carriers: 2,
		wear: 60,
		appeal: {
			value: -2,
			reach: 2
		}
	},
	forester: {
		id: "forester",
		category: "gathering",
		size: 2,
		half: 9,
		stories: 1,
		roof: "gable",
		bays: 2,
		window: 4,
		topper: "none",
		cost: {
			coins: 40,
			materials: { planks: 2 }
		},
		upkeep: 2,
		workers: 1,
		crew: "settlers",
		unlock: q,
		buildable: !0,
		plants: {
			what: "tree",
			radius: 3,
			seconds: 6,
			max: 20
		}
	},
	quarry: {
		id: "quarry",
		category: "gathering",
		size: 2,
		half: 10,
		stories: 1,
		roof: "flat",
		bays: 2,
		window: 6,
		topper: "none",
		cost: {
			coins: 80,
			materials: { planks: 4 }
		},
		upkeep: 5,
		workers: 3,
		crew: "settlers",
		unlock: q,
		buildable: !0,
		recipe: {
			input: null,
			inputs: 0,
			output: "stone",
			batch: 1,
			seconds: 8
		},
		gathers: {
			source: "stone",
			radius: 3
		},
		carriers: 2,
		wear: 50,
		dusty: !0,
		appeal: {
			value: -8,
			reach: 4
		},
		upgrade: {
			rank: 2,
			cost: {
				coins: 200,
				materials: {
					planks: 6,
					tools: 2
				}
			},
			upkeep: 8,
			deep: !0,
			appeal: {
				value: -10,
				reach: 4
			}
		}
	},
	mine: {
		id: "mine",
		category: "gathering",
		size: 2,
		half: 10,
		stories: 1,
		roof: "flat",
		bays: 2,
		window: 6,
		topper: "chimney",
		cost: {
			coins: 200,
			materials: {
				planks: 6,
				stone: 4
			}
		},
		upkeep: 6,
		workers: 4,
		crew: "settlers",
		unlock: {
			residents: 0,
			citizens: 10
		},
		buildable: !0,
		recipe: {
			input: null,
			inputs: 0,
			output: "ore",
			batch: 1,
			seconds: 10
		},
		gathers: {
			source: "ore",
			radius: 3
		},
		carriers: 2,
		wear: 50,
		dusty: !0,
		appeal: {
			value: -8,
			reach: 4
		}
	}
}, Re = {
	market: {
		id: "market",
		category: "services",
		size: 2,
		half: 12,
		stories: 1,
		roof: "flat",
		bays: 2,
		window: 6,
		topper: "flag",
		cost: {
			coins: 120,
			materials: {
				planks: 6,
				stone: 2
			}
		},
		upkeep: 6,
		workers: 2,
		crew: "citizens",
		unlock: q,
		buildable: !0,
		holds: {
			accepts: [
				"fish",
				"smoked",
				"bread",
				"cloth",
				"furniture"
			],
			cap: 12
		},
		service: {
			service: "goods",
			seconds: 6,
			range: 18
		},
		appeal: {
			value: 2,
			reach: 3,
			full: 2
		},
		upgrade: {
			rank: 2,
			cost: {
				coins: 400,
				materials: {
					planks: 6,
					stone: 12,
					tools: 2
				}
			},
			upkeep: 12,
			service: {
				seconds: 4,
				range: 26
			},
			appeal: {
				value: 4,
				reach: 4,
				full: 2
			}
		}
	},
	chapel: {
		id: "chapel",
		category: "services",
		size: 2,
		half: 12,
		stories: 2,
		roof: "flat",
		bays: 2,
		window: 6,
		topper: "cupola",
		cost: {
			coins: 200,
			materials: {
				planks: 6,
				stone: 6
			}
		},
		upkeep: 10,
		workers: 1,
		crew: "citizens",
		unlock: {
			residents: 40,
			citizens: 0
		},
		buildable: !0,
		service: {
			service: "faith",
			seconds: 8,
			range: 22
		},
		appeal: {
			value: 4,
			reach: 4,
			full: 2
		},
		upgrade: {
			rank: 2,
			cost: {
				coins: 700,
				materials: {
					planks: 8,
					stone: 20,
					tools: 3
				}
			},
			upkeep: 18,
			service: {
				seconds: 6,
				range: 30
			},
			appeal: {
				value: 6,
				reach: 5,
				full: 3
			}
		}
	},
	firewatch: {
		id: "firewatch",
		category: "services",
		size: 2,
		half: 9,
		stories: 1,
		roof: "gable",
		bays: 2,
		window: 4,
		topper: "none",
		cost: {
			coins: 70,
			materials: { planks: 3 }
		},
		upkeep: 3,
		workers: 2,
		crew: "settlers",
		unlock: q,
		buildable: !0,
		service: {
			service: "fire",
			seconds: 7,
			range: 30
		},
		upgrade: {
			rank: 2,
			cost: {
				coins: 200,
				materials: {
					planks: 6,
					stone: 6,
					tools: 1
				}
			},
			upkeep: 5,
			service: {
				seconds: 5,
				range: 36
			},
			crews: 4
		}
	},
	healer: {
		id: "healer",
		category: "services",
		size: 2,
		half: 10,
		stories: 1,
		roof: "flat",
		bays: 2,
		window: 4,
		topper: "none",
		cost: {
			coins: 110,
			materials: {
				planks: 4,
				stone: 2
			}
		},
		upkeep: 4,
		workers: 1,
		crew: "citizens",
		unlock: {
			residents: 30,
			citizens: 0
		},
		buildable: !0,
		service: {
			service: "health",
			seconds: 8,
			range: 30
		},
		appeal: {
			value: 1,
			reach: 2
		}
	},
	hospital: {
		id: "hospital",
		category: "services",
		size: 3,
		half: 16,
		stories: 2,
		roof: "flat",
		bays: 2,
		window: 6,
		topper: "cupola",
		cost: {
			coins: 400,
			materials: {
				planks: 10,
				stone: 10,
				tools: 2
			}
		},
		upkeep: 10,
		workers: 4,
		crew: "citizens",
		unlock: {
			residents: 0,
			citizens: 40
		},
		buildable: !0,
		service: {
			service: "health",
			seconds: 4,
			range: 40
		},
		appeal: {
			value: 2,
			reach: 3,
			full: 2
		}
	},
	watchhouse: {
		id: "watchhouse",
		category: "services",
		size: 2,
		half: 10,
		stories: 1,
		roof: "flat",
		bays: 2,
		window: 4,
		topper: "flag",
		cost: {
			coins: 100,
			materials: {
				planks: 4,
				stone: 2
			}
		},
		upkeep: 3,
		workers: 2,
		crew: "settlers",
		unlock: {
			residents: 40,
			citizens: 0
		},
		buildable: !0,
		service: {
			service: "order",
			seconds: 8,
			range: 30
		}
	},
	builder: {
		id: "builder",
		category: "services",
		size: 2,
		half: 10,
		stories: 1,
		roof: "gable",
		bays: 2,
		window: 4,
		topper: "none",
		cost: {
			coins: 90,
			materials: { planks: 4 }
		},
		upkeep: 3,
		workers: 2,
		crew: "settlers",
		unlock: q,
		buildable: !0,
		holds: {
			accepts: ["planks", "stone"],
			cap: 6
		},
		service: {
			service: "repair",
			seconds: 8,
			range: 20
		},
		appeal: {
			value: -2,
			reach: 2
		}
	}
}, { townhall: ze, warehouse: Be, granary: Ve, lumberjack: He, forester: Ue, quarry: We, mine: Ge, fishery: Ke, smokehouse: qe, sawmill: Je, smithy: Ye, farm: Xe, mill: Ze, bakery: Qe, sheep: $e, weaver: et, carpenter: tt, market: nt, chapel: rt, firewatch: it, healer: at, hospital: ot, watchhouse: st, builder: ct } = {
	townhall: {
		id: "townhall",
		category: "storage",
		size: 3,
		half: 20,
		stories: 2,
		roof: "flat",
		bays: 2,
		window: 8,
		topper: "flag",
		cost: {
			coins: 0,
			materials: {}
		},
		upkeep: 0,
		workers: 0,
		crew: "settlers",
		unlock: q,
		buildable: !1,
		holds: {
			accepts: "all",
			cap: 100
		},
		carriers: 6,
		service: {
			service: "goods",
			seconds: 8,
			range: 20
		},
		appeal: {
			value: 4,
			reach: 4,
			full: 2
		},
		upgrade: {
			rank: 1,
			cost: {
				coins: 500,
				materials: {
					planks: 30,
					stone: 40,
					tools: 6
				}
			},
			upkeep: 8,
			cap: 200,
			carriers: 8,
			service: {
				seconds: 6,
				range: 26
			},
			appeal: {
				value: 6,
				reach: 5,
				full: 2
			},
			admin: .1,
			next: {
				rank: 2,
				cost: {
					coins: 1200,
					materials: {
						planks: 50,
						stone: 80,
						tools: 15,
						cloth: 20
					}
				},
				upkeep: 16,
				cap: 300,
				carriers: 10,
				service: {
					seconds: 5,
					range: 32
				},
				appeal: {
					value: 8,
					reach: 6,
					full: 3
				},
				admin: .2
			}
		}
	},
	warehouse: {
		id: "warehouse",
		category: "storage",
		size: 3,
		half: 18,
		stories: 1,
		roof: "flat",
		bays: 3,
		window: 6,
		topper: "crates",
		cost: {
			coins: 150,
			materials: {
				planks: 8,
				stone: 4
			}
		},
		upkeep: 6,
		workers: 2,
		crew: "settlers",
		unlock: q,
		buildable: !0,
		holds: {
			accepts: "all",
			cap: 50
		},
		carriers: 4,
		appeal: {
			value: -2,
			reach: 2
		},
		upgrade: {
			rank: 1,
			cost: {
				coins: 200,
				materials: {
					planks: 10,
					stone: 10
				}
			},
			upkeep: 10,
			cap: 120,
			carriers: 6
		}
	},
	granary: {
		id: "granary",
		category: "storage",
		size: 2,
		half: 11,
		stories: 2,
		roof: "flat",
		bays: 2,
		window: 4,
		topper: "none",
		cost: {
			coins: 120,
			materials: {
				planks: 6,
				stone: 2
			}
		},
		upkeep: 4,
		workers: 1,
		crew: "settlers",
		unlock: {
			residents: 20,
			citizens: 0
		},
		buildable: !0,
		holds: {
			accepts: [
				"fish",
				"smoked",
				"bread",
				"wheat",
				"flour"
			],
			cap: 60
		},
		carriers: 3,
		keeps: 5,
		appeal: {
			value: -2,
			reach: 2
		}
	},
	...Le,
	...Fe,
	...Ie,
	...Re
}, lt = {
	townhall: ze,
	warehouse: Be,
	granary: Ve,
	lumberjack: He,
	forester: Ue,
	quarry: We,
	mine: Ge,
	fishery: Ke,
	smokehouse: qe,
	sawmill: Je,
	smithy: Ye,
	farm: Xe,
	mill: Ze,
	bakery: Qe,
	sheep: $e,
	weaver: et,
	carpenter: tt,
	market: nt,
	chapel: rt,
	firewatch: it,
	healer: at,
	hospital: ot,
	watchhouse: st,
	builder: ct
}, ut = [
	"warehouse",
	"granary",
	"lumberjack",
	"forester",
	"quarry",
	"mine",
	"sawmill",
	"smithy",
	"sheep",
	"weaver",
	"carpenter",
	"fishery",
	"smokehouse",
	"farm",
	"mill",
	"bakery",
	"market",
	"chapel",
	"firewatch",
	"healer",
	"hospital",
	"watchhouse",
	"builder"
], dt = [
	"lawn",
	"flowers",
	"path",
	"square"
], ft = [
	"lamp",
	"fountain",
	"statue"
], pt = {
	lawn: {
		cost: {
			coins: 2,
			materials: {}
		},
		upkeep: .05,
		beauty: .25,
		unlock: q
	},
	flowers: {
		cost: {
			coins: 5,
			materials: {}
		},
		upkeep: .15,
		beauty: .75,
		unlock: q
	},
	path: {
		cost: {
			coins: 3,
			materials: {}
		},
		upkeep: .05,
		beauty: .25,
		unlock: q
	},
	square: {
		cost: {
			coins: 3,
			materials: { stone: 1 }
		},
		upkeep: .05,
		beauty: .25,
		unlock: q
	}
}, mt = {
	lamp: {
		cost: {
			coins: 12,
			materials: { tools: 1 }
		},
		upkeep: .2,
		beauty: 1.5,
		unlock: q
	},
	fountain: {
		cost: {
			coins: 70,
			materials: { stone: 3 }
		},
		upkeep: 2,
		beauty: 4,
		unlock: {
			residents: 30,
			citizens: 0
		}
	},
	statue: {
		cost: {
			coins: 160,
			materials: { stone: 6 }
		},
		upkeep: 3,
		beauty: 5,
		unlock: {
			residents: 0,
			citizens: 20
		}
	}
}, ht = {
	groundMost: 4,
	cellsPerProp: 2,
	repeat: .5,
	entrance: 1.5,
	entrances: 2,
	most: 15,
	others: .5,
	reach: [
		2,
		6,
		5
	]
}, gt = {
	half: 5,
	cost: {
		coins: 15,
		materials: { planks: 1 }
	},
	tiers: {
		1: {
			residents: 4,
			tax: 2.5,
			height: 24,
			needs: ["food"],
			appeal: -100,
			rise: {
				coins: 0,
				materials: {}
			}
		},
		2: {
			residents: 8,
			tax: 5,
			height: 46,
			needs: [
				"bread",
				"cloth",
				"faith"
			],
			appeal: 5,
			rise: {
				coins: 35,
				materials: {
					planks: 4,
					stone: 2
				}
			}
		},
		3: {
			residents: 12,
			tax: 7,
			height: 68,
			needs: [
				"bread",
				"cloth",
				"faith",
				"furniture"
			],
			appeal: 12,
			rise: {
				coins: 45,
				materials: {
					planks: 4,
					stone: 4,
					tools: 1,
					furniture: 2
				}
			}
		}
	},
	settle: R(B, 3).steps,
	lasts: {
		food: R(B, 90).steps,
		bread: R(B, 120).steps,
		cloth: R(B, 240).steps,
		faith: R(B, 180).steps,
		furniture: R(B, 300).steps
	},
	squalid: -5,
	street: {
		room: 12,
		roomLeast: .5,
		tax: 40,
		taxMost: .25
	},
	breadBonus: .5,
	staple: "bread",
	perMeal: 4,
	taxFlight: {
		linear: .3,
		square: .2,
		citizens: .6
	}
}, _t = (e) => e === 1 ? "settlers" : "citizens", vt = .75, yt = {
	water: {
		value: 2,
		reach: 2
	},
	forest: {
		value: 2,
		reach: 2
	},
	paved: {
		value: 1,
		reach: 1
	},
	ruin: {
		value: -3,
		reach: 2
	},
	worn: {
		value: -2,
		reach: 1
	},
	citizens: {
		value: 1,
		reach: 1
	},
	burghers: {
		value: 2,
		reach: 1
	},
	homesMost: 3,
	every: 30,
	floor: -30,
	ceiling: 40
}, bt = {
	coins: 3,
	stone: 1
}, xt = 1.5, St = 1e4, Ct = {
	warn: 5e3,
	kept: 5e3,
	pace: [.75, 1.25],
	fire: {
		wooden: 6,
		stone: 4,
		building: 2,
		hot: 10,
		near: 6,
		reach: 2,
		crowded: 3,
		worn: 6,
		winter: 6,
		burns: R(B, 20).steps,
		catches: .03,
		spread: .12,
		crews: 2
	},
	health: {
		base: 3,
		hungry: 6,
		crowded: 3,
		squalid: 4,
		dust: 6,
		reach: 3,
		water: 3,
		lasts: R(B, 60).steps,
		sickly: .5,
		spreads: .04,
		contagion: 3e3
	},
	order: {
		base: 3,
		unrest: 8,
		squalid: 4,
		vacant: 4,
		wealth: 3,
		coins: 10,
		share: .02,
		most: 80,
		goods: 4,
		after: 3e3
	}
}, wt = 1e3, Tt = {
	every: R(B, 4).steps,
	mend: 650,
	worn: 500
}, Et = {
	tree: R(B, 40).steps,
	field: R(B, 20).steps
}, Dt = R(B, 90).steps, Ot = R(B, 40).steps, kt = [
	"small",
	"medium",
	"large"
], At = [
	"rich",
	"fair",
	"harsh"
], jt = {
	small: {
		radius: 14,
		goal: {
			residents: 180,
			income: 100
		}
	},
	medium: {
		radius: 19,
		goal: {
			residents: 320,
			income: 150
		}
	},
	large: {
		radius: 25,
		goal: {
			residents: 520,
			income: 200
		}
	}
}, Mt = {
	rich: {
		forests: 7,
		stone: 4.5,
		ore: 3,
		rock: 40,
		lakes: 2,
		coins: 1250,
		stock: U({
			wood: 15,
			planks: 50,
			stone: 24,
			tools: 10,
			fish: 30
		})
	},
	fair: {
		forests: 5.5,
		stone: 3,
		ore: 2,
		rock: 32,
		lakes: 2,
		coins: 1100,
		stock: U({
			wood: 10,
			planks: 40,
			stone: 16,
			tools: 10,
			fish: 20
		})
	},
	harsh: {
		forests: 4,
		stone: 2,
		ore: 1,
		rock: 24,
		lakes: 1,
		coins: 950,
		stock: U({
			wood: 10,
			planks: 30,
			stone: 12,
			tools: 8,
			fish: 15
		})
	}
}, Nt = (e) => ({
	size: "medium",
	term: 60,
	land: "fair",
	seed: e
}), J = .3, Pt = [
	"mild",
	"normal",
	"hard"
], Ft = {
	mild: {
		share: J,
		fishing: .75,
		heating: !1,
		chance: .3
	},
	normal: {
		share: J,
		fishing: .5,
		heating: !1,
		chance: .45
	},
	hard: {
		share: J * 1.5,
		fishing: .4,
		heating: !0,
		chance: .25
	}
}, It = R(B, 60).steps, Lt = R(B, 2.4).steps, Rt = R(B, 10).steps, zt = [
	50,
	75,
	100,
	125,
	150,
	200
], Bt = {
	perResident: .125,
	growth: 490
}, Vt = {
	base: 10,
	needs: [-35, 30],
	perTaxPoint: .6,
	debt: -20,
	snub: -20,
	winterHunger: -10,
	step: 2,
	grudge: {
		above: 125,
		perPoint: .05,
		decay: 5,
		most: 300
	}
}, Ht = {
	perTerm: 9,
	window: .6,
	share: [.25, .6],
	room: .6,
	reward: 1.3,
	fine: 1,
	bonus: 25,
	memory: 4,
	patience: 3
}, Ut = {
	floor: 30,
	ceiling: 250,
	perUnit: 1,
	perBought: 3,
	markup: 1.5,
	calms: 30
}, Wt = .25, Gt = {
	fee: .1,
	back: .5
}, Y = {
	hold: 2,
	debt: 3,
	revolt: 2,
	revoltAt: -50,
	abandon: .15,
	peak: 40,
	citizens: .3,
	approval: 15
}, Kt = [
	{
		residents: 0,
		income: 0,
		citizens: 0,
		burghers: 0,
		approval: 0,
		hall: 0,
		reward: 0
	},
	{
		residents: .35,
		income: .3,
		citizens: .1,
		burghers: 0,
		approval: 0,
		hall: 0,
		reward: 300
	},
	{
		residents: 1,
		income: 1,
		citizens: Y.citizens,
		burghers: 0,
		approval: Y.approval,
		hall: 0,
		reward: 800
	},
	{
		residents: 1.5,
		income: 1.5,
		citizens: .5,
		burghers: .15,
		approval: 25,
		hall: 1,
		reward: 1500
	}
], qt = R(B, 15).steps, Jt = {
	select: {
		icon: "select",
		key: "S",
		action: { tool: "select" }
	},
	road: {
		icon: "road",
		key: "R",
		action: { tool: "road" }
	},
	pave: {
		icon: "pave",
		key: "P",
		action: { tool: "pave" }
	},
	homes: {
		icon: "homes",
		key: "H",
		action: { tool: "home" }
	},
	build: {
		icon: "build",
		key: "B",
		action: { menu: "build" }
	},
	bulldoze: {
		icon: "bulldoze",
		key: "X",
		action: { tool: "bulldoze" }
	},
	town: {
		icon: "town",
		key: "T",
		action: { menu: "town" }
	},
	speed: {
		icon: "clock",
		action: { clock: "speed" }
	},
	pause: {
		icon: "pause",
		key: "space",
		action: { clock: "pause" }
	}
}, Yt = {
	appeal: {
		icon: "appeal",
		key: "D"
	},
	workers: {
		icon: "workers",
		key: "W"
	},
	fire: {
		icon: "fire",
		key: "F"
	},
	health: {
		icon: "health",
		key: "A"
	},
	order: {
		icon: "order",
		key: "O"
	},
	condition: {
		icon: "condition",
		key: "C"
	}
}, Xt = (e, t = !1) => `[coins:${Z(e, t)}]`, X = (e, t = !1) => `[rate:${Z(e, t)}]`, Zt = (e, t) => `[amount:${e}:${t}]`, Qt = (e, t) => t === void 0 ? `[kind:${e}]` : `[kind:${e}|${Q(t)}]`, $t = (e, t) => t === void 0 ? `[good:${e}]` : `[good:${e}|${Q(t)}]`, en = (e) => `[${e}]`, tn = (e) => `[view:${e}]`, nn = (e, t) => `{${e}|${t}}`, Z = (e, t) => t && e > 0 ? `+${e}` : `${e}`, Q = (e) => e.replace(/[\]|]/g, ""), rn = (e) => W.includes(e), $ = (e) => V.includes(e), an = (e) => e in Jt, on = (e) => e in Yt, sn = /\[([a-z]+)(?::([^\]|]*))?(?:\|([^\]]*))?\]|\(([A-Z]|space)\)/g, cn = /^([+-]?)(\d+(?:\.\d+)?)$/, ln = (e, t, n) => {
	if (t === void 0) return n === void 0 && an(e) ? {
		type: "command",
		command: e
	} : null;
	switch (e) {
		case "coins":
		case "rate": {
			let n = cn.exec(t);
			return n ? {
				type: e,
				n: Number(`${n[1]}${n[2]}`),
				signed: n[1] !== ""
			} : null;
		}
		case "amount": {
			let [e = "", n = ""] = t.split(":");
			return $(e) && /^\d+$/.test(n) ? {
				type: "amount",
				good: e,
				n: Number(n)
			} : null;
		}
		case "kind": return rn(t) ? {
			type: "kind",
			kind: t,
			shown: n ?? null
		} : null;
		case "good": return $(t) ? {
			type: "good",
			good: t,
			shown: n ?? null
		} : null;
		case "view": return n === void 0 && on(t) ? {
			type: "view",
			view: t
		} : null;
		default: return null;
	}
}, un = (e) => {
	let t = [], n = 0, r = (r) => {
		r > n && t.push({
			type: "text",
			text: e.slice(n, r)
		});
	};
	for (let i of e.matchAll(sn)) {
		let [e, a, o, s, c] = i, l = c === void 0 ? ln(a, o, s) : {
			type: "key",
			key: c
		};
		l && (r(i.index), t.push(l), n = i.index + e.length);
	}
	return r(e.length), t;
}, dn = (e, t, n) => e[t](n);
function fn(e, t) {
	return dn(e, t._tag, t);
}
export { Pe as $, kt as A, k as At, yt as B, ie as Bt, Dt as C, x as Ct, Nt as D, D as Dt, It as E, A as Et, St as F, de as Ft, pt as G, c as Gt, _t as H, fe as Ht, Tt as I, le as It, mt as J, f as Jt, ht as K, s as Kt, Ct as L, se as Lt, Pt as M, me as Mt, Ft as N, O as Nt, At as O, S as Ot, wt as P, ue as Pt, je as Q, n as Qt, xt as R, ce as Rt, Gt as S, F as St, Ot as T, E as Tt, gt as U, oe as Ut, vt as V, ae as Vt, dt as W, te as Wt, lt as X, a as Xt, ut as Y, l as Yt, K as Z, r as Zt, Ht as _, ye as _t, nn as a, Ne as at, Vt as b, P as bt, un as c, U as ct, Lt as d, V as dt, Oe as et, qt as f, be as ft, Bt as g, xe as gt, zt as h, Se as ht, en as i, G as it, jt as j, C as jt, Mt as k, T as kt, X as l, Ce as lt, Wt as m, Ee as mt, Zt as n, Ae as nt, $t as o, Me as ot, Rt as p, we as pt, ft as q, u as qt, Xt as r, ke as rt, Qt as s, De as st, fn as t, W as tt, tn as u, Te as ut, Y as v, B as vt, Et as w, w as wt, Kt as x, M as xt, Ut as y, _e as yt, bt as z, re as zt };
