import { Q as e, ct as t, dt as n, ft as r, lt as i, ut as a } from "./CanvasPool-RJBcaXow.js";
import { E as o, M as s } from "./RenderTargetSystem-DKLUHpoE.js";
// node_modules/.pnpm/pixi.js@8.23.0_patch_hash=4_807df6236ee931916f34289bbf0c7771/node_modules/pixi.js/lib/rendering/renderers/shared/shader/UboSystem.mjs
var c = class {
	constructor(e) {
		this._syncFunctionHash = /* @__PURE__ */ Object.create(null), this._adaptor = e, this._systemCheck();
	}
	_systemCheck() {
		if (!s()) throw Error("Current environment does not allow unsafe-eval, please use pixi.js/unsafe-eval module to enable support.");
	}
	ensureUniformGroup(e) {
		let t = this.getUniformGroupData(e);
		e.buffer ||= new i({
			data: new Float32Array(t.layout.size / 4),
			usage: a.UNIFORM | a.COPY_DST
		});
	}
	getUniformGroupData(e) {
		return this._syncFunctionHash[e._signature] || this._initUniformGroup(e);
	}
	_initUniformGroup(e) {
		let t = e._signature, n = this._syncFunctionHash[t];
		if (!n) {
			let r = Object.keys(e.uniformStructures).map((t) => e.uniformStructures[t]), i = this._adaptor.createUboElements(r), a = this._generateUboSync(i.uboElements);
			n = this._syncFunctionHash[t] = {
				layout: i,
				syncFunction: a
			};
		}
		return this._syncFunctionHash[t];
	}
	_generateUboSync(e) {
		return this._adaptor.generateUboSync(e);
	}
	syncUniformGroup(e, t, n) {
		let r = this.getUniformGroupData(e);
		e.buffer ||= new i({
			data: new Float32Array(r.layout.size / 4),
			usage: a.UNIFORM | a.COPY_DST
		});
		let o = null;
		return t || (t = e.buffer.data, o = e.buffer.dataInt32), n ||= 0, r.syncFunction(e.uniforms, t, o, n), !0;
	}
	updateUniformGroup(e) {
		if (e.isStatic && !e._dirtyId) return !1;
		e._dirtyId = 0;
		let t = this.syncUniformGroup(e);
		return e.buffer.update(), t;
	}
	destroy() {
		this._syncFunctionHash = null;
	}
}, l = [
	{
		type: "mat3x3<f32>",
		test: (e) => e.value.a !== void 0,
		ubo: "\n            var matrix = uv[name].toArray(true);\n            data[offset] = matrix[0];\n            data[offset + 1] = matrix[1];\n            data[offset + 2] = matrix[2];\n            data[offset + 4] = matrix[3];\n            data[offset + 5] = matrix[4];\n            data[offset + 6] = matrix[5];\n            data[offset + 8] = matrix[6];\n            data[offset + 9] = matrix[7];\n            data[offset + 10] = matrix[8];\n        ",
		uniform: "\n            gl.uniformMatrix3fv(ud[name].location, false, uv[name].toArray(true));\n        "
	},
	{
		type: "vec4<f32>",
		test: (e) => e.type === "vec4<f32>" && e.size === 1 && e.value.width !== void 0,
		ubo: "\n            v = uv[name];\n            data[offset] = v.x;\n            data[offset + 1] = v.y;\n            data[offset + 2] = v.width;\n            data[offset + 3] = v.height;\n        ",
		uniform: "\n            cv = ud[name].value;\n            v = uv[name];\n            if (cv[0] !== v.x || cv[1] !== v.y || cv[2] !== v.width || cv[3] !== v.height) {\n                cv[0] = v.x;\n                cv[1] = v.y;\n                cv[2] = v.width;\n                cv[3] = v.height;\n                gl.uniform4f(ud[name].location, v.x, v.y, v.width, v.height);\n            }\n        "
	},
	{
		type: "vec2<f32>",
		test: (e) => e.type === "vec2<f32>" && e.size === 1 && e.value.x !== void 0,
		ubo: "\n            v = uv[name];\n            data[offset] = v.x;\n            data[offset + 1] = v.y;\n        ",
		uniform: "\n            cv = ud[name].value;\n            v = uv[name];\n            if (cv[0] !== v.x || cv[1] !== v.y) {\n                cv[0] = v.x;\n                cv[1] = v.y;\n                gl.uniform2f(ud[name].location, v.x, v.y);\n            }\n        "
	},
	{
		type: "vec4<f32>",
		test: (e) => e.type === "vec4<f32>" && e.size === 1 && e.value.red !== void 0,
		ubo: "\n            v = uv[name];\n            data[offset] = v.red;\n            data[offset + 1] = v.green;\n            data[offset + 2] = v.blue;\n            data[offset + 3] = v.alpha;\n        ",
		uniform: "\n            cv = ud[name].value;\n            v = uv[name];\n            if (cv[0] !== v.red || cv[1] !== v.green || cv[2] !== v.blue || cv[3] !== v.alpha) {\n                cv[0] = v.red;\n                cv[1] = v.green;\n                cv[2] = v.blue;\n                cv[3] = v.alpha;\n                gl.uniform4f(ud[name].location, v.red, v.green, v.blue, v.alpha);\n            }\n        "
	},
	{
		type: "vec3<f32>",
		test: (e) => e.type === "vec3<f32>" && e.size === 1 && e.value.red !== void 0,
		ubo: "\n            v = uv[name];\n            data[offset] = v.red;\n            data[offset + 1] = v.green;\n            data[offset + 2] = v.blue;\n        ",
		uniform: "\n            cv = ud[name].value;\n            v = uv[name];\n            if (cv[0] !== v.red || cv[1] !== v.green || cv[2] !== v.blue) {\n                cv[0] = v.red;\n                cv[1] = v.green;\n                cv[2] = v.blue;\n                gl.uniform3f(ud[name].location, v.red, v.green, v.blue);\n            }\n        "
	}
];
// node_modules/.pnpm/pixi.js@8.23.0_patch_hash=4_807df6236ee931916f34289bbf0c7771/node_modules/pixi.js/lib/rendering/renderers/shared/shader/utils/compileBufferSync.mjs
function u(e, t, n) {
	let r = ["\n        var v = null;\n        var v2 = null;\n        var t = 0;\n        var index = 0;\n        var name = null;\n        var arrayOffset = null;\n    "], i = 0;
	for (let a = 0; a < e.length; a++) {
		let o = e[a], s = o.data.name, c = !1, u = 0;
		for (let e = 0; e < l.length; e++) if (l[e].test(o.data)) {
			u = o.offset / 4, r.push(`name = "${s}";`, `offset += ${u - i};`, l[e].ubo), c = !0;
			break;
		}
		if (!c) {
			if (o.data.size > 1) u = o.offset / 4, r.push(n(o, u - i));
			else {
				let e = t[o.data.type];
				u = o.offset / 4, r.push(`
                    v = uv.${s};
                    offset += ${u - i};
                    ${e};
                `);
			}
		}
		i = u;
	}
	let a = r.join("\n");
	return Function("uv", "data", "dataInt32", "offset", a);
}
// node_modules/.pnpm/pixi.js@8.23.0_patch_hash=4_807df6236ee931916f34289bbf0c7771/node_modules/pixi.js/lib/rendering/renderers/shared/shader/utils/uboSyncFunctions.mjs
function d(e, t) {
	return `
        for (let i = 0; i < ${e * t}; i++) {
            data[offset + (((i / ${e})|0) * 4) + (i % ${e})] = v[i];
        }
    `;
}
var f = {
	f32: "\n        data[offset] = v;",
	i32: "\n        dataInt32[offset] = v;",
	u32: "\n        dataInt32[offset] = v;",
	"vec2<f32>": "\n        data[offset] = v[0];\n        data[offset + 1] = v[1];",
	"vec3<f32>": "\n        data[offset] = v[0];\n        data[offset + 1] = v[1];\n        data[offset + 2] = v[2];",
	"vec4<f32>": "\n        data[offset] = v[0];\n        data[offset + 1] = v[1];\n        data[offset + 2] = v[2];\n        data[offset + 3] = v[3];",
	"vec2<i32>": "\n        dataInt32[offset] = v[0];\n        dataInt32[offset + 1] = v[1];",
	"vec3<i32>": "\n        dataInt32[offset] = v[0];\n        dataInt32[offset + 1] = v[1];\n        dataInt32[offset + 2] = v[2];",
	"vec4<i32>": "\n        dataInt32[offset] = v[0];\n        dataInt32[offset + 1] = v[1];\n        dataInt32[offset + 2] = v[2];\n        dataInt32[offset + 3] = v[3];",
	"vec2<u32>": "\n        dataInt32[offset] = v[0];\n        dataInt32[offset + 1] = v[1];",
	"vec3<u32>": "\n        dataInt32[offset] = v[0];\n        dataInt32[offset + 1] = v[1];\n        dataInt32[offset + 2] = v[2];",
	"vec4<u32>": "\n        dataInt32[offset] = v[0];\n        dataInt32[offset + 1] = v[1];\n        dataInt32[offset + 2] = v[2];\n        dataInt32[offset + 3] = v[3];",
	"mat2x2<f32>": "\n        data[offset] = v[0];\n        data[offset + 1] = v[1];\n        data[offset + 4] = v[2];\n        data[offset + 5] = v[3];",
	"mat3x3<f32>": "\n        data[offset] = v[0];\n        data[offset + 1] = v[1];\n        data[offset + 2] = v[2];\n        data[offset + 4] = v[3];\n        data[offset + 5] = v[4];\n        data[offset + 6] = v[5];\n        data[offset + 8] = v[6];\n        data[offset + 9] = v[7];\n        data[offset + 10] = v[8];",
	"mat4x4<f32>": "\n        for (let i = 0; i < 16; i++) {\n            data[offset + i] = v[i];\n        }",
	"mat3x2<f32>": d(3, 2),
	"mat4x2<f32>": d(4, 2),
	"mat2x3<f32>": d(2, 3),
	"mat4x3<f32>": d(4, 3),
	"mat2x4<f32>": d(2, 4),
	"mat3x4<f32>": d(3, 4)
}, p = {
	...f,
	"mat2x2<f32>": "\n        data[offset] = v[0];\n        data[offset + 1] = v[1];\n        data[offset + 2] = v[2];\n        data[offset + 3] = v[3];\n    "
}, m = class extends r {
	constructor({ buffer: e, offset: t, size: r, watch: i = !0 }) {
		super(), this.uid = n("buffer"), this._resourceType = "bufferResource", this._resourceId = n("resource"), this._bufferResource = !0, this.destroyed = !1, this.buffer = e, this.offset = t | 0, this.size = r, this.watch = i, i && this.buffer.on("change", this.onBufferChange, this);
	}
	get _gcLastUsed() {
		return this.buffer?._gcLastUsed ?? -1;
	}
	set _gcLastUsed(e) {
		this.buffer && (this.buffer._gcLastUsed = e);
	}
	onBufferChange() {
		this._resourceId = n("resource"), this.emit("change", this);
	}
	destroy(e = !1) {
		this.destroyed = !0, e && this.buffer.destroy(), this.emit("change", this), this.watch && this.buffer.off("change", this.onBufferChange, this), this.buffer = null, this.removeAllListeners();
	}
}, h = {
	name: "local-uniform-bit",
	vertex: {
		header: "\n\n            struct LocalUniforms {\n                uTransformMatrix:mat3x3<f32>,\n                uColor:vec4<f32>,\n                uRound:f32,\n            }\n\n            @group(1) @binding(0) var<uniform> localUniforms : LocalUniforms;\n        ",
		main: "\n            vColor *= localUniforms.uColor;\n            modelMatrix *= localUniforms.uTransformMatrix;\n        ",
		end: "\n            if(localUniforms.uRound == 1)\n            {\n                vPosition = vec4(roundPixels(vPosition.xy, globalUniforms.uResolution), vPosition.zw);\n            }\n        "
	}
}, g = {
	...h,
	vertex: {
		...h.vertex,
		header: h.vertex.header.replace("group(1)", "group(2)")
	}
}, _ = {
	name: "local-uniform-bit",
	vertex: {
		header: "\n\n            uniform mat3 uTransformMatrix;\n            uniform vec4 uColor;\n            uniform float uRound;\n        ",
		main: "\n            vColor *= uColor;\n            modelMatrix = uTransformMatrix;\n        ",
		end: "\n            if(uRound == 1.)\n            {\n                gl_Position.xy = roundPixels(gl_Position.xy, uResolution);\n            }\n        "
	}
}, v = {
	name: "texture-bit",
	vertex: {
		header: "\n\n        struct TextureUniforms {\n            uTextureMatrix:mat3x3<f32>,\n        }\n\n        @group(2) @binding(2) var<uniform> textureUniforms : TextureUniforms;\n        ",
		main: "\n            uv = (textureUniforms.uTextureMatrix * vec3(uv, 1.0)).xy;\n        "
	},
	fragment: {
		header: "\n            @group(2) @binding(0) var uTexture: texture_2d<f32>;\n            @group(2) @binding(1) var uSampler: sampler;\n\n\n        ",
		main: "\n            outColor = textureSample(uTexture, uSampler, vUV);\n        "
	}
}, y = {
	name: "texture-bit",
	vertex: {
		header: "\n            uniform mat3 uTextureMatrix;\n        ",
		main: "\n            uv = (uTextureMatrix * vec3(uv, 1.0)).xy;\n        "
	},
	fragment: {
		header: "\n        uniform sampler2D uTexture;\n\n\n        ",
		main: "\n            outColor = texture(uTexture, vUV);\n        "
	}
};
// node_modules/.pnpm/pixi.js@8.23.0_patch_hash=4_807df6236ee931916f34289bbf0c7771/node_modules/pixi.js/lib/rendering/renderers/gl/shader/program/ensureAttributes.mjs
function b(e, n) {
	for (let r in e.attributes) {
		let i = e.attributes[r], a = n[r];
		a ? (i.format ??= a.format, i.offset ??= a.offset, i.instance ??= a.instance) : i.format || t(`Attribute ${r} is not present in the shader, but is present in the geometry. Unable to infer attribute details.`);
	}
	x(e);
}
function x(t) {
	let { buffers: n, attributes: r } = t, i = {}, a = {};
	for (let e in n) {
		let t = n[e];
		i[t.uid] = 0, a[t.uid] = 0;
	}
	for (let t in r) {
		let n = r[t];
		i[n.buffer.uid] += e(n.format).stride;
	}
	for (let t in r) {
		let n = r[t];
		n.stride ??= i[n.buffer.uid], n.start ??= a[n.buffer.uid], a[n.buffer.uid] += e(n.format).stride;
	}
}
// node_modules/.pnpm/pixi.js@8.23.0_patch_hash=4_807df6236ee931916f34289bbf0c7771/node_modules/pixi.js/lib/rendering/renderers/gpu/state/GpuStencilModesToPixi.mjs
var S = [];
S[o.NONE] = void 0, S[o.DISABLED] = {
	stencilWriteMask: 0,
	stencilReadMask: 0
}, S[o.RENDERING_MASK_ADD] = {
	stencilFront: {
		compare: "equal",
		passOp: "increment-clamp"
	},
	stencilBack: {
		compare: "equal",
		passOp: "increment-clamp"
	}
}, S[o.RENDERING_MASK_REMOVE] = {
	stencilFront: {
		compare: "equal",
		passOp: "decrement-clamp"
	},
	stencilBack: {
		compare: "equal",
		passOp: "decrement-clamp"
	}
}, S[o.MASK_ACTIVE] = {
	stencilWriteMask: 0,
	stencilFront: {
		compare: "equal",
		passOp: "keep"
	},
	stencilBack: {
		compare: "equal",
		passOp: "keep"
	}
}, S[o.INVERSE_MASK_ACTIVE] = {
	stencilWriteMask: 0,
	stencilFront: {
		compare: "not-equal",
		passOp: "keep"
	},
	stencilBack: {
		compare: "not-equal",
		passOp: "keep"
	}
};
// node_modules/.pnpm/pixi.js@8.23.0_patch_hash=4_807df6236ee931916f34289bbf0c7771/node_modules/pixi.js/lib/rendering/renderers/shared/texture/utils/getTexelRangeRects.mjs
function C(e, t, n, r, i) {
	if (e = Math.max(0, e), t = Math.min(t, n * r), e >= t) return 0;
	let a = Math.floor(e / n), o = e - a * n, s = Math.floor(t / n), c = t - s * n;
	if (a === s) return i[0].set(o, a, c - o, 1), 1;
	let l = 0, u = a;
	return o > 0 && (i[l++].set(o, a, n - o, 1), u++), s > u && i[l++].set(0, u, n, s - u), c > 0 && i[l++].set(0, s, c, 1), l;
}
export { y as a, g as c, p as d, u as f, v as i, m as l, c as m, S as n, h as o, l as p, b as r, _ as s, C as t, f as u };
