// \0rolldown/runtime.js
var e = Object.defineProperty, t = (t, n) => {
	let r = {};
	for (var i in t) e(r, i, {
		get: t[i],
		enumerable: !0
	});
	return n || e(r, Symbol.toStringTag, { value: "Module" }), r;
}, n = /* @__PURE__ */ new WeakMap();
function r(e) {
	if (typeof e == "function") {
		if (typeof e.prototype?.dispatch == "function") throw Error(`pavlus: ${e.name} is a class: pass an instance (new ${e.name}()), not the class`);
		return e;
	}
	if (typeof e != "object" || !e || typeof e.dispatch != "function") {
		let t = e === null || typeof e != "object" && typeof e != "function" ? String(e) : Object.getPrototypeOf(e) === Object.prototype ? "a plain object (defineComponent is gone: write a class that extends Component)" : `an instance of ${Object.getPrototypeOf(e)?.constructor?.name ?? "an unknown class"}, which does not extend Component`;
		throw Error(`pavlus: a component is a function or an instance of a class extending Component, got ${t}`);
	}
	let t = n.get(e);
	return t || (t = (t, n) => e.dispatch(t, n), n.set(e, t)), t;
}
// src/plugins/store/helpers.ts
var i = (e) => e?.onSuccess === void 0 ? {} : { onSuccess: e.onSuccess }, a = (e) => e.length >= 2 && (typeof e[0] == "string" || Array.isArray(e[0])) ? [
	e[0],
	e[1],
	e[2]
] : [
	"",
	e[0],
	e[1]
], o = {
	set: ((...e) => {
		let [t, n, r] = a(e);
		return {
			plugin: "store",
			type: "set",
			path: t,
			value: n,
			...i(r)
		};
	}),
	merge: ((...e) => {
		let [t, n, r] = a(e);
		return {
			plugin: "store",
			type: "merge",
			path: t,
			value: n,
			...i(r)
		};
	}),
	insert: ((e, t, n, r) => ({
		plugin: "store",
		type: "insert",
		path: e,
		index: t,
		value: n,
		...i(r)
	})),
	move: ((e, t, n, r) => ({
		plugin: "store",
		type: "move",
		path: e,
		from: t,
		to: n,
		...i(r)
	})),
	remove: ((e, t) => ({
		plugin: "store",
		type: "remove",
		path: e,
		...i(t)
	})),
	update: ((e, t) => ({
		plugin: "store",
		type: "update",
		...t?.path === void 0 ? {} : { path: t.path },
		recipe: e,
		...i(t)
	})),
	undo: ((e, t) => ({
		plugin: "store",
		type: "undo",
		...e === void 0 ? {} : { steps: e },
		...i(t)
	})),
	restoreTo: ((e, t) => ({
		plugin: "store",
		type: "restoreTo",
		timestamp: e,
		...i(t)
	}))
}, s = Symbol("pavlus.owner"), c;
function l(e, t, n, r) {
	return c?.visitChild?.(e, t, n, r);
}
function u(e, t) {
	if (c) {
		let n = e;
		n[s] = [t, ...n[s] ?? []];
	}
	return e;
}
function d(e) {
	c && (c.handled ||= e);
}
function f(e) {
	return c?.plugins?.[e]?.replies;
}
function p(e, t) {
	let n = c;
	c = t;
	try {
		return e();
	} finally {
		c = n;
	}
}
function m(e) {
	return e[s];
}
function h(e) {
	if (!e[s]) return e;
	let { [s]: t, ...n } = e;
	return n;
}
function g() {
	let e = new AbortController(), t = /* @__PURE__ */ new Map(), n = /* @__PURE__ */ new Map();
	function r(e) {
		let t = [];
		if (e.every((e) => e.branch)) for (let n of e) {
			let { key: e, collection: r } = n.branch;
			if (t.push(e), r) break;
		}
		let r = JSON.stringify(t), i = n.get(r);
		return i || n.set(r, i = {
			id: r,
			keys: t,
			names: /* @__PURE__ */ new Set()
		}), i;
	}
	function i(e) {
		let r = t.get(e);
		if (!r) return;
		t.delete(e);
		let { group: i } = r;
		i.names.delete(e), i.names.size || n.delete(i.id), r.controller.abort();
	}
	function a(e) {
		let n = e.map((e) => e.name).join("."), a = t.get(n);
		if (a) return {
			scope: n,
			signal: a.controller.signal
		};
		let o = new AbortController(), { signal: s } = o, c = r(e);
		c.names.add(n), t.set(n, {
			controller: o,
			path: e,
			group: c
		});
		for (let t of e) if (t.signal) {
			if (t.signal.aborted) {
				i(n);
				break;
			}
			t.signal.addEventListener("abort", () => i(n), {
				once: !0,
				signal: s
			});
		}
		return {
			scope: n,
			signal: s,
			created: !0
		};
	}
	function o(e, t, n) {
		let r = n;
		for (let n = 0; n < t.length; n++) {
			let a = t[n];
			if (a.active && !a.active(r)) {
				i(e);
				return;
			}
			n + 1 < t.length && (r = a.select(r));
		}
	}
	function s(e, t, n) {
		for (let r of e) {
			if (t = t?.[r], n = n?.[r], Object.is(t, n)) return !0;
			if (t == null || n == null) return !1;
		}
		return !1;
	}
	function c(e, r, i) {
		for (let { keys: a, names: c } of n.values()) if (s(a, e, r)) i && c.has(i) && o(i, t.get(i).path, r);
		else for (let e of c) o(e, t.get(e).path, r);
	}
	function l(e) {
		for (let n of t.keys()) (n === e || n.startsWith(e + ".")) && i(n);
	}
	let u;
	function d(e, n) {
		let r = n?.created && !n.signal.aborted ? n.scope : void 0;
		if (u !== e) {
			let n = u;
			u = e, t.size && c(n, e, r);
		} else if (r !== void 0) {
			let n = t.get(r);
			n && o(r, n.path, e);
		}
	}
	return {
		get size() {
			return t.size;
		},
		signal: e.signal,
		acquire: a,
		sync: d,
		releaseScope: l,
		rollback() {
			for (let e of t.keys()) i(e);
			e.abort();
		}
	};
}
var _ = /* @__PURE__ */ new WeakMap();
function v(e, t, n) {
	return _.set(e, {
		signal: t,
		scope: n
	}), e;
}
function y(e) {
	return e && _.get(e);
}
// ../debug-panel/engine/dispatch.ts
var b = /* @__PURE__ */ new WeakMap();
function x(e) {
	return e && b.get(e);
}
// src/plugins/dom/reorder.ts
function S(e, t, n) {
	let r = (e) => e.getAttribute("data-drag-key"), i = (t) => {
		let n = t.target?.closest?.("[data-drag-key]");
		return n?.parentElement === e ? n : null;
	}, a = null, o = null, s = null;
	function c(e) {
		s !== e && (s?.removeAttribute("data-drop-target"), s = e, s?.setAttribute("data-drop-target", ""));
	}
	function l() {
		c(null), a?.removeAttribute("data-dragging"), a?.removeEventListener("dragend", l), a = null, o = null;
	}
	function u(e, t, i) {
		let a = r(t), o = r(i);
		a !== null && o !== null && a !== o && n(e, {
			fromKey: a,
			toKey: o
		});
	}
	e.addEventListener("dragstart", (e) => {
		l();
		let n = i(e);
		if (!t() || !n || e.target !== n) return;
		let s = e.dataTransfer;
		s && (s.setData("text/plain", "move"), s.effectAllowed = "move"), a = n, o = r(n), n.setAttribute("data-dragging", ""), n.addEventListener("dragend", l, { once: !0 });
	}), e.addEventListener("dragover", (n) => {
		if (!t() || a?.parentElement !== e) return;
		let r = i(n);
		c(r === a ? null : r), r && n.preventDefault();
	}), e.addEventListener("dragleave", (t) => {
		let n = t.relatedTarget;
		n && "nodeType" in n && e.contains(n) || c(null);
	}), e.addEventListener("drop", (n) => {
		let s = a, c = i(n), d = o;
		l(), t() && s?.parentElement === e && c && (n.preventDefault(), r(s) === d && u(n, s, c));
	}), e.addEventListener("click", (e) => {
		let n = i(e);
		if (!t() || !n) return;
		let r = e.target.closest("[data-drag-step]");
		if (!r || !n.contains(r)) return;
		let a = r.getAttribute("data-drag-step"), o = a === "up" ? n.previousElementSibling : a === "down" ? n.nextElementSibling : null;
		o && (u(e, n, o), r.isConnected && ((a === "up" ? n.previousElementSibling : n.nextElementSibling) ? r : n.querySelector(a === "up" ? "[data-drag-step=\"down\"]" : "[data-drag-step=\"up\"]"))?.focus({ preventScroll: !0 }));
	});
}
// src/plugins/scoped.ts
function C(e) {
	let t = /* @__PURE__ */ new Map();
	function n(n) {
		let r = t.get(n);
		if (r) return r;
		let i = /* @__PURE__ */ new Map(), a = () => {
			n?.removeEventListener("abort", a), t.delete(n);
			let r = [...i.values()];
			i.clear();
			for (let t of r) e(t);
		};
		n?.addEventListener("abort", a, { once: !0 });
		let o = {
			items: i,
			clear: a
		};
		return t.set(n, o), o;
	}
	function r(n, r) {
		let i = t.get(y(n)?.signal);
		if (!i || !i.items.has(r)) return;
		let a = i.items.get(r);
		i.items.delete(r), i.items.size || i.clear(), e(a);
	}
	return {
		get(e, n) {
			return t.get(y(e)?.signal)?.items.get(n);
		},
		set(t, i, a) {
			r(t, i);
			let o = y(t)?.signal;
			o?.aborted ? e(a) : n(o).items.set(i, a);
		},
		remove: r,
		clear(e) {
			t.get(y(e)?.signal)?.clear();
		},
		get empty() {
			return t.size === 0;
		},
		*values() {
			for (let { items: e } of t.values()) yield* e.values();
		},
		ids() {
			return [...t.values()].flatMap(({ items: e }) => [...e.keys()]);
		},
		dispose() {
			for (let e of [...t.values()]) e.clear();
		}
	};
}
// src/runtime/vnode.ts
var ee = "pavlus", w = "/pavlus";
// src/plugins/dom/mod.ts
function T(e) {
	for (; e; e = e.parent) if (!e.active) return !1;
	return !0;
}
function E(e) {
	return {
		active: !0,
		positional: e.meta?.positional,
		passive: e.meta?.passive
	};
}
var D = Symbol("pavlus.address"), O = class e {
	doc;
	instances = /* @__PURE__ */ new Map();
	lives = /* @__PURE__ */ new WeakMap();
	lists = /* @__PURE__ */ new WeakMap();
	listening = /* @__PURE__ */ new WeakMap();
	tracked;
	serial = 0;
	describe(e) {
		let t = e.localName || "element", n = this.tracked?.get(e)?.id;
		return (e.id ? t + "#" + e.id.slice(0, 100) : t) + (n ? " · " + n : "");
	}
	inspectElement(e) {
		let t = this.tracked?.get(e);
		if (!t || !T(t.life)) return;
		let n = this.listening.get(e);
		return {
			label: this.describe(e),
			createdBy: t.createdBy,
			updatedBy: t.updatedBy,
			listeners: Array.from(n?.msgs ?? [], ([e, t]) => ({
				type: e,
				message: t.id,
				registeredBy: n?.origins?.get(e)
			}))
		};
	}
	readState = () => void 0;
	bindState(e) {
		this.readState = e;
	}
	dispatch;
	resources = C((e) => e());
	offPointer;
	cancelPointer;
	pressed;
	primaryDown = !0;
	offDragStart;
	offDown;
	changesBetween;
	constructor(e = {}) {
		this.changesBetween = e.changesBetween, this.doc = e.document ?? globalThis.document;
	}
	static mount(e, t, n = {}) {
		return {
			plugin: "dom",
			type: "mount",
			target: e,
			view: t,
			...n.onMounted !== void 0 && { onMounted: n.onMounted }
		};
	}
	static unmount(e) {
		return {
			plugin: "dom",
			type: "unmount",
			target: e
		};
	}
	static commit(e) {
		return {
			plugin: "dom",
			type: "commit",
			target: e
		};
	}
	static update(e, t) {
		return {
			plugin: "dom",
			type: "update",
			patches: e,
			target: t
		};
	}
	static scopePatches(e, t) {
		let n = (e) => t.ids === void 0 ? e : t.ids + e, r = (e) => t.ns === void 0 ? e : {
			...e,
			id: t.ns + e.id
		}, i = (e) => e.map((e) => {
			if (e.t === "marker") return {
				...e,
				id: n(e.id)
			};
			if (e.t === "text") return e.id === void 0 ? e : {
				...e,
				id: n(e.id)
			};
			let a = t.ns === void 0 || Object.keys(e.events).length === 0 ? e.events : Object.fromEntries(Object.entries(e.events).map(([e, t]) => [e, r(t)]));
			return {
				...e,
				...e.listPrefix ? { listPrefix: n(e.listPrefix) } : {},
				id: e.id === void 0 ? void 0 : n(e.id),
				events: a,
				children: i(e.children)
			};
		}), a = (e) => "parent" in e ? { parent: n(e.parent) } : { before: n(e.before) };
		return e.map((e) => {
			switch (e.op) {
				case "clearChildren":
				case "text":
				case "attr":
				case "rmAttr":
				case "handler": return e.op === "handler" ? {
					...e,
					id: n(e.id),
					msg: r(e.msg)
				} : {
					...e,
					id: n(e.id)
				};
				case "insert": return {
					...e,
					...a(e),
					nodes: i(e.nodes)
				};
				case "clear": return {
					...e,
					from: n(e.from),
					to: n(e.to)
				};
				case "remove": return {
					...e,
					from: n(e.from),
					to: n(e.to)
				};
				case "move": return {
					...e,
					from: n(e.from),
					to: n(e.to),
					...a(e)
				};
			}
		});
	}
	static focus(e) {
		return {
			plugin: "dom",
			type: "focus",
			target: e
		};
	}
	static blur(e) {
		return {
			plugin: "dom",
			type: "blur",
			target: e
		};
	}
	static watch(e, t) {
		return {
			plugin: "dom",
			type: "watch",
			selector: e,
			onSuccess: t
		};
	}
	static wheel(e, t) {
		return {
			plugin: "dom",
			type: "wheel",
			selector: e,
			onSuccess: t
		};
	}
	static drag(e, t) {
		return {
			plugin: "dom",
			type: "drag",
			onSuccess: e,
			...t ? { rel: t } : {}
		};
	}
	mount(t, n, r = {}) {
		let i = r.dispatch ?? this.dispatch, a = this.resolve(t);
		this.instances.has(a) && this.unmount(a);
		let o = "state" in r ? r.state : this.readState(), s = n.render(o), c = e.serverRender(a), l = {
			container: a,
			start: c?.start ?? this.doc.createComment("pavlus"),
			end: c?.end ?? this.doc.createComment("/pavlus"),
			view: n,
			life: E(n),
			state: o
		}, u = y(i)?.signal;
		if (u) {
			let e = () => {
				this.instances.get(a) === l && this.unmount(a);
			};
			u.addEventListener("abort", e, { once: !0 }), l.unbind = () => u.removeEventListener("abort", e);
		}
		if (c) try {
			let e = c.start.nextSibling;
			for (let t of s) e = this.adopt(t, e, a, l.life, x(i)?.trace?.origin);
			e !== c.end && this.mismatch("extra content after the render"), this.instances.set(a, l), r.onMounted && i?.({ id: r.onMounted });
			return;
		} catch (e) {
			if (!(e instanceof te)) throw e;
			console.warn(`pavlus/dom: the server render does not match the view (${e.message}); rendering afresh`), l.life.active = !1, this.removeRange(c.start, c.end, !0), l.life = E(n), l.start = this.doc.createComment(ee), l.end = this.doc.createComment(w);
		}
		a.appendChild(l.start);
		for (let e of s) a.appendChild(this.build(e, l.life, null, x(i)?.trace?.origin));
		a.appendChild(l.end), this.instances.set(a, l), r.onMounted && i?.({ id: r.onMounted });
	}
	unmount(e) {
		let t = this.resolve(e), n = this.instances.get(t);
		n && (n.unbind?.(), n.life.active = !1, this.removeRange(n.start, n.end, !0), this.instances.delete(t));
	}
	update(e, t, n) {
		this.apply(t, this.instanceFor(e), n);
	}
	instanceFor(e) {
		let t;
		if (e === void 0) {
			if (this.instances.size !== 1) throw Error(`pavlus/dom: an update without a target needs exactly one mount, found ${this.instances.size}`);
			t = this.instances.values().next().value;
		} else {
			let n = typeof e == "string" ? this.doc.querySelector(e) : e;
			t = n ? this.instances.get(n) : void 0;
		}
		if (!t) throw Error(`pavlus/dom: nothing mounted at "${String(e)}"`);
		return t;
	}
	focus(e) {
		this.elementAt(e)?.focus();
	}
	blur(e) {
		this.elementAt(e)?.blur();
	}
	stats() {
		let e = {
			nodes: 0,
			listeners: 0
		};
		for (let t of this.instances.values()) this.visit(t, (t) => {
			e.nodes++, e.listeners += this.listening.get(t)?.msgs.size ?? 0;
		});
		return {
			mounts: this.instances.size,
			...e
		};
	}
	init(e) {
		if (this.dispatch = e, x(e)?.trace && (this.tracked = /* @__PURE__ */ new WeakMap()), !this.doc) return;
		let t = (e) => {
			let t = e.target, n = e.dataTransfer;
			n && t?.closest?.("[data-vb-drag]") && (n.setData("text/plain", "vb"), n.effectAllowed = "copyMove");
		};
		this.doc.addEventListener("dragstart", t), this.offDragStart = () => this.doc.removeEventListener("dragstart", t);
		let n = (e) => {
			let t = e;
			this.primaryDown = t.isPrimary !== !1, this.primaryDown && typeof t.clientX == "number" && (this.pressed = {
				x: t.clientX,
				y: t.clientY
			});
		};
		this.doc.addEventListener("pointerdown", n, !0), this.offDown = () => this.doc.removeEventListener("pointerdown", n, !0);
	}
	handle(e, t) {
		switch (e.type) {
			case "mount": return this.mount(e.target, e.view, {
				onMounted: e.onMounted,
				dispatch: t
			});
			case "unmount": return this.unmount(e.target);
			case "commit": {
				let n = this.instanceFor(e.target), r = this.readState();
				if (n.state === r) return;
				let i = this.changesBetween?.(n.state, r), a = n.view.diff(n.state, r, i);
				a.length && this.apply(a, n, x(t)?.trace?.origin), n.state = r;
				return;
			}
			case "update": return this.update(e.target, e.patches, x(t)?.trace?.origin);
			case "focus": return this.focus(e.target);
			case "blur": return this.blur(e.target);
			case "watch": return this.watchEffect(e, t);
			case "wheel": return this.wheelEffect(e, t);
			case "drag": return this.dragEffect(e, t);
		}
	}
	dispose() {
		for (let e of [...this.instances.keys()]) this.unmount(e);
		this.offDragStart?.(), this.offDown?.(), this.resources.dispose(), this.offPointer?.(), this.cancelPointer = void 0, this.dispatch = void 0, this.tracked = void 0;
	}
	watchEffect(e, t) {
		this.resources.remove(t, "watch:" + e.selector);
		let n = this.doc.querySelector(e.selector), r = this.doc.defaultView;
		if (!n || !r) return;
		let i = "", a = () => {
			let r = n.getBoundingClientRect(), a = {
				w: Math.round(r.width),
				h: Math.round(r.height)
			}, o = `${a.w}x${a.h}`;
			if (o === i || a.w === 0 || a.h === 0) return;
			let s = !i;
			i = o, t({
				id: e.onSuccess,
				payload: a
			}, x(t)?.trace && {
				type: s ? "measure" : "resize",
				label: this.describe(n),
				subscription: !s || void 0
			});
		};
		a(), r.addEventListener("resize", a);
		let o = r.ResizeObserver, s = o ? new o(a) : void 0;
		s?.observe(n), this.resources.set(t, "watch:" + e.selector, () => {
			r.removeEventListener("resize", a), s?.disconnect();
		});
	}
	wheelEffect(e, t) {
		this.resources.remove(t, "wheel");
		let n = this.doc;
		if (!n) return;
		let r = (n) => {
			let r = n, i = r.target?.closest?.(e.selector);
			if (!i) return;
			r.preventDefault();
			let a = i.getBoundingClientRect();
			t({
				id: e.onSuccess,
				payload: {
					dx: r.deltaX,
					dy: r.deltaY,
					x: r.clientX - a.left,
					y: r.clientY - a.top,
					w: a.width,
					h: a.height,
					zoom: r.shiftKey || r.ctrlKey || r.metaKey
				}
			}, x(t)?.trace && {
				type: "wheel",
				label: this.describe(i),
				subscription: !0
			});
		};
		n.addEventListener("wheel", r, {
			passive: !1,
			capture: !0
		});
		let i = 0, a, o = (e) => ({
			x: (e[0].clientX + e[1].clientX) / 2,
			y: (e[0].clientY + e[1].clientY) / 2
		}), s = (e) => Math.hypot(e[0].clientX - e[1].clientX, e[0].clientY - e[1].clientY), c = (e) => {
			let t = e.touches;
			i = t.length === 2 ? s(t) : 0, a = t.length === 2 ? o(t) : void 0, t.length === 2 && this.cancelPointer?.();
		}, l = (n) => {
			let r = n.touches;
			if (r.length !== 2) {
				i = 0, a = void 0;
				return;
			}
			let c = r[0].target?.closest?.(e.selector);
			if (!c) return;
			n.preventDefault();
			let l = s(r), u = o(r);
			if (i > 0 && l > 0) {
				let n = c.getBoundingClientRect();
				t({
					id: e.onSuccess,
					payload: {
						dy: -Math.log(l / i) / .0018,
						x: (a ?? u).x - n.left,
						y: (a ?? u).y - n.top,
						mx: u.x - (a ?? u).x,
						my: u.y - (a ?? u).y,
						w: n.width,
						h: n.height,
						zoom: !0
					}
				}, x(t)?.trace && {
					type: "pinch",
					label: this.describe(c),
					subscription: !0
				});
			}
			i = l, a = u;
		}, u = (e) => {
			let t = e.touches;
			i = t.length === 2 ? s(t) : 0, a = t.length === 2 ? o(t) : void 0;
		};
		n.addEventListener("touchstart", c, { passive: !0 }), n.addEventListener("touchmove", l, { passive: !1 }), n.addEventListener("touchend", u, { passive: !0 }), n.addEventListener("touchcancel", u, { passive: !0 }), this.resources.set(t, "wheel", () => {
			n.removeEventListener("wheel", r, { capture: !0 }), n.removeEventListener("touchstart", c), n.removeEventListener("touchmove", l), n.removeEventListener("touchend", u), n.removeEventListener("touchcancel", u);
		});
	}
	dragEffect(e, t) {
		if (!this.primaryDown) return;
		this.offPointer?.();
		let n = this.doc, r = n?.defaultView;
		if (!n || !r) return;
		let i = (r, i, a = !1) => {
			let o = (n.elementFromPoint?.(r.clientX, r.clientY))?.closest?.("[data-drop]")?.getAttribute("data-drop"), s = e.rel ? n.querySelector(e.rel)?.getBoundingClientRect() : void 0;
			t({
				id: e.onSuccess,
				payload: {
					x: r.clientX,
					y: r.clientY,
					done: i,
					...a ? { cancel: !0 } : {},
					over: o ?? null,
					...s ? {
						rx: r.clientX - s.left,
						ry: r.clientY - s.top,
						inside: r.clientX >= s.left && r.clientX <= s.right && r.clientY >= s.top && r.clientY <= s.bottom
					} : {}
				}
			}, x(t)?.trace && {
				type: a ? "pointercancel" : i ? "pointerup" : "pointermove",
				label: e.rel,
				subscription: !0
			});
		}, a, o = (e) => {
			e.isPrimary !== !1 && (a = e, i(e, !1));
		};
		this.pressed &&= (i({
			clientX: this.pressed.x,
			clientY: this.pressed.y
		}, !1), a = {
			clientX: this.pressed.x,
			clientY: this.pressed.y
		}, void 0);
		let s = (e) => {
			e.isPrimary !== !1 && (i(e, !0, e.type === "pointercancel"), this.offPointer?.(), this.offPointer = void 0, this.cancelPointer = void 0);
		};
		this.cancelPointer = () => {
			a && i(a, !0, !0), this.offPointer?.(), this.offPointer = void 0, this.cancelPointer = void 0;
		}, r.addEventListener("pointermove", o), r.addEventListener("pointerup", s), r.addEventListener("pointercancel", s);
		let c = () => {
			y(t)?.signal?.removeEventListener("abort", c), this.offPointer === c && (this.offPointer = void 0, this.cancelPointer = void 0), r.removeEventListener("pointermove", o), r.removeEventListener("pointerup", s), r.removeEventListener("pointercancel", s);
		};
		this.offPointer = c, y(t)?.signal?.addEventListener("abort", c, { once: !0 });
	}
	resolve(e) {
		let t = typeof e == "string" ? this.doc.querySelector(e) : e;
		if (!t) throw Error(`pavlus/dom: target "${String(e)}" not found`);
		return t;
	}
	elementAt(e) {
		return typeof e == "string" ? this.doc.querySelector(e) : e;
	}
	static PROPS = /* @__PURE__ */ new Set([
		"value",
		"checked",
		"selected"
	]);
	static writeAttr(t, n, r) {
		r === null ? t.removeAttribute(n) : t.setAttribute(n, r), e.PROPS.has(n) && n in t && (t[n] = n === "value" ? r ?? "" : r !== null);
	}
	static snapshot(e) {
		let t = e.target, n = { type: e.type };
		return t && "value" in t && typeof t.value == "string" && (n.value = t.value), t && "checked" in t && typeof t.checked == "boolean" && (n.checked = t.checked), "key" in e && (n.key = e.key), n;
	}
	setHandler(t, n, r, i, a) {
		let o = this.listening.get(n);
		if (o || this.listening.set(n, o = {
			msgs: /* @__PURE__ */ new Map(),
			fns: /* @__PURE__ */ new Map()
		}), o.msgs.set(r, i), a ? (o.origins ??= /* @__PURE__ */ new Map()).set(r, a) : o.origins?.delete(r), o.fns.has(r)) return;
		let s = (i, a) => {
			if (!T(t)) return;
			let s = o.msgs.get(r);
			s.prevent && i.preventDefault(), s.stop && i.stopPropagation(), this.dispatch?.({
				id: s.id,
				payload: a ?? s.payload,
				event: e.snapshot(i)
			}, x(this.dispatch)?.trace && {
				type: i.type,
				label: this.describe(n),
				subscription: o.origins?.get(r) ?? !0,
				detail: {
					target: this.describe(i.target && "localName" in i.target ? i.target : n),
					listener: this.describe(n),
					trusted: i.isTrusted
				}
			});
		};
		o.fns.set(r, s), r === "reorder" && S(n, () => T(t), s), n.addEventListener(r, s);
	}
	childLife(e, t, n = !1) {
		if (e.passive && !this.tracked) return e;
		let r = {
			active: !0,
			parent: e,
			positional: e.positional
		};
		return (n ? this.lists : this.lives).set(t, r), r;
	}
	mark(e, t, n, r) {
		this.tracked?.set(t, {
			life: n,
			id: ++this.serial,
			createdBy: r
		}), !n.positional && e.id !== void 0 && (t[D] = e.id);
	}
	build(t, n, r, i) {
		let a;
		if (t.t === "text") a = this.doc.createTextNode(t.text);
		else if (t.t === "marker") a = this.doc.createComment("");
		else {
			let o = e.create(this.doc, t.tag, r);
			n = this.childLife(n, o);
			let s = e.childNs(t.tag, r);
			for (let n in t.attrs) Object.hasOwn(t.attrs, n) && e.writeAttr(o, n, t.attrs[n]);
			for (let e in t.events) Object.hasOwn(t.events, e) && this.setHandler(n, o, e, t.events[e], i);
			let c = t.children.length === 1 && t.children[0];
			if (n.positional && !this.tracked && c && c.t === "text" && c.text) o.textContent = c.text;
			else {
				let e = t.listPrefix ? this.childLife(n, o, !0) : n;
				for (let n of t.children) o.appendChild(this.build(n, e, s, i));
			}
			a = o;
		}
		return this.mark(t, a, n, i), a;
	}
	static SVG_NS = "http://www.w3.org/2000/svg";
	static MATH_NS = "http://www.w3.org/1998/Math/MathML";
	static create(t, n, r) {
		return n === "svg" ? t.createElementNS(e.SVG_NS, n) : n === "math" ? t.createElementNS(e.MATH_NS, n) : r === e.SVG_NS || r === e.MATH_NS ? t.createElementNS(r, n) : t.createElement(n);
	}
	static childNs(t, n) {
		return t === "svg" ? e.SVG_NS : t === "math" ? e.MATH_NS : t === "foreignObject" ? null : n;
	}
	static serverRender(e) {
		let t = null;
		for (let n of e.childNodes) {
			if (n.nodeType !== 8) continue;
			let e = n.data;
			if (e === "pavlus") t = n;
			else if (e === "/pavlus" && t) return {
				start: t,
				end: n
			};
		}
		return null;
	}
	mismatch(e) {
		throw new te(e);
	}
	adopt(e, t, n, r, i) {
		let a;
		if (e.t === "text") {
			if (e.text === "") return a = n.insertBefore(this.doc.createTextNode(""), t), this.mark(e, a, r, i), t;
			t && t.nodeType === 3 || this.mismatch(`expected text "${e.text}"`);
			let o = t;
			o.data !== e.text && (o.data.startsWith(e.text) || this.mismatch(`text "${o.data}" is not "${e.text}"`), o.splitText(e.text.length)), a = o;
		} else if (e.t === "marker") t && t.nodeType === 8 || this.mismatch(`expected a marker (${e.id})`), a = t;
		else {
			t && t.nodeType === 1 && t.localName === e.tag || this.mismatch(`expected <${e.tag}>`);
			let n = t;
			r = this.childLife(r, n);
			for (let [t, a] of Object.entries(e.events)) this.setHandler(r, n, t, a, i);
			let o = n.firstChild, s = e.listPrefix ? this.childLife(r, n, !0) : r;
			for (let t of e.children) o = this.adopt(t, o, n, s, i);
			o && e.children.length === 0 && this.slotRender(n, o) && (o = null), o && this.mismatch(`extra content in <${e.tag}>`), a = n;
		}
		return this.mark(e, a, r, i), a.nextSibling;
	}
	slotRender(e, t) {
		if (t.nodeType !== 8 || t.data !== "pavlus") return !1;
		let n = e.lastChild;
		return n !== t && n !== null && n.nodeType === 8 && n.data === "/pavlus";
	}
	removeRange(e, t, n) {
		let r = n ? e : e.nextSibling, i = n ? t.nextSibling : t;
		for (; r && r !== i;) {
			let e = r.nextSibling, t = this.lives.get(r);
			t && (t.active = !1), r.parentNode?.removeChild(r), r = e;
		}
	}
	visit(e, t) {
		for (let n = e.start.nextSibling; n && n !== e.end; n = n.nextSibling) {
			let e = this.doc.createTreeWalker(n);
			for (let r = n; r; r = e.nextNode()) if (t(r)) return r;
		}
	}
	locate(e, t) {
		let n = e.container;
		for (let r = 0; r < t.length; r++) {
			let i = t[r], a;
			if (r === 0) {
				a = e.start.nextSibling;
				for (let t = 0; t < i && a && a !== e.end; t++) a = a.nextSibling;
			} else a = i === 0 ? n.firstChild : n.childNodes.item(i);
			if (!a || a === e.end) throw Error("pavlus/dom: invalid path " + t.join("."));
			n = a;
		}
		return n;
	}
	get(e, t) {
		let n = this.visit(e, (e) => e[D] === t);
		if (!n) throw Error(`pavlus/dom: unknown node id "${t}"`);
		return n;
	}
	insert(t, n, r, i, a) {
		let o = this.lists.get(n) ?? this.lives.get(n) ?? t.life, s = n.nodeType === 1 ? e.childNs(n.localName, n.namespaceURI) : null;
		if (i.length === 1) {
			let e = this.build(i[0], o, s, a);
			return n.insertBefore(e, r), e;
		}
		let c = this.doc.createDocumentFragment();
		for (let e of i) c.appendChild(this.build(e, o, s, a));
		let l = c.firstChild;
		return n.insertBefore(c, r), l;
	}
	move(e, t, n, r) {
		let i = t;
		for (; i;) {
			let t = i.nextSibling;
			if (e.insertBefore(i, r), i === n) return;
			i = t;
		}
	}
	applyRows(e, t, n, r) {
		let i = t[n], a = i.at, o = this.locate(e, a), { start: s, width: c } = i.rows, l = (t) => {
			if (!a.length) return this.locate(e, [t]);
			let n = t === 0 ? o.firstChild : o.childNodes.item(t);
			if (!n) throw Error("pavlus/dom: invalid row position " + t);
			return n;
		}, u = (e) => s + c * e, d = [], f = n;
		for (; f < t.length; f++) {
			let e = t[f], r = e.rows;
			if (!r || f > n && r.first || r.start !== s || e.at?.length !== a.length || !a.every((t, n) => t === e.at[n])) break;
			let i = r.source === void 0 ? null : r.last ? o.lastChild : l(u(r.source)), p = i && (r.span ?? c) > 1 ? l(u(r.source) + (r.span ?? c) - 1) : i, m = "parent" in e || r.before === void 0 || r.before === -1 ? null : l(u(r.before));
			d.push({
				p: e,
				from: i,
				to: p,
				ref: m
			});
		}
		let p = null;
		for (let { p: t, from: n, to: i, ref: a } of d) {
			let s = t.rows.before === -1 ? p : a;
			t.op === "remove" ? this.removeRange(n, i, !0) : t.op === "move" ? this.move(o, n, i, s) : t.op === "insert" && (p = this.insert(e, o, s, t.nodes, r));
		}
		let m = this.tracked?.get(o);
		return m && (m.updatedBy = r), f;
	}
	apply(t, n, r) {
		for (let i = 0; i < t.length; i++) {
			let a = t[i], o = n.life.positional ? a.at : void 0;
			if (o && a.rows) {
				i = this.applyRows(n, t, i, r) - 1;
				continue;
			}
			let s = o ? this.locate(n, o) : this.get(n, "id" in a ? a.id : "from" in a ? a.from : "parent" in a ? a.parent : a.before), c = ("id" in a || "parent" in a) && s.nodeType === 1 ? s : s.parentNode, l = c && this.tracked?.get(c);
			switch (l && (l.updatedBy = r), a.op) {
				case "text":
					s.textContent = a.text;
					break;
				case "attr":
					e.writeAttr(s, a.name, a.value);
					break;
				case "rmAttr":
					e.writeAttr(s, a.name, null);
					break;
				case "handler":
					this.setHandler(this.lives.get(s) ?? n.life, s, a.event, a.msg, r);
					break;
				case "clearChildren": {
					let e = this.lists.get(s);
					e && (e.active = !1, this.childLife(e.parent, s, !0)), s.replaceChildren();
					break;
				}
				case "insert": {
					let e = "before" in a ? s : null;
					this.insert(n, e ? e.parentNode : s, e, a.nodes, r);
					break;
				}
				case "clear":
				case "remove":
					this.removeRange(s, o ? this.locate(n, a.end) : this.get(n, a.to), a.op === "remove");
					break;
				case "move": {
					let e = "before" in a ? this.get(n, a.before) : null, t = "parent" in a ? this.get(n, a.parent) : e.parentNode;
					this.move(t, s, this.get(n, a.to), e);
					break;
				}
			}
		}
	}
}, te = class extends Error {}, ne = new Map(Object.entries({
	audio: {
		onSuccess: !0,
		onError: !0,
		onChange: !0,
		onEnded: !0
	},
	canvas: {
		onSuccess: !0,
		onError: !0,
		onChange: !0,
		onFrame: !0
	},
	canvas3d: { onError: !0 },
	document: {
		onSuccess: !0,
		onError: !0,
		onMessage: !0
	},
	dom: {
		onMounted: !0,
		onSuccess: !0
	},
	geolocation: {
		onSuccess: !0,
		onError: !0,
		onChange: !0
	},
	http: {
		onSuccess: !0,
		onError: !0
	},
	localstorage: { onSuccess: !0 },
	logger: {},
	router: { onChange: !0 },
	serviceworker: {
		onSuccess: !0,
		onError: !0,
		onMessage: !0,
		onChange: !0
	},
	store: { onSuccess: !0 },
	svg: {
		onMounted: !0,
		onError: !0,
		onSuccess: !0
	},
	time: { replyTo: !0 },
	video: {
		onSuccess: !0,
		onError: !0,
		onChange: !0
	},
	ws: {
		onOpen: !0,
		onClose: !0,
		onMessage: !0,
		onError: !0
	}
}).map(([e, t]) => [e, Object.keys(t)])), re = [
	"replyTo",
	"onSuccess",
	"onError",
	"onOpen",
	"onMessage",
	"onClose",
	"onChange"
];
function ie(e) {
	return f(e) ?? ne.get(e) ?? re;
}
// src/plugins/router/helpers.ts
var ae = {
	listen: (e) => ({
		plugin: "router",
		type: "listen",
		onChange: e
	}),
	navigate: (e, t = {}) => ({
		plugin: "router",
		type: "navigate",
		url: e,
		...t.replace !== void 0 && { replace: t.replace },
		...t.absolute !== void 0 && { absolute: t.absolute }
	}),
	back: () => ({
		plugin: "router",
		type: "back"
	}),
	forward: () => ({
		plugin: "router",
		type: "forward"
	})
}, k = (e) => e.split("/").filter(Boolean);
function A(e, t) {
	if (t.name) return t.name;
	if (e === "*") return "fallback";
	let n = k(e).filter((e) => !e.startsWith(":")), r = n[n.length - 1] ?? k(e).pop()?.slice(1);
	return r ? r.replace(/[^\w$]/g, "_") : "index";
}
function j(e) {
	if (!e || typeof e != "object") return null;
	let t = e;
	return {
		path: t.path ?? "/",
		base: t.base ?? "",
		params: t.params ?? {},
		search: t.search ?? "",
		hash: t.hash ?? ""
	};
}
function M(e, t) {
	let n = k(t.path);
	if (e === "*") return {
		params: {},
		route: {
			...t,
			params: { ...t.params }
		}
	};
	let r = k(e);
	if (r.length === 0) return n.length === 0 ? {
		params: {},
		route: { ...t }
	} : null;
	if (n.length < r.length) return null;
	let i = {};
	for (let e = 0; e < r.length; e++) if (r[e].startsWith(":")) i[r[e].slice(1)] = decodeURIComponent(n[e]);
	else if (r[e] !== n[e]) return null;
	let a = n.slice(r.length);
	return {
		params: i,
		route: {
			path: a.length ? `/${a.join("/")}` : "/",
			base: `${t.base}/${n.slice(0, r.length).join("/")}`,
			params: {
				...t.params,
				...i
			},
			search: t.search,
			hash: t.hash
		}
	};
}
function oe(e, t) {
	let n = null, r = -1;
	for (let [i, a] of Object.entries(e)) {
		if (i === "*") continue;
		let e = M(i, t), o = k(i).length;
		e && o > r && (n = {
			pattern: i,
			name: A(i, a),
			spec: a,
			route: e.route
		}, r = o);
	}
	if (!n && e["*"]) {
		let r = M("*", t);
		n = {
			pattern: "*",
			name: A("*", e["*"]),
			spec: e["*"],
			route: r.route
		};
	}
	return n;
}
var N = (e) => typeof e == "object" && !!e;
function se(e) {
	if (N(e)) return typeof e.render == "function" ? e : N(e.view) && typeof e.view.render == "function" ? e.view : void 0;
}
function P(e, t) {
	return e.select ? e.select(t) : e.component;
}
var ce = /* @__PURE__ */ new WeakMap(), le = (e, t) => e === t || e !== null && t !== null && e.path === t.path && e.base === t.base && e.search === t.search && e.hash === t.hash && ue(e.params, t.params), ue = (e, t) => {
	let n = Object.keys(e);
	return n.length === Object.keys(t).length && n.every((n) => e[n] === t[n]);
};
function de(e, t, n) {
	let r = ce.get(e);
	if (r && r.state === t && le(r.route, n)) return r.out;
	let i = e.key === void 0 ? t : t?.[e.key], a = {
		...N(i) ? i : {},
		...e.props?.(t) ?? {},
		route: n
	};
	return ce.set(e, {
		state: t,
		route: n,
		out: a
	}), a;
}
function fe(e, t) {
	let n = N(e) ? e.routing : void 0;
	if (!n) throw Error("pavlus: +outlet needs a component with a `routing` table; mount the component, not only its view");
	let r = j(t?.route);
	if (!r) return null;
	let i = oe(n, r);
	if (!i) return null;
	let a = P(i.spec, t), o = i.spec.view ?? se(a);
	if (!o) throw Error(`pavlus: routing entry "${i.pattern}" has neither a view nor a component with one`);
	return {
		name: i.name,
		view: o,
		component: a,
		state: de(i.spec, t, i.route)
	};
}
function pe(e, t, n) {
	if (!N(e)) return;
	let { children: r, routing: i } = e, a = r?.[t] ?? Object.entries(i ?? {}).find(([e, n]) => A(e, n) === t)?.[1];
	return a ? P(a, n) : void 0;
}
// src/component/mod.ts
var me = /* @__PURE__ */ new Set([
	"view",
	"children",
	"routing",
	"dispatch"
]), F = (e) => typeof e == "object" && !!e, I = null, L = "";
function he(e, t, n) {
	if (me.has(t) || t.startsWith("_") || t in Object.prototype) return;
	let r = e, i = n ? void 0 : r[t];
	if (typeof i == "function") return i;
	if (!t || t.startsWith("#") || t.startsWith(".") || t.endsWith(".") || t.includes("..")) return;
	for (let e = t.lastIndexOf("."); e > 0; e = t.lastIndexOf(".", e - 1)) {
		let n = r[t.slice(0, e + 1) + "*"];
		if (typeof n == "function") return n;
	}
	let a = r["*"];
	return typeof a == "function" ? a : void 0;
}
var ge = /* @__PURE__ */ new WeakMap(), _e = (e, t) => {
	let n = Object.keys(e);
	return n.length === Object.keys(t).length && n.every((n) => e[n] === t[n]);
};
function ve(e, t, n) {
	let r = ge.get(e);
	if (r && r.base === t && _e(r.extra, n)) return r.out;
	let i = typeof t == "object" && t ? {
		...t,
		...n
	} : { ...n };
	return ge.set(e, {
		base: t,
		extra: n,
		out: i
	}), i;
}
function ye(e, t = {}) {
	let n = "render" in e ? e : e.view;
	if (!n) return typeof e.create == "function" ? e : void 0;
	if (typeof n.create == "function") {
		let t = n;
		return {
			...t,
			create: (n, r) => t.create({
				...n,
				o: e
			}, r)
		};
	}
	if (t.key === void 0 && t.select === void 0 && t.props === void 0 && t.ns === void 0) return "render" in e ? e : {
		...n,
		render: (t, r = "", i = "") => n.render(t, r, i, e),
		diff: (t, r, i = "", a = "") => n.diff(t, r, i, a, e)
	};
	let r = t.key, i = t.select ?? (r === void 0 ? (e) => e : (e) => e?.[r]), a = t.ns ?? (r === void 0 ? "" : `${r}.`), o = (e) => {
		let n = i(e);
		return t.props ? ve(t.props, n, t.props(e)) : n;
	};
	return {
		...n,
		render: (t, r = "", i = "", s) => n.render(o(t), r, a, e),
		diff: (t, r, i = "", s = "", c) => n.diff(o(t), o(r), typeof i == "string" ? i : "", a, e)
	};
}
function be(e, t, n, r) {
	if (t.active && !t.active(n)) return null;
	let i = t.select ? t.select(n) : t.component;
	return i ? Me(e, i, {
		key: t.key,
		each: t.each,
		props: t.props,
		active: t.select ? (e) => (!t.active || t.active(e)) && t.select(e) === i : t.active,
		signal: De.get(t),
		scope: r
	}) : null;
}
function xe(e, t) {
	return e + (t === "/" ? "" : t) || "/";
}
function Se(e, t, n, r, i, a) {
	let o = P(n, r);
	if (!o) return null;
	let s = j(r?.route), c = (s ? M(t, s) : null)?.route ?? null, l = c ? c.base : `${s?.base ?? ""}${t === "*" || t === "/" ? "" : t}`, u = Me(e, o, {
		key: n.key,
		select: (e) => {
			let r = j(e?.route);
			return de(n, e, r ? M(t, r)?.route ?? null : null);
		},
		active: (e) => {
			let r = j(e?.route), i = r && oe(a, r);
			return i?.pattern === t && !!c && i.route.base === c.base && P(n, e) === o;
		},
		scope: i
	});
	return (e, t) => u(e, t).map((e) => e.plugin === "router" && e.type === "navigate" && !e.absolute && typeof e.url == "string" ? {
		...e,
		url: xe(l, e.url),
		absolute: !0
	} : e);
}
function Ce(e, t) {
	let n = [], r = [], i = e, a = t;
	for (; F(i) && F(i.routing);) {
		let e = j(a?.route);
		if (!e) break;
		let t = oe(i.routing, e);
		if (!t) break;
		let o = P(t.spec, a), s = de(t.spec, a, t.route);
		r = [...r, t.name], n.push({
			names: r,
			component: o,
			state: s,
			route: t.route
		}), i = o, a = s;
	}
	return n;
}
var we = (e, t) => e.path === t.path && e.base === t.base && JSON.stringify(e.params) === JSON.stringify(t.params);
function Te(e, t, n, r) {
	let i = Ce(t, n), a = Ce(t, r), o = [], s = 0;
	for (; s < i.length && s < a.length && i[s].names.at(-1) === a[s].names.at(-1);) s++;
	for (let t = i.length - 1; t >= s; t--) {
		let r = i[t];
		o.push(...e({
			id: `${r.names.join(".")}.leave`,
			payload: r.route
		}, n));
	}
	for (let t = s; t < a.length; t++) {
		let n = a[t];
		o.push(...e({
			id: `${n.names.join(".")}.enter`,
			payload: n.route
		}, r));
	}
	if (s > 0 && s === i.length && s === a.length) {
		let t = a[s - 1];
		we(t.route, i[s - 1].route) || o.push(...e({
			id: `${t.names.join(".")}.enter`,
			payload: t.route
		}, r));
	}
	return o;
}
var Ee = /* @__PURE__ */ new WeakMap(), De = /* @__PURE__ */ new WeakMap();
function Oe(e) {
	let t = Ee.get(e);
	if (t) return t;
	let n = e.children ?? {}, r = /* @__PURE__ */ new Map();
	for (let [t, i] of Object.entries(e.routing ?? {})) {
		let e = A(t, i);
		if (r.has(e) || Object.hasOwn(n, e)) throw Error(`pavlus: two children named "${e}" (routing "${t}"); give one a \`name\``);
		r.set(e, {
			pattern: t,
			spec: i
		});
	}
	return Ee.set(e, t = {
		children: n,
		routed: r
	}), t;
}
var ke = Symbol("pavlus.resolveHandler"), Ae = class {
	static resolveHandler = ke;
	[ke](e, t = !1) {
		return he(this, e, t);
	}
	dispatch(e, t) {
		let n = I !== null && L === "";
		n && I.receive("", e);
		let { children: r, routed: i } = Oe(this), a = this.view?.meta?.embeds ?? {}, s = this.view?.meta?.outlet, c = s === !1 || s === void 0 ? void 0 : `/${s}`, l = (e) => Object.hasOwn(r, e) || i.has(e), u = (e) => {
			if (Object.hasOwn(r, e)) return be(e, r[e], t, a[e]);
			let n = i.get(e);
			return n ? Se(e, n.pattern, n.spec, t, c, this.routing) : null;
		}, f = {
			send: (e, n, r) => {
				if (!l(e)) throw Error(`pavlus: no child "${e}" to send "${n}" to`);
				return u(e)?.({
					id: `${e}.${n}`,
					payload: r
				}, t) ?? [];
			},
			setRoute: (e) => {
				let n = {
					...j(e) ?? {
						path: "/",
						search: "",
						hash: ""
					},
					base: "",
					params: {}
				};
				if (le(F(t) ? j(t.route) : null, n)) return [];
				let r = {
					...F(t) ? t : {},
					route: n
				};
				return [o.set("route", n), ...Te((e, t) => this.dispatch(e, t), this, t, r)];
			}
		}, p = [], m = this[ke](e.id);
		if (m) {
			d(!0);
			let n = m.call(this, e, t, f);
			if (!Array.isArray(n)) throw Error(`pavlus: handler "${e.id}" must return an array of effects`);
			p.push(...n);
		}
		let h = e.id.indexOf("."), g = h > 0 ? e.id.slice(0, h) : "", _ = g && l(g) ? u(g) : null;
		return _ && p.push(..._(e, t)), !m && !_ && (d(!!this.routing && e.id === "routeChanged"), p.push(...this.#e(e, f))), n && I.emit("", e, p), p;
	}
	#e(e, t) {
		let { id: n, payload: r } = e;
		if (n.slice(n.lastIndexOf(".") + 1) === "navigate" && typeof r == "string") return [ae.navigate(r)];
		if (this.routing) {
			if (n === "mounted") return [ae.listen("routeChanged")];
			if (n === "routeChanged") return t.setRoute(r);
		}
		return [];
	}
};
function je(e, t, n, r) {
	let i = { ...e };
	for (let n of ie(e.plugin)) {
		let r = e[n];
		typeof r == "string" && (i[n] = t + r);
	}
	if (e.plugin === "store" && n.length && ("path" in e || e.type === "update")) {
		let t = e.path ?? [];
		i.path = typeof t == "string" ? (t ? [...n, t] : n).join(".") : [...n, ...t];
	}
	return e.plugin === "dom" && e.type === "update" && e.target === void 0 && r !== void 0 && (i.patches = O.scopePatches(e.patches, {
		ids: r,
		ns: t
	})), i;
}
function Me(e, t, n = {}) {
	let i = r(t), a = n.key, o = n.each;
	if (o !== void 0 && (a !== void 0 || n.select !== void 0)) throw Error(`pavlus: namespace("${e}"): each cannot be combined with key or select`);
	let s = `${e}.`;
	return (r, c) => {
		if (!r.id.startsWith(s) || n.signal?.aborted || n.active && !n.active(c)) return [];
		let d = r.id.slice(s.length), f = e, p = a === void 0 ? [] : [a], m = n.scope, h = n.select ?? ((e) => a === void 0 ? e : e?.[a]);
		if (o !== void 0) {
			let e = d.indexOf(".");
			if (e <= 0 || e === d.length - 1) return [];
			let t = d.slice(0, e);
			d = d.slice(e + 1), f += `.${t}`, p = [o, t], m?.startsWith("#") && (m = `#${t}${m.slice(1)}`), h = (e) => {
				let n = e?.[o];
				return n && Object.hasOwn(n, t) ? n[t] : void 0;
			};
		}
		let g = (e) => {
			let t = h(e);
			return !n.props || o !== void 0 && t == null ? t : ve(n.props, t, n.props(e));
		}, _ = g(c);
		if (o !== void 0 && _ == null) return [];
		let v = {
			...r,
			id: d
		};
		if (r.origin === "store" && Pe(r.payload)) {
			let { prev: e, next: t, changes: i } = r.payload, a = !n.select && !n.props && i && Ne(i, p);
			v.payload = {
				prev: g(e),
				next: g(t),
				...a ? { changes: a } : {}
			};
		}
		let y = o !== void 0 || a !== void 0 && _ != null, b = {
			name: f,
			select: g,
			branch: n.active || n.select || n.props || !p.length ? void 0 : {
				key: p[0],
				collection: o !== void 0
			},
			signal: n.signal,
			active: (e) => (!n.active || n.active(e)) && (!y || h(e) != null)
		}, x = L, S = x ? `${x}.${f}` : f;
		L = S;
		try {
			I?.receive(S, v);
			let e = l(f, v, _, t), n;
			try {
				n = i(v, e ? e.state : _);
			} finally {
				e && (n = e(n ?? []));
			}
			let r = n.map((e) => u(je(e, f + ".", p, m), b));
			return I?.emit(S, v, r), r;
		} finally {
			L = x;
		}
	};
}
function Ne(e, t) {
	let n = [];
	for (let r of e) {
		let e = typeof r.path == "string" ? r.path.split(".") : r.path;
		if (!t.every((t, n) => String(e[n]) === t)) return;
		let i = e.slice(t.length);
		n.push({
			...r,
			path: typeof r.path == "string" ? i.join(".") : i
		});
	}
	return n;
}
function Pe(e) {
	let t = e;
	return typeof e == "object" && !!e && "prev" in t && "next" in t;
}
// ../core/src/plugins.ts
var Fe = class {
	registry;
	injectors = /* @__PURE__ */ new Map();
	initialKeys;
	late = /* @__PURE__ */ new Map();
	dispatch;
	pending;
	constructor(e, t) {
		if (this.dispatch = t, !e || typeof e != "object" || Array.isArray(e) || e instanceof Map) throw TypeError("pavlus: pass plugins as an object, e.g. { store, dom }");
		this.registry = Object.assign(Object.create(null), e), this.initialKeys = Object.keys(this.registry);
		for (let e of this.initialKeys) {
			let t = this.registry[e];
			t.injectMessage && this.injectors.set(e, t);
		}
	}
	init(e, t) {
		t.init?.(this.dispatch);
	}
	handle(e) {
		let t = this.registry[e.plugin];
		if (!t) throw Error(`pavlus: no plugin "${e.plugin}" for effect "${e.type}"`);
		t.handle(e, this.dispatch);
	}
	inject(e) {
		if (!this.injectors.size) return e;
		let t = Object.create(null);
		for (let [n, r] of this.injectors) t[n] = r.injectMessage(e);
		return {
			...e,
			injected: t
		};
	}
	initialize(e) {
		let t = this.pending, n = [];
		this.pending = n;
		try {
			e();
		} finally {
			this.pending = t;
		}
		for (let e of n) t ? t.push(e) : e();
	}
	start(e) {
		let t = [];
		try {
			this.initialize(() => {
				for (let e of this.initialKeys) {
					let n = this.registry[e];
					t.push(n), this.init(e, n);
				}
			}), e?.();
		} catch (e) {
			throw this.rollback(t), e;
		}
	}
	use(e, t) {
		if (typeof e != "string" || typeof t?.handle != "function") throw TypeError("pavlus: use(name, plugin) expects a key and a plugin");
		if (Object.hasOwn(this.registry, e)) throw Error(`pavlus: duplicate plugin "${e}"`);
		this.registry[e] = t, t.injectMessage && this.injectors.set(e, t);
		let n = () => {
			this.late.get(e) === n && (delete this.registry[e], this.late.delete(e), this.injectors.delete(e), t.dispose?.());
		};
		this.late.set(e, n);
		try {
			this.initialize(() => this.init(e, t));
		} catch (e) {
			try {
				n();
			} catch {}
			throw e;
		}
		return n;
	}
	rollback(e) {
		for (let t of this.late.keys()) e.push(this.registry[t]);
		this.late.clear(), this.injectors.clear();
		for (let e of Object.keys(this.registry)) delete this.registry[e];
		for (let t of e.reverse()) try {
			t.dispose?.();
		} catch {}
	}
}, Ie = class {
	app;
	plugins;
	queue = [];
	limit;
	running = !1;
	started = !1;
	startupFailure;
	constructor(e, t, n = {}) {
		this.app = e, this.limit = n.maxMessagesPerTick ?? 1e4, this.plugins = new Fe(t, this.dispatch);
	}
	start(e) {
		return this.initPlugins(e), this;
	}
	initPlugins(e) {
		if (!this.started) {
			if (this.startupFailure) throw this.startupFailure.error;
			this.started = !0;
			try {
				this.plugins.start(e && (() => this.dispatch(e)));
			} catch (e) {
				throw this.started = !1, this.startupFailure = { error: e }, e;
			}
		}
	}
	dispatch = (e) => {
		this.started || this.initPlugins(), this.plugins.pending ? this.plugins.pending.push(() => this.dispatch(e)) : (this.queue.push(e), this.running || this.processQueue());
	};
	processQueue() {
		this.running = !0;
		try {
			for (let e = 0; e < this.queue.length; e++) {
				if (e >= this.limit) throw Error(`pavlus: more than ${this.limit} messages in one tick (message loop?)`);
				this.handleMessage(this.queue[e]);
			}
		} finally {
			this.queue.length = 0, this.running = !1;
		}
	}
	handleMessage(e) {
		let t = this.app(this.plugins.inject(e));
		for (let e of t) this.plugins.handle(e);
	}
	perform = (e) => {
		if (this.started || this.initPlugins(), this.plugins.pending) this.plugins.pending.push(() => this.perform(e));
		else {
			if (this.running) return this.plugins.handle(e);
			this.running = !0;
			try {
				this.plugins.handle(e);
			} catch (e) {
				throw this.queue.length = 0, e;
			} finally {
				this.running = !1;
			}
			this.queue.length && this.processQueue();
		}
	};
	use = (e, t) => (this.started || this.initPlugins(), this.plugins.use(e, t));
}, Le = Symbol("host reply");
function Re(e) {
	return Object.values(e).find((e) => "getState" in e && typeof e.getState == "function");
}
var ze = class extends Ie {
	getState;
	scopes = g();
	handler;
	constructor(e, t, n = {}) {
		let r = n.getState ?? Be(t);
		super((t) => e(t, r()), t, n), this.handler = e, this.getState = r, v(this.dispatch, this.scopes.signal, ""), this.plugins.handle = (e) => {
			this.scopes.size && this.scopes.sync(this.getState()), this.applyOwned(e);
		};
	}
	initPlugins(e) {
		try {
			super.initPlugins(e);
		} catch (e) {
			throw this.scopes.rollback(), e;
		}
	}
	dispatchReply(e, t) {
		let n = {
			id: e.id,
			[Le]: {
				message: e,
				context: t
			}
		};
		this.dispatch(n);
	}
	handleMessage(e) {
		let t = e[Le]?.message ?? e, n = e[Le]?.context ?? {};
		if (n.signal?.aborted) return;
		let r = this.plugins.inject(t), i = this.getState();
		this.scopes.sync(i), n.signal?.aborted || this.runHandler(r, i, n);
	}
	runHandler(e, t, n) {
		let r = this.handler, i = p(() => r(e, t), { plugins: this.plugins.registry });
		for (let e of i) this.applyOwned(h(e), m(e));
	}
	applyOwned(e, t, n = this.handle) {
		let r = this.plugins.registry[e.plugin];
		if (!r) throw Error(`pavlus: no plugin "${e.plugin}" for effect "${e.type}"`);
		let i = t && this.scopes.acquire(t), a = i?.signal;
		if (!a?.aborted) try {
			n.call(this, r, e, a, i?.scope);
		} finally {
			this.scopes.size && this.scopes.sync(this.getState(), i);
		}
	}
	handle(e, t, n, r) {
		e.handle(t, this.reply(t.plugin, n, r));
	}
	reply(e, t = this.scopes.signal, n = "") {
		return t === this.scopes.signal ? this.dispatch : v((e) => this.dispatchReply(e, { signal: t }), t, n);
	}
	releaseScope = (e) => this.scopes.releaseScope(e);
};
function Be(e) {
	let t = Re(e);
	return () => t?.getState();
}
// ../debug-panel/engine/trace.ts
function Ve(e, t) {
	let n = "";
	return function(r, i, a, o) {
		if (e.visits.length >= 500) return;
		let s = n;
		n = s ? s + "." + r : r;
		let c = {
			kind: "in",
			path: n,
			message: i,
			state: a
		};
		o && Object.defineProperty(c, "subject", { value: o }), e.visits.push(c);
		let l = t?.(c), u = (t) => {
			let r = l ? l.finish(t) : t;
			return e.visits.push({
				kind: "out",
				path: n,
				effects: r
			}), n = s, r;
		};
		return u.state = l ? l.state : a, u;
	};
}
function He(e, t, n) {
	let { subscription: r, type: i, label: a, detail: o } = t;
	return {
		type: i,
		plugin: e,
		...a !== void 0 && { label: a },
		...o && { detail: { ...o } },
		registeredBy: r === !0 ? n : r
	};
}
var Ue = class extends ze {
	onStep;
	diagnose;
	sequence = 0;
	step;
	messageId;
	constructor(e, t, n = {}) {
		super(e, t, n), this.onStep = n.onStep, this.diagnose = n.onDiagnostic, this.plugins.init = (e, t) => t.init?.(this.reply(e)), this.onStep?.connect?.(this.perform);
	}
	runHandler(e, t, n) {
		let { cause: r, event: i } = n, { handler: a, onStep: o } = this, s = {
			kind: "in",
			path: "",
			message: e,
			state: t
		}, c = o?.trace ? {
			seq: ++this.sequence,
			cause: r,
			event: i,
			scopes: [],
			visits: [s]
		} : void 0, l = c && o?.observeHandler?.(s);
		this.messageId = e.id, this.step = c;
		try {
			let r = {
				plugins: this.plugins.registry,
				visitChild: c && Ve(c, o?.observeHandler)
			}, i = p(() => l ? l.finish(a(e, l.state)) : a(e, t), r);
			r.handled === !1 && !i.length && this.diagnose?.({
				type: "unhandled-message",
				messageId: e.id,
				...n.source && { source: n.source }
			});
			let s = i.map(h);
			c && (c.scopes = i.map((e) => m(e)?.map((e) => e.name).join(".") ?? ""), c.visits.push({
				kind: "out",
				path: "",
				effects: s
			})), c ? o?.(e, s, c) : o?.(e, s);
			for (let e = 0; e < i.length; e++) this.applyOwned(s[e], m(i[e]), (t, n, r, i) => this.handle(t, n, r, i, e));
		} finally {
			this.step = void 0, this.messageId = void 0, c?.after?.(t, this.getState());
		}
	}
	handle(e, t, n, r = "", i) {
		let a = i === void 0 ? void 0 : this.step, o = a ?? {}, s = a ? {
			seq: a.seq,
			index: i,
			plugin: t.plugin
		} : this.onStep?.trace ? this.onStep.direct?.(t, o) : void 0, c = this.reply(t.plugin, n, r, s, t);
		if (!o.afterEffect) return e.handle(t, c);
		let l = this.getState();
		try {
			e.handle(t, c);
		} finally {
			o.afterEffect(s?.index ?? 0, l, this.getState());
		}
	}
	reply(e, t = this.scopes.signal, n = "", r, i) {
		if (!this.onStep?.trace && !this.diagnose) return super.reply(e, t, n);
		let a = i ? this.messageId : void 0, o = i && this.diagnose ? {
			plugin: e,
			type: i.type,
			scope: n,
			messageId: a,
			...typeof i.id == "string" && { id: i.id }
		} : void 0, s = this.onStep?.trace ? { origin: r } : void 0, c = (n, i) => {
			let a = {
				signal: t,
				source: o
			};
			s && (a.cause = i?.subscription ? void 0 : r, i && (a.event = He(e, i, r))), this.dispatchReply(n, a);
		};
		return b.set(c, {
			trace: s,
			messageId: a,
			diagnose: this.diagnose
		}), v(c, t, n);
	}
};
// ../debug-panel/engine/mod.ts
function We(e) {
	return new (e.onStep || e.onDiagnostic ? Ue : ze)(e.app, e.plugins, e);
}
// ../paths/mod.ts
var Ge = (e) => typeof e == "string" ? e === "" ? [] : e.split(".") : [...e], Ke = (e) => typeof e == "object" && !!e;
function R(e, t) {
	let n = e;
	for (let e of Ge(t)) {
		if (!Ke(n) || !(e in n)) return {
			exists: !1,
			value: void 0
		};
		n = n[e];
	}
	return {
		exists: !0,
		value: n
	};
}
function z(e, t, n) {
	if (t.length === 0) return n;
	let [r, ...i] = t, a = Ke(e) ? e : /^\d+$/.test(String(r)) ? [] : {}, o = a[r], s = z(o, i, n);
	if (s === o && r in a) return e;
	if (Array.isArray(a)) {
		let e = [...a];
		return e[Number(r)] = s, e;
	}
	return {
		...a,
		[r]: s
	};
}
function qe(e, t) {
	if (t.length === 0) return;
	if (!Ke(e)) return e;
	let [n, ...r] = t;
	if (!(n in e)) return e;
	if (r.length === 0) {
		if (Array.isArray(e)) return e.filter((e, t) => t !== Number(n));
		let { [n]: t, ...r } = e;
		return r;
	}
	let i = e[n], a = qe(i, r);
	if (a === i) return e;
	if (Array.isArray(e)) {
		let t = [...e];
		return t[Number(n)] = a, t;
	}
	return {
		...e,
		[n]: a
	};
}
function Je(e, t, n) {
	let r = R(e, t).value;
	return z(e, t, {
		...Ke(r) ? r : {},
		...n
	});
}
// src/plugins/store/changes.ts
function Ye(e, t) {
	let n = Ge(t.path);
	switch (t.type) {
		case "insert":
		case "move": {
			let r = R(e, n).value;
			if (!Array.isArray(r)) return e;
			if (t.type === "insert") {
				let { index: i, value: a } = t;
				if (!Number.isInteger(i) || i < 0 || i > r.length) return e;
				let o = r.slice();
				return o.splice(i, 0, a), z(e, n, o);
			}
			let { from: i, to: a } = t;
			if (i === a || !Number.isInteger(i) || !Number.isInteger(a) || i < 0 || a < 0 || i >= r.length || a >= r.length) return e;
			let o = r.slice();
			return o.splice(a, 0, o.splice(i, 1)[0]), z(e, n, o);
		}
		case "set": return z(e, n, t.value);
		case "remove": return qe(e, n);
		case "merge": return Je(e, n, t.value);
	}
}
// src/plugins/store/produce.ts
var B = /* @__PURE__ */ new WeakMap(), V = /* @__PURE__ */ new WeakMap(), Xe = (e) => {
	if (typeof e != "object" || !e) return !1;
	if (Array.isArray(e)) return !0;
	let t = Object.getPrototypeOf(e);
	return t === Object.prototype || t === null;
}, H = (e) => typeof e == "object" && e ? B.get(e) ?? null : null;
function Ze(e) {
	e.copy === null && (e.copy = Array.isArray(e.base) ? [...e.base] : { ...e.base ?? {} }, e.parent !== null && (Ze(e.parent), e.parent.fields?.add(String(e.key)), e.parent.copy[e.key] = Qe(e)));
}
function Qe(e) {
	if (e.parent !== null) {
		let t = e.parent.children.get(e.key);
		if (t !== void 0) return t;
	}
	let t = new Proxy(e.base, $e);
	return B.set(t, e), V.has(e.base) || V.set(e.base, e), e.parent?.children.set(e.key, t), t;
}
var $e = {
	get(e, t, n) {
		let r = B.get(n);
		if (r.copy !== null && t in r.copy) {
			let e = r.copy[t];
			return typeof t == "string" && Xe(e) && !H(e) ? et(r, t, e) : e;
		}
		let i = Reflect.get(e, t, n);
		return typeof t == "string" && Xe(i) && !H(i) ? et(r, t, i) : i;
	},
	set(e, t, n, r) {
		let i = t, a = B.get(r), o = a.copy !== null && i in a.copy ? a.copy[i] : Reflect.get(e, t, r);
		return Object.is(o, n) || (Ze(a), a.fields?.add(String(i)), a.copy[i] = n), !0;
	},
	deleteProperty(e, t) {
		let n = t, r = V.get(e) ?? B.get(e);
		return n in (r.copy ?? r.base) && (Ze(r), r.fields?.add(String(n)), delete r.copy[n]), !0;
	},
	has(e, t) {
		let n = V.get(e) ?? B.get(e);
		return t in (n.copy ?? n.base);
	},
	ownKeys(e) {
		let t = V.get(e) ?? B.get(e);
		return Reflect.ownKeys(t.copy ?? t.base);
	},
	getOwnPropertyDescriptor(e, t) {
		let n = V.get(e) ?? B.get(e), r = Reflect.getOwnPropertyDescriptor(n.copy ?? n.base, t);
		return r && (r.configurable = !0), r;
	}
};
function et(e, t, n) {
	let r = Qe({
		base: n,
		parent: e,
		key: t,
		copy: null,
		children: /* @__PURE__ */ new Map()
	});
	return e.copy !== null && (e.copy[t] = r), r;
}
function tt(e) {
	if (e.copy === null) return e.base;
	let t = e.copy;
	for (let e of Reflect.ownKeys(t)) {
		let n = H(t[e]);
		n !== null && (t[e] = tt(n));
	}
	return t;
}
function nt(e, t) {
	let n = [];
	if (e.copy !== null) {
		let r = e.base;
		for (let i of Reflect.ownKeys(e.copy)) {
			let a = e.copy[i];
			H(a)?.parent !== e && (Object.is(r[i], a) || n.push([...t, i].map(String).join(".")));
		}
	}
	for (let [r, i] of e.children) {
		let e = B.get(i);
		e.copy !== null && n.push(...nt(e, [...t, r]));
	}
	return n;
}
function rt(e) {
	if (e.length === 0) return "";
	let t = e[0].split(".");
	for (let n of e.slice(1)) {
		let e = n.split("."), r = 0;
		for (; r < t.length && r < e.length && t[r] === e[r];) r++;
		t.length = r;
	}
	return t.join(".");
}
function it(e, t, n) {
	if (!Xe(e)) throw Error("pavlus: produce needs an object or array state");
	let r = {
		fields: n,
		base: e,
		parent: null,
		key: "",
		copy: null,
		children: /* @__PURE__ */ new Map()
	};
	if (t(Qe(r)) !== void 0) throw Error("pavlus: a produce recipe must not return a value");
	let i = nt(r, []);
	return {
		next: r.copy === null ? e : tt(r),
		changed: r.copy !== null,
		paths: i,
		root: rt(i)
	};
}
// src/plugins/store/mod.ts
function at(e) {
	let { type: t, path: n } = e;
	return t === "merge" ? {
		type: t,
		path: n,
		keys: Object.keys(e.value)
	} : t === "move" ? {
		type: t,
		path: n,
		from: e.from,
		to: e.to
	} : t === "insert" ? {
		type: t,
		path: n,
		index: e.index
	} : {
		type: t,
		path: n
	};
}
function ot(e, t) {
	let n = Ge(t.path), r = (e, t) => ({
		plugin: "store",
		type: "set",
		path: e,
		value: t
	}), i = R(e, n), a = n.length;
	if (!i.exists) {
		for (a = 0; a < n.length && R(e, n.slice(0, a + 1)).exists;) a++;
		a++;
	}
	let o = n.slice(0, a - 1), s = R(e, o);
	return a > 0 && Array.isArray(s.value) && (t.type === "remove" || !i.exists) ? r(o, s.value) : i.exists ? r(t.path, i.value) : {
		plugin: "store",
		type: "remove",
		path: n.slice(0, a)
	};
}
function st(e, t = {}) {
	let n = t.now ?? Date.now, r = t.maxHistory ?? 1e3, i = e, a = [], o, s = (e, s) => {
		let c = Ye(i, e);
		if (c === i) return !1;
		if (s && r > 0 && (a.push({
			timestamp: n(),
			effect: e,
			restoreEffect: ot(i, e)
		}), a.length > r && a.shift()), t.trackChanges) {
			if (!s || o && o.changes.length >= 64) o = void 0;
			else {
				o ??= {
					prev: i,
					changes: []
				};
				let t = at(e);
				o.changes.push(typeof t.path == "string" ? t : {
					...t,
					path: [...t.path]
				});
			}
		}
		return i = c, !0;
	}, c = () => {
		let e = a.pop();
		return e ? (s(e.restoreEffect, !1), !0) : !1;
	}, l = (e, t, s) => {
		let c = Ge(e.path ?? ""), l = i;
		for (let e of c) {
			if (!l || typeof l != "object" || !Object.hasOwn(l, e)) return !1;
			l = l[e];
		}
		if (c.length && l == null) return !1;
		let { next: u, changed: d, root: f } = it(l, e.recipe, s);
		if (!d) return !1;
		let p = c.length ? c : f;
		return t && r > 0 && (a.push({
			timestamp: n(),
			effect: e,
			restoreEffect: {
				plugin: "store",
				type: "set",
				path: p,
				value: R(i, p).value
			}
		}), a.length > r && a.shift()), o = void 0, i = c.length ? Ye(i, {
			plugin: "store",
			type: "set",
			path: c,
			value: u
		}) : u, !0;
	};
	return {
		get history() {
			return a;
		},
		getState: () => i,
		...t.inject && { injectMessage: () => i },
		takeChanges(e, t) {
			let n = o;
			return o = void 0, n && n.prev === e && i === t ? n.changes : void 0;
		},
		handle(e, t) {
			switch (e.type) {
				case "set":
				case "merge":
				case "insert":
				case "move":
				case "remove":
				case "update": {
					let n = i, r = e.type === "update" && e.onSuccess !== void 0 ? /* @__PURE__ */ new Set() : void 0;
					if ((e.type === "update" ? l(e, !0, r) : s(e, !0)) && e.onSuccess !== void 0) {
						let a = {
							prev: n,
							next: i
						};
						e.type === "update" ? r?.size && r.size <= 64 && (a.changes = [{
							type: "update",
							path: e.path ?? [],
							keys: [...r]
						}]) : a.changes = [at(e)], t({
							id: e.onSuccess,
							origin: "store",
							payload: a
						});
					}
					return;
				}
				case "undo":
				case "restoreTo": {
					let n = i;
					if (e.type === "undo") for (let t = 0; t < (e.steps ?? 1) && c(); t++);
					else for (; a.length && a[a.length - 1].timestamp > e.timestamp;) c();
					n !== i && e.onSuccess !== void 0 && t({
						id: e.onSuccess,
						origin: "store",
						payload: {
							prev: n,
							next: i
						}
					});
					return;
				}
			}
		}
	};
}
// src/core/mod.ts
function ct(e) {
	let { app: t, mount: n, init: i, ...a } = e, o = r(t), s = !0, c = We({
		...a,
		app: (e, t) => s ? o(e, t) : []
	}), l = new Set(Object.values(a.plugins).map((e) => () => e.dispose?.()));
	function u() {
		if (!s) return;
		s = !1;
		let e = [];
		for (let t of [...l].reverse()) try {
			t();
		} catch (t) {
			e.push(t);
		}
		if (l.clear(), e.length === 1) throw e[0];
		if (e.length) throw AggregateError(e, "pavlus: client cleanup failed");
	}
	function d(e) {
		e && "bindState" in e && typeof e.bindState == "function" && e.bindState(c.getState);
	}
	Object.hasOwn(a.plugins, "dom") && d(a.plugins.dom), c.start();
	try {
		if (n !== void 0) {
			let e = ye(t);
			if (!e) throw Error("pavlus: `mount` needs an `app` that is a component with a `view`");
			if (!Object.hasOwn(a.plugins, "dom")) throw Error("pavlus: `mount` needs the dom plugin (new DomPlugin())");
			c.perform(O.mount(n, e, { onMounted: "mounted" }));
		}
		return i && c.dispatch(i), {
			dispatch: c.dispatch,
			perform(e) {
				s && c.perform(e);
			},
			dispose: u,
			releaseScope: c.releaseScope,
			use(e, t) {
				if (!s) throw Error("pavlus: client unmounted");
				e === "dom" && d(t);
				let n = c.use(e, t);
				return s ? l.add(n) : n(), () => {
					l.delete(n), n();
				};
			}
		};
	} catch (e) {
		try {
			u();
		} catch {}
		throw e;
	}
}
// src/runtime/list-order.ts
function lt(e) {
	let t = -1, n = 0;
	for (; n < e.length; n++) {
		let r = e[n];
		if (!(r < 0)) {
			if (r < t) break;
			t = r;
		}
	}
	if (n === e.length) return null;
	let r = [], i = new Int32Array(e.length);
	for (let t = 0; t < e.length; t++) {
		let n = e[t];
		if (n < 0) continue;
		let a = 0, o = r.length;
		for (o && e[r[o - 1]] < n && (a = o); a < o;) {
			let t = Math.floor((a + o) / 2);
			e[r[t]] < n ? a = t + 1 : o = t;
		}
		i[t] = a === 0 ? -1 : r[a - 1], r[a] = t;
	}
	let a = new Uint8Array(e.length);
	for (let e = r[r.length - 1]; e >= 0; e = i[e]) a[e] = 1;
	return a;
}
// src/runtime/helpers.ts
var ut = /* @__PURE__ */ t({
	asView: () => gt,
	bindingMask: () => wt,
	changedRows: () => yt,
	checkListKey: () => xt,
	childEnv: () => pe,
	diffKeyedList: () => Ct,
	joinClasses: () => pt,
	resolveOutlet: () => fe,
	rowOffsets: () => bt,
	sameValues: () => ht,
	setAttr: () => mt,
	toAttr: () => ft,
	toText: () => dt
});
function dt(e) {
	return e == null || e === !1 ? "" : String(e);
}
function ft(e) {
	return e == null || e === !1 ? null : e === !0 ? "" : String(e);
}
function pt(e) {
	let t = e.filter(Boolean).join(" ");
	return t === "" ? null : t;
}
function mt(e, t, n) {
	n !== null && (e[t] = n);
}
function ht(e, t) {
	return e === t || Array.isArray(e) && Array.isArray(t) && e.length === t.length && e.every((e, n) => e === t[n]);
}
function gt(e) {
	if (e == null) return null;
	let t = e.view ?? e;
	if (typeof t.render != "function") throw Error("pavlus: +{...} needs a view or a component with a view");
	return t;
}
function _t(e, t) {
	if (typeof e != "string" && typeof e != "number") return;
	let n = Number(e);
	if (Number.isInteger(n) && n >= 0 && n < t && String(n) === String(e)) return n;
}
function vt(e, t) {
	if (t?.type !== "move") return e;
	let { from: n, to: r } = t;
	return e === r ? n : n < r && e >= n && e < r ? e + 1 : n > r && e > r && e <= n ? e - 1 : e;
}
function yt(e, t, n, r, i) {
	if (!e.length) return;
	let a = {
		keys: Object.create(null),
		edits: []
	}, o = (e) => e + 1 < r.length ? i(r[e + 1], e + 1) : void 0;
	for (let s of e) {
		if (!s) return;
		let c = typeof s.path == "string" ? s.path.split(".") : s.path;
		if (!Array.isArray(c) || c[0] !== t) return;
		if (s.type === "remove") {
			let t = _t(c[1], n.length);
			return e.length !== 1 || c.length !== 2 || t === void 0 || n.length !== r.length + 1 ? void 0 : (a.structure = {
				type: "remove",
				index: t,
				key: i(n[t], t)
			}, a);
		}
		if (s.type === "insert") {
			let t = s.index;
			if (e.length !== 1 || c.length !== 1 || !Number.isInteger(t) || t < 0 || t >= r.length || r.length !== n.length + 1) return;
			let l = i(r[t], t);
			return n.some((e, t) => i(e, t) === l) ? void 0 : (a.keys[t] = l, a.structure = {
				type: "insert",
				index: t,
				anchor: o(t)
			}, a);
		}
		if (n.length !== r.length) return;
		if (s.type === "move") {
			let { from: e, to: t } = s;
			if (c.length !== 1 || a.structure || a.edits.length || e === t || !Number.isInteger(e) || !Number.isInteger(t) || e < 0 || t < 0 || e >= n.length || t >= r.length) return;
			let l = i(n[e], e);
			if (l !== i(r[t], t)) return;
			a.structure = {
				type: "move",
				from: e,
				to: t,
				key: l,
				anchor: o(t)
			};
			continue;
		}
		if (s.type !== "set" && s.type !== "merge") return;
		let l = _t(c[1], r.length);
		if (l === void 0) return;
		if (a.keys[l] !== void 0) continue;
		let u = vt(l, a.structure), d = i(r[l], l);
		if (d !== i(n[u], u)) return;
		a.keys[l] = d, a.edits.push(l);
	}
	return a.edits.sort((e, t) => e - t), a;
}
function bt(e, t) {
	let n = [0];
	for (let r = 0; r < e.length; r++) n.push(n[r] + t(e[r], r));
	return n;
}
function xt(e, t, n, r) {
	let i = e.get(t);
	if (i !== void 0) {
		let e = r === void 0 ? "" : ` at line ${r}`;
		throw Error(`pavlus: duplicate key ${t}${e} (positions ${i + 1} and ${n + 1})`);
	}
	e.set(t, n);
}
function St(e, t) {
	let n = /* @__PURE__ */ new Map();
	for (let r = 0; r < e.length; r++) xt(n, e[r], r, t);
	return n;
}
function Ct(e, t, n, r, i, a, o) {
	if (o) {
		let e = o.structure;
		if (e?.type === "remove") i.remove(e.key, e.index);
		else if (e) {
			let t = e.anchor === void 0 ? r : n(e.anchor);
			e.type === "insert" ? i.insert(e.index, t, e.index) : i.move(e.key, t, e.from, e.to + Number(e.from < e.to));
		}
		for (let t of o.edits) i.common(vt(t, e), t);
		return;
	}
	if (!e.length && t.length && i.insertRange) return St(t, a), i.insertRange(0, t.length, r, 0);
	let s = St(e, a);
	if (!t.length && e.length && i.clear) return i.clear();
	if (ht(e, t)) {
		for (let e = 0; e < t.length; e++) i.common(e, e);
		return;
	}
	let c = St(t, a);
	for (let t of e) c.has(t) || i.remove(t, s.get(t));
	let l = Int32Array.from(t, (e) => s.get(e) ?? -1), u = lt(l);
	for (let a = t.length - 1; a >= 0; a--) {
		if (l[a] >= 0 && (!u || u[a])) continue;
		let o = a + 1 < t.length ? n(t[a + 1]) : r, s = a + 1 < t.length ? l[a + 1] : e.length;
		if (l[a] >= 0) i.move(t[a], o, l[a], s);
		else if (i.insertRange && a > 0 && l[a - 1] < 0) {
			let e = a + 1;
			for (; a > 0 && l[a - 1] < 0;) a--;
			i.insertRange(a, e, o, s);
		} else i.insert(a, o, s);
	}
	l.forEach((e, t) => {
		e >= 0 && i.common(e, t);
	});
}
function wt(e, t, n) {
	if (!e?.length || !n || typeof n != "object" || Array.isArray(n)) return -1;
	let r = 0;
	for (let i of e) {
		if (!i) return -1;
		let e = i.path;
		if ((i.type === "merge" || i.type === "update") && i.keys?.length && (e === "" || Array.isArray(e) && !e.length)) {
			for (let e of i.keys) {
				if (e.includes(".") || !Object.hasOwn(t, e)) return -1;
				r |= t[e];
			}
			continue;
		}
		if (i.type !== "set" && i.type !== "merge") return -1;
		let a;
		if (typeof e == "string") a = e;
		else if (Array.isArray(e) && e.every((e) => typeof e == "string" && !e.includes("."))) a = e.join(".");
		else return -1;
		if (!Object.hasOwn(t, a)) return -1;
		let o = n, s = 0;
		for (let e = a.indexOf("."); e >= 0; e = a.indexOf(".", s)) {
			if (o = o[a.slice(s, e)], !o || typeof o != "object" || Array.isArray(o)) return -1;
			s = e + 1;
		}
		r |= t[a];
	}
	return r;
}
// src/template/errors.ts
var U = class extends Error {
	line;
	col;
	constructor(e, t, n) {
		super(`${e} (line ${t}, col ${n})`), this.name = "TemplateError", this.line = t, this.col = n;
	}
}, Tt = /* @__PURE__ */ "=> === !== ?? ?. && || == != <= >= + - * / % < > ! ? : . , ( ) [ ]".split(" "), Et = {
	true: {
		k: "lit",
		value: !0
	},
	false: {
		k: "lit",
		value: !1
	},
	null: {
		k: "lit",
		value: null
	},
	undefined: {
		k: "lit",
		value: void 0
	}
}, Dt = {
	n: "\n",
	t: "	",
	r: "\r"
}, Ot = "compute it in component code (framework/docs/philosophy.md)", kt = /* @__PURE__ */ new Set([
	"+",
	"-",
	"*",
	"/",
	"%",
	"==",
	"!=",
	"===",
	"!==",
	"<",
	">",
	"<=",
	">=",
	"&&",
	"||"
]);
function At(e, t) {
	let n = [], r = (e, n) => new U(e, t.line, t.col + n), i = 0;
	for (; i < e.length;) {
		let t = e[i];
		if (/\s/.test(t)) {
			i++;
			continue;
		}
		if (/[0-9]/.test(t) || t === "." && /[0-9]/.test(e[i + 1] ?? "")) {
			let t = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(e.slice(i));
			n.push({
				t: "num",
				v: Number(t[0]),
				pos: i
			}), i += t[0].length;
			continue;
		}
		if (t === "\"" || t === "'") {
			let a = "", o = i + 1;
			for (;;) {
				if (o >= e.length) throw r("Unterminated string", i);
				let n = e[o];
				if (n === "\\") {
					let t = e[o + 1] ?? "";
					a += Dt[t] ?? t, o += 2;
				} else if (n === t) {
					o++;
					break;
				} else a += n, o++;
			}
			n.push({
				t: "str",
				v: a,
				pos: i
			}), i = o;
			continue;
		}
		if (/[A-Za-z_$]/.test(t)) {
			let t = /^[\w$]+/.exec(e.slice(i));
			n.push({
				t: "id",
				v: t[0],
				pos: i
			}), i += t[0].length;
			continue;
		}
		let a = Tt.find((t) => e.startsWith(t, i));
		if (!a) throw r(`Unexpected character "${t}"`, i);
		n.push({
			t: "p",
			v: a,
			pos: i
		}), i += a.length;
	}
	return n.push({
		t: "eof",
		v: "",
		pos: e.length
	}), n;
}
function jt(e) {
	return e === "=>" ? "an arrow function" : e === "?." ? "optional chaining" : e === "??" ? "the nullish operator" : e === "?" || e === ":" ? "a ternary" : e === "!" ? "negation (!)" : e === "(" || e === ")" ? "a call (or parentheses)" : e === "[" ? "an array literal" : kt.has(e) ? `the "${e}" operator` : `"${e}"`;
}
var Mt = class {
	i = 0;
	toks;
	at;
	constructor(e, t) {
		this.toks = e, this.at = t;
	}
	err(e, t) {
		return new U(e, this.at.line, this.at.col + t.pos);
	}
	peek() {
		return this.toks[this.i];
	}
	isP(e) {
		let t = this.peek();
		return t.t === "p" && t.v === e;
	}
	refuse() {
		let e = this.peek();
		throw e.t === "p" ? this.err(`${jt(e.v)} is not allowed in a template expression — ${Ot}`, e) : this.err(e.t === "eof" ? "Unexpected end of expression" : `Unexpected "${e.v}"`, e);
	}
	parseAll() {
		let e = this.expr();
		return this.peek().t !== "eof" && this.refuse(), e;
	}
	expr() {
		let e = this.peek();
		if (e.t === "num" || e.t === "str") return this.i++, {
			k: "lit",
			value: e.v
		};
		if (e.t === "id") {
			this.i++;
			let t = Et[e.v];
			if (t) return t;
			let n = {
				k: "id",
				name: e.v
			};
			for (;;) if (this.isP(".")) {
				this.i++;
				let e = this.peek();
				e.t !== "id" && this.refuse(), this.i++, n = {
					k: "member",
					obj: n,
					prop: e.v
				};
			} else if (this.isP("[")) {
				this.i++;
				let e = this.peek();
				e.t !== "num" && e.t !== "str" && this.refuse(), this.i++, this.isP("]") || this.refuse(), this.i++, n = {
					k: "index",
					obj: n,
					index: {
						k: "lit",
						value: e.v
					}
				};
			} else return n;
		}
		this.refuse();
	}
};
function W(e, t) {
	if (!e.trim()) throw new U("Empty expression", t.line, t.col);
	return new Mt(At(e, t), t).parseAll();
}
function Nt(e, t) {
	let n = At(e, t);
	new Mt(n, t);
	let r = "", i = n[0];
	if (!i || i.t !== "id") throw new U("Event handler must be a message id like `save` or `remove(item)`", t.line, t.col);
	r = i.v;
	let a = 1;
	for (;;) {
		let e = n[a], t = n[a + 1];
		if (e && e.t === "p" && e.v === "." && t && t.t === "id") r += `.${t.v}`, a += 2;
		else break;
	}
	let o = [], s = n[a];
	if (s && s.t === "p" && s.v === "(") {
		for (a++;;) {
			let e = n[a];
			if (e && e.t === "p" && e.v === ")") break;
			if (e && e.t === "eof") throw new U("Unclosed ( in event arguments", t.line, t.col + e.pos);
			let r = [], i = 0;
			for (; a < n.length; a++) {
				let e = n[a];
				if (e.t === "eof" || e.t === "p" && i === 0 && (e.v === "," || e.v === ")")) break;
				e.t === "p" && (e.v === "(" || e.v === "[") && i++, e.t === "p" && (e.v === ")" || e.v === "]") && i--, r.push(e);
			}
			let s = r[r.length - 1], c = {
				t: "eof",
				v: "",
				pos: s ? s.pos + String(s.v).length : 0
			}, l = new Mt([...r, c], t);
			o.push(l.parseAll());
			let u = n[a];
			if (u && u.t === "p" && u.v === ",") a++;
			else if (u && u.t === "p" && u.v === ")") break;
			else throw new U("Unclosed ( in event arguments", t.line, t.col);
		}
		a++;
		let e = n[a];
		if (e && e.t !== "eof") throw new U(`Unexpected "${e.v}" after event arguments`, t.line, t.col + e.pos);
	} else {
		let e = n[a];
		if (e && e.t !== "eof") throw new U(`${jt(String(e.v))} is not allowed in an event binding — ${Ot}`, t.line, t.col + e.pos);
	}
	return {
		msg: r,
		args: o
	};
}
// src/template/parser.ts
var Pt = /* @__PURE__ */ new Set([
	"area",
	"base",
	"br",
	"col",
	"embed",
	"hr",
	"img",
	"input",
	"link",
	"meta",
	"source",
	"track",
	"wbr"
]), Ft = /* @__PURE__ */ new Set([
	"String",
	"Array",
	"Map",
	"Set",
	"Error"
]);
function G(e, t) {
	return {
		line: e.no,
		col: e.indent + t + 1
	};
}
function It(e) {
	let t = 0, n = "";
	for (let r = 0; r < e.length; r++) {
		let i = e[r];
		if (n) i === "\\" ? r++ : i === n && (n = "");
		else if ((i === "\"" || i === "'") && (t > 0 || r === 0 || /^match\s+$/.test(e.slice(0, r)))) n = i;
		else if (i === "(" || i === "{") t++;
		else if (i === ")" || i === "}") t--;
		else if (t === 0 && i === "/" && e[r + 1] === "/" && (r === 0 || /\s/.test(e[r - 1]))) return e.slice(0, r).trimEnd();
	}
	return e;
}
function Lt(e, t, n) {
	let r = 0, i = "";
	for (let n = t; n < e.length; n++) {
		let t = e[n];
		if (i) t === "\\" ? n++ : t === i && (i = "");
		else if (t === "\"" || t === "'") i = t;
		else if (t === "{") r++;
		else if (t === "}" && --r === 0) return n;
	}
	let a = G(n, t);
	throw new U("Unclosed {", a.line, a.col);
}
function Rt(e, t, n, r) {
	let i = [], a = "";
	for (let r = 0; r < e.length; r++) {
		let o = e[r];
		if (o === "\\" && (e[r + 1] === "{" || e[r + 1] === "}")) a += e[++r];
		else if (o === "{") {
			let o = Lt(e, r, n);
			a && i.push(a), a = "", i.push(W(e.slice(r + 1, o), G(n, t + r + 1))), r = o;
		} else a += o;
	}
	return a && i.push(a), zt(i, n, r), i;
}
function zt(e, t, n) {
	if (n) for (let r = 0; r < e.length; r++) {
		if (typeof e[r] == "string") continue;
		let i = r + 1;
		for (; i < e.length;) {
			let t = e[i];
			if (typeof t != "string" || t.trim()) break;
			i++;
		}
		if (i < e.length && typeof e[i] != "string") {
			n("Two interpolations with no static text between them — compose the value in code and pass one field (framework/docs/philosophy.md)", t.no);
			return;
		}
		r = i - 1;
	}
}
function Bt(e, t) {
	let n = t, r = 0, i = "";
	for (; n < e.length; n++) {
		let t = e[n];
		if (i) t === "\\" ? n++ : t === i && (i = "");
		else if (t === "\"" || t === "'") i = t;
		else if (t === "(" || t === "[" || t === "{") r++;
		else if (t === ")" || t === "]" || t === "}") {
			if (r === 0) break;
			r--;
		} else if (r === 0 && (/\s/.test(t) || t === ",")) break;
	}
	return n;
}
function Vt(e, t, n, r) {
	let i = [], a = t;
	for (;;) {
		for (; a < e.length && (/\s/.test(e[a]) || e[a] === ",");) a++;
		if (a >= e.length) {
			let e = G(n, t - 1);
			throw new U("Unclosed (", e.line, e.col);
		}
		if (e[a] === ")") return {
			attrs: i,
			end: a + 1
		};
		if (e.startsWith("...", a)) {
			let t = G(n, a), r = Bt(e, a + 3);
			i.push({
				name: "...",
				value: [W(e.slice(a + 3, r), G(n, a + 3))],
				bare: !0,
				pos: t,
				spread: !0
			}), a = r;
			continue;
		}
		let o = /^[@\w:.\-]+/.exec(e.slice(a));
		if (!o) {
			let t = G(n, a);
			throw new U(`Unexpected "${e[a]}" in attributes`, t.line, t.col);
		}
		let s = o[0], c = G(n, a);
		if (a += s.length, e[a] !== "=") i.push({
			name: s,
			value: null,
			bare: !1,
			pos: c
		});
		else if (a++, s.startsWith("@")) {
			let t = Bt(e, a);
			i.push({
				name: s,
				value: null,
				bare: !0,
				pos: c,
				raw: e.slice(a, t)
			}), a = t;
		} else if (e[a] === "\"" || e[a] === "'") {
			let t = e[a], o = a + 1;
			for (; o < e.length && e[o] !== t;) o += e[o] === "\\" ? 2 : 1;
			if (o >= e.length) {
				let e = G(n, a);
				throw new U("Unterminated string", e.line, e.col);
			}
			i.push({
				name: s,
				value: Rt(e.slice(a + 1, o), a + 1, n, r),
				bare: !1,
				pos: c
			}), a = o + 1;
		} else if (e[a] === "{") {
			let t = Lt(e, a, n);
			i.push({
				name: s,
				value: [W(e.slice(a + 1, t), G(n, a + 1))],
				bare: !0,
				pos: c
			}), a = t + 1;
		} else {
			let t = Bt(e, a);
			i.push({
				name: s,
				value: [W(e.slice(a, t), G(n, a))],
				bare: !0,
				pos: c
			}), a = t;
		}
	}
}
var Ht = class {
	nid = 0;
	warn;
	constructor(e) {
		this.warn = e;
	}
	element(e) {
		let t = e.text, n = 0, r = /^[A-Za-z][\w-]*/.exec(t), i = "div";
		r && (i = r[0], n = i.length);
		let a = {
			type: "element",
			nid: this.nid++,
			tag: i,
			classes: [],
			toggles: [],
			attrs: [],
			events: [],
			children: [],
			pos: G(e, 0)
		};
		for (;;) {
			let e = /^([.#])([\w-]+)/.exec(t.slice(n));
			if (!e) break;
			e[1] === "." ? a.classes.push(e[2]) : a.attrs.push({
				name: "id",
				value: [e[2]]
			}), n += e[0].length;
		}
		if (n === 0) {
			let n = G(e, 0);
			throw new U(`Cannot parse line "${t}"`, n.line, n.col);
		}
		if (t[n] === "(") {
			let r = Vt(t, n + 1, e, this.warn);
			for (let e of r.attrs) this.addAttr(a, e);
			n = r.end;
		}
		let o = t.slice(n);
		if (o && !/^\s/.test(o)) {
			let t = G(e, n);
			throw new U(`Unexpected "${o[0]}"`, t.line, t.col);
		}
		let s = o.trim();
		if (s) {
			let t = Rt(s, n + (o.length - o.trimStart().length), e, this.warn);
			a.children.push({
				type: "text",
				nid: this.nid++,
				line: e.no,
				parts: t
			});
		}
		return a;
	}
	addAttr(e, t) {
		if (t.spread) throw new U("`...spread` is only allowed in component props (+Name(...))", t.pos.line, t.pos.col);
		let n = () => {
			if (t.value?.length !== 1 || typeof t.value[0] == "string") throw new U(`"${t.name}" needs an expression value`, t.pos.line, t.pos.col);
			return t.value[0];
		};
		if (t.name.startsWith("@")) {
			let [n, ...r] = t.name.slice(1).split(".");
			if (!t.raw) throw new U("Event handler must be a message id like `save` or `remove(item)`", t.pos.line, t.pos.col);
			let { msg: i, args: a } = Nt(t.raw, t.pos), o = {
				name: n,
				msg: i,
				args: a,
				prevent: r.includes("prevent"),
				stop: r.includes("stop")
			};
			e.events.push(o);
		} else if (t.name.startsWith("class:")) {
			let r = {
				name: t.name.slice(6),
				test: n()
			};
			e.toggles.push(r);
		} else {
			let n = {
				name: t.name,
				value: t.value
			};
			e.attrs.push(n);
		}
	}
	embed(e, t) {
		let n = e.text, r = (t, n) => {
			let r = G(e, n);
			throw new U(t, r.line, r.col);
		}, i = 1, a = null, o = null, s = "";
		if (n[i] === "{") {
			let t = Lt(n, i, e);
			o = W(n.slice(i + 1, t), G(e, i + 1)), i = t + 1;
		} else {
			let e = /^[A-Za-z_$][\w$]*/.exec(n.slice(i));
			if (!e) return r("Expected a component name or {expression} after +", i);
			if (a = e[0], !t.has(a)) return r(`"${a}" is not imported. Add \`import ${a} from "..."\` or use +{${a}} for a component that comes from the state`, i);
			s = a[0].toLowerCase() + a.slice(1), i += a.length;
		}
		if (n[i] === "#") {
			let e = /^#([A-Za-z_$][\w$]*)/.exec(n.slice(i));
			if (!e) return r("Instance name must be an identifier", i);
			s = e[1], i += e[0].length;
		}
		if (!s) return r("A dynamic component needs an instance name: +{expr}#name(...)", i);
		let c = [], l = null;
		if (n[i] === "(") {
			let t = Vt(n, i + 1, e, this.warn);
			for (let e of t.attrs) if (e.spread) c.push({ spread: e.value[0] });
			else if (!/^[A-Za-z_$][\w$]*$/.test(e.name)) throw new U(`"${e.name}" is not a valid prop name`, e.pos.line, e.pos.col);
			else if (e.name === "key") {
				let t = e.value ?? [];
				if (t.length !== 1 || typeof t[0] == "string") throw new U("The embed's key must be one expression: key=user.id", e.pos.line, e.pos.col);
				l = t[0];
			} else c.push({
				name: e.name,
				value: e.value
			});
			i = t.end;
		}
		return n.slice(i).trim() ? r(`Unexpected "${n.slice(i).trim()}" after component`, i) : {
			type: "embed",
			nid: this.nid++,
			component: a,
			dynamic: o,
			name: s,
			key: l,
			props: c,
			pos: G(e, 0)
		};
	}
	text(e, t, n) {
		return {
			type: "text",
			nid: this.nid++,
			line: e.no,
			parts: Rt(t, n, e, this.warn)
		};
	}
};
function Ut(e, t = {}) {
	let n = new Ht(t.warn), r = [];
	e.split(/\r?\n/).forEach((e, t) => {
		if (!e.trim()) return;
		let n = t + 1, i = e.length - e.trimStart().length;
		if (e.slice(0, i).includes("	")) throw new U("Tabs are not allowed, use spaces", n, 1);
		let a = e.trim();
		a.startsWith("//") || (a.startsWith("|") || (a = It(a)), a && r.push({
			no: n,
			indent: i,
			text: a
		}));
	});
	let i = [], a = [], o = /* @__PURE__ */ new Set(), s = [{
		indent: -1,
		childIndent: null,
		into: i
	}];
	for (let [e, t] of r.entries()) {
		let c = /^import\s+([A-Za-z_$][\w$]*)\s+from\s+(?:"([^"]+)"|'([^']+)')$/.exec(t.text);
		if (c) {
			let e = (e) => {
				throw new U(e, t.no, t.indent + 1);
			};
			(t.indent !== 0 || i.length > 0) && e("`import` lines must be at the top of the file"), (!/^[A-Z]/.test(c[1]) || Ft.has(c[1])) && e(`"${c[1]}" cannot be used as a component name (start with a capital letter, not ${[...Ft].join("/")})`), o.has(c[1]) && e(`"${c[1]}" is imported twice`), o.add(c[1]), a.push({
				local: c[1],
				from: c[2] ?? c[3]
			});
			continue;
		}
		for (; s[s.length - 1].indent >= t.indent;) s.pop();
		let l = s[s.length - 1];
		if (l.childIndent === null) l.childIndent = t.indent;
		else if (l.childIndent !== t.indent) throw new U("Inconsistent indentation", t.no, 1);
		let u = t.text, d = null, f = null, p;
		if (l.match) {
			let { branches: n } = l.match;
			if (n.at(-1)?.test === null) throw new U("The _ case must be last", t.no, t.indent + 1);
			let i = u.replace(/:$/, "").trimEnd(), a = i === "_" ? null : W(i, G(t, 0));
			if ((r[e + 1]?.indent ?? -1) <= t.indent) throw new U("Expected an indented case body", t.no, t.indent + 1);
			f = [], n.push({
				line: t.no,
				test: a,
				children: f
			}), s.push({
				indent: t.indent,
				childIndent: null,
				into: f
			});
		} else {
			if (l.into === null) throw new U("This line cannot have children", t.no, 1);
			if (/^match(?:\s|:?$)/.test(u)) {
				let i = u.slice(5).replace(/:$/, "").trim();
				if (!i) throw new U("Expected a value after match", t.no, t.indent + 1);
				if ((r[e + 1]?.indent ?? -1) <= t.indent) throw new U("Expected an indented match case", t.no, t.indent + 1);
				let a = {
					type: "if",
					nid: n.nid++,
					line: t.no,
					match: W(i, G(t, u.indexOf(i, 5))),
					branches: []
				};
				l.into.push(a), s.push({
					indent: t.indent,
					childIndent: null,
					into: null,
					match: a
				});
			} else {
				if (p = /^if\s+(.+?):?$/.exec(u)) {
					let e = {
						type: "if",
						nid: n.nid++,
						line: t.no,
						branches: [{
							test: W(p[1], G(t, u.indexOf(p[1]))),
							children: []
						}]
					};
					d = e, f = e.branches[0].children;
				} else if ((p = /^else\s+if\s+(.+?):?$/.exec(u)) || /^else:?$/.test(u)) {
					let e = l.into[l.into.length - 1];
					if (e?.type !== "if" || e.match || e.branches[e.branches.length - 1].test === null) throw new U("`else` without matching `if`", t.no, t.indent + 1);
					let n = {
						test: p ? W(p[1], G(t, u.lastIndexOf(p[1]))) : null,
						children: []
					};
					e.branches.push(n), f = n.children;
				} else if (p = /^for\s+(\w+)(?:\s*,\s*(\w+))?\s+in\s+(.+?):?$/.exec(u)) {
					let e = p[3], r = null, i = /^(.+?)\s+key\s+(.+)$/.exec(e);
					i && (e = i[1], r = i[2]);
					let a = {
						type: "for",
						nid: n.nid++,
						line: t.no,
						item: p[1],
						index: p[2] ?? null,
						of: W(e, G(t, u.indexOf(e))),
						key: r === null ? null : W(r, G(t, u.lastIndexOf(r))),
						children: []
					};
					d = a, f = a.children;
				} else if (u.startsWith("|")) {
					let e = u.slice(u[1] === " " ? 2 : 1);
					d = n.text(t, e, u[1] === " " ? 2 : 1);
				} else if (u.startsWith("{")) d = n.text(t, u, 0);
				else if (/^\+outlet\b/.test(u)) {
					if (u.trim() !== "+outlet") throw new U("`+outlet` takes nothing after it", t.no, t.indent + 8);
					d = {
						type: "outlet",
						nid: n.nid++,
						line: t.no
					};
				} else if (u.startsWith("+")) d = n.embed(t, o);
				else {
					let e = n.element(t);
					d = e, f = Pt.has(e.tag) ? null : e.children;
				}
				if (d) {
					let e = l.into[l.into.length - 1];
					d.type === "text" && e?.type === "text" && d.parts.unshift("\n"), l.into.push(d);
				}
				s.push({
					indent: t.indent,
					childIndent: null,
					into: f
				});
			}
		}
	}
	return {
		imports: a,
		nodes: i
	};
}
// src/compiler/analyze.ts
function K(e, t) {
	switch (e.k) {
		case "lit": return;
		case "id":
			t.add(e.name);
			return;
		case "member":
			K(e.obj, t);
			return;
		case "index":
			K(e.obj, t), K(e.index, t);
			return;
	}
}
function Wt(e, t) {
	for (let n of e ?? []) typeof n != "string" && K(n, t);
}
var Gt = /* @__PURE__ */ new WeakMap();
function q(e) {
	let t = Gt.get(e);
	if (t) return t;
	let n = /* @__PURE__ */ new Set();
	switch (e.type) {
		case "text":
			Wt(e.parts, n);
			break;
		case "element":
			e.attrs.forEach((e) => Wt(e.value, n)), e.toggles.forEach((e) => K(e.test, n)), e.events.forEach((e) => e.args.forEach((e) => K(e, n))), J(e.children).forEach((e) => n.add(e));
			break;
		case "if":
			e.match && K(e.match, n);
			for (let t of e.branches) t.test && K(t.test, n), J(t.children).forEach((e) => n.add(e));
			break;
		case "outlet":
			n.add("");
			break;
		case "embed":
			e.dynamic && K(e.dynamic, n), e.key && K(e.key, n);
			for (let t of e.props) "spread" in t ? K(t.spread, n) : Wt(t.value, n);
			break;
		case "for": {
			let t = J(e.children);
			e.key && K(e.key, t), t.delete(e.item), e.index && t.delete(e.index), t.forEach((e) => n.add(e)), K(e.of, n);
			break;
		}
	}
	return Gt.set(e, n), n;
}
function J(e) {
	let t = /* @__PURE__ */ new Set();
	for (let n of e) q(n).forEach((e) => t.add(e));
	return t;
}
// src/compiler/fields.ts
function Y(e, t, n = "") {
	e.k === "id" && t.add(e.name + n), e.k === "member" && Y(e.obj, t, "." + e.prop + n), e.k === "index" && (Y(e.obj, t), Y(e.index, t));
}
function Kt(e, t = /* @__PURE__ */ new Set()) {
	for (let n of e) typeof n != "string" && Y(n, t);
	return t;
}
var qt = class {
	bits = Object.create(null);
	cache = /* @__PURE__ */ new Map();
	constructor(e, t) {
		let n = J(e), r = new Set(t);
		if (r.has("*")) for (let e of n) r.add(e);
		let i = 0;
		for (let e of r) {
			if (i === 31) break;
			/^[a-zA-Z_$][\w$]*(\.[a-zA-Z_$][\w$]*)*$/.test(e) && e !== "__proto__" && (this.bits[e] = 1 << i++);
		}
	}
	mask(e) {
		let t = 0;
		for (let [n, r] of Object.entries(this.bits)) for (let i of e) if (!i || n === i || n.startsWith(i + ".") || i.startsWith(n + ".")) {
			t |= r;
			break;
		}
		return t;
	}
	parts(e) {
		return this.mask(Kt(e));
	}
	node(e) {
		let t = this.cache.get(e);
		if (t !== void 0) return t;
		let n = 0;
		if (e.type === "element") {
			for (let t of e.attrs) n |= this.parts(t.value ?? []);
			for (let t of e.toggles) n |= this.parts([t.test]);
			for (let t of e.events) n |= this.parts(t.args);
			for (let t of e.children) n |= this.node(t);
		} else if (e.type === "text") n = this.parts(e.parts);
		else if (e.type === "if") {
			e.match && (n |= this.parts([e.match]));
			for (let t of e.branches) {
				t.test && (n |= this.parts([t.test]));
				for (let e of t.children) n |= this.node(e);
			}
		} else n = this.mask(q(e));
		return this.cache.set(e, n), n;
	}
}, X = (e) => JSON.stringify(e), Z = (e) => typeof e == "string", Q = (e) => e.charAt(0).toUpperCase() + e.slice(1), $ = (e) => e.replace(/[^A-Za-z0-9$]+(.)?/g, (e, t) => t ? t.toUpperCase() : ""), Jt = (e) => {
	let t = Object.entries(e).map(([e, t]) => `${X(e)}: ${X(t)}`);
	return t.length ? `{ ${t.join(", ")} }` : "{}";
};
function Yt(e) {
	return e.type === "element" || e.type === "embed" ? e.pos.line : e.line;
}
function Xt(e, t, n = e.match && t(e.match)) {
	return e.branches.map(({ test: e }) => e ? n ? `${n} === ${t(e)}` : t(e) : null);
}
function Zt(e) {
	return e.reduceRight((e, t, n) => t === null ? String(n) : `${t} ? ${n} : ${e}`, "-1");
}
function Qt(e) {
	switch (e.type) {
		case "element": return `<${e.tag}${e.classes.map((e) => `.${e}`).join("")}>`;
		case "text": return "text";
		case "if": return e.match ? "match" : "if";
		case "for": return `for ${e.item}${e.index ? `, ${e.index}` : ""}`;
		case "embed": return `+${e.component ?? "{...}"}#${e.name}`;
		case "outlet": return "+outlet";
	}
}
// src/compiler/emit/element-info.ts
function $t(e) {
	let t = e.children[0];
	return e.children.length === 1 && t.type === "for" ? t : void 0;
}
function en(e) {
	return e.value === null || e.value.every(Z);
}
function tn(e) {
	let t = e.attrs.find((e) => e.name === "class"), n = e.toggles.length > 0 || t !== void 0 && !en(t), r = {}, i = [];
	for (let t of e.attrs) t.name !== "class" && (en(t) ? r[t.name] = t.value === null ? "" : t.value.join("") : i.push(t));
	if (!n) {
		let n = [...e.classes, ...t?.value ?? []].join(" ").trim();
		n && (r.class = n);
	}
	let a = e.events.filter((e) => e.args.length > 0);
	return {
		staticAttrs: r,
		dynAttrs: i,
		classAttr: t,
		classDynamic: n,
		dynEvents: a,
		hasId: !!$t(e) || i.length > 0 || n || a.length > 0
	};
}
// src/compiler/emit/names.ts
var nn = Object.keys(ut), rn = /* @__PURE__ */ "await.break.case.catch.class.const.continue.debugger.default.delete.do.else.enum.export.extends.false.finally.for.function.if.implements.import.in.instanceof.interface.let.new.null.package.private.protected.public.return.static.super.switch.this.throw.true.try.typeof.undefined.var.void.while.with.yield.arguments.eval.Array.Error.Map.Object.Set.String".split("."), an = [
	"state",
	"prev",
	"next",
	"nodes",
	"patches",
	"meta",
	"render",
	"diff",
	"idSuffix",
	"changes",
	"messagePrefix",
	"key",
	"index",
	"beforeId",
	"sourceIndex",
	"anchorIndex",
	"prevIndex",
	"nextIndex"
], on = class {
	lines = [];
	depth;
	constructor(e = 0) {
		this.depth = e;
	}
	line(e) {
		this.lines.push(e === "" ? "" : "  ".repeat(this.depth) + e);
	}
	raw(e) {
		this.lines.push(...e);
	}
	indent(e) {
		this.depth++, e(), this.depth--;
	}
	block(e, t, n = "}") {
		this.line(`${e} {`), this.indent(t), this.line(n);
	}
	chain(e) {
		e.forEach((e, t) => {
			let n = e.test === null ? "{" : `if (${e.test}) {`;
			this.line(t === 0 ? n : `} else ${n}`), this.indent(e.body);
		}), this.line("}");
	}
	call(e, t, n) {
		let r = `${e}${t.join(", ")}${n}`;
		if (r.length + this.depth * 2 <= 100) return this.line(r);
		this.line(e.trimEnd()), this.indent(() => t.forEach((e) => this.line(`${e},`))), this.line(n);
	}
	entries(e, t, n) {
		this.line(e.trimEnd()), this.indent(() => t.forEach((e) => this.line(`${e},`))), this.line(n);
	}
}, sn = class {
	w = new on();
	scopes;
	helpers = /* @__PURE__ */ new Set();
	production;
	constructor(e, t = !1) {
		this.production = t, this.scopes = [/* @__PURE__ */ new Set([
			...rn,
			...nn,
			...an,
			"env",
			...e.imports.map((e) => e.local)
		])];
	}
	name(e) {
		let t = e.replace(/[^\w$]/g, "_");
		/^[A-Za-z_$]/.test(t) || (t = `_${t}`);
		let n = (e) => this.scopes.some((t) => t.has(e)), r = t;
		for (let e = 2; n(r); e++) r = `${t}${e}`;
		return this.scopes[this.scopes.length - 1].add(r), r;
	}
	scoped(e) {
		this.scopes.push(/* @__PURE__ */ new Set());
		try {
			return e();
		} finally {
			this.scopes.pop();
		}
	}
	h(e) {
		return this.helpers.add(e), e;
	}
	capture(e, t) {
		let n = this.w;
		this.w = new on(n.depth + e), t();
		let r = this.w.lines;
		return this.w = n, r;
	}
	id(e, t, n) {
		return `${n.suffix} + ${X(`${e}${t}`)}`;
	}
	marker(e, t) {
		this.w.line(`${e}.push({ t: "marker", id: ${t} });`);
	}
	bind(e, t, n, r, i) {
		let a = new Map(e.scope);
		return a.set(t.item, n), t.index && a.set(t.index, r), {
			...e,
			scope: a,
			suffix: i
		};
	}
	note(e, t = "") {
		this.w.line(`// line ${Yt(e)}: ${Qt(e)}${t}`);
	}
}, cn = class extends sn {
	expr(e, t, n) {
		switch (e.k) {
			case "lit": return e.value === void 0 ? "undefined" : X(e.value);
			case "id": {
				let r = t.scope.get(e.name);
				return r ? r[n] : `${t.roots[n]}.${e.name}`;
			}
			case "member": return `(${this.expr(e.obj, t, n)})?.${e.prop}`;
			case "index": return `(${this.expr(e.obj, t, n)})?.[${this.expr(e.index, t, n)}]`;
		}
	}
	parts(e, t, n) {
		if (e.every(Z)) return X(e.join(""));
		let r = e.map((e) => Z(e) ? X(e) : `${this.h("toText")}(${this.expr(e, t, n)})`);
		return Z(e[0]) || r.unshift("\"\""), r.join(" + ");
	}
	attrValue(e, t, n) {
		return e.value === null ? "\"\"" : e.value.every(Z) ? X(e.value.join("")) : e.value.length === 1 ? `${this.h("toAttr")}(${this.expr(e.value[0], t, n)})` : this.parts(e.value, t, n);
	}
	classValue(e, t, n, r) {
		let i = [];
		e.classes.length && i.push(X(e.classes.join(" ")));
		for (let t of e.toggles) i.push(`(${this.expr(t.test, n, r)} ? ${X(t.name)} : "")`);
		return t.classAttr && i.push(this.attrValue(t.classAttr, n, r)), `${this.h("joinClasses")}([${i.join(", ")}])`;
	}
	payload(e, t, n) {
		return e.args.length === 0 ? "undefined" : e.args.length === 1 ? this.expr(e.args[0], t, n) : `[${e.args.map((e) => this.expr(e, t, n)).join(", ")}]`;
	}
	eventMsg(e, t, n) {
		let r = `${e.prevent ? ", prevent: true" : ""}${e.stop ? ", stop: true" : ""}`;
		return `{ id: ${n.prefix} + ${X(e.msg)}, payload: ${t}${r} }`;
	}
	propsJs(e, t, n) {
		let r = e.props.map((e) => {
			if ("spread" in e) return `...(${this.expr(e.spread, t, n)})`;
			let r = e.value, i = r === null ? "true" : r.length === 1 && !Z(r[0]) ? this.expr(r[0], t, n) : this.parts(r, t, n);
			return `${X(e.name)}: ${i}`;
		});
		return r.length ? `{ ${r.join(", ")} }` : "{}";
	}
	childSuffix(e, t) {
		return `${t.suffix} + ${X(`/${e.nid}`)}`;
	}
	childPrefix(e, t) {
		let n = `${t.prefix} + ${X(`${e.name}.`)}`;
		return e.key ? `${n} + String(${this.expr(e.key, t, "next")}) + "."` : n;
	}
	childEnvJs(e, t) {
		return e.component ? `${this.h("childEnv")}(env, ${X(e.name)}, ${t.roots.next})` : this.expr(e.dynamic, t, "next");
	}
	outletArgs(e, t, n) {
		return [
			`${e}.state`,
			`${n.suffix} + ${X(`/${t.nid}`)}`,
			`${n.prefix} + ${e}.name + "."`,
			`${e}.component`
		];
	}
}, ln = class extends cn {
	renderNodes(e, t, n) {
		for (let r of e) this.renderNode(r, t, n);
	}
	renderNode(e, t, n) {
		switch (e.type) {
			case "text": {
				let r = e.parts.some((e) => !Z(e)) ? `id: ${this.id(e.nid, "", t)}, ` : "";
				this.w.line(`${n}.push({ t: "text", ${r}text: ${this.parts(e.parts, t, "next")} });`);
				return;
			}
			case "element": return this.renderElement(e, t, n);
			case "if": return this.renderIf(e, t, n);
			case "for": return this.renderFor(e, t, n);
			case "embed": return this.renderEmbed(e, t, n);
			case "outlet": return this.renderOutlet(e, t, n);
		}
	}
	renderElement(e, t, n, r = !1) {
		let i = tn(e), a = $(e.tag), o = this.name(`${a}Children`), s = this.name(`${a}Attrs`);
		this.note(e), this.w.line(`const ${o} = [];`);
		let c = $t(e);
		c ? this.renderFor(c, t, o, !0) : this.renderNodes(e.children, t, o), this.w.line(`const ${s} = ${Jt(i.staticAttrs)};`);
		for (let e of i.dynAttrs) this.w.call(`${this.h("setAttr")}(${s}, ${X(e.name)}, `, [this.attrValue(e, t, "next")], ");");
		i.classDynamic && this.w.call(`${this.h("setAttr")}(${s}, "class", `, [this.classValue(e, i, t, "next")], ");");
		let l = "{}";
		e.events.length && (l = this.name(`${a}Events`), this.w.entries(`const ${l} = {`, e.events.map((e) => `${X(e.name)}: ${this.eventMsg(e, this.payload(e, t, "next"), t)}`), "};")), this.w.entries(`${n}.push({`, [
			"t: \"el\"",
			...r || i.hasId ? [`id: ${this.id(e.nid, "", t)}`] : [],
			...c ? [`listPrefix: ${t.suffix} + "#"`] : [],
			`tag: ${X(e.tag)}`,
			`attrs: ${s}`,
			`events: ${l}`,
			`children: ${o}`
		], "});");
	}
	conditions(e, t, n) {
		let r = e.match ? this.name(n + "Value") : void 0;
		return e.match && this.w.line(`const ${r} = ${this.expr(e.match, t, n)};`), Xt(e, (e) => this.expr(e, t, n), r);
	}
	renderIf(e, t, n) {
		this.note(e), this.marker(n, this.id(e.nid, "s", t));
		let r = this.conditions(e, t, "next");
		this.w.chain(e.branches.map((e, i) => ({
			test: r[i],
			body: () => this.scoped(() => this.renderNodes(e.children, t, n))
		}))), this.marker(n, this.id(e.nid, "e", t));
	}
	rowBounds(e) {
		let t = e.children[0], n = e.children[e.children.length - 1];
		return {
			start: t?.type === "element" ? t : void 0,
			end: n?.type === "element" ? n : void 0
		};
	}
	renderRow(e, t, n) {
		let { start: r, end: i } = this.rowBounds(e);
		r || this.marker(n, this.id(e.nid, "[", t));
		for (let a of e.children) a === r || a === i ? this.renderElement(a, t, n, !0) : this.renderNode(a, t, n);
		i || this.marker(n, this.id(e.nid, "]", t));
	}
	renderFor(e, t, n, r = !1) {
		let i = this.name(`${e.item}List`);
		this.note(e), this.w.line(`const ${i} = (${this.expr(e.of, t, "next")}) || [];`);
		let a = e.key ? this.name(`${e.item}Keys`) : null;
		a && this.w.line(`const ${a} = new Map();`), this.scoped(() => {
			let r = this.name(e.index ?? `${e.item}Index`), o = this.name(e.item), s = this.name(`${e.item}Key`), c = this.name(`${e.item}Suffix`), l = this.bind(t, e, {
				prev: o,
				next: o
			}, {
				prev: r,
				next: r
			}, c);
			this.w.block(`for (let ${r} = 0; ${r} < ${i}.length; ${r}++)`, () => {
				this.w.line(`const ${o} = ${i}[${r}];`), this.w.line(`const ${s} = String(${e.key ? this.expr(e.key, l, "next") : r});`), a && this.w.line(`${this.h("checkListKey")}(${a}, ${s}, ${r}, ${e.line});`), this.w.line(`const ${c} = ${t.suffix} + "#" + ${s};`), this.renderRow(e, l, n);
			});
		}), r || this.marker(n, this.id(e.nid, "e", t));
	}
	renderEmbed(e, t, n) {
		let r = (r) => this.w.call(`${n}.push(...${r}.render(`, [
			this.propsJs(e, t, "next"),
			this.childSuffix(e, t),
			this.childPrefix(e, t),
			this.childEnvJs(e, t)
		], "));");
		this.note(e);
		let i = e.key !== null;
		if (e.component && i) {
			this.marker(n, this.id(e.nid, "s", t)), r(e.component), this.marker(n, this.id(e.nid, "e", t));
			return;
		}
		if (e.component) return r(e.component);
		let a = this.name(`${e.name}View`);
		this.marker(n, this.id(e.nid, "s", t)), this.w.line(`const ${a} = ${this.h("asView")}(${this.expr(e.dynamic, t, "next")});`), this.w.block(`if (${a})`, () => r(a)), this.marker(n, this.id(e.nid, "e", t));
	}
	renderOutlet(e, t, n) {
		let r = this.name("outlet");
		this.note(e), this.marker(n, this.id(e.nid, "s", t)), this.w.line(`const ${r} = ${this.h("resolveOutlet")}(env, ${t.roots.next});`), this.w.block(`if (${r})`, () => {
			this.w.call(`${n}.push(...${r}.view.render(`, this.outletArgs(r, e, t), "));");
		}), this.marker(n, this.id(e.nid, "e", t));
	}
}, un = class extends ln {
	fields;
	maskName = "";
	fieldTable = "";
	enclosingMask;
	guarded(e, t) {
		if (e === void 0 || e === this.enclosingMask) return t();
		let n = this.enclosingMask;
		this.enclosingMask = e;
		let r = this.scoped(() => this.capture(1, t));
		if (this.enclosingMask = n, !r.length) return;
		let i = e ? `(${this.maskName} & ${e}) !== 0` : `${this.maskName} === -1`;
		this.w.line(`if (${i}) {`), this.w.raw(r), this.w.line("}");
	}
	diffEmbed(e, t) {
		let n = this.childSuffix(e, t), r = this.childPrefix(e, t), i = this.propsJs(e, t, "prev"), a = this.propsJs(e, t, "next"), o = this.childEnvJs(e, t), s = null;
		if (e.key) {
			let n = this.name(`prev${Q(e.name)}Key`), r = this.name(`next${Q(e.name)}Key`);
			this.w.line(`const ${n} = String(${this.expr(e.key, t, "prev")});`), this.w.line(`const ${r} = String(${this.expr(e.key, t, "next")});`), s = `${n} !== ${r}`;
		}
		let c = this.id(e.nid, "s", t), l = this.id(e.nid, "e", t);
		if (e.component) {
			s ? (this.w.block(`if (${s})`, () => {
				this.w.line(`patches.push({ op: "clear", from: ${c}, to: ${l} });`), this.w.call(`patches.push({ op: "insert", before: ${l}, nodes: ${e.component}.render(`, [
					a,
					n,
					r,
					o
				], ") });");
			}), this.w.line("else {"), this.w.indent(() => {
				this.w.call(`patches.push(...${e.component}.diff(`, [
					i,
					a,
					n,
					r,
					o
				], "));");
			}), this.w.line("}")) : this.w.call(`patches.push(...${e.component}.diff(`, [
				i,
				a,
				n,
				r,
				o
			], "));");
			return;
		}
		let u = this.name(`prev${Q(e.name)}View`), d = this.name(`next${Q(e.name)}View`);
		this.w.line(`const ${u} = ${this.h("asView")}(${this.expr(e.dynamic, t, "prev")});`), this.w.line(`const ${d} = ${this.h("asView")}(${this.expr(e.dynamic, t, "next")});`);
		let f = s ? `${u} !== ${d} || ${s}` : `${u} !== ${d}`;
		this.w.line(`if (${f}) {`), this.w.indent(() => {
			this.w.line("// another view (or key) means another instance: replace, never diff across"), this.w.line(`if (${u}) patches.push({ op: "clear", from: ${c}, to: ${l} });`), this.w.block(`if (${d})`, () => {
				this.w.call(`patches.push({ op: "insert", before: ${l}, nodes: ${d}.render(`, [
					a,
					n,
					r,
					o
				], ") });");
			});
		}), this.w.line(`} else if (${d}) {`), this.w.indent(() => {
			this.w.call(`patches.push(...${d}.diff(`, [
				i,
				a,
				n,
				r,
				o
			], "));");
		}), this.w.line("}");
	}
	diffOutlet(e, t) {
		let n = this.name("prevOutlet"), r = this.name("nextOutlet"), i = this.id(e.nid, "s", t), a = this.id(e.nid, "e", t), o = this.h("resolveOutlet");
		this.w.line(`const ${n} = ${o}(env, ${t.roots.prev});`), this.w.line(`const ${r} = ${o}(env, ${t.roots.next});`), this.w.line(`if (${n}?.view !== ${r}?.view || ${n}?.name !== ${r}?.name) {`), this.w.indent(() => {
			this.w.line("// another page: replace what is between the markers"), this.w.line(`if (${n}) patches.push({ op: "clear", from: ${i}, to: ${a} });`), this.w.block(`if (${r})`, () => {
				this.w.call(`patches.push({ op: "insert", before: ${a}, nodes: ${r}.view.render(`, this.outletArgs(r, e, t), ") });");
			});
		}), this.w.line(`} else if (${r}) {`), this.w.indent(() => {
			this.w.call(`patches.push(...${r}.view.diff(`, [`${n}.state`, ...this.outletArgs(r, e, t)], "));");
		}), this.w.line("}");
	}
	position(e, t = "", n = "at") {
		return e.path ? `${n}: [${[...e.path, (e.offset ?? "0") + t].join(", ")}], ` : "";
	}
	branchWidth(e, t, n, r) {
		let i = e.branches.map((e) => this.width(e.children, t, n));
		if (e.match && (r || !e.branches.at(-1)?.test) && i.every((e) => e === i[0])) return i[0];
		let a = e.match && !r ? this.name("matchValue") : void 0, o = (e.match && r ? e.branches.map((e, t) => e.test ? `${r} === ${t}` : null) : Xt(e, (e) => this.expr(e, t, n), a)).reduceRight((e, t, n) => t ? `(${t} ? ${i[n]} : ${e})` : i[n], "0");
		return a ? `((${a}) => ${o})(${this.expr(e.match, t, n)})` : o;
	}
	width(e, t, n) {
		let r = 0, i = [];
		for (let a of e) if (a.type === "if") r += 2, i.push(this.branchWidth(a, t, n));
		else if (a.type === "for") {
			r++;
			let e = `((${this.expr(a.of, t, n)}) || [])`;
			i.push(this.variable(a) ? `${this.offsets(a, t, n, e)}.at(-1)` : `${e}.length * ${this.rowWidth(a)}`);
		} else r++;
		return [String(r), ...i].join(" + ");
	}
	variable(e) {
		return e.children.some((e) => e.type === "if" || e.type === "for");
	}
	offsets(e, t, n, r) {
		return this.scoped(() => {
			let i = this.name(e.item), a = this.name(e.index ?? e.item + "Index"), o = this.bind(t, e, {
				prev: i,
				next: i
			}, {
				prev: a,
				next: a
			}, t.suffix), s = this.rowWidth(e) - e.children.length;
			return `${this.h("rowOffsets")}(${r}, (${i}, ${a}) => ${s} + ${this.width(e.children, o, n)})`;
		});
	}
	rowWidth(e) {
		let { start: t, end: n } = this.rowBounds(e);
		return e.children.length + Number(!t) + Number(!n);
	}
	diffNodes(e, t, n) {
		for (let [r, i] of e.entries()) if (!t.path) this.diffNode(i, t, n);
		else {
			let a = (t.offset === "0" ? "" : t.offset + " + ") + this.width(e.slice(0, r), t, "next");
			this.diffNode(i, {
				...t,
				offset: a
			}, n);
		}
	}
	changed(e, t) {
		return e.has("") ? "true" : [...e].map((e) => {
			let n = t.scope.get(e);
			return n ? `${n.prev} !== ${n.next}` : `${t.roots.prev}.${e} !== ${t.roots.next}.${e}`;
		}).join(" || ");
	}
	diffNode(e, t, n, r) {
		let i = t.scope.size ? void 0 : this.fields?.node(e);
		this.guarded(i, () => this.diffBody(e, t, n, r));
	}
	diffBody(e, t, n, r) {
		let i = q(e);
		if (i.size === 0) return;
		let a = i.has(""), o = n !== null && (a ? n.has("") : n.size === i.size && [...i].every((e) => n.has(e))), s = () => this.capture(+!o, () => {
			switch (e.type) {
				case "text": return this.diffText(e, t);
				case "element": return this.diffElement(e, t, i);
				case "if": return this.diffIf(e, t, i);
				case "for": return this.diffFor(e, t, r);
				case "embed": return this.diffEmbed(e, t);
				case "outlet": return this.diffOutlet(e, t);
			}
		}), c = o ? s() : this.scoped(s);
		if (!c.length) return;
		if (o) {
			this.note(e), this.w.raw(c);
			return;
		}
		this.note(e, ` (reads: ${a ? "the route and the routed child" : [...i].join(", ")})`);
		let l = this.fields && !t.scope.size && (e.type === "text" || e.type === "element" || e.type === "if") ? `${this.maskName} !== -1 || ` : "";
		this.w.line(`if (${l}${this.changed(i, t)}) {`), this.w.raw(c), this.w.line("}");
	}
	diffText(e, t) {
		let n = this.name("prevText"), r = this.name("nextText");
		this.w.line(`const ${n} = ${this.parts(e.parts, t, "prev")};`), this.w.line(`const ${r} = ${this.parts(e.parts, t, "next")};`), this.w.line(`if (${n} !== ${r}) patches.push({ op: "text", ${this.position(t)}id: ${this.id(e.nid, "", t)}, text: ${r} });`);
	}
	diffElement(e, t, n) {
		let r = tn(e), i = this.id(e.nid, "", t), a = (e, n, r) => {
			let a = this.name(`prev${Q($(e))}`), o = this.name(`next${Q($(e))}`);
			this.w.line(`const ${a} = ${n};`), this.w.line(`const ${o} = ${r};`), this.w.block(`if (${a} !== ${o})`, () => {
				this.w.line(`patches.push(${o} === null`), this.w.indent(() => {
					this.w.line(`? { op: "rmAttr", ${this.position(t)}id: ${i}, name: ${X(e)} }`), this.w.line(`: { op: "attr", ${this.position(t)}id: ${i}, name: ${X(e)}, value: ${o} });`);
				});
			});
		}, o = t.scope.size ? void 0 : this.fields;
		for (let e of r.dynAttrs) this.guarded(o?.parts(e.value ?? []), () => {
			a(e.name, this.attrValue(e, t, "prev"), this.attrValue(e, t, "next"));
		});
		r.classDynamic && this.guarded(o?.parts([...r.classAttr?.value ?? [], ...e.toggles.map((e) => e.test)]), () => {
			a("class", this.classValue(e, r, t, "prev"), this.classValue(e, r, t, "next"));
		});
		for (let e of r.dynEvents) this.guarded(o?.parts(e.args), () => {
			let n = this.name(`prev${Q($(e.name))}Payload`), r = this.name(`next${Q($(e.name))}Payload`);
			this.w.line(`const ${n} = ${this.payload(e, t, "prev")};`), this.w.line(`const ${r} = ${this.payload(e, t, "next")};`);
			let a = e.args.length === 1 ? `${n} === ${r}` : `${this.h("sameValues")}(${n}, ${r})`;
			this.w.block(`if (!(${a}))`, () => {
				this.w.line(`patches.push({ op: "handler", ${this.position(t)}id: ${i}, event: ${X(e.name)}, msg: ${this.eventMsg(e, r, t)} });`);
			});
		});
		let s = $t(e), c = {
			...t,
			path: t.path && [...t.path, t.offset],
			offset: "0"
		};
		s ? this.diffNode(s, c, n, i) : this.diffNodes(e.children, c, n);
	}
	diffIf(e, t, n) {
		let r = this.name("prevBranch"), i = this.name("nextBranch"), a = (n) => Zt(this.conditions(e, t, n)), o = this.id(e.nid, "s", t), s = this.id(e.nid, "e", t), c = e.branches.map((e) => this.scoped(() => this.capture(2, () => this.diffNodes(e.children, {
			...t,
			offset: t.offset + " + 1"
		}, n))));
		this.w.line(`const ${r} = ${a("prev")};`), this.w.line(`const ${i} = ${a("next")};`), this.w.line(`if (${r} !== ${i}) {`), this.w.indent(() => {
			this.w.line("// another branch: replace what is between the markers");
			let n = t.path ? this.position(t, " + 2 + " + this.branchWidth(e, t, "prev", r) + " - 1", "end") : "";
			this.w.line(`if (${r} !== -1) patches.push({ op: "clear", ${this.position(t)}${n}from: ${o}, to: ${s} });`), this.w.block(`if (${i} !== -1)`, () => this.scoped(() => {
				let n = this.name("branchNodes");
				this.w.line(`const ${n} = [];`), this.w.chain(e.branches.map((e, r) => ({
					test: `${i} === ${r}`,
					body: () => this.scoped(() => this.renderNodes(e.children, t, n))
				}))), this.w.line(`patches.push({ op: "insert", ${this.position(t, " + 1")}before: ${s}, nodes: ${n} });`);
			}));
		}), c.some((e) => e.length) && (this.w.line("} else {"), this.w.indent(() => {
			this.w.line("// the same branch: diff inside it"), c.forEach((e, t) => {
				e.length && (this.w.line(`if (${i} === ${t}) {`), this.w.raw(e), this.w.line("}"));
			});
		})), this.w.line("}");
	}
	diffFor(e, t, n) {
		let r = Q(e.item), i = this.name(`prev${r}List`), a = this.name(`next${r}List`);
		this.w.line(`const ${i} = (${this.expr(e.of, t, "prev")}) || [];`), this.w.line(`const ${a} = (${this.expr(e.of, t, "next")}) || [];`);
		let o = () => this.reconcileRows(e, t, i, a, n);
		if (!n || !this.production) return o();
		this.w.chain([{
			test: `${a}.length === 0`,
			body: () => {
				this.w.line(`if (${i}.length) patches.push({ op: "clearChildren", ${t.path ? `at: [${t.path.join(", ")}], ` : ""}id: ${n} });`);
			}
		}, {
			test: null,
			body: o
		}]);
	}
	reconcileRows(e, t, n, r, i) {
		let a = Q(e.item), o = this.name(`prev${a}Keys`), s = this.name(`next${a}Keys`), c = this.name(`${e.item}StartId`), { start: l, end: u } = this.rowBounds(e), d = l && l === u ? c : this.name(`${e.item}EndId`), f = (n) => this.scoped(() => {
			let r = this.name(e.item), i = this.name(e.index ?? `${e.item}Index`), a = this.bind(t, e, {
				prev: r,
				next: r
			}, {
				prev: i,
				next: i
			}, t.suffix);
			return `(${r}, ${i}) => String(${e.key ? this.expr(e.key, a, n) : i})`;
		}), p = f("prev"), m = f("next"), h = i ?? this.id(e.nid, "e", t), g = i ? this.name("at") : void 0, _ = g ? `...${g}(beforeId)` : "before: beforeId", v = this.name(`${e.item}Nodes`), y = this.name(`append${a}`), b = this.scoped(() => this.capture(1, () => {
			let n = this.name(e.item), i = this.name(`${e.item}Key`), a = this.name(`${e.item}Suffix`), o = this.bind(t, e, {
				prev: n,
				next: n
			}, {
				prev: "index",
				next: "index"
			}, a);
			this.w.line(`const ${n} = ${r}[index];`), this.w.line(`const ${i} = ${s}[index];`), this.w.line(`const ${a} = ${t.suffix} + "#" + ${i};`), this.renderRow(e, o, v);
		})), x = t.path ? this.name(e.item + "Position") : void 0, S = t.path && this.variable(e), C = S && this.name("oldStarts"), ee = S && this.name("newStarts");
		S && (this.w.line(`const ${C} = ${this.offsets(e, t, "prev", n)};`), this.w.line(`const ${ee} = ${this.offsets(e, t, "next", r)};`));
		let w = t.path && this.name(e.item + "BatchStart");
		w && this.w.line(`const ${w} = patches.length;`);
		let T = (r, a) => {
			if (!t.path) return;
			let o = [
				`first: patches.length === ${w}`,
				`start: ${t.offset}`,
				`width: ${S ? 1 : this.rowWidth(e)}`
			];
			r && (o.push(S ? `source: ${C}[sourceIndex]` : "source: sourceIndex"), i && !S && this.rowWidth(e) === 1 && o.push(`last: sourceIndex === ${n}.length - 1`), S && o.push(`span: ${C}[sourceIndex + 1] - ${C}[sourceIndex]`)), a && o.push(S ? `before: anchorIndex < 0 ? -1 : ${C}[anchorIndex]` : "before: anchorIndex"), this.w.line(`at: [${t.path.join(", ")}], rows: { ${o.join(", ")} },`);
		}, E = () => {
			this.w.line(`patches.push({ op: "insert", nodes: ${v},`), this.w.indent(() => {
				T(!1, !0), this.w.line(`${_} });`);
			});
		}, D = this.scoped(() => this.capture(2, () => {
			let i = this.name(`prev${a}`), o = this.name(`next${a}`), c = this.name(`${e.item}Suffix`), u = new Map(t.scope);
			u.set(e.item, {
				prev: i,
				next: o
			}), e.index && u.set(e.index, {
				prev: "prevIndex",
				next: "nextIndex"
			});
			let d = this.capture(0, () => this.diffNodes(e.children, {
				...t,
				scope: u,
				suffix: c,
				offset: x
			}, null));
			d.length && (x && this.w.line(`const ${x} = ${t.offset} + ${S ? `${ee}[nextIndex]` : `nextIndex * ${this.rowWidth(e)}`} + ${+!l};`), this.w.line(`const ${i} = ${n}[prevIndex];`), this.w.line(`const ${o} = ${r}[nextIndex];`), this.w.line(`const ${c} = ${t.suffix} + "#" + ${s}[nextIndex];`), this.w.raw(d));
		})), O = "";
		t.scope.size || e.of.k !== "id" || e.key?.k !== "member" || e.key.obj.k !== "id" || e.key.obj.name !== e.item || e.index && J(e.children).has(e.index) || q(e).size !== 1 || J(e.children).has(e.of.name) || (O = this.name(`${e.item}Changes`), this.w.line(`const ${O} = changes && ${this.h("changedRows")}(changes, ${X(e.of.name)}, ${n}, ${r}, ${m});`)), this.w.line(`const ${o} = ${O ? O + " ? [] : " : ""}${n}.map(${p});`), this.w.line(`const ${s} = ${O ? O + " ? " + O + ".keys : " : ""}${r}.map(${m});`), this.w.line(`const ${c} = (key) => ${t.suffix} + "#" + key + ${X(l ? String(l.nid) : `${e.nid}[`)};`), d !== c && this.w.line(`const ${d} = (key) => ${t.suffix} + "#" + key + ${X(u ? String(u.nid) : `${e.nid}]`)};`), g && this.w.line(`const ${g} = (beforeId) => beforeId === ${i} ? { parent: beforeId } : { before: beforeId };`), this.w.line(`const ${y} = (index, ${v}) => {`), this.w.raw(b), this.w.line("};"), this.w.line(`${this.h("diffKeyedList")}(${o}, ${s}, ${c}, ${h}, {`), this.w.indent(() => {
			this.w.block("remove(key, sourceIndex)", () => {
				this.w.line("patches.push({ op: \"remove\","), this.w.indent(() => {
					T(!0, !1), this.w.line(`from: ${c}(key), to: ${d}(key) });`);
				});
			}, "},"), this.w.line("insert(index, beforeId, anchorIndex) {"), this.w.indent(() => {
				this.w.line(`const ${v} = [];`), this.w.line(`${y}(index, ${v});`), E();
			}), i && (this.w.line("},"), this.production || this.w.line(`clear() { patches.push({ op: "clearChildren", ${t.path ? `at: [${t.path.join(", ")}], ` : ""}id: ${i} }); },`), this.w.line("insertRange(first, limit, beforeId, anchorIndex) {"), this.w.indent(() => {
				this.w.line(`const ${v} = [];`), this.w.line(`for (let index = first; index < limit; index++) ${y}(index, ${v});`), E();
			})), this.w.line("},"), this.w.block("move(key, beforeId, sourceIndex, anchorIndex)", () => {
				this.w.line("patches.push({ op: \"move\","), this.w.indent(() => {
					T(!0, !0), this.w.line(`from: ${c}(key), to: ${d}(key), ${_} });`);
				});
			}, "},"), D.length ? (this.w.line("common(prevIndex, nextIndex) {"), this.w.raw(D), this.w.line("},")) : this.w.line("common() {},");
		}), this.w.line(`}, ${e.line}${O ? ", " + O : ""});`);
	}
}, dn = class extends un {
	generate(e, t) {
		let n = /* @__PURE__ */ new Map(), r = !1, i = !0, a = (e, t = !1) => {
			for (let o of e) if (o.type === "element" && o.events.length && (i = !1), o.type === "outlet") r ||= o.nid;
			else if (o.type === "embed") {
				let e = `${t ? "#" : ""}/${o.nid}`;
				n.has(o.name) || n.set(o.name, e);
			} else o.type === "element" || o.type === "for" ? a(o.children, t || o.type === "for") : o.type === "if" && o.branches.forEach((e) => a(e.children, t));
		};
		if (a(e.nodes), t?.length) {
			let n = new qt(e.nodes, t);
			if (Object.keys(n.bits).length) {
				let e = this.name("writeFields");
				this.fields = n, this.maskName = this.name("bindings"), this.w.line(`const ${e} = ${X(n.bits)};`), this.fieldTable = e;
			}
		}
		let o = {
			scope: /* @__PURE__ */ new Map(),
			suffix: "idSuffix",
			prefix: "messagePrefix",
			roots: {
				prev: "state",
				next: "state"
			}
		}, s = !n.size && r === !1, c = {
			...o,
			path: s ? [] : void 0,
			offset: "0",
			roots: {
				prev: "prev",
				next: "next"
			}
		};
		return this.w.line(`const meta = { ${s ? `positional: true, passive: ${i}, ` : ""}embeds: ${X(Object.fromEntries(n))}, outlet: ${r === !1 ? "false" : r} };`), this.w.line(""), this.w.line("/** The template for a state, as virtual nodes. Pure. */"), this.w.block("function render(state, idSuffix = \"\", messagePrefix = \"\", env)", () => this.scoped(() => {
			this.w.line("const nodes = [];"), this.renderNodes(e.nodes, o, "nodes"), this.w.line("return nodes;");
		})), this.w.line(""), this.w.line("/** The DOM patches that turn the template of `prev` into that of `next`. Pure. */"), this.w.block("function diff(prev, next, idSuffix = \"\", messagePrefix = \"\", env)", () => this.scoped(() => {
			this.w.line("const patches = [];"), this.w.line("if (prev === next) return patches;"), this.w.line("const changes = Array.isArray(idSuffix) ? idSuffix : null;"), this.w.line("if (changes) idSuffix = \"\";"), this.fields && this.w.line(`const ${this.maskName} = ${this.h("bindingMask")}(changes, ${this.fieldTable}, prev);`), this.diffNodes(e.nodes, c, null), this.w.line("return patches;");
		})), this.w.lines.join("\n");
	}
};
function fn(e, t = !1, n) {
	let r = new dn(e, t);
	return {
		code: r.generate(e, n),
		helpers: [...r.helpers].sort()
	};
}
// src/compiler/mod.ts
function pn(e, t, n = Ut) {
	try {
		let r = n(e, { warn: t.warn });
		return {
			ast: r,
			...fn(r, t.production, t.writeFields)
		};
	} catch (e) {
		if (e instanceof U && t.filename) {
			let n = new U(e.message, e.line, e.col);
			throw n.message = `${t.filename}: ${e.message}`, n;
		}
		throw e;
	}
}
function mn(e, t = {}) {
	let { ast: n, code: r } = pn(e, t, t.parser), i = t.components ?? {}, a = n.imports.map((e) => e.local), o = a.map((e) => {
		let t = i[e], n = t && ("render" in t ? t : t.view);
		if (!n) throw Error(`pavlus: template imports "${e}" but no view was given in { components }`);
		return n;
	}), s = Object.keys(ut), c = s.map((e) => ut[e]);
	return Function(...s, ...a, `${r}\nreturn { render, diff, meta };`)(...c, ...o);
}
export { Ae as Component, O as DomPlugin, mn as compileToView, ct as createApp, st as createStorePlugin, o as storeEffector, ye as viewOf };
