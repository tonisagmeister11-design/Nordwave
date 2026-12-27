// Cyavo — animated wave background (WebGL).
// Soft, slowly moving light ribbons. Renders at reduced resolution for performance,
// pauses when the tab is hidden or the chat covers the page, and shows a still frame for reduced motion.

(() => {
  const canvas = document.getElementById("waves");
  if (!canvas) return;

  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  if (!gl) return; // CSS gradient on the canvas stays as fallback

  const vertexSource = `
    attribute vec2 aPos;
    void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
  `;

  const fragmentSource = `
    precision highp float;
    uniform vec2 uRes;
    uniform float uTime;
    uniform float uScroll;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * noise(p);
        p *= 2.03;
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / uRes;
      float aspect = uRes.x / uRes.y;
      vec2 p = vec2(uv.x * aspect, uv.y);
      float t = uTime * 0.055;

      // deep night-sea base
      vec3 col = mix(vec3(0.010, 0.027, 0.048), vec3(0.022, 0.055, 0.108), smoothstep(0.0, 1.0, uv.y));

      // slow aurora haze
      float haze = fbm(vec2(p.x * 0.7 + t * 0.6, p.y * 1.2 - t * 0.3));
      col += vec3(0.038, 0.095, 0.20) * haze * smoothstep(1.1, 0.2, uv.y);

      vec3 blue = vec3(0.24, 0.50, 1.00);
      vec3 teal = vec3(0.20, 0.84, 0.76);
      vec3 green = vec3(0.28, 0.86, 0.62);

      float shift = uScroll * 0.12;

      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        float freq = 1.1 + fi * 0.32;
        float amp = 0.07 + 0.025 * fi;
        float base = 0.22 + fi * 0.085 + shift;
        float n = fbm(vec2(p.x * 0.9 + t * (0.6 + fi * 0.1), fi * 3.7 + t * 0.25)) - 0.5;
        float y = base
          + amp * sin(p.x * freq + t * (1.0 + fi * 0.35) + fi * 1.9)
          + 0.035 * sin(p.x * freq * 2.3 - t * 1.7 + fi)
          + 0.08 * n;

        float d = uv.y - y;
        float sharp = 30.0 - fi * 3.5;
        float line = exp(-abs(d) * sharp);
        float core = exp(-abs(d) * sharp * 6.0);
        float fill = (1.0 - smoothstep(-0.015, 0.015, d)) * exp(d * 5.0);

        float m = 0.5 + 0.5 * sin(t * 1.6 + fi * 1.3 + p.x * 0.8);
        vec3 c = mix(mix(blue, teal, fi / 5.5), green, m * 0.2);

        col += c * (line * 0.34 + core * 0.22 + fill * 0.045);
      }

      // vignette
      vec2 q = (uv - vec2(0.5, 0.45)) * vec2(aspect * 0.75, 1.0);
      col *= mix(0.55, 1.0, smoothstep(1.15, 0.15, length(q)));

      // dithering against banding
      col += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0 * 2.0;

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn(gl.getShaderInfoLog(shader));
      return null;
    }
    return shader;
  };

  const vs = compile(gl.VERTEX_SHADER, vertexSource);
  const fs = compile(gl.FRAGMENT_SHADER, fragmentSource);
  if (!vs || !fs) return;

  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(program, "uRes");
  const uTime = gl.getUniformLocation(program, "uTime");
  const uScroll = gl.getUniformLocation(program, "uScroll");

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const RENDER_SCALE = 0.55; // the image is soft anyway, so render fewer pixels

  let width = 0;
  let height = 0;
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, Math.floor(window.innerWidth * dpr * RENDER_SCALE));
    height = Math.max(1, Math.floor((canvas.clientHeight || window.innerHeight) * dpr * RENDER_SCALE));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
  };

  let scroll = 0;
  let scrollTarget = 0;
  const onScroll = () => {
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scrollTarget = window.scrollY / max;
  };

  // Own clock, so the waves continue where they stopped after a pause instead of jumping ahead.
  let clock = 20000; // start mid-motion
  let last = 0;
  let frame = 0;

  const draw = () => {
    scroll += (scrollTarget - scroll) * 0.05;
    gl.uniform2f(uRes, width, height);
    gl.uniform1f(uTime, clock / 1000);
    gl.uniform1f(uScroll, scroll);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const loop = (now) => {
    clock += last ? Math.min(now - last, 100) : 0;
    last = now;
    draw();
    frame = requestAnimationFrame(loop);
  };

  const run = () => {
    cancelAnimationFrame(frame);
    resize();
    last = 0;
    if (reducedMotion.matches || document.hidden || document.body.classList.contains("chat-open")) {
      draw();
    } else {
      frame = requestAnimationFrame(loop);
    }
  };

  window.addEventListener("resize", () => {
    resize();
    if (reducedMotion.matches || document.body.classList.contains("chat-open")) draw();
  });
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("visibilitychange", run);
  document.addEventListener("nw:chat", run);
  reducedMotion.addEventListener?.("change", run);

  onScroll();
  run();
})();
