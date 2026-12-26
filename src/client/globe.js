import { WebGLRenderer, Scene, PerspectiveCamera, Mesh, SphereGeometry, ShaderMaterial, TextureLoader, DataTexture, RedFormat, RGBAFormat, NearestFilter, LinearFilter, LinearMipmapLinearFilter, Color, Vector2, Vector3, LineSegments, BufferGeometry, BufferAttribute, Points, BackSide, DoubleSide } from 'three';
import { calm, load, turnable } from './common.js';
import { rgb } from '../shared/metrics.js';

const RAD = Math.PI / 180, GW = 4096, GH = 2048;
export const point = (lon, lat, r = 1) => { const a = lon * RAD, b = lat * RAD; return new Vector3(Math.cos(b) * Math.cos(a) * r, Math.sin(b) * r, -Math.cos(b) * Math.sin(a) * r); };
export const miles = (a, b) => { const p = point(a[0], a[1]), q = point(b[0], b[1]); return 3959 * p.angleTo(q); };
const wrap = (x) => ((x + 540) % 360 + 360) % 360 - 180;
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
function grid(buf) { const v = new DataView(buf), out = new Uint8Array(GW * GH); let o = 0; for (let y = 0; y < GH; y++) { let x = y * GW, n = v.getUint16(o, true); o += 2; while (n--) { const id = v.getUint8(o), len = v.getUint16(o + 1, true); o += 3; if (id) out.fill(id, x, x + len); x += len; } } return out; }
function lines(buf, lift) { const v = new DataView(buf), n = v.getUint16(0, true), len = []; let o = 2; for (let i = 0; i < n; i++, o += 2) len.push(v.getUint16(o, true)); const pos = []; for (const l of len) { let prev; for (let i = 0; i < l; i++, o += 4) { const p = point(v.getInt16(o, true) / 182, v.getInt16(o + 2, true) / 182, lift); if (prev) pos.push(prev.x, prev.y, prev.z, p.x, p.y, p.z); prev = p; } } return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); }

export class Globe {
  constructor(canvas, W, on = {}) {
    this.canvas = canvas; this.W = W; this.on = on; this.view = { lon: 20, lat: 18, dist: 4.2 }; this.spin = calm ? 0 : 3; this.v = [0, 0]; this.center = [0.5, 0.5]; this.shift = [0.5, 0.5]; this.fit = 0.8; this.fitNow = 0.8; this.running = false; this.labels = [];
    const r = this.r = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.setClearColor(0, 0);
    this.scene = new Scene(); this.cam = new PerspectiveCamera(30, 1, 0.1, 20);
    const px = (n) => { const t = new DataTexture(new Uint8Array(256 * 4), 256, 1, RGBAFormat); t.needsUpdate = true; return t; };
    this.pal = px(); this.palS = px();
    const blank = () => { const t = new DataTexture(new Uint8Array(1), 1, 1, RedFormat); t.needsUpdate = true; return t; };
    this.u = { map: { value: null }, who: { value: blank() }, states: { value: blank() }, pal: { value: this.pal }, palS: { value: this.palS }, hover: { value: -1 }, pick: { value: -1 }, hoverS: { value: -1 }, pickS: { value: -1 }, paint: { value: 0 }, eye: { value: new Vector3() }, up: { value: new Vector3() }, side: { value: new Vector3() }, accent: { value: new Color('#ffd34d') } };
    const mat = new ShaderMaterial({ uniforms: this.u, vertexShader: 'varying vec2 vUv; varying vec3 vN; void main(){ vUv=uv; vN=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `
      uniform sampler2D map,who,states,pal,palS; uniform float hover,pick,hoverS,pickS,paint; uniform vec3 eye,up,side,accent; varying vec2 vUv; varying vec3 vN;
      float id(sampler2D t, vec2 p){ return floor(texture2D(t,p).r*255.+.5); }
      vec4 tint(vec2 p){ float a=id(who,p); vec4 c=texture2D(pal,vec2((a+.5)/256.,.5)); float land=step(.5,a); float s=id(states,p); vec4 d=texture2D(palS,vec2((s+.5)/256.,.5)); c=mix(c,d,step(.5,s)*step(.01,d.a));
        c=mix(c,vec4(.50,.54,.58,.90),land*(1.-step(.01,c.a))); if(land<.5) c=vec4(.10,.23,.36,.80);
        c.a*=paint; float h=max((1.-step(.5,abs(a-hover))),1.-step(.5,abs(s-hoverS))); float k=max(1.-step(.5,abs(a-pick)),1.-step(.5,abs(s-pickS)));
        c=mix(c,vec4(1.,1.,1.,max(c.a,.0)+.30),h*land*.55*(1.-k)); c=mix(c,vec4(accent,.62+.3*paint),k*land); return c; }
      void main(){ vec3 n=normalize(vN); vec3 base=texture2D(map,vUv).rgb; vec2 e=fwidth(vUv)*.33; if(e.x>.1) e.x=0.;
        vec4 a=tint(vUv+vec2(e.x,e.y)),b=tint(vUv+vec2(-e.x,e.y)),c=tint(vUv+vec2(e.x,-e.y)),d=tint(vUv+vec2(-e.x,-e.y));
        float al=(a.a+b.a+c.a+d.a)*.25; vec3 col=(a.rgb*a.a+b.rgb*b.a+c.rgb*c.a+d.rgb*d.a)/max(al*4.,.001);
        float lum=dot(base,vec3(.3,.6,.1)); vec3 rich=pow(base,vec3(1.12))*1.06; vec3 mixd=mix(rich,col*(.82+.36*lum),al);
        float f=max(dot(n,normalize(eye-n)),0.); vec3 L=normalize(eye*.9+up*2.0-side*2.2); float lit=.72+.42*max(dot(n,L),0.); float rim=pow(1.-f,3.);
        gl_FragColor=vec4(mixd*lit*(1.-.35*rim)+vec3(.30,.62,.95)*rim*.55,1.); }` });
    this.ball = new Mesh(new SphereGeometry(1, 128, 96), mat); this.scene.add(this.ball);
    this.glow = new Mesh(new SphereGeometry(1.16, 64, 48), new ShaderMaterial({ side: BackSide, transparent: true, depthWrite: false, uniforms: { eye: this.u.eye }, vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 eye; varying vec3 p; void main(){ vec3 d=normalize(p-eye); float b=length(cross(eye,d)); float a=smoothstep(1.16,.985,b); gl_FragColor=vec4(.36,.68,1.,a*a*.42); }' })); this.scene.add(this.glow);
    this.lineU = { alpha: { value: 0.5 }, eye: this.u.eye, col: { value: new Color('#ffffff') } };
    this.lineMat = (al) => new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...this.lineU, alpha: al }, vertexShader: 'varying float f; uniform vec3 eye; void main(){ f=dot(normalize(position),normalize(eye-position)); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 col; uniform float alpha; varying float f; void main(){ gl_FragColor=vec4(col,alpha*smoothstep(.0,.35,f)); }' });
    this.stateAlpha = { value: 0 };
    const dotMat = (blend) => new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { eye: this.u.eye, px: { value: r.getPixelRatio() } }, vertexShader: 'attribute float size; attribute vec4 tint; varying vec4 c; varying float s; uniform vec3 eye; uniform float px; void main(){ float f=dot(normalize(position),normalize(eye-position)); c=tint; c.a*=smoothstep(.02,.2,f); s=size*px; gl_PointSize=s; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec4 c; varying float s; void main(){ float d=length(gl_PointCoord-.5)*2.; float w=2.4/s; ${blend ? 'float a=exp(-d*d*4.)*.55+smoothstep(.34,.24,d); gl_FragColor=vec4(mix(c.rgb,vec3(1.),smoothstep(.22,.1,d)),c.a*a*step(d,1.));' : 'float a=smoothstep(1.,1.-w,d); float ring=smoothstep(.56,.56+w,d); gl_FragColor=vec4(mix(c.rgb,vec3(1.),ring),c.a*a);'} }` });
    const pts = (n, m) => { const q = new BufferGeometry(); q.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3)); q.setAttribute('size', new BufferAttribute(new Float32Array(n), 1)); q.setAttribute('tint', new BufferAttribute(new Float32Array(n * 4), 4)); q.setDrawRange(0, 0); const o = new Points(q, m); o.frustumCulled = false; return o; };
    this.small = W.places.map((w, i) => i).filter((i) => W.places[i].c < 6 && W.places[i].at[2] < 0.75);
    this.dots = pts(this.small.length, dotMat(false)); this.dots.renderOrder = 3; this.scene.add(this.dots); this.dots.geometry.setDrawRange(0, this.small.length); this.small.forEach((i, j) => { point(W.places[i].at[0], W.places[i].at[1], 1.002).toArray(this.dots.geometry.attributes.position.array, j * 3); this.dots.geometry.attributes.size.array[j] = 9; }); this.paintDots();
    this.sparks = pts(400, dotMat(true)); this.sparks.renderOrder = 4; this.scene.add(this.sparks);
    this.byGrid = W.grid.countries.map((k) => W.places.findIndex((w) => w.k === k)); this.byState = W.grid.states.map((k) => W.places.findIndex((w) => w.k === k)); this.idOf = new Map(this.byGrid.map((p, i) => [p, i + 1])); this.idOfS = new Map(this.byState.map((p, i) => [p, i + 1])); this.us = W.places.findIndex((w) => w.k === 'united-states');
    this.ready = this.fetch(); this.resize(); addEventListener('resize', () => this.resize());
    turnable(canvas, {
      drag: (dx, dy, t) => { this.spin = 0; this.fly = null; const k = this.degPerPx(); this.view.lon = wrap(this.view.lon - dx * k); this.view.lat = Math.max(-80, Math.min(80, this.view.lat + dy * k)); this.v = [-dx * k, dy * k]; this.held = true; this.on.drag?.(); },
      end: () => { this.held = false; }, pinch: (f) => this.zoom(1 / f),
      tap: (e) => { const h = this.at(e.clientX, e.clientY); this.v = [0, 0]; this.on.tap?.(h, e); }, move: (e) => { this.mouse = [e.clientX, e.clientY]; this.dirty = true; },
    });
    canvas.addEventListener('pointerleave', () => { this.mouse = null; this.setHover(null); });
    canvas.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key]; if (d) { e.preventDefault(); this.spin = 0; this.to(this.view.lon + d[0], this.view.lat + d[1], null, 260); } if (e.key === '+' || e.key === '=') this.zoom(0.85); if (e.key === '-') this.zoom(1.18); if (e.key === 'Enter') { const b = canvas.getBoundingClientRect(); this.on.tap?.(this.at(b.x + this.center[0] * b.width, b.y + this.center[1] * b.height), null); } });
  }
  async fetch() {
    const tl = new TextureLoader(), tex = (n) => tl.loadAsync(`/g/earth-${n}.webp?v=${document.body.dataset.g}`).then((t) => { t.minFilter = LinearMipmapLinearFilter; t.anisotropy = Math.min(8, this.r.capabilities.getMaxAnisotropy()); this.r.initTexture(t); const old = this.u.map.value; this.u.map.value = t; old?.dispose(); this.dirty = true; });
    const id = (buf) => { const a = grid(buf), f = new Uint8Array(a.length); for (let y = 0; y < GH; y++) f.set(a.subarray(y * GW, (y + 1) * GW), (GH - 1 - y) * GW); const t = new DataTexture(f, GW, GH, RedFormat); t.minFilter = t.magFilter = NearestFilter; t.unpackAlignment = 1; t.needsUpdate = true; return [a, t]; };
    await tex('1k'); this.on.lit?.();
    const [who, st, b, s] = await Promise.all([load('who.bin'), load('states.bin'), load('borders.bin'), load('state-lines.bin')]);
    [this.who, this.u.who.value] = id(who); [this.whoS, this.u.states.value] = id(st);
    this.borders = new LineSegments(lines(b, 1.0012), this.lineMat(this.lineU.alpha)); this.stateLines = new LineSegments(lines(s, 1.0011), this.lineMat(this.stateAlpha)); this.borders.renderOrder = 1; this.stateLines.renderOrder = 1; this.scene.add(this.borders, this.stateLines); this.dirty = true;
    await tex('4k');
    const slim = navigator.connection?.saveData || innerWidth < 900 || (navigator.deviceMemory && navigator.deviceMemory < 4);
    if (!slim && this.r.capabilities.maxTextureSize >= 8192) setTimeout(() => tex('8k').catch(() => {}), 1500);
  }
  degPerPx() { return (this.view.dist - 1) / (this.h * 0.5) * Math.tan(15 * RAD) / RAD * 0.98; }
  base() { return Math.max(1.6, 1 / Math.sin(Math.atan(Math.tan(15 * RAD) * this.fitNow * Math.min(1, this.w / this.h)))); }
  zoom(f) { const d = (this.goal ?? this.view.dist) * f; this.goal = Math.max(1.35, Math.min(this.base() * 1.25, d)); this.spin = 0; }
  home() { this.goal = this.base(); }
  resize() { const b = this.canvas.getBoundingClientRect(); this.w = b.width; this.h = b.height; this.r.setSize(this.w, this.h, false); this.cam.aspect = this.w / this.h; this.dirty = true; if (!this.zoomed) this.view.dist = this.base(); }
  // where the globe sits on the page: centre as fractions of the window, size as a share of its shorter side
  sit(x, y, fit) { this.center = [x, y]; this.fit = fit; this.moving = true; this.dirty = true; }
  to(lon, lat, r = null, ms = 1300) {
    const a = { ...this.view }, dl = wrap(lon - a.lon), dist = r == null ? null : Math.min(this.base(), Math.max(1.5, 1 + (r * RAD * 2.1) / Math.tan(15 * RAD) + 0.16)); this.spin = 0; this.v = [0, 0]; this.goal = null;
    if (calm) { this.view.lon = wrap(lon); this.view.lat = lat; if (dist) this.view.dist = dist; this.dirty = true; return; }
    const hop = Math.min(0.9, Math.hypot(dl, lat - a.lat) / 130); this.fly = { t: 0, ms: ms + hop * 700, f: (k) => { this.view.lon = wrap(a.lon + dl * k); this.view.lat = a.lat + (lat - a.lat) * k; const d = dist ?? a.dist; this.view.dist = a.dist + (d - a.dist) * k + (dist ? Math.sin(k * Math.PI) * hop * 0.7 : 0); } };
  }
  show(i, close = true) { const w = this.W.places[i]; this.to(w.at[0], Math.max(-70, Math.min(74, w.at[1])), close ? Math.max(w.at[2], 1.6) : null); this.setPick(i); }
  setPick(i) { this.u.pick.value = this.idOf.get(i) ?? -1; this.u.pickS.value = this.idOfS.get(i) ?? -1; this.picked = i; this.paintDots(); this.dirty = true; }
  setHover(h) { const i = h?.i ?? null; if (i === this.hov && h?.terr === this.hovT) return; this.hov = i; this.hovT = h?.terr; this.u.hover.value = h?.terr != null ? h.terr : this.idOf.get(i) ?? -1; this.u.hoverS.value = this.idOfS.get(i) ?? -1; this.canvas.style.cursor = i != null ? 'pointer' : 'grab'; this.on.hover?.(h, this.mouse); this.dirty = true; }
  // paint: a list of colours, one for each place, or null for the plain earth
  paint(cols) { const p = this.pal.image.data, s = this.palS.image.data; if (cols) { p.fill(0); s.fill(0); cols.forEach((c, i) => { if (!c) return; const v = rgb(c), a = this.idOf.get(i), b = this.idOfS.get(i); if (a) p.set([...v, 240], a * 4); if (b) s.set([...v, 240], b * 4); }); this.pal.needsUpdate = this.palS.needsUpdate = true; } this.cols = cols; this.paintGoal = cols ? 1 : 0; this.paintDots(); this.dirty = true; }
  paintDots() { const t = this.dots.geometry.attributes.tint; this.small.forEach((i, j) => { const c = i === this.picked ? '#ffd34d' : this.cols ? this.cols[i] ?? '#c9ced2' : '#e8573f', v = rgb(c); t.array.set([v[0] / 255, v[1] / 255, v[2] / 255, 1], j * 4); this.dots.geometry.attributes.size.array[j] = i === this.picked ? 14 : 9; }); t.needsUpdate = true; this.dots.geometry.attributes.size.needsUpdate = true; }
  // sparks: [{at:[lon,lat], color, size}] with a soft pulse
  light(list) { this.lit = list.map((s) => ({ ...s, p: point(s.at[0], s.at[1], 1.004), o: Math.random() * 6 })); const q = this.sparks.geometry; this.lit.slice(0, 400).forEach((s, i) => { s.p.toArray(q.attributes.position.array, i * 3); const v = rgb(s.color); q.attributes.tint.array.set([v[0] / 255, v[1] / 255, v[2] / 255, 1], i * 4); q.attributes.size.array[i] = s.size; }); q.setDrawRange(0, Math.min(this.lit.length, 400)); for (const k in q.attributes) q.attributes[k].needsUpdate = true; this.dirty = true; }
  lonlat(x, y) { const b = this.canvas.getBoundingClientRect(); const v = new Vector3(((x - b.x) / b.width) * 2 - 1, 1 - ((y - b.y) / b.height) * 2, 0.5).unproject(this.cam), o = this.cam.position, d = v.sub(o).normalize(), m = o.dot(d), k = m * m - o.lengthSq() + 1; if (k < 0) return null; const p = o.clone().addScaledVector(d, -m - Math.sqrt(k)); return [Math.atan2(-p.z, p.x) / RAD, Math.asin(p.y) / RAD]; }
  at(x, y) {
    const b = this.canvas.getBoundingClientRect(); let best = 13, hit = null;
    for (const i of this.small) { const q = this.project(this.W.places[i].at); if (q && q.f > 0.1) { const d = Math.hypot(q.x - (x - b.x), q.y - (y - b.y)); if (d < best) { best = d; hit = i; } } }
    const ll = this.lonlat(x, y); if (hit != null) return { i: hit, ll }; if (!ll || !this.who) return ll ? { i: null, ll } : null;
    const c = Math.min(GH - 1, Math.floor((90 - ll[1]) / 180 * GH)) * GW + Math.min(GW - 1, Math.floor((ll[0] + 180) / 360 * GW)), n = this.who[c]; if (!n) return { i: null, ll };
    if (n > this.byGrid.length) return { i: null, ll, terr: n, name: this.W.grid.territories[n - 1 - this.byGrid.length] };
    const i = this.byGrid[n - 1]; if (i === this.us && this.statesOn && this.whoS[c]) return { i: this.byState[this.whoS[c] - 1], ll }; return { i, ll };
  }
  project(at, lift = 1) { const p = point(at[0], at[1], lift), f = p.clone().normalize().dot(this.cam.position.clone().sub(p).normalize()); p.project(this.cam); return { x: (p.x + 1) / 2 * this.w, y: (1 - p.y) / 2 * this.h, f }; }
  start() { if (this.running) return; this.running = true; this.last = performance.now(); this.r.setAnimationLoop((t) => this.frame(t)); }
  stop() { this.running = false; this.r.setAnimationLoop(null); }
  frame(t) {
    const gap = t - this.last, dt = Math.min(50, gap); this.last = t; const V = this.view, U = this.u;
    if (this.fly) { this.fly.t += Math.min(gap, 160); const k = Math.min(1, this.fly.t / this.fly.ms); this.fly.f(ease(k)); if (k === 1) this.fly = null; this.dirty = true; }
    else if (!this.held) { if (this.spin) { V.lon = wrap(V.lon + this.spin * dt / 1000); this.dirty = true; } if (Math.abs(this.v[0]) + Math.abs(this.v[1]) > 0.004) { V.lon = wrap(V.lon + this.v[0]); V.lat = Math.max(-80, Math.min(80, V.lat + this.v[1])); const f = Math.exp(-dt / 260); this.v = [this.v[0] * f, this.v[1] * f]; this.dirty = true; } }
    if (this.moving) { const f = calm ? 1 : 1 - Math.exp(-dt / 220); let left = 0; [0, 1].forEach((i) => { this.shift[i] += (this.center[i] - this.shift[i]) * f; left += Math.abs(this.center[i] - this.shift[i]); }); const was = this.base(); this.fitNow += (this.fit - this.fitNow) * f; left += Math.abs(this.fit - this.fitNow); const now = this.base(); if (!this.fly) V.dist *= now / was; if (left < 0.0008) this.moving = false; this.dirty = true; }
    if (this.goal) { const f = calm ? 1 : 1 - Math.exp(-dt / 140); V.dist += (this.goal - V.dist) * f; if (Math.abs(this.goal - V.dist) < 0.002) this.goal = null; this.dirty = true; }
    const pg = this.paintGoal ?? 0; if (Math.abs(U.paint.value - pg) > 0.004) { U.paint.value += (pg - U.paint.value) * (calm ? 1 : 1 - Math.exp(-dt / 160)); this.dirty = true; } else U.paint.value = pg;
    if (this.lit?.length && !calm) { const q = this.sparks.geometry.attributes.size; this.lit.slice(0, 400).forEach((s, i) => { q.array[i] = s.size * (1 + 0.22 * Math.sin(t / 420 + s.o)); }); q.needsUpdate = true; this.dirty = true; }
    if (!this.dirty) return; this.dirty = false;
    const us = this.statesForce || (V.dist < 3.1 && Math.abs(wrap(V.lon + 100)) < 50 && V.lat > 12 && V.lat < 72) || this.idOfS.has(this.picked); this.statesOn = us; const sa = this.hideLines ? 0 : us ? 0.55 : 0; if (Math.abs(this.stateAlpha.value - sa) > 0.01) { this.stateAlpha.value += (sa - this.stateAlpha.value) * 0.15; this.dirty = true; } this.lineU.alpha.value = this.hideLines ? 0 : 0.62;
    const c = this.cam; c.position.copy(point(V.lon, V.lat, V.dist)); c.up.set(0, 1, 0); c.lookAt(0, 0, 0); c.setViewOffset(this.w, this.h, (0.5 - this.shift[0]) * this.w, (0.5 - this.shift[1]) * this.h, this.w, this.h); c.updateMatrixWorld();
    U.eye.value.copy(c.position); U.side.value.set(1, 0, 0).applyQuaternion(c.quaternion); U.up.value.set(0, 1, 0).applyQuaternion(c.quaternion);
    this.r.render(this.scene, c); this.on.frame?.(this);
    if (this.mouse && !this.held && !this.fly) this.setHover(this.at(...this.mouse));
  }
}
