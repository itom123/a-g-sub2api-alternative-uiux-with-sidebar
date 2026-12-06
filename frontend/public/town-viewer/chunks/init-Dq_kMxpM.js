import { B as e, E as t, T as n, c as r, ct as i, l as a, mt as o, n as s, ot as c, p as l, pt as u, q as d, s as f, t as p, x as m } from "./CanvasPool-RJBcaXow.js";
import { t as h } from "./canvasUtils-DFTMvPdT.js";
// node_modules/.pnpm/pixi.js@8.23.0_patch_hash=4_807df6236ee931916f34289bbf0c7771/node_modules/pixi.js/lib/scene/container/bounds/getRenderableBounds.mjs
var g = new d();
function _(e, t) {
	t.clear();
	let n = t.matrix;
	for (let n = 0; n < e.length; n++) {
		let r = e[n];
		if (r.globalDisplayStatus < 7) continue;
		let i = r.renderGroup ?? r.parentRenderGroup;
		t.matrix = i?.isCachedAsTexture ? g.copyFrom(i.textureOffsetInverseTransform).append(r.worldTransform) : i?._parentCacheAsTextureRenderGroup ? g.copyFrom(i._parentCacheAsTextureRenderGroup.inverseWorldTransform).append(r.groupTransform) : r.worldTransform, t.addBounds(r.bounds);
	}
	return t.matrix = n, t;
}
// node_modules/.pnpm/pixi.js@8.23.0_patch_hash=4_807df6236ee931916f34289bbf0c7771/node_modules/pixi.js/lib/scene/text/utils/getPo2TextureFromSource.mjs
var v = new e();
function y(e, t, r, i, a = !1, o) {
	let s = v;
	s.minX = 0, s.minY = 0, s.maxX = e.width / i | 0, s.maxY = e.height / i | 0;
	let c = n.getOptimalTexture({
		width: s.width,
		height: s.height,
		resolution: i,
		autoGenerateMipmaps: a,
		scaleMode: o
	});
	return c.source.uploadMethodId = "image", c.source.resource = e, c.source.alphaMode = "premultiply-alpha-on-upload", c.frame.width = t / i, c.frame.height = r / i, c.source.emit("update", c.source), c.updateUvs(), c;
}
// node_modules/.pnpm/pixi.js@8.23.0_patch_hash=4_807df6236ee931916f34289bbf0c7771/node_modules/pixi.js/lib/filters/CanvasFilterSystem.mjs
function b(e) {
	return typeof e.getCanvasFilterString == "function";
}
var x = class {
	constructor() {
		this.skip = !1, this.useClip = !1, this.filters = null, this.container = null, this.bounds = new e(), this.cssFilterString = "";
	}
}, S = class {
	constructor(e) {
		this._filterStack = [], this._filterStackIndex = 0, this._savedStates = [], this._alphaMultiplier = 1, this._warnedFilterTypes = /* @__PURE__ */ new Set(), this.renderer = e;
	}
	push(e) {
		let t = this._pushFilterFrame(), n = e.filterEffect.filters;
		if (t.skip = !1, t.useClip = !1, t.filters = n, t.container = e.container, t.cssFilterString = "", n.every((e) => !e.enabled)) {
			t.skip = !0;
			return;
		}
		let r = [];
		for (let e of n) {
			if (!e.enabled) continue;
			if (!b(e)) {
				this._warnUnsupportedFilter(e);
				continue;
			}
			let t = e.getCanvasFilterString();
			t === null ? this._warnUnsupportedFilter(e) : t && r.push(t);
		}
		if (r.length === 0) {
			t.skip = !0;
			return;
		}
		t.cssFilterString = r.join(" "), this._calculateFilterArea(e, t.bounds), t.useClip = !!e.filterEffect.filterArea;
		let i = this.renderer.canvasContext.activeContext, a = i.filter || "none";
		if (this._savedStates.push({
			filter: a,
			alphaMultiplier: this._alphaMultiplier
		}), t.useClip && Number.isFinite(t.bounds.width) && Number.isFinite(t.bounds.height) && t.bounds.width > 0 && t.bounds.height > 0) {
			let e = this.renderer.canvasContext.activeResolution || 1;
			i.save(), i.setTransform(1, 0, 0, 1, 0, 0), i.beginPath(), i.rect(t.bounds.x * e, t.bounds.y * e, t.bounds.width * e, t.bounds.height * e), i.clip();
		} else t.useClip = !1;
		t.cssFilterString && (i.filter = a === "none" ? t.cssFilterString : `${a} ${t.cssFilterString}`);
	}
	pop() {
		let e = this._popFilterFrame();
		if (e.skip) return;
		let t = this._savedStates.pop();
		if (!t) return;
		let n = this.renderer.canvasContext.activeContext;
		e.useClip ? n.restore() : n.filter = t.filter, this._alphaMultiplier = t.alphaMultiplier;
	}
	generateFilteredTexture({ texture: e, filters: t }) {
		if (!t?.length || t.every((e) => !e.enabled)) return e;
		let n = [];
		for (let e of t) {
			if (!e.enabled) continue;
			if (!b(e)) {
				this._warnUnsupportedFilter(e);
				continue;
			}
			let t = e.getCanvasFilterString();
			t === null ? this._warnUnsupportedFilter(e) : t && n.push(t);
		}
		if (n.length === 0) return e;
		let r = h.getCanvasSource(e);
		if (!r) return e;
		let i = e.frame, a = e.source._resolution ?? e.source.resolution ?? 1, o = i.width, s = i.height, { canvas: c, context: l } = p.getOptimalCanvasAndContext(o, s, a);
		l.setTransform(1, 0, 0, 1, 0, 0), l.clearRect(0, 0, c.width, c.height), n.length && (l.filter = n.join(" "));
		let u = i.x * a, d = i.y * a, f = o * a, m = s * a;
		return l.drawImage(r, u, d, f, m, 0, 0, f, m), l.filter = "none", l.globalAlpha = 1, y(c, o, s, a);
	}
	_calculateFilterArea(e, t) {
		if (e.renderables ? _(e.renderables, t) : e.filterEffect.filterArea ? (t.clear(), t.addRect(e.filterEffect.filterArea), t.applyMatrix(e.container.worldTransform)) : e.container.getFastGlobalBounds(!0, t), e.container) {
			let n = (e.container.renderGroup || e.container.parentRenderGroup)?.cacheToLocalTransform;
			n && t.applyMatrix(n);
		}
	}
	_warnUnsupportedFilter(e) {
		let t = e?.constructor?.name || "Filter";
		this._warnedFilterTypes.has(t) || (this._warnedFilterTypes.add(t), console.warn(`CanvasRenderer: filter "${t}" is not supported in Canvas2D and will be skipped.`));
	}
	get alphaMultiplier() {
		return this._alphaMultiplier;
	}
	_pushFilterFrame() {
		let e = this._filterStack[this._filterStackIndex];
		return e ||= this._filterStack[this._filterStackIndex] = new x(), this._filterStackIndex++, e;
	}
	_popFilterFrame() {
		return this._filterStackIndex <= 0 ? this._filterStack[0] : (this._filterStackIndex--, this._filterStack[this._filterStackIndex]);
	}
	destroy() {
		this._filterStack = null, this._savedStates = null, this._warnedFilterTypes = null, this._alphaMultiplier = 1;
	}
};
S.extension = {
	type: [u.CanvasSystem],
	name: "filter"
};
// node_modules/.pnpm/pixi.js@8.23.0_patch_hash=4_807df6236ee931916f34289bbf0c7771/node_modules/pixi.js/lib/filters/defaults/defaultFilter.vert.mjs
var C = "in vec2 aPosition;\nout vec2 vTextureCoord;\n\nuniform vec4 uInputSize;\nuniform vec4 uOutputFrame;\nuniform vec4 uOutputTexture;\n\nvec4 filterVertexPosition( void )\n{\n    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;\n    \n    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;\n    position.y = position.y * (2.0*uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;\n\n    return vec4(position, 0.0, 1.0);\n}\n\nvec2 filterTextureCoord( void )\n{\n    return aPosition * (uOutputFrame.zw * uInputSize.zw);\n}\n\nvoid main(void)\n{\n    gl_Position = filterVertexPosition();\n    vTextureCoord = filterTextureCoord();\n}\n", w = "in vec2 vTextureCoord;\nout vec4 finalColor;\nuniform sampler2D uTexture;\nvoid main() {\n    finalColor = texture(uTexture, vTextureCoord);\n}\n", T = "struct GlobalFilterUniforms {\n  uInputSize: vec4<f32>,\n  uInputPixel: vec4<f32>,\n  uInputClamp: vec4<f32>,\n  uOutputFrame: vec4<f32>,\n  uGlobalFrame: vec4<f32>,\n  uOutputTexture: vec4<f32>,\n};\n\n@group(0) @binding(0) var <uniform> gfu: GlobalFilterUniforms;\n@group(0) @binding(1) var uTexture: texture_2d<f32>;\n@group(0) @binding(2) var uSampler: sampler;\n\nstruct VSOutput {\n  @builtin(position) position: vec4<f32>,\n  @location(0) uv: vec2<f32>\n};\n\nfn filterVertexPosition(aPosition: vec2<f32>) -> vec4<f32>\n{\n    var position = aPosition * gfu.uOutputFrame.zw + gfu.uOutputFrame.xy;\n\n    position.x = position.x * (2.0 / gfu.uOutputTexture.x) - 1.0;\n    position.y = position.y * (2.0 * gfu.uOutputTexture.z / gfu.uOutputTexture.y) - gfu.uOutputTexture.z;\n\n    return vec4(position, 0.0, 1.0);\n}\n\nfn filterTextureCoord(aPosition: vec2<f32>) -> vec2<f32>\n{\n    return aPosition * (gfu.uOutputFrame.zw * gfu.uInputSize.zw);\n}\n\n@vertex\nfn mainVertex(\n  @location(0) aPosition: vec2<f32>,\n) -> VSOutput {\n  return VSOutput(\n   filterVertexPosition(aPosition),\n   filterTextureCoord(aPosition)\n  );\n}\n\n@fragment\nfn mainFragment(\n  @location(0) uv: vec2<f32>,\n) -> @location(0) vec4<f32> {\n    return textureSample(uTexture, uSampler, uv);\n}\n", E = class extends s {
	constructor() {
		let e = a.from({
			vertex: {
				source: T,
				entryPoint: "mainVertex"
			},
			fragment: {
				source: T,
				entryPoint: "mainFragment"
			},
			name: "passthrough-filter"
		}), t = l.from({
			vertex: C,
			fragment: w,
			name: "passthrough-filter"
		});
		super({
			gpuProgram: e,
			glProgram: t
		});
	}
}, D = class {
	constructor(e) {
		this._renderer = e;
	}
	push(e, t, n) {
		this._renderer.renderPipes.batch.break(n), n.add({
			renderPipeId: "filter",
			canBundle: !1,
			action: "pushFilter",
			container: t,
			filterEffect: e
		});
	}
	pop(e, t, n) {
		this._renderer.renderPipes.batch.break(n), n.add({
			renderPipeId: "filter",
			action: "popFilter",
			canBundle: !1
		});
	}
	execute(e) {
		e.action === "pushFilter" ? this._renderer.filter.push(e) : e.action === "popFilter" && this._renderer.filter.pop();
	}
	destroy() {
		this._renderer = null;
	}
};
D.extension = {
	type: [
		u.WebGLPipes,
		u.WebGPUPipes,
		u.CanvasPipes
	],
	name: "filter"
};
// node_modules/.pnpm/pixi.js@8.23.0_patch_hash=4_807df6236ee931916f34289bbf0c7771/node_modules/pixi.js/lib/filters/FilterSystem.mjs
var O = new m({
	attributes: { aPosition: {
		buffer: new Float32Array([
			0,
			0,
			1,
			0,
			1,
			1,
			0,
			1
		]),
		format: "float32x2",
		stride: 8,
		offset: 0
	} },
	indexBuffer: new Uint32Array([
		0,
		1,
		2,
		0,
		2,
		3
	])
}), k = class {
	constructor() {
		this.skip = !1, this.inputTexture = null, this.backTexture = null, this.filters = null, this.bounds = new e(), this.container = null, this.blendRequired = !1, this.outputRenderSurface = null, this.firstEnabledIndex = -1, this.lastEnabledIndex = -1;
	}
}, A = class {
	constructor(e) {
		this._filterStackIndex = 0, this._filterStack = [], this._filterGlobalUniforms = new c({
			uInputSize: {
				value: /* @__PURE__ */ new Float32Array(4),
				type: "vec4<f32>"
			},
			uInputPixel: {
				value: /* @__PURE__ */ new Float32Array(4),
				type: "vec4<f32>"
			},
			uInputClamp: {
				value: /* @__PURE__ */ new Float32Array(4),
				type: "vec4<f32>"
			},
			uOutputFrame: {
				value: /* @__PURE__ */ new Float32Array(4),
				type: "vec4<f32>"
			},
			uGlobalFrame: {
				value: /* @__PURE__ */ new Float32Array(4),
				type: "vec4<f32>"
			},
			uOutputTexture: {
				value: /* @__PURE__ */ new Float32Array(4),
				type: "vec4<f32>"
			}
		}), this._globalFilterBindGroup = new r({}), this.renderer = e;
	}
	init() {
		n.on("evict", this._unbindPassTextures, this);
	}
	get activeBackTexture() {
		return this._activeFilterData?.backTexture;
	}
	push(e) {
		let t = this.renderer, n = e.filterEffect.filters, r = this._pushFilterData();
		r.skip = !1, r.filters = n, r.container = e.container, r.outputRenderSurface = t.renderTarget.renderSurface;
		let i = t.renderTarget.renderTarget.colorTexture.source, a = i.resolution, o = i.antialias;
		if (n.every((e) => !e.enabled)) {
			r.skip = !0;
			return;
		}
		let s = r.bounds;
		if (this._calculateFilterArea(e, s), this._calculateFilterBounds(r, t.renderTarget.rootViewPort, o, a, 1), r.skip) return;
		let c = this._getPreviousFilterData();
		this._setupFilterTextures(r, s, t, c);
	}
	generateFilteredTexture({ texture: e, filters: r }) {
		if (r.every((e) => !e.enabled)) return e;
		let i = this._pushFilterData();
		this._activeFilterData = i, i.skip = !1, i.filters = r;
		let a = e.source, o = a.resolution, s = a.antialias, c = i.bounds;
		if (c.clear(), c.addRect(e.frame), this._calculateFilterBounds(i, c.rectangle, s, o, 0), i.skip) return this._popFilterData(), e;
		i.outputRenderSurface = n.getOptimalTexture({
			width: c.width,
			height: c.height,
			resolution: i.resolution,
			antialias: i.antialias
		}), i.backTexture = t.EMPTY, i.inputTexture = e, this.renderer.renderTarget.finishRenderPass(), this._applyFiltersToTexture(i, !0);
		let l = i.outputRenderSurface;
		return l.source.alphaMode = "premultiplied-alpha", this._popFilterData(), l;
	}
	pop() {
		let e = this.renderer, t = this._popFilterData();
		t.skip || (e.globalUniforms.pop(), e.renderTarget.finishRenderPass(), this._activeFilterData = t, this._applyFiltersToTexture(t, !1), t.blendRequired && n.returnTexture(t.backTexture), n.returnTexture(t.inputTexture));
	}
	getBackTexture(e, t, r) {
		let { _resolution: i, format: a } = e.colorTexture.source, o = n.getOptimalTexture({
			width: t.width,
			height: t.height,
			resolution: i,
			format: a
		});
		return this._copyBackTexture(e, o, t, r);
	}
	_copyBackTexture(e, t, n, r) {
		let i = t.source._resolution, a = n.minX, o = n.minY;
		r && (a -= r.minX, o -= r.minY), a = Math.floor(a * i + 1e-6), o = Math.floor(o * i + 1e-6);
		let s = Math.min(Math.ceil(n.width * i), t.source.pixelWidth), c = Math.min(Math.ceil(n.height * i), t.source.pixelHeight);
		return this.renderer.renderTarget.copyToTexture(e, t, {
			x: a,
			y: o
		}, {
			width: s,
			height: c
		}, {
			x: 0,
			y: 0
		}), t;
	}
	applyFilter(e, t, n, r) {
		let i = this.renderer, a = this._activeFilterData, o = a.outputRenderSurface === n, s = this._findClosestFilterData(), c = s ? s.inputTexture.source._resolution : i.renderTarget.rootRenderTarget.colorTexture.source._resolution, l = 0, u = 0;
		o && s && (l = s.bounds.minX, u = s.bounds.minY), this._updateFilterUniforms(t, n, a, l, u, c, o, r);
		let d = e.enabled ? e : this._getPassthroughFilter();
		this._setupBindGroupsAndRender(d, t, i);
	}
	calculateSpriteMatrix(e, t) {
		let n = this._activeFilterData, r = e.set(n.inputTexture._source.width, 0, 0, n.inputTexture._source.height, n.bounds.minX, n.bounds.minY), i = t.worldTransform.copyTo(d.shared), a = t.renderGroup || t.parentRenderGroup;
		return a && a.cacheToLocalTransform && i.prepend(a.cacheToLocalTransform), i.invert(), r.prepend(i), r.scale(1 / t.texture.orig.width, 1 / t.texture.orig.height), r.translate(t.anchor.x, t.anchor.y), r;
	}
	destroy() {
		this._passthroughFilter?.destroy(!0), this._passthroughFilter = null, n.off("evict", this._unbindPassTextures, this), this._globalFilterBindGroup.destroy();
	}
	_unbindPassTextures() {
		let e = this._globalFilterBindGroup;
		e.setResource(t.EMPTY.source, 1), e.setResource(t.EMPTY.source.style, 2), e.setResource(t.EMPTY.source, 3);
	}
	_getPassthroughFilter() {
		return this._passthroughFilter ??= new E(), this._passthroughFilter;
	}
	_setupBindGroupsAndRender(e, t, n) {
		if (n.renderPipes.uniformBatch) {
			let e = n.renderPipes.uniformBatch.getUboResource(this._filterGlobalUniforms);
			this._globalFilterBindGroup.setResource(e, 0);
		} else this._globalFilterBindGroup.setResource(this._filterGlobalUniforms, 0);
		this._globalFilterBindGroup.setResource(t.source, 1), this._globalFilterBindGroup.setResource(t.source.style, 2), e.groups[0] = this._globalFilterBindGroup, n.encoder.draw({
			geometry: O,
			shader: e,
			state: e._state,
			topology: "triangle-list"
		}), n.type === f.WEBGL && n.renderTarget.finishRenderPass();
	}
	_setupFilterTextures(e, r, i, a) {
		if (e.backTexture = t.EMPTY, e.inputTexture = n.getOptimalTexture({
			width: r.width,
			height: r.height,
			resolution: e.resolution,
			antialias: e.antialias
		}), e.blendRequired) {
			i.renderTarget.finishRenderPass();
			let t = i.renderTarget.getRenderTarget(e.outputRenderSurface), o = t.colorTexture.source, s = n.getAlignedTexture(e.inputTexture, o._resolution, o.format);
			e.backTexture = this._copyBackTexture(t, s, r, a?.bounds);
		}
		i.renderTarget.bind({
			target: e.inputTexture,
			clear: !0
		}), i.globalUniforms.push({ offset: r });
	}
	_updateFilterUniforms(e, n, r, i, a, o, s, c) {
		let l = this._filterGlobalUniforms.uniforms, u = l.uOutputFrame, d = l.uInputSize, f = l.uInputPixel, p = l.uInputClamp, m = l.uGlobalFrame, h = l.uOutputTexture;
		s ? (u[0] = r.bounds.minX - i, u[1] = r.bounds.minY - a) : (u[0] = 0, u[1] = 0), u[2] = e.frame.width, u[3] = e.frame.height, d[0] = e.source.width, d[1] = e.source.height, d[2] = 1 / d[0], d[3] = 1 / d[1], f[0] = e.source.pixelWidth, f[1] = e.source.pixelHeight, f[2] = 1 / f[0], f[3] = 1 / f[1], p[0] = .5 * f[2], p[1] = .5 * f[3], p[2] = e.frame.width * d[2] - .5 * f[2], p[3] = e.frame.height * d[3] - .5 * f[3];
		let g = this.renderer.renderTarget.rootRenderTarget.colorTexture;
		m[0] = i * o, m[1] = a * o, m[2] = g.source.width * o, m[3] = g.source.height * o, n instanceof t && (n.source.resource = null);
		let _ = this.renderer.renderTarget.getRenderTarget(n);
		this.renderer.renderTarget.bind({
			target: n,
			clear: !!c
		}), n instanceof t ? (h[0] = n.frame.width, h[1] = n.frame.height) : (h[0] = _.width, h[1] = _.height), h[2] = _.isRoot ? -1 : 1, this._filterGlobalUniforms.update();
	}
	_findClosestFilterData() {
		for (let e = this._filterStackIndex - 1; e >= 0; e--) {
			let t = this._filterStack[e];
			if (!t.skip) return t;
		}
		return null;
	}
	_calculateFilterArea(e, t) {
		if (e.renderables ? _(e.renderables, t) : e.filterEffect.filterArea ? (t.clear(), t.addRect(e.filterEffect.filterArea), t.applyMatrix(e.container.worldTransform)) : e.container.getFastGlobalBounds(!0, t), e.container) {
			let n = (e.container.renderGroup || e.container.parentRenderGroup).cacheToLocalTransform;
			n && t.applyMatrix(n);
		}
	}
	_applyFiltersToTexture(e, t) {
		let r = e.inputTexture, i = e.bounds, a = e.filters, o = e.firstEnabledIndex, s = e.lastEnabledIndex;
		if (this._globalFilterBindGroup.setResource(r.source.style, 2), this._globalFilterBindGroup.setResource(e.backTexture.source, 3), o === s) a[o].apply(this, r, e.outputRenderSurface, t);
		else {
			let r = e.inputTexture, c = n.getOptimalTexture({
				width: i.width,
				height: i.height,
				resolution: r.source._resolution
			}), l = c;
			for (let e = o; e < s; e++) {
				let t = a[e];
				if (!t.enabled) continue;
				t.apply(this, r, l, !0);
				let n = r;
				r = l, l = n;
			}
			a[s].apply(this, r, e.outputRenderSurface, t), n.returnTexture(c);
		}
	}
	_calculateFilterBounds(e, t, n, r, a) {
		let o = this.renderer, s = e.bounds, c = e.filters, l = Infinity, u = 0, d = !0, f = !1, p = !1, m = !0, h = -1, g = -1;
		for (let e = 0; e < c.length; e++) {
			let t = c[e];
			if (t.enabled) {
				if (h === -1 && (h = e), g = e, l = Math.min(l, t.resolution === "inherit" ? r : t.resolution), u += t.padding, t.antialias === "off" ? d = !1 : t.antialias === "inherit" && (d &&= n), t.clipToViewport || (m = !1), !(t.compatibleRenderers & o.type)) {
					p = !1;
					break;
				}
				if (t.blendRequired && !(o.backBuffer?.useBackBuffer ?? !0)) {
					i("Blend filter requires backBuffer on WebGL renderer to be enabled. Set `useBackBuffer: true` in the renderer options."), p = !1;
					break;
				}
				p = !0, f ||= t.blendRequired;
			}
		}
		p ? (m && s.fitBounds(0, t.width / r, 0, t.height / r), s.scale(l).ceil().scale(1 / l).pad((u | 0) * a), s.isPositive ? (e.antialias = d, e.resolution = l, e.blendRequired = f, e.firstEnabledIndex = h, e.lastEnabledIndex = g) : e.skip = !0) : e.skip = !0;
	}
	_popFilterData() {
		return this._filterStackIndex--, this._filterStack[this._filterStackIndex];
	}
	_getPreviousFilterData() {
		for (let e = this._filterStackIndex - 2; e >= 0; e--) {
			let t = this._filterStack[e];
			if (!t.skip) return t;
		}
		return null;
	}
	_pushFilterData() {
		let e = this._filterStack[this._filterStackIndex];
		return e ||= this._filterStack[this._filterStackIndex] = new k(), this._filterStackIndex++, e;
	}
};
A.extension = {
	type: [u.WebGLSystem, u.WebGPUSystem],
	name: "filter"
}, o.add(A, S), o.add(D);
