// Page background: particles drifting in 2D. Any two closer than
// CONFIG.linkDistance are joined by a line, brightest for the closest pairs
// and fading out as they move apart. The mouse pointer links to nearby
// particles the same way.
//
// Draws into <canvas id="background"> (see _layouts/default.html) with the
// three.js that particle.js also uses. The colour is the CSS variable
// --network and the strength is the canvas's CSS opacity, so both follow the
// light/dark toggle (theme.js). With "reduce motion" turned on, the particles
// stay put.
import * as THREE from 'three';

const CONFIG = {
  spacing: 110,          // typical distance between neighbouring particles, CSS px; sets how many there are
  maxParticles: 400,
  linkDistance: 150,     // particles closer than this are linked, CSS px
  falloff: 2,            // line opacity = (1 - distance / linkDistance) ^ falloff
  lineWidth: 1,          // CSS px
  dotRadius: [1, 2.5],   // CSS px, random in this range
  speed: [6, 18],        // CSS px per second, random in this range
  fadeTime: 1.5,         // seconds for a particle to fade in or out
  cursorDistance: 180,   // the pointer links to particles closer than this, CSS px (0: off)
  fps: 30,               // frames drawn per second; the drift is slow, so more only costs power
};

const canvas = document.getElementById('background');
if (canvas) {
  try {
    start(canvas);
  } catch (err) {
    console.warn('background.js: cannot draw the background (no WebGL?)', err);
  }
}

function start(canvas) {
  // No depth buffer: the drawing is flat, so it would only be screen-sized memory to clear each frame
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, depth: false, powerPreference: 'low-power' });
  // Screen coordinates in CSS pixels, y pointing down
  const camera = new THREE.OrthographicCamera(0, 1, 0, 1, -1, 1);
  const scene = new THREE.Scene();
  const timer = new THREE.Timer();
  timer.connect(document);   // no jump after the tab was in the background

  // Particles live in a margin around the screen as well, so they wrap
  // around (and links appear or vanish) out of sight
  const margin = Math.max(CONFIG.linkDistance, CONFIG.cursorDistance);
  const max = CONFIG.maxParticles;
  const x = new Float32Array(max), y = new Float32Array(max);
  const vx = new Float32Array(max), vy = new Float32Array(max);
  const life = new Float32Array(max);     // 0 = invisible, 1 = fully shown
  const dying = new Uint8Array(max);      // 1 = fading out, removed once invisible
  let count = 0;
  let width = 0, height = 0;

  const color = new THREE.Vector3();      // shared by both materials, in sRGB
  const pixelRatio = { value: 1 };

  // Dots: one point each
  const dotGeometry = new THREE.BufferGeometry();
  const dotPosition = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const dotRadius = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
  const dotAlpha = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
  dotGeometry.setAttribute('position', dotPosition);
  dotGeometry.setAttribute('aRadius', dotRadius);
  dotGeometry.setAttribute('aAlpha', dotAlpha);
  const dots = new THREE.Points(dotGeometry, new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color }, uPixelRatio: pixelRatio },
    vertexShader: /* glsl */ `
      attribute float aRadius;   // CSS px
      attribute float aAlpha;
      uniform float uPixelRatio;
      varying float vRadius;     // device px
      varying float vAlpha;
      void main() {
        vRadius = aRadius * uPixelRatio;
        vAlpha = aAlpha;
        gl_PointSize = 2.0 * vRadius + 2.0;   // one more device pixel each side for the soft edge
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vRadius;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * (2.0 * vRadius + 2.0);   // device px from the centre
        gl_FragColor = vec4(uColor, vAlpha * clamp(vRadius + 0.5 - d, 0.0, 1.0));
      }`,
    transparent: true, depthTest: false, depthWrite: false,
  }));

  // Links: one thin rectangle per pair of particles, drawn as an instance of
  // a unit quad (x: 0 to 1 along the link, y: -1 to 1 across it)
  const maxLinks = max * 10;
  const linkGeometry = new THREE.InstancedBufferGeometry();
  linkGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3));
  linkGeometry.setIndex([0, 1, 2, 2, 1, 3]);
  const linkEnds = new THREE.InstancedBufferAttribute(new Float32Array(maxLinks * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const linkAlpha = new THREE.InstancedBufferAttribute(new Float32Array(maxLinks), 1).setUsage(THREE.DynamicDrawUsage);
  linkGeometry.setAttribute('aEnds', linkEnds);
  linkGeometry.setAttribute('aAlpha', linkAlpha);
  const links = new THREE.Mesh(linkGeometry, new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color }, uPixelRatio: pixelRatio, uWidth: { value: CONFIG.lineWidth } },
    vertexShader: /* glsl */ `
      attribute vec4 aEnds;      // x1, y1, x2, y2 in CSS px
      attribute float aAlpha;
      uniform float uPixelRatio;
      uniform float uWidth;      // CSS px
      varying float vAcross;     // device px from the centre line
      varying float vAlpha;
      void main() {
        vec2 dir = aEnds.zw - aEnds.xy;
        float len = length(dir);
        vec2 normal = len > 0.0 ? vec2(-dir.y, dir.x) / len : vec2(0.0);
        float halfWidth = 0.5 * uWidth + 1.0 / uPixelRatio;   // plus one device pixel for the soft edge
        vec2 p = mix(aEnds.xy, aEnds.zw, position.x) + normal * position.y * halfWidth;
        vAcross = position.y * halfWidth * uPixelRatio;
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uPixelRatio;
      uniform float uWidth;
      varying float vAcross;
      varying float vAlpha;
      void main() {
        float coverage = clamp(0.5 * uWidth * uPixelRatio + 0.5 - abs(vAcross), 0.0, 1.0);
        gl_FragColor = vec4(uColor, vAlpha * coverage);
      }`,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  }));

  for (const object of [links, dots]) object.frustumCulled = false;
  dots.renderOrder = 1;   // dots on top of the lines
  scene.add(links, dots);

  const cursor = { x: 0, y: 0, on: false, strength: 0 };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let moving = !reduceMotion.matches;

  const between = ([lo, hi]) => lo + Math.random() * (hi - lo);

  function addParticle() {
    const i = count++;
    x[i] = between([-margin, width + margin]);
    y[i] = between([-margin, height + margin]);
    const angle = Math.random() * 2 * Math.PI, speed = between(CONFIG.speed);
    vx[i] = speed * Math.cos(angle);
    vy[i] = speed * Math.sin(angle);
    dotRadius.array[i] = between(CONFIG.dotRadius);
    dotRadius.needsUpdate = true;
    life[i] = moving ? 0 : 1;
    dying[i] = 0;
  }

  function removeParticle(i) {   // moves the last particle into slot i
    const last = --count;
    x[i] = x[last]; y[i] = y[last]; vx[i] = vx[last]; vy[i] = vy[last];
    life[i] = life[last]; dying[i] = dying[last];
    dotRadius.array[i] = dotRadius.array[last];
    dotRadius.needsUpdate = true;
  }

  // Fades particles in or out until `target` remain
  function setCount(target) {
    let alive = 0;
    for (let i = 0; i < count; i++) if (!dying[i]) alive++;
    for (let i = 0; i < count && alive < target; i++) if (dying[i]) { dying[i] = 0; alive++; }
    while (alive < target && count < max) { addParticle(); alive++; }
    for (let i = count - 1; i >= 0 && alive > target; i--) if (!dying[i]) { dying[i] = 1; alive--; }
    if (!moving) for (let i = count - 1; i >= 0; i--) if (dying[i]) removeParticle(i);
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    pixelRatio.value = renderer.getPixelRatio();
    camera.right = w;
    camera.bottom = h;
    camera.updateProjectionMatrix();
    width = w;
    height = h;
    // Bring particles left outside a smaller screen back in
    const spanX = w + 2 * margin, spanY = h + 2 * margin;
    for (let i = 0; i < count; i++) {
      x[i] = ((x[i] + margin) % spanX + spanX) % spanX - margin;
      y[i] = ((y[i] + margin) % spanY + spanY) % spanY - margin;
    }
    setCount(Math.min(max, Math.round(spanX * spanY / CONFIG.spacing ** 2)));
    if (!moving) draw();
  }

  function readColor() {
    const css = getComputedStyle(canvas).getPropertyValue('--network').trim() || 'gray';
    const rgb = new THREE.Color().setStyle(css).getRGB({}, THREE.SRGBColorSpace);
    color.set(rgb.r, rgb.g, rgb.b);
  }

  function step(dt) {
    const spanX = width + 2 * margin, spanY = height + 2 * margin, fade = dt / CONFIG.fadeTime;
    for (let i = 0; i < count; i++) {
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;
      if (x[i] < -margin) x[i] += spanX; else if (x[i] > width + margin) x[i] -= spanX;
      if (y[i] < -margin) y[i] += spanY; else if (y[i] > height + margin) y[i] -= spanY;
      life[i] = dying[i] ? life[i] - fade : Math.min(1, life[i] + fade);
    }
    for (let i = count - 1; i >= 0; i--) if (dying[i] && life[i] <= 0) removeParticle(i);
    cursor.strength = Math.min(1, Math.max(0, cursor.strength + (cursor.on ? 1 : -1) * dt / 0.3));
  }

  function addLink(k, x1, y1, x2, y2, alpha) {
    const ends = linkEnds.array;
    ends[4 * k] = x1; ends[4 * k + 1] = y1; ends[4 * k + 2] = x2; ends[4 * k + 3] = y2;
    linkAlpha.array[k] = alpha;
  }

  function draw() {
    // Links between particles: opacity falls off with distance
    const d = CONFIG.linkDistance, d2 = d * d;
    let k = 0;
    pairs: for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const dx = x[j] - x[i], dy = y[j] - y[i], dist2 = dx * dx + dy * dy;
        if (dist2 >= d2) continue;
        if (k === maxLinks) break pairs;
        const alpha = (1 - Math.sqrt(dist2) / d) ** CONFIG.falloff * Math.min(life[i], life[j]);
        if (alpha > 0.003) addLink(k++, x[i], y[i], x[j], y[j], alpha);
      }
    }
    // Links from the pointer
    const c = CONFIG.cursorDistance;
    if (cursor.strength > 0 && c > 0) {
      for (let i = 0; i < count && k < maxLinks; i++) {
        const dx = x[i] - cursor.x, dy = y[i] - cursor.y, dist2 = dx * dx + dy * dy;
        if (dist2 >= c * c) continue;
        const alpha = (1 - Math.sqrt(dist2) / c) ** CONFIG.falloff * life[i] * cursor.strength;
        if (alpha > 0.003) addLink(k++, cursor.x, cursor.y, x[i], y[i], alpha);
      }
    }
    linkGeometry.instanceCount = k;
    upload(linkEnds, k);
    upload(linkAlpha, k);

    for (let i = 0; i < count; i++) {
      dotPosition.array[3 * i] = x[i];
      dotPosition.array[3 * i + 1] = y[i];
      dotAlpha.array[i] = life[i];
    }
    dotGeometry.setDrawRange(0, count);
    upload(dotPosition, count);
    upload(dotAlpha, count);

    renderer.render(scene, camera);
  }

  // Sends only the first `n` items of a buffer to the GPU, not the whole preallocated array.
  // (Skipped when n is 0: WebGL reads a zero-length range as "everything", and nothing is drawn anyway.)
  function upload(attribute, n) {
    if (!n) return;
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, n * attribute.itemSize);
    attribute.needsUpdate = true;
  }

  let lastFrame = -Infinity;
  function animate(time) {
    // CONFIG.fps frames a second; the 4 ms slack keeps 60 and 120 Hz screens to every 2nd or 4th frame
    if (time - lastFrame < 1000 / CONFIG.fps - 4) return;
    lastFrame = time;
    timer.update(time);
    step(Math.min(timer.getDelta(), 0.1));
    draw();
  }

  function setMotion() {
    moving = !reduceMotion.matches;
    if (moving) {
      timer.reset();
      lastFrame = -Infinity;
      renderer.setAnimationLoop(animate);
    } else {
      renderer.setAnimationLoop(null);
      for (let i = count - 1; i >= 0; i--) {
        if (dying[i]) removeParticle(i); else life[i] = 1;
      }
      cursor.strength = 0;
      draw();
    }
  }

  // Mouse and pen only: a finger on a touch screen is scrolling, not pointing
  window.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    cursor.x = e.clientX;
    cursor.y = e.clientY;
    cursor.on = moving;
  }, { passive: true });
  document.addEventListener('pointerout', e => { if (!e.relatedTarget) cursor.on = false; });
  window.addEventListener('blur', () => { cursor.on = false; });

  // Recolour when the toggle (theme.js) sets <html data-theme>
  new MutationObserver(() => {
    readColor();
    if (!moving) draw();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  reduceMotion.addEventListener('change', setMotion);

  readColor();
  resize();
  new ResizeObserver(resize).observe(canvas);
  setMotion();
}
