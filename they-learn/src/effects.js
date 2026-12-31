// Sparks, blood, dust, embers, flames and the light a moving blade leaves behind.
import * as THREE from 'three';

const QUAD = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], rnd = (a, b) => a + Math.random() * (b - a), v = new THREE.Vector3(), w = new THREE.Vector3();

// The graphics card moves every particle by itself. We only say where it starts and how fast it goes.
class Particles {
  constructor(count, glow, time) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(QUAD, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.count = count; this.next = 0; this.at = {};
    for (const [k, n] of [['start', 3], ['speed', 3], ['info', 4], ['tone', 4], ['pull', 2]]) { this.at[k] = new THREE.InstancedBufferAttribute(new Float32Array(count * n), n); this.at[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, this.at[k]); }
    this.at.info.array.fill(-99); g.instanceCount = count;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { time },
      vertexShader: `attribute vec3 start,speed;attribute vec4 info,tone;attribute vec2 pull;uniform float time;varying vec2 q;varying vec4 c;
        void main(){float t=time-info.x,k=t/info.y;q=position.xy;if(t<0.||k>1.){gl_Position=vec4(2.);return;}
        float drag=pull.y;vec3 p=start+speed*(1.-exp(-drag*t))/drag-vec3(0.,pull.x*t*t*.5,0.);vec3 s=speed*exp(-drag*t)-vec3(0.,pull.x*t,0.);
        vec4 m=modelViewMatrix*vec4(p,1.);vec2 d=(modelViewMatrix*vec4(s,0.)).xy;float l=length(d);d=l>.001?d/l:vec2(0.,1.);float size=info.z*${glow ? '(1.-k*.6)' : '(1.+k*2.2*step(tone.w,.6))'};
        m.xy+=d*position.y*(size+l*info.w)+vec2(d.y,-d.x)*position.x*size;c=vec4(tone.rgb,tone.w*${glow ? '(1.-k)' : 'smoothstep(1.,.35,k)'});gl_Position=projectionMatrix*m;}`,
      fragmentShader: `varying vec2 q;varying vec4 c;void main(){float r=length(q);if(r>1.)discard;float a=${glow ? 'pow(1.-r,1.6)' : 'smoothstep(1.,.2,r)'};gl_FragColor=vec4(c.rgb,c.a*a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = glow ? 6 : 5; this.time = time;
  }
  add(p, s, life, size, stretch, color, alpha, gravity, drag = 1) {
    const i = this.next; this.next = (i + 1) % this.count; const a = this.at;
    a.start.setXYZ(i, p.x, p.y, p.z); a.speed.setXYZ(i, s.x, s.y, s.z); a.info.setXYZW(i, this.time.value, life, size, stretch); a.tone.setXYZW(i, color[0], color[1], color[2], alpha); a.pull.setXY(i, gravity, drag);
    for (const k in a) a[k].needsUpdate = true;
  }
}

// The soft light behind a fast blade.
export class Trail {
  constructor(color, long = 0.13) {
    this.n = 26; this.long = long; this.list = []; const g = new THREE.BufferGeometry(), index = [];
    this.pos = new THREE.BufferAttribute(new Float32Array(this.n * 6), 3); this.age = new THREE.BufferAttribute(new Float32Array(this.n * 4), 2); g.setAttribute('position', this.pos); g.setAttribute('age', this.age);
    for (let i = 0; i + 1 < this.n; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { color: { value: new THREE.Color(...color) } },
      vertexShader: 'attribute vec2 age;varying vec2 a;void main(){a=age;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 a;uniform vec3 color;void main(){float k=a.x*a.x*pow(a.y,2.2);gl_FragColor=vec4(color*k,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 7;
  }
  add(a, b, power = 1) { const o = this.list.length >= this.n ? this.list.pop() : { a: new THREE.Vector3(), b: new THREE.Vector3() }; o.a.copy(a); o.b.copy(b); o.t = 0; o.power = power; this.list.unshift(o); }
  cut() { for (const o of this.list) o.power *= 0.6; }
  update(dt) {
    for (const o of this.list) o.t += dt; while (this.list.length && this.list.at(-1).t > this.long) this.list.pop();
    this.mesh.visible = this.list.length > 1; if (!this.mesh.visible) return;
    for (let i = 0; i < this.n; i++) { const o = this.list[Math.min(i, this.list.length - 1)], k = (1 - o.t / this.long) * o.power; this.pos.setXYZ(i * 2, o.a.x, o.a.y, o.a.z); this.pos.setXYZ(i * 2 + 1, o.b.x, o.b.y, o.b.z); this.age.setXY(i * 2, k, 0); this.age.setXY(i * 2 + 1, k, 1); }
    this.pos.needsUpdate = this.age.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene, fires = []) {
    this.scene = scene; this.time = { value: 0 }; this.hot = new Particles(700, true, this.time); this.solid = new Particles(420, false, this.time); scene.add(this.hot.mesh, this.solid.mesh);
    this.fires = fires; this.lights = [0, 1].map(() => { const l = new THREE.PointLight(0xff7a2c, 0, 26, 1.7); scene.add(l); return l; }); this.flash = new THREE.PointLight(0xffc27a, 0, 9, 1.8); scene.add(this.flash); this.trails = []; this.ember = 0; this.fireNear = 999;
    this.lamp = new THREE.PointLight(0xffd2a0, 5.5, 13, 1.25); scene.add(this.lamp); // a weak light close to you, so you can see who you fight
    // Real looking fire: a noise picture that rises and burns out.
    const flame = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { time: this.time },
      vertexShader: 'varying vec2 q;varying float s;void main(){q=position.xy;vec3 o=modelMatrix[3].xyz;s=o.x+o.z;vec3 r=normalize(cross(vec3(0.,1.,0.),cameraPosition-o));vec3 p=o+r*position.x*.95+vec3(0.,position.y*.82+.7,0.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
      fragmentShader: `varying vec2 q;varying float s;uniform float time;
        float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float fbm(vec2 p){return n(p)*.5+n(p*2.1+7.)*.28+n(p*4.3+3.)*.15+n(p*8.7)*.07;}
        void main(){float y=q.y*.5+.5,t=time*1.0+s;vec2 p=vec2(q.x*2.1,y*2.3-t*2.4);float bend=(fbm(p*.8+vec2(0.,t))-.5)*1.1*y;float x=q.x+bend;
          float wide=mix(.78,.04,pow(y,.7))*smoothstep(-.02,.16,y);float f=fbm(vec2(x*3.2,y*2.6-t*2.9)+s);float k=smoothstep(0.,.55,(1.-abs(x)/max(wide,.01))*.75+(f-.52)*2.3*(.35+y));k*=smoothstep(1.,.55,y+(.5-f)*.5);
          vec3 c=mix(vec3(.7,.07,.004),vec3(1.7,.46,.05),smoothstep(.1,.7,k));c=mix(c,vec3(2.5,1.35,.36),smoothstep(.66,1.,k)*(1.-y)*(1.-y));gl_FragColor=vec4(c*k,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
    for (const f of fires) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), flame); m.position.set(f.x, f.y, f.z); m.frustumCulled = false; m.renderOrder = 4; scene.add(m); f.flame = m; }
  }
  trail(color, long) { const t = new Trail(color, long); this.trails.push(t); this.scene.add(t.mesh); return t; }

  // Metal on metal. way = where the sparks fly.
  sparks(p, way, n = 26, power = 1) {
    for (let i = 0; i < n; i++) { v.set(rnd(-1, 1), rnd(-0.6, 1.2), rnd(-1, 1)).normalize().multiplyScalar(rnd(1.2, 5.5) * power).addScaledVector(way, rnd(0.5, 3.5) * power); const h = Math.random(); this.hot.add(p, v, rnd(0.14, 0.55), rnd(0.0035, 0.009), 0.018, [6, 2.4 + h * 2.4, 0.6 + h * h * 2.5], 1, 9.8, 1.6); }
    this.hot.add(p, w.set(0, 0, 0), 0.09, 0.34 * power, 0, [3.4, 2.2, 1.1], 1, 0); this.flash.position.copy(p); this.flash.intensity = 16 * power;
  }
  blood(p, way, n = 16, color = [0.022, 0.0012, 0.0012]) {
    for (let i = 0; i < n; i++) { v.set(rnd(-1, 1), rnd(-0.3, 1), rnd(-1, 1)).multiplyScalar(rnd(0.4, 1.5)).addScaledVector(way, rnd(0.6, 3.6)); this.solid.add(p, v, rnd(0.3, 0.75), rnd(0.006, 0.022), 0.02, color, 0.95, 9.8, 0.8); }
    for (let i = 0; i < 5; i++) { v.set(rnd(-0.5, 0.5), rnd(0, 0.5), rnd(-0.5, 0.5)).addScaledVector(way, 0.5); this.solid.add(p, v, rnd(0.2, 0.4), rnd(0.025, 0.055), 0, color, 0.3, 1.5, 3); }
  }
  dust(p, n = 6, power = 1) { for (let i = 0; i < n; i++) { v.set(rnd(-1, 1), rnd(0.15, 0.6), rnd(-1, 1)).multiplyScalar(1.3 * power); w.copy(p).setY(p.y + 0.06); this.solid.add(w, v, rnd(0.6, 1.3), rnd(0.12, 0.26) * power, 0, [0.028, 0.026, 0.024], 0.24, -0.1, 2.4); } }

  update(dt, camera) {
    this.time.value += dt; this.flash.intensity *= Math.exp(-22 * dt); for (const t of this.trails) t.update(dt);
    v.set(-0.9, 0.55, -1.15).applyQuaternion(camera.quaternion); this.lamp.position.copy(camera.position).add(v); const near = this.fires.map(f => [Math.hypot(f.x - camera.position.x, f.z - camera.position.z), f]).sort((a, b) => a[0] - b[0]), t = this.time.value; this.fireNear = near[0]?.[0] ?? 999;
    for (const [d, f] of near) f.flame.visible = d < 260;
    this.lights.forEach((l, i) => { const o = near[i]; if (!o || o[0] > 90) { l.intensity = 0; return; } l.position.set(o[1].x, o[1].y + 0.95, o[1].z); l.intensity = 34 * (0.8 + 0.13 * Math.sin(t * 11 + i * 3) + 0.1 * Math.sin(t * 23.7 + i) + 0.06 * Math.sin(t * 41)); });
    if (near[0] && near[0][0] < 45) { this.ember += dt * 13; while (this.ember > 1) { this.ember--; const f = near[0][1], a = rnd(0, 6.28), r = rnd(0, 0.35); w.set(f.x + Math.cos(a) * r, f.y + 0.5, f.z + Math.sin(a) * r); v.set(rnd(-0.35, 0.5), rnd(0.9, 2.2), rnd(-0.35, 0.35)); this.hot.add(w, v, rnd(0.8, 2.4), rnd(0.006, 0.013), 0.006, [5, 1.7, 0.3], 1, -0.25, 0.5); } }
  }
}
