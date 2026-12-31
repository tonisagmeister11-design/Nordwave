// Cyavo — the living water of the models (WebGL): the glass orbs in the menu and the launch of a new model.
//
// One hidden WebGL canvas draws everything and copies it into small 2D canvases, because browsers
// allow only a few WebGL contexts per page. Without WebGL the plain SVG icons stay. Nothing is drawn
// while nobody sees it, and reduced motion gets a still picture.

(() => {
  const NW = window.NW;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /** Colours from deep to light, and how lively the water is (0 = calm and matt, 1 = full of light). */
  const LOOKS = {
    "swell-4.2": { deep: [0.17, 0.21, 0.29], mid: [0.36, 0.42, 0.53], light: [0.6, 0.66, 0.76], energy: 0 },
    "swell-5.1": { deep: [0.03, 0.13, 0.5], mid: [0.13, 0.42, 1.0], light: [0.5, 0.78, 1.0], energy: 0.5 },
    "swell-5.2": { deep: [0.03, 0.2, 0.66], mid: [0.07, 0.68, 0.86], light: [0.4, 1.0, 0.76], energy: 0.78 },
    "swell-5.3": { deep: [0.1, 0.16, 0.9], mid: [0.08, 0.86, 0.8], light: [0.76, 1.0, 0.9], energy: 1 },
  };

  const VERTEX = "attribute vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }";

  const COMMON = `
    precision highp float;
    uniform vec2 uRes;
    uniform float uTime;
    uniform vec3 uDeep;
    uniform vec3 uMid;
    uniform vec3 uLight;
    uniform float uEnergy;
    uniform float uStir;   // 0 calm, 1 stirred up (hover, just chosen)

    float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
    float bell(float x) { return exp(-x * x); }

    // The glass ball, radius 1 around the origin. px is the size of a pixel. Returns premultiplied colour.
    vec4 orb(vec2 p, float t, float px) {
      float r = length(p);
      float e = uEnergy;
      vec3 col = vec3(0.0);
      float inside = smoothstep(px, -px, r - 1.0);

      if (inside > 0.0) {
        float z = sqrt(max(0.0, 1.0 - r * r));
        vec2 q = p * mix(0.72, 1.0, r * r); // the ball works like a lens

        // currents: the coordinates are folded into each other
        vec2 w = q * 1.5;
        for (int i = 0; i < 4; i++) {
          float k = float(i);
          w += (0.12 + 0.34 * e) / (1.0 + k * 0.45)
            * vec2(sin(w.y * 2.1 + t * 0.9 + k * 1.7), cos(w.x * 1.8 - t * 0.75 + k * 2.3));
        }
        float flow = 0.5 + 0.5 * sin(w.x * 1.7 + w.y * 1.3 + t * 0.4);
        float vein = 0.5 + 0.5 * sin(w.y * 2.6 - w.x * 1.4 + t * 0.7);
        vec3 liquid = mix(uDeep, uMid, smoothstep(0.1, 0.9, flow));
        liquid = mix(liquid, uLight, vein * vein * vein * (0.25 + 0.6 * e));
        liquid += uLight * pow(max(vein, 0.0), 14.0) * 0.55 * e; // threads of light

        // the air above the water
        col = mix(vec3(0.02, 0.05, 0.1), uDeep * 0.5, 0.35 + 0.4 * q.y) + uMid * 0.1 * e;

        // three swells, one behind the other
        float amp = (0.05 + 0.1 * e) * (1.0 + 1.3 * uStir);
        float way = 1.0;
        for (int i = 0; i < 3; i++) {
          float k = float(i);
          float top = 0.3 - k * 0.2 + 0.06 * e
            + amp * sin(q.x * (2.7 + k * 0.5) + t * (1.5 - k * 0.35) * way + k * 2.1)
            + amp * 0.45 * sin(q.x * 5.3 - t * 1.9 + k);
          way = -way;
          float d = q.y - top;
          float water = smoothstep(px * 1.2, -px * 1.2, d);
          col = mix(col, liquid * (0.5 + 0.27 * k), water * (0.62 + 0.16 * k));
          col += mix(uMid, uLight, 0.7) * exp(-abs(d) * 20.0) * water * (0.15 + 0.6 * e);
        }

        // bubbles
        for (int i = 0; i < 5; i++) {
          float k = float(i);
          float up = fract(t * (0.1 + 0.07 * hash(k + 3.0)) + hash(k));
          vec2 b = vec2((hash(k + 9.0) - 0.5) * 1.1 + 0.05 * sin(t * 2.0 + k * 3.0), -0.95 + up * 1.15);
          float s = 0.03 + 0.03 * hash(k + 5.0);
          col += uLight * smoothstep(s + px, s - px, length(q - b)) * 0.4 * e * sin(up * 3.1416);
        }

        // round: darker towards the edge, lit from below, a bright rim, a window in the glass
        col *= 0.5 + 0.62 * z;
        col += mix(uMid, uLight, 0.6) * smoothstep(0.1, 1.0, dot(p, vec2(0.35, -0.94))) * (0.12 + 0.55 * e) * smoothstep(1.0, 0.72, r);
        float edge = 1.0 - z;
        col += mix(uMid, uLight, 0.5 + 0.5 * p.y) * edge * edge * edge * (0.35 + 0.75 * e);
        vec2 g = (p - vec2(-0.16, 0.56)) * vec2(1.0, 1.9);
        col += vec3(1.0) * smoothstep(0.62, 0.1, length(g)) * smoothstep(0.1, 0.85, p.y) * (0.14 + 0.3 * e);
        col += vec3(1.0) * smoothstep(0.13, 0.02, length((p - vec2(-0.42, 0.55)) * vec2(1.0, 1.3))) * (0.15 + 0.75 * e);
        col = min(col, vec3(1.0));
      }

      // light around the ball
      float glow = exp(-max(r - 1.0, 0.0) * 6.5) * e * e * (0.42 + 0.1 * sin(t * 1.3) + 0.4 * uStir);
      vec3 aura = mix(uMid, uLight, 0.35) * glow * (1.0 - inside);
      return vec4(col * inside + aura, max(inside, glow * 0.8 * (1.0 - inside)));
    }
  `;

  // The ball alone, for the menu. The picture is 1.5 times as wide as the ball.
  const ORB = `
    ${COMMON}
    uniform float uPulse; // seconds since it was chosen
    void main() {
      vec2 p = (gl_FragCoord.xy / uRes * 2.0 - 1.0) * 1.5;
      float px = 3.0 / uRes.x;
      vec4 c = orb(p, uTime, px);
      float r = length(p);

      // the strongest model: a light circles around it
      if (uEnergy > 0.9) {
        vec2 q = mat2(0.9, -0.436, 0.436, 0.9) * p;
        vec2 el = vec2(q.x, q.y / 0.34);
        float ring = abs(length(el) - 1.34);
        float turn = fract((atan(el.y, el.x) + uTime * 1.7) / 6.2832);
        float tail = (1.0 - turn) * (1.0 - turn) * (1.0 - turn);
        float seen = (q.y > 0.0 && r < 1.0) ? 0.0 : 1.0; // it passes behind the ball
        float line = smoothstep(0.07 + px, 0.0, ring) * seen;
        float a = line * (0.16 + 0.95 * tail);
        c.rgb += mix(uLight, vec3(1.0), 0.4) * a;
        c.a = max(c.a, a);
      }

      // just chosen: a ring runs outwards
      float shock = exp(-abs(r - 1.0 - uPulse * 0.95) * 14.0) * smoothstep(0.55, 0.0, uPulse);
      c.rgb += uLight * shock;
      c.a = max(c.a, shock);

      gl_FragColor = clamp(c * smoothstep(1.5, 1.34, r), 0.0, 1.0);
    }
  `;

  // The launch: a swell rolls in, the ball breaks out of the water, light bursts, the sea calms down.
  const SCENE = `
    ${COMMON}
    float surge(float t) { return bell((t - 0.62) / 0.36); }

    float sea(float x, float k, float t) {
      float s = surge(t - k * 0.05);
      float away = sqrt(x * x + 0.006); // round at the centre, without a kink
      float calm = 0.16 + 0.055 * (3.0 - k);
      float amp = 0.018 + 0.008 * (3.0 - k) + 0.12 * s;
      return calm + 0.42 * s
        + amp * sin(x * (2.6 + k * 0.7) - t * (1.1 + k * 0.22) - s * 2.0 + k * 1.9)
        + amp * 0.4 * sin(x * (6.1 + k) + t * 1.5 + k * 4.0)
        // rings from the place where the ball came out
        + 0.035 * exp(-max(t - 1.0, 0.0) * 1.1) * step(1.0, t) * sin(away * 17.0 - (t - 1.0) * 11.0) * exp(-away * 1.2);
    }

    void main() {
      vec2 p = vec2((gl_FragCoord.x - 0.5 * uRes.x) / uRes.y, gl_FragCoord.y / uRes.y);
      float px = 1.0 / uRes.y;
      float t = uTime;

      float k = clamp((t - 0.72) / 0.95, 0.0, 1.0) - 1.0;
      float up = 1.0 + 2.2 * k * k * k + 1.2 * k * k; // rises a little too far, then settles
      vec2 c = vec2(0.0, mix(-0.32, 0.6, up) + 0.014 * sin(t * 1.4) * (k + 1.0));
      float R = 0.235;
      vec2 o = (p - c) / R;
      float r = length(o);
      float lit = smoothstep(0.95, 1.5, t);
      float burst = bell((t - 1.42) / 0.2);

      vec3 card = vec3(0.039, 0.086, 0.149);
      vec3 col = mix(card, vec3(0.03, 0.12, 0.27), smoothstep(0.0, 1.0, p.y));

      // light behind the ball, with slowly turning rays
      float a = atan(o.y, o.x);
      float rays = 0.5 + 0.5 * sin(a * 7.0 + t * 0.35) * sin(a * 11.0 - t * 0.5);
      col += mix(uMid, uLight, 0.3) * exp(-max(r - 0.8, 0.0) * 0.85) * (0.34 + 0.4 * rays * smoothstep(0.9, 2.0, r)) * lit;
      col += mix(uLight, vec3(1.0), 0.4) * burst * exp(-r * 0.75) * 0.95;

      // rings of light
      for (int i = 0; i < 2; i++) {
        float s = t - 1.36 - float(i) * 0.2;
        float d = abs(r - 0.9 - s * (5.2 - float(i) * 1.5));
        col += uLight * exp(-d * 9.0) * step(0.0, s) * smoothstep(0.95, 0.0, s) * (0.75 - 0.3 * float(i));
      }

      // dust of light, rising
      for (int i = 0; i < 16; i++) {
        float n = float(i);
        float s = fract(t * (0.05 + 0.06 * hash(n)) + hash(n + 40.0));
        vec2 m = vec2((hash(n + 7.0) - 0.5) * 2.0 + 0.04 * sin(t + n), 0.15 + s * 0.9);
        float tw = 0.5 + 0.5 * sin(t * 3.0 + n * 2.4);
        col += uLight * exp(-length(p - m) * 150.0) * sin(s * 3.1416) * tw * lit * 1.4;
      }

      // water behind the ball
      for (int i = 0; i < 2; i++) {
        float n = float(i);
        float d = p.y - sea(p.x, n, t);
        float water = smoothstep(px, -px, d);
        col = mix(col, mix(uDeep * 0.55, uMid * 0.55, n * 0.5 + 0.3), water * 0.7);
        col += mix(uMid, uLight, 0.5) * exp(-abs(d) * 60.0) * water * 0.5;
      }

      vec4 b = orb(o, t, px / R) * smoothstep(0.6, 0.85, t);
      col = col * (1.0 - b.a) + b.rgb;

      // spray
      for (int i = 0; i < 22; i++) {
        float n = float(i);
        float s = t - 0.92 - 0.12 * hash(n + 20.0);
        if (s > 0.0 && s < 1.5) {
          vec2 v = vec2((hash(n + 1.0) - 0.5) * 2.5, 0.95 + 0.95 * hash(n + 2.0));
          vec2 m = vec2((hash(n + 3.0) - 0.5) * 0.35, 0.3) + v * s - vec2(0.0, 1.55 * s * s);
          float size = (0.006 + 0.013 * hash(n + 4.0)) * (1.0 - 0.45 * s);
          float d = length((p - m) * vec2(1.0, 0.85));
          col = mix(col, mix(uMid, vec3(1.0), 0.55), smoothstep(size + px, size - px, d));
          col += uLight * exp(-max(d - size, 0.0) * 70.0) * 0.3;
        }
      }

      // water in front of the ball, with its light on it
      for (int i = 2; i < 4; i++) {
        float n = float(i);
        float d = p.y - sea(p.x, n, t);
        float water = smoothstep(px, -px, d);
        vec3 body = mix(uDeep * 0.8, uMid * 0.85, 0.35 + 0.3 * sin(p.x * 2.0 + t * 0.6 + n));
        float path = exp(-abs(p.x + 0.02 * sin(p.y * 90.0 + t * 4.0)) * 7.0) * lit;
        body += uLight * path * (0.3 + 0.35 * sin(p.y * 120.0 - t * 5.0));
        col = mix(col, body, water * (0.62 + 0.1 * n));
        col += mix(uLight, vec3(1.0), 0.35) * exp(-abs(d) * 75.0) * water * 0.75;
      }

      col = mix(col, card, smoothstep(0.17, 0.0, p.y)); // runs into the card
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  // ---------- WebGL ----------

  let gl = null;
  /** null: not started yet, false: not possible here */
  let programs = null;

  const build = (source) => {
    const program = gl.createProgram();
    for (const [type, text] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, source],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "aPos");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    const uniforms = {};
    for (const name of ["uRes", "uTime", "uDeep", "uMid", "uLight", "uEnergy", "uStir", "uPulse"]) {
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program, uniforms };
  };

  /** Starts WebGL when it is first needed. False if this device can't. */
  const start = () => {
    if (programs !== null) return Boolean(programs);
    programs = false;
    const canvas = document.createElement("canvas");
    gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!gl) return false;
    const orb = build(ORB);
    const scene = build(SCENE);
    if (!orb || !scene) return false;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    canvas.addEventListener("webglcontextlost", () => {
      programs = false; // back to the plain icons
      for (const item of drawn) item.host.classList.remove("live");
    });
    programs = { orb, scene };
    return true;
  };

  // ---------- What is drawn ----------

  /** @type {Set<{host: HTMLElement, canvas: HTMLCanvasElement, look: object, scene: boolean, when: () => boolean, clock: number, stir: number, pulse: number}>} */
  const drawn = new Set();
  let frame = 0;
  let last = 0;
  let late = 0; // frames that came too late
  let sharpness = 1.75;

  const paint = (item) => {
    const { canvas, look, scene } = item;
    if (!canvas.clientWidth) return;
    // The scene is soft and large: fewer pixels are enough. The small balls need every one.
    const scale = Math.min(window.devicePixelRatio || 1, scene ? sharpness : 3);
    const width = Math.round(canvas.clientWidth * scale);
    const height = Math.round(canvas.clientHeight * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const source = gl.canvas;
    if (source.width < width || source.height < height) {
      source.width = Math.max(source.width, width);
      source.height = Math.max(source.height, height);
    }
    gl.viewport(0, 0, width, height);
    const { program, uniforms } = scene ? programs.scene : programs.orb;
    gl.useProgram(program);
    gl.uniform2f(uniforms.uRes, width, height);
    gl.uniform1f(uniforms.uTime, item.clock);
    gl.uniform3fv(uniforms.uDeep, look.deep);
    gl.uniform3fv(uniforms.uMid, look.mid);
    gl.uniform3fv(uniforms.uLight, look.light);
    gl.uniform1f(uniforms.uEnergy, look.energy);
    gl.uniform1f(uniforms.uStir, item.stir);
    gl.uniform1f(uniforms.uPulse, item.pulse);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const to = canvas.getContext("2d");
    to.clearRect(0, 0, width, height);
    to.drawImage(source, 0, source.height - height, width, height, 0, 0, width, height);
  };

  const tick = (now) => {
    frame = 0;
    if (!programs) return;
    const step = last ? Math.min((now - last) / 1000, 0.05) : 0;
    // On slow devices the launch gets coarser instead of jerky.
    if (step > 0.03 && sharpness > 0.8 && ++late > 8) {
      late = 0;
      sharpness -= 0.35;
    }
    last = now;
    let busy = false;
    for (const item of drawn) {
      if (!item.host.isConnected) {
        drawn.delete(item);
        continue;
      }
      if (!item.when()) continue;
      busy = true;
      const stirred = !item.scene && item.host.closest("button")?.matches(":hover, :focus-visible, :active");
      const goal = item.pulse < 0.5 ? 1 : stirred ? 0.7 : 0;
      item.stir += (goal - item.stir) * Math.min(1, step * 7);
      item.pulse += step;
      item.clock += step * (item.scene ? 1 : 0.85 + 0.55 * item.look.energy + 1.6 * item.stir);
      paint(item);
    }
    if (busy && !reducedMotion.matches && !document.hidden) frame = requestAnimationFrame(tick);
    else last = 0;
  };

  const wake = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  const find = (host) => [...drawn].find((item) => item.host === host);

  const add = (host, id, options) => {
    if (!LOOKS[id] || !start()) return null;
    let item = find(host);
    if (!item) {
      const canvas = document.createElement("canvas");
      canvas.className = "live-water";
      canvas.setAttribute("aria-hidden", "true");
      host.append(canvas);
      item = { host, canvas, scene: false, clock: 20, stir: 0, pulse: 9, ...options };
      drawn.add(item);
    }
    item.look = LOOKS[id];
    host.classList.add("live");
    wake();
    return item;
  };

  NW.orbs = {
    wake,
    /** Puts a living ball into an icon. `when` tells whether it can be seen. */
    show: (host, id, when) => add(host, id, { when }),
    /** The ring and the splash after choosing. */
    pulse(host) {
      const item = find(host);
      if (item && !reducedMotion.matches) item.pulse = 0;
      wake();
    },
    /** Plays the launch from the beginning. With reduced motion it shows the calm sea at the end. */
    launch(host, id) {
      const item = add(host, id, { scene: true, when: () => host.open });
      if (item) item.clock = reducedMotion.matches ? 8 : 0;
    },
  };

  document.addEventListener("visibilitychange", wake);
  document.addEventListener("nw:chat", wake);
  window.addEventListener("resize", wake);
  reducedMotion.addEventListener?.("change", wake);
})();
