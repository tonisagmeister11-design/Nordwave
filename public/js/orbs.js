// Cyavo — the living water of the models (WebGL): the glass orbs in the menu.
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
    if (!orb) return false;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    canvas.addEventListener("webglcontextlost", () => {
      programs = false; // back to the plain icons
      for (const item of drawn) item.host.classList.remove("live");
    });
    programs = { orb };
    return true;
  };

  // ---------- What is drawn ----------

  /** @type {Set<{host: HTMLElement, canvas: HTMLCanvasElement, look: object, when: () => boolean, clock: number, stir: number, pulse: number}>} */
  const drawn = new Set();
  let frame = 0;
  let last = 0;

  const paint = (item) => {
    const { canvas, look } = item;
    if (!canvas.clientWidth) return;
    const scale = Math.min(window.devicePixelRatio || 1, 3);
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
    const { program, uniforms } = programs.orb;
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
    last = now;
    let busy = false;
    for (const item of drawn) {
      if (!item.host.isConnected) {
        drawn.delete(item);
        continue;
      }
      if (!item.when()) continue;
      busy = true;
      const stirred = item.host.closest("button")?.matches(":hover, :focus-visible, :active");
      const goal = item.pulse < 0.5 ? 1 : stirred ? 0.7 : 0;
      item.stir += (goal - item.stir) * Math.min(1, step * 7);
      item.pulse += step;
      item.clock += step * (0.85 + 0.55 * item.look.energy + 1.6 * item.stir);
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
      item = { host, canvas, clock: 20, stir: 0, pulse: 9, ...options };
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
  };

  document.addEventListener("visibilitychange", wake);
  document.addEventListener("nw:chat", wake);
  window.addEventListener("resize", wake);
  reducedMotion.addEventListener?.("change", wake);
})();
