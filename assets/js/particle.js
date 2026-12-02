// Brain particle portrait in <div class="particle-container">. It draws
// /assets/img/particles-0.png as particles that the pointer pushes around.
// Each click shows the next image (particles-1.png, particles-2.png, ...) and
// goes back to particles-0.png when the next one fails to load. Set the
// container's `image-prefix` attribute to use other images.
//
// Based on Bruno Imbrizi's "Interactive Particles" (MIT License,
// https://github.com/brunoimbrizi/interactive-particles). It shares three.js
// with background.js through the import map in _layouts/default.html.
import * as THREE from 'three';

const DEFAULT_IMAGE_PREFIX = '/assets/img/particles-';
const MAX_FPS = 60;
// The image turns a little to face the mouse cursor
const FACE_CURSOR = {
  maxAngle: THREE.MathUtils.degToRad(15),   // largest turn, left/right and up/down
  reach: 400,   // cursor distance from the image's centre (CSS px) that gives about 3/4 of maxAngle
  lag: 0.25,    // seconds to cover most of the way to a new angle (smoothing)
};
// The canvas reaches this share of the box's size past each of its edges (transparent),
// so the side of a turned image that comes forward is not cut off at the box's edge
const OVERHANG = 0.12;

const vertexShader = /* glsl */ `
// @author brunoimbrizi / http://brunoimbrizi.com

precision highp float;

attribute float pindex;
attribute vec3 position;   // the particle's pixel in the image
attribute float angle;

uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;

uniform float uTime;
uniform float uRandom;
uniform float uDepth;
uniform float uSize;
uniform float uPointScale;   // pixels per unit of size at distance 1 from the camera
uniform vec2 uTextureSize;
uniform sampler2D uTexture;
uniform sampler2D uTouch;

varying vec2 vPUv;
varying float vCoverage;

//
// Description : Array and textureless GLSL 2D simplex noise function.
//      Author : Ian McEwan, Ashima Arts.
//  Maintainer : ijm
//     Lastmod : 20110822 (ijm)
//     License : Copyright (C) 2011 Ashima Arts. All rights reserved.
//               Distributed under the MIT License. See LICENSE file.
//               https://github.com/ashima/webgl-noise
//

vec3 mod289(vec3 x) {
  return x - floor(x * (1.0 / 289.0)) * 289.0;
}

vec2 mod289(vec2 x) {
  return x - floor(x * (1.0 / 289.0)) * 289.0;
}

vec3 permute(vec3 x) {
  return mod289(((x*34.0)+1.0)*x);
}

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187,  // (3.0-sqrt(3.0))/6.0
                      0.366025403784439,  // 0.5*(sqrt(3.0)-1.0)
                     -0.577350269189626,  // -1.0 + 2.0 * C.x
                      0.024390243902439); // 1.0 / 41.0
  // First corner
  vec2 i  = floor(v + dot(v, C.yy) );
  vec2 x0 = v -   i + dot(i, C.xx);

  // Other corners
  vec2 i1;
  i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;

  // Permutations
  i = mod289(i); // Avoid truncation effects in permutation
  vec3 p = permute( permute( i.y + vec3(0.0, i1.y, 1.0 ))
    + i.x + vec3(0.0, i1.x, 1.0 ));

  vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
  m = m*m ;
  m = m*m ;

  // Gradients: 41 points uniformly over a line, mapped onto a diamond.
  // The ring size 17*17 = 289 is close to a multiple of 41 (41*7 = 287)
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;

  // Normalise gradients implicitly by scaling m
  // Approximation of: m *= inversesqrt( a0*a0 + h*h );
  m *= 1.79284291400159 - 0.85373472095314 * ( a0*a0 + h*h );

  // Compute final noise value at P
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float random(float n) {
  return fract(sin(n) * 43758.5453123);
}

void main() {
  // particle uv
  vec2 puv = position.xy / uTextureSize;
  vPUv = puv;

  // pixel color
  vec4 colA = texture2D(uTexture, puv);
  float grey = colA.r * 0.21 + colA.g * 0.71 + colA.b * 0.07;

  // displacement
  vec3 displaced = position;
  // randomise
  displaced.xy += vec2(random(pindex) - 0.5, random(position.x + pindex) - 0.5) * uRandom;
  float rndz = (random(pindex) + snoise(vec2(pindex * 0.1, uTime * 0.1)));
  displaced.z += rndz * (random(pindex) * 2.0 * uDepth);
  // center
  displaced.xy -= uTextureSize * 0.5;

  // touch
  float t = texture2D(uTouch, puv).r;
  displaced.z += t * 20.0 * rndz;
  displaced.x += cos(angle) * t * 20.0 * rndz;
  displaced.y += sin(angle) * t * 20.0 * rndz;

  // particle size
  float psize = (snoise(vec2(uTime, pindex) * 0.5) + 2.0);
  psize *= max(grey, 0.2);
  psize *= uSize;

  // final position
  vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  // One point per particle, as large on screen as the psize-wide square the
  // original drew around it at this depth (one vertex instead of four)
  float size = psize * uPointScale / -mvPosition.z;
  gl_PointSize = max(size, 1.0);
  vCoverage = min(size * size, 1.0);   // smaller than a pixel: fade it instead of shrinking it
}
`;

const fragmentShader = /* glsl */ `
// @author brunoimbrizi / http://brunoimbrizi.com

precision highp float;

uniform sampler2D uTexture;

varying vec2 vPUv;
varying float vCoverage;

void main() {
  // pixel color
  vec4 color = texture2D(uTexture, vPUv);

  // circle
  float border = 0.3;
  float radius = 0.5;
  float dist = radius - distance(gl_PointCoord, vec2(0.5));
  color.a = smoothstep(0.0, border, dist) * vCoverage;

  gl_FragColor = color;
}
`;

const easeOutSine = t => Math.sin(t * Math.PI / 2);
const easeOutQuad = t => t * (2 - t);   // GSAP's default ease, which the original used
const easeInQuad = t => t * t;

// Trail of recent pointer positions, drawn into a small canvas. The vertex
// shader reads it (uTouch) to push particles away from where the pointer was.
class TouchTexture {
  constructor() {
    this.size = 64;
    this.maxAge = 2;     // seconds a touch lasts (the original's 120 frames at 60 fps)
    this.radius = 0.5;   // fraction of the texture size
    this.trail = [];
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = this.size;
    this.ctx = this.canvas.getContext('2d');
    this.clear();
    this.idle = true;    // trail empty and canvas already black: nothing to redraw or upload
    this.texture = new THREE.Texture(this.canvas);
    // read only by the vertex shader, which always samples the full-size level: no mipmaps
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
  }

  clear() {
    this.ctx.fillStyle = 'black';
    this.ctx.fillRect(0, 0, this.size, this.size);
  }

  // uv: pointer position on the image, 0-1 from the bottom-left corner
  addTouch(uv) {
    let force = 0;
    const last = this.trail[this.trail.length - 1];
    if (last) {
      const dx = last.x - uv.x, dy = last.y - uv.y;
      force = Math.min((dx * dx + dy * dy) * 10000, 1);
    }
    this.trail.push({ x: uv.x, y: uv.y, age: 0, force });
    this.idle = false;
  }

  // delta: seconds since the last frame
  update(delta) {
    if (this.idle) return;
    this.clear();
    this.trail.forEach(point => { point.age += delta; });
    this.trail = this.trail.filter(point => point.age <= this.maxAge);
    this.trail.forEach(point => this.drawTouch(point));
    this.texture.needsUpdate = true;
    this.idle = this.trail.length === 0;   // just cleared the last one
  }

  drawTouch(point) {
    const x = point.x * this.size, y = (1 - point.y) * this.size;
    // fades in over the first 30% of its life, then out
    const rise = 0.3 * this.maxAge;
    const intensity = point.force * (point.age < rise
      ? easeOutSine(point.age / rise)
      : easeOutSine(1 - (point.age - rise) / (this.maxAge - rise)));
    const radius = this.size * this.radius * intensity;
    const gradient = this.ctx.createRadialGradient(x, y, radius * 0.25, x, y, radius);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.2)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    this.ctx.beginPath();
    this.ctx.fillStyle = gradient;
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    this.ctx.fill();
  }
}

// The particles for one image, plus the invisible plane the pointer is tested against
class Particles {
  constructor(view) {
    this.view = view;
    this.container = new THREE.Object3D();
    this.touch = new TouchTexture();
    this.tweens = [];
    this.interactive = false;
    this.loads = 0;
  }

  // Loads the image at `src` and shows it; calls `onError` if it fails to load
  init(src, onError) {
    const load = ++this.loads;
    new THREE.ImageLoader().load(src, image => {
      if (load === this.loads) this.build(image);   // skip images superseded by a later click
    }, undefined, () => {
      if (load === this.loads && onError) onError();
    });
  }

  build(image) {
    this.width = image.width;
    this.height = image.height;

    // Draw the image into a canvas. Its pixels decide which pixels become
    // particles, and the canvas is also the texture the shaders read. Drawing
    // converts the image's colour profile to sRGB (particles-0.png and
    // particles-1.png carry a monitor profile). WebGL did that for the old
    // three.js build, but this version uploads images without converting them.
    const canvas = document.createElement('canvas');
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, this.width, this.height).data;

    this.texture = new THREE.Texture(canvas);
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;

    this.initPoints(pixels);
    this.initHitArea();
    this.resize();
    this.show();
  }

  initPoints(pixels) {
    const { width, height } = this;
    const numPoints = width * height;
    const threshold = 34;   // pixels with a red value at or below this get no particle
    // Red value of pixel i, counting rows from the bottom of the image like texture coordinates
    const red = i => pixels[((height - 1 - Math.floor(i / width)) * width + i % width) * 4];

    let numVisible = 0;
    for (let i = 0; i < numPoints; i++) if (red(i) > threshold) numVisible++;

    const uniforms = {
      uTime: { value: 0 },
      uRandom: { value: 1 },
      uDepth: { value: 10 },
      uSize: { value: 0 },
      uPointScale: { value: this.view.pointScale },
      uTextureSize: { value: new THREE.Vector2(width, height) },
      uTexture: { value: this.texture },
      uTouch: { value: this.touch.texture },
    };
    const material = new THREE.RawShaderMaterial({
      uniforms, vertexShader, fragmentShader, depthTest: false, transparent: true,
    });

    // One point per particle: its pixel's position and index, and the direction
    // the pointer pushes it. The index wraps past 65535 (Uint16Array), as it did
    // in the original; the shader's per-particle randomness is seeded by it.
    const positions = new Float32Array(numVisible * 3);
    const indices = new Uint16Array(numVisible);
    const angles = new Float32Array(numVisible);
    for (let i = 0, j = 0; i < numPoints; i++) {
      if (red(i) <= threshold) continue;
      positions[j * 3 + 0] = i % width;
      positions[j * 3 + 1] = Math.floor(i / width);
      indices[j] = i;
      angles[j] = Math.random() * Math.PI;
      j++;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('pindex', new THREE.BufferAttribute(indices, 1));
    geometry.setAttribute('angle', new THREE.BufferAttribute(angles, 1));

    this.object3D = new THREE.Points(geometry, material);
    this.object3D.frustumCulled = false;   // the shader moves the points; the image is always in view
    this.container.add(this.object3D);
  }

  initHitArea() {
    const geometry = new THREE.PlaneGeometry(this.width, this.height, 1, 1);
    const material = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, depthTest: false });
    material.visible = false;
    this.hitArea = new THREE.Mesh(geometry, material);
    this.container.add(this.hitArea);
  }

  // Animates `uniform.value` from `from` to `to` over `duration` seconds,
  // replacing any animation already running on that uniform
  tween(uniform, from, to, duration, ease, onComplete) {
    this.tweens = this.tweens.filter(tw => tw.uniform !== uniform);
    uniform.value = from;
    this.tweens.push({ uniform, from, to, duration, ease, onComplete, time: 0 });
  }

  updateTweens(delta) {
    const finished = [];
    this.tweens = this.tweens.filter(tw => {
      tw.time = Math.min(tw.time + delta, tw.duration);
      tw.uniform.value = tw.from + (tw.to - tw.from) * tw.ease(tw.time / tw.duration);
      if (tw.time < tw.duration) return true;
      if (tw.onComplete) finished.push(tw.onComplete);
      return false;
    });
    finished.forEach(callback => callback());
  }

  update(delta) {
    this.updateTweens(delta);
    if (!this.object3D) return;
    this.touch.update(delta);
    const u = this.object3D.material.uniforms;
    u.uTime.value += delta;
    // the scatter and the particle size swell and shrink slowly
    u.uRandom.value = 10 * Math.sin(0.62 * u.uTime.value);
    u.uSize.value = Math.sin(0.16 * u.uTime.value) + 2;
  }

  // Particles fly in from scattered depths and settle into the image
  show(time = 1) {
    this.tween(this.object3D.material.uniforms.uDepth, 40, 4, time * 1.5, easeOutQuad);
    this.interactive = true;
  }

  // Particles scatter away; resolves when they are gone
  hide(destroy, time = 0.8) {
    return new Promise(resolve => {
      if (!this.object3D) return resolve();
      this.interactive = false;
      const uDepth = this.object3D.material.uniforms.uDepth;
      this.tween(uDepth, uDepth.value, -20, time, easeInQuad, () => {
        if (destroy) this.destroy();
        resolve();
      });
    });
  }

  destroy() {
    if (!this.object3D) return;
    this.container.remove(this.object3D, this.hitArea);
    this.object3D.geometry.dispose();
    this.object3D.material.dispose();
    this.hitArea.geometry.dispose();
    this.hitArea.material.dispose();
    this.texture.dispose();
    this.object3D = this.hitArea = null;
  }

  // Scales the image to the height of the box
  resize() {
    if (!this.object3D) return;
    const scale = this.view.boxHeight / this.height;
    this.object3D.scale.set(scale, scale, 1);
    this.hitArea.scale.set(scale, scale, 1);
    this.object3D.material.uniforms.uPointScale.value = this.view.pointScale;
  }
}

class ParticleView {
  constructor(container) {
    this.container = container;
    const prefix = container.getAttribute('image-prefix');
    this.imagePrefix = prefix || DEFAULT_IMAGE_PREFIX;

    // No multisampling (the shader softens the particles' edges) and no depth buffer (nothing is depth-tested)
    this.renderer = new THREE.WebGLRenderer({ alpha: true, depth: false });
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 1, 10000);
    this.camera.position.z = 300;
    this.timer = new THREE.Timer();
    this.timer.connect(document);   // no time jump after the tab was in the background
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.particles = new Particles(this);
    this.scene.add(this.particles.container);
    // The canvas overhangs the box (OVERHANG); it lets the pointer through to the
    // text around it, and the box itself takes the clicks and moves (addListeners)
    const canvas = this.renderer.domElement;
    canvas.style.position = 'absolute';
    canvas.style.pointerEvents = 'none';
    container.appendChild(canvas);

    this.addListeners();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
    this.goto(0);

    // Animate only while the portrait is on screen
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        this.timer.reset();
        this.lastFrame = -Infinity;
      }
      this.renderer.setAnimationLoop(entry.isIntersecting ? time => this.animate(time) : null);
    }).observe(container);
  }

  addListeners() {
    const box = this.container;
    box.addEventListener('click', () => this.next());
    // Mouse and pen use pointer events. Touch uses touch events, which keep
    // coming while the finger scrolls the page; pointer events stop there.
    box.addEventListener('pointermove', e => {
      if (e.pointerType !== 'touch') this.onMove(e.clientX, e.clientY);
    });
    const onTouch = e => this.onMove(e.touches[0].clientX, e.touches[0].clientY);
    box.addEventListener('touchstart', onTouch, { passive: true });
    box.addEventListener('touchmove', onTouch, { passive: true });

    // Where the mouse cursor is on the page, for faceCursor(). Mouse and pen
    // only: a finger on a touch screen is scrolling, not pointing.
    this.cursor = null;
    this.reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
    window.addEventListener('pointermove', e => {
      if (e.pointerType !== 'touch') this.cursor = { x: e.clientX, y: e.clientY };
    }, { passive: true });
    document.addEventListener('pointerout', e => {
      if (!e.relatedTarget) this.cursor = null;   // left the window: turn back to face the viewer
    });
  }

  // Turns the image a little toward the mouse: cursor to the right, it turns
  // right (its right side recedes); cursor above, it tilts up
  faceCursor(delta) {
    let turn = 0, tilt = 0;
    if (this.cursor && !this.reduceMotion.matches) {
      const { maxAngle, reach } = FACE_CURSOR;
      const rect = this.renderer.domElement.getBoundingClientRect();
      turn = maxAngle * Math.tanh((this.cursor.x - (rect.left + rect.width / 2)) / reach);
      tilt = maxAngle * Math.tanh((this.cursor.y - (rect.top + rect.height / 2)) / reach);
    }
    // ease toward the new angles, at the same speed whatever the frame rate
    const ease = 1 - Math.exp(-delta / FACE_CURSOR.lag);
    const rotation = this.particles.container.rotation;
    rotation.y += (turn - rotation.y) * ease;   // about the vertical axis: + faces right
    rotation.x += (tilt - rotation.x) * ease;   // about the horizontal axis: + faces down
  }

  // Pushes particles away from the pointer at (clientX, clientY)
  onMove(clientX, clientY) {
    if (!this.particles.interactive) return;
    // Measure the canvas now: scrolling moves it
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      (clientX - rect.left) / rect.width * 2 - 1,
      -(clientY - rect.top) / rect.height * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObject(this.particles.hitArea)[0];
    if (hit) this.particles.touch.addTouch(hit.uv);
  }

  animate(time) {
    // At most MAX_FPS frames a second: 120 Hz screens would otherwise draw twice as often
    if (time - this.lastFrame < 1000 / MAX_FPS - 4) return;
    this.lastFrame = time;
    this.timer.update(time);
    const delta = this.timer.getDelta();
    this.faceCursor(delta);
    this.particles.update(delta);
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    // canvas = box + the overhang on each side
    const padX = Math.round(width * OVERHANG), padY = Math.round(height * OVERHANG);
    const canvas = this.renderer.domElement;
    this.renderer.setSize(width + 2 * padX, height + 2 * padY);
    canvas.style.left = `${-padX}px`;
    canvas.style.top = `${-padY}px`;
    this.camera.aspect = (width + 2 * padX) / (height + 2 * padY);
    this.camera.updateProjectionMatrix();
    // height of the box in scene units at z = 0, where the image is: the image fills the box, not the overhang
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    this.boxHeight = 2 * Math.tan(halfFov) * this.camera.position.z * height / (height + 2 * padY);
    // drawing-buffer pixels per unit of particle size, one unit from the camera. Measured on the
    // box, not the canvas, so particles keep the size they had relative to the image
    const boxPixels = this.renderer.getDrawingBufferSize(new THREE.Vector2()).y * height / (height + 2 * padY);
    this.pointScale = boxPixels / (2 * Math.tan(halfFov));
    this.particles.resize();
  }

  goto(index) {
    const show = () => this.particles.init(`${this.imagePrefix}${index}.png`, () => {
      if (index !== 0) this.goto(0);
    });
    if (this.current === undefined) show();
    else this.particles.hide(true).then(show);
    this.current = index;
  }

  next() {
    this.goto(this.current === undefined ? 0 : this.current + 1);
  }
}

const container = document.querySelector('.particle-container');
if (container) {
  try {
    new ParticleView(container);
  } catch (err) {
    console.warn('particle.js: cannot draw the particles (no WebGL?)', err);
  }
}
