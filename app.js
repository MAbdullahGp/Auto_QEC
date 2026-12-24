/* ==========================================================================
   AU QEC Auto-Fill — WebGL Living-Mist Shader, Spatial Web Audio & Bookmarklet
   ========================================================================== */

(() => {
  "use strict";

  const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");
  const FINE_POINTER = window.matchMedia("(hover: hover) and (pointer: fine)");

  const shaderState = {
    mouseX: 0.5,
    mouseY: 0.5,
    targetMouseX: 0.5,
    targetMouseY: 0.5,
    energy: 0.0,
    targetEnergy: 0.0,
    tone: 0.0,
    targetTone: 0.0,
  };

  /* ------------------------------------------------------------------------
     1. REAL-TIME WEBGL GLSL "LIVING MIST" SHADER (Domain-Warped fBM + Grain)
     ------------------------------------------------------------------------ */
  function initLivingMist() {
    const canvas = document.getElementById("mistCanvas");
    if (!canvas) return;

    const gl =
      canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "high-performance" }) ||
      canvas.getContext("experimental-webgl");

    if (!gl) {
      initMistFallback2D(canvas);
      return;
    }

    const vertexSrc = `
      attribute vec2 a_pos;
      void main() {
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }
    `;

    const fragmentSrc = `
      precision highp float;

      uniform vec2  u_res;
      uniform float u_time;
      uniform vec2  u_mouse;
      uniform float u_energy;
      uniform float u_tone;

      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      mat2 rot2(float a) {
        float c = cos(a);
        float s = sin(a);
        return mat2(c, -s, s, c);
      }

      float fbm(vec2 p) {
        float val = 0.0;
        float amp = 0.52;
        mat2 m = rot2(0.48);
        for (int i = 0; i < 5; i++) {
          val += amp * noise(p);
          p = m * p * 2.03 + vec2(1.7, 9.2);
          amp *= 0.5;
        }
        return val;
      }

      void main() {
        vec2 uv = gl_FragCoord.xy / u_res.xy;
        float aspect = u_res.x / max(u_res.y, 1.0);
        vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
        vec2 mouseP = (u_mouse - 0.5) * vec2(aspect, 1.0);

        float t = u_time * (0.075 + u_energy * 0.14);
        vec2 toMouse = p - mouseP;
        float distMouse = length(toMouse);
        vec2 cursorWarp = -toMouse * exp(-distMouse * 2.4) * 0.19;

        vec2 q = vec2(
          fbm(p * 1.45 + cursorWarp + vec2(t * 0.65, -t * 0.42)),
          fbm(p * 1.45 + cursorWarp + vec2(-t * 0.48, t * 0.58) + vec2(5.2, 1.3))
        );

        vec2 r = vec2(
          fbm(p * 1.85 + 2.35 * q + vec2(1.7, 9.2) + t * 0.38),
          fbm(p * 1.85 + 2.35 * q + vec2(8.3, 2.8) - t * 0.31)
        );

        float mist = fbm(p * 1.55 + 2.1 * r);

        vec3 colVoid    = vec3(0.018, 0.021, 0.029);
        vec3 colIndigo  = vec3(0.075, 0.145, 0.260);
        vec3 colSilver  = vec3(0.240, 0.280, 0.345);
        vec3 colGold    = vec3(0.875, 0.760, 0.470);
        vec3 colSuccess = vec3(0.320, 0.680, 0.520);

        float ridge = smoothstep(0.22, 0.84, mist);
        float wisp  = smoothstep(0.42, 0.90, length(q));

        vec3 color = mix(colVoid, colIndigo, ridge * (0.92 + u_energy * 0.38));
        color = mix(color, colSilver, wisp * ridge * 0.46);

        float goldMask = smoothstep(0.54, 0.94, mist * length(r)) * (0.34 + u_energy * 0.35 + max(u_tone, 0.0) * 0.28);
        vec3 accent = mix(colGold, colSuccess, clamp(u_tone, 0.0, 1.0) * 0.45);
        color += accent * goldMask;

        float cursorHalo = exp(-distMouse * 2.6) * 0.18;
        color += mix(colSilver, accent, 0.38) * cursorHalo * (0.55 + 0.45 * mist);

        float centerCalm = exp(-dot(p * vec2(0.88, 1.18), p * vec2(0.88, 1.18)) * 2.5);
        color = mix(color, color * 0.62 + colVoid * 0.38, centerCalm * 0.48);

        float vig = smoothstep(1.42, 0.30, length(p * vec2(0.75, 1.05)));
        color *= mix(0.52, 1.0, vig);

        float grain = (hash(gl_FragCoord.xy + fract(u_time) * 100.0) - 0.5) * 0.028;
        color += grain;

        gl_FragColor = vec4(max(color, 0.0), 1.0);
      }
    `;

    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    const vs = compile(gl.VERTEX_SHADER, vertexSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fragmentSrc);
    if (!vs || !fs) {
      initMistFallback2D(canvas);
      return;
    }

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      initMistFallback2D(canvas);
      return;
    }

    gl.useProgram(program);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, "u_res");
    const uTime = gl.getUniformLocation(program, "u_time");
    const uMouse = gl.getUniformLocation(program, "u_mouse");
    const uEnergy = gl.getUniformLocation(program, "u_energy");
    const uTone = gl.getUniformLocation(program, "u_tone");

    function resize() {
      const scale = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.floor(window.innerWidth * scale * 0.78));
      const h = Math.max(1, Math.floor(window.innerHeight * scale * 0.78));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    }

    resize();
    window.addEventListener("resize", resize, { passive: true });

    let simTime = 8.4;
    let lastNow = performance.now();

    function render(now) {
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;

      const prevX = shaderState.mouseX;
      const prevY = shaderState.mouseY;
      shaderState.mouseX += (shaderState.targetMouseX - shaderState.mouseX) * 0.06;
      shaderState.mouseY += (shaderState.targetMouseY - shaderState.mouseY) * 0.06;
      shaderState.energy += (shaderState.targetEnergy - shaderState.energy) * 0.05;
      shaderState.tone += (shaderState.targetTone - shaderState.tone) * 0.05;

      const mouseSpeed = Math.hypot(shaderState.mouseX - prevX, shaderState.mouseY - prevY) / Math.max(dt, 0.008);

      if (!REDUCED_MOTION.matches) {
        simTime += dt;
      }

      sound.updateMist(simTime, shaderState.mouseX, shaderState.mouseY, mouseSpeed, shaderState.energy);

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, simTime);
      gl.uniform2f(uMouse, shaderState.mouseX, 1.0 - shaderState.mouseY);
      gl.uniform1f(uEnergy, shaderState.energy);
      gl.uniform1f(uTone, shaderState.tone);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!REDUCED_MOTION.matches) {
        requestAnimationFrame(render);
      }
    }

    render(performance.now());
  }

  function initMistFallback2D(canvas) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    function draw() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      ctx.fillStyle = "#050608";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const g = ctx.createRadialGradient(
        canvas.width * 0.52,
        canvas.height * 0.44,
        20,
        canvas.width * 0.52,
        canvas.height * 0.44,
        Math.max(canvas.width, canvas.height) * 0.65
      );
      g.addColorStop(0, "rgba(38, 62, 102, 0.28)");
      g.addColorStop(0.5, "rgba(223, 194, 120, 0.07)");
      g.addColorStop(1, "rgba(5, 6, 8, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    draw();
    window.addEventListener("resize", draw, { passive: true });
  }

  /* ------------------------------------------------------------------------
     2. SPATIAL WEB AUDIO — LUSH REVERB AMBIENT PAD + DRIFTING GLASS CHIMES
     ------------------------------------------------------------------------ */
  const sound = (() => {
    let enabled = true;
    let ctx = null;
    let masterGain = null;
    let reverbNode = null;
    let padFilter = null;
    let padGain = null;
    let ambientStarted = false;
    let chimeTimer = null;
    let lastSwishAt = 0;

    const MASTER_LEVEL = 0.72;
    // Dreamy Cmaj9 / Lydian pentatonic scale for calm ambient notes
    const AMBIENT_NOTES = [261.63, 329.63, 392.0, 493.88, 587.33, 659.25, 783.99];

    /** Generate a silky 3.2-second stereo hall reverb impulse response (no external files). */
    function createHallReverb(ac, duration = 3.2, decay = 2.8) {
      const length = Math.floor(ac.sampleRate * duration);
      const impulse = ac.createBuffer(2, length, ac.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < length; i++) {
          const t = i / length;
          const env = Math.pow(1 - t, decay) * Math.min(1, i / (ac.sampleRate * 0.025));
          // Low-pass smooth the tail so reverb sounds like warm velvet, never metallic hiss
          lp = lp * 0.82 + (Math.random() * 2 - 1) * 0.18;
          data[i] = lp * env;
        }
      }
      const convolver = ac.createConvolver();
      convolver.buffer = impulse;
      return convolver;
    }

    /** Play one soft, warm glass/celesta note floating into the stereo hall reverb. */
    function playGlassNote(freq, peak = 0.09, attack = 0.09, release = 2.6, panVal = 0) {
      if (!enabled || !ctx || ctx.state !== "running" || !reverbNode) return;
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const env = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc1.type = "sine";
      osc1.frequency.setValueAtTime(freq, now);
      // Soft octave harmonic shimmer at low level
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(freq * 2, now);

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.value = 0.14;

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(Math.min(freq * 3.2, 2400), now);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, now + attack + release);

      osc1.connect(filter);
      osc2.connect(overtoneGain);
      overtoneGain.connect(filter);
      filter.connect(env);

      let outNode = env;
      if (typeof ctx.createStereoPanner === "function") {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-0.7, Math.min(0.7, panVal)), now);
        env.connect(panner);
        outNode = panner;
      }

      // Blend dry warmth + lush wet hall reverb
      const dry = ctx.createGain();
      dry.gain.value = 0.35;
      const wet = ctx.createGain();
      wet.gain.value = 0.85;

      outNode.connect(dry);
      dry.connect(masterGain);
      outNode.connect(wet);
      wet.connect(reverbNode);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + attack + release + 0.15);
      osc2.stop(now + attack + release + 0.15);
    }

    function scheduleNextAmbientNote() {
      clearTimeout(chimeTimer);
      const delay = 3400 + Math.random() * 3200;
      chimeTimer = setTimeout(() => {
        if (enabled && ctx && ctx.state === "running" && !document.hidden) {
          const note = AMBIENT_NOTES[Math.floor(Math.random() * AMBIENT_NOTES.length)];
          const pan = (Math.random() - 0.5) * 0.9;
          playGlassNote(note, 0.065, 0.18, 3.2, pan);
        }
        scheduleNextAmbientNote();
      }, delay);
    }

    function startAmbientGraph(ac) {
      if (ambientStarted || !masterGain || !reverbNode) return;
      ambientStarted = true;

      // Pure velvet sine Cmaj7 pad — zero noise, zero harsh buzz
      padFilter = ac.createBiquadFilter();
      padFilter.type = "lowpass";
      padFilter.frequency.value = 420;
      padFilter.Q.value = 0.5;

      padGain = ac.createGain();
      padGain.gain.value = 0.16;

      padFilter.connect(padGain);
      padGain.connect(reverbNode);
      padGain.connect(masterGain);

      const chord = [
        { freq: 130.81, detune: -2.0, gain: 0.34 }, // C3 warm root
        { freq: 196.00, detune:  1.8, gain: 0.24 }, // G3 open fifth
        { freq: 246.94, detune: -1.5, gain: 0.14 }, // B3 lush major 7th
        { freq: 329.63, detune:  2.2, gain: 0.11 }, // E4 airy top
      ];

      for (const v of chord) {
        const osc = ac.createOscillator();
        const vg = ac.createGain();
        osc.type = "sine";
        osc.frequency.value = v.freq;
        osc.detune.value = v.detune;
        vg.gain.value = v.gain;
        osc.connect(vg);
        vg.connect(padFilter);
        osc.start();
      }

      scheduleNextAmbientNote();
    }

    function ensureContext() {
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();

        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.ratio.value = 3;

        masterGain = ctx.createGain();
        masterGain.gain.value = 0.0001;

        reverbNode = createHallReverb(ctx, 3.2, 2.8);
        const reverbReturn = ctx.createGain();
        reverbReturn.gain.value = 0.62;
        reverbNode.connect(reverbReturn);
        reverbReturn.connect(masterGain);

        masterGain.connect(comp);
        comp.connect(ctx.destination);
      }
      startAmbientGraph(ctx);
      if (enabled && ctx.state === "suspended") {
        ctx.resume().then(() => {
          if (enabled && !document.hidden) {
            rampMaster(MASTER_LEVEL, 0.7);
            playGlassNote(392.0, 0.075, 0.12, 2.6, 0);
          }
        }).catch(() => {});
      } else if (enabled && ctx.state === "running" && !document.hidden) {
        rampMaster(MASTER_LEVEL, 0.55);
      }
      return ctx;
    }

    function rampMaster(target, seconds = 0.45) {
      if (!ctx || !masterGain) return;
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(Math.max(0.0001, target), now, seconds / 3);
    }

    function init() {
      ensureContext();

      const unlock = (e) => {
        if (!enabled) return;
        if (e.target && e.target.closest && e.target.closest("#soundToggle")) return;
        const ac = ensureContext();
        if (ac && ac.state === "running") {
          window.removeEventListener("pointerdown", unlock, true);
          window.removeEventListener("keydown", unlock, true);
          window.removeEventListener("touchstart", unlock, true);
        }
      };
      window.addEventListener("pointerdown", unlock, true);
      window.addEventListener("keydown", unlock, true);
      window.addEventListener("touchstart", unlock, true);

      document.addEventListener("visibilitychange", () => {
        if (!ctx || !enabled) return;
        if (document.hidden) {
          rampMaster(0.0001, 0.3);
        } else if (ctx.state === "running") {
          rampMaster(MASTER_LEVEL, 0.55);
        }
      });
    }

    return {
      init,
      toggle() {
        enabled = !enabled;
        if (enabled) {
          const ac = ensureContext();
          if (ac) {
            ac.resume().then(() => {
              rampMaster(MASTER_LEVEL, 0.45);
              playGlassNote(523.25, 0.11, 0.04, 1.8, 0);
            }).catch(() => {});
          }
        } else if (ctx) {
          rampMaster(0.0001, 0.3);
          setTimeout(() => {
            if (!enabled && ctx && ctx.state === "running") {
              ctx.suspend().catch(() => {});
            }
          }, 360);
        }
        return enabled;
      },
      updateMist(simTime, mouseX, mouseY, mouseSpeed, energy) {
        if (!enabled || !ctx || ctx.state !== "running") return;
        const now = ctx.currentTime;
        const breathe = 0.5 + 0.5 * Math.sin(simTime * 0.38);

        if (padFilter) {
          const targetFreq = 320 + breathe * 180 + (1 - mouseY) * 140 + energy * 180;
          padFilter.frequency.setTargetAtTime(targetFreq, now, 0.28);
        }
        if (padGain) {
          const targetGain = 0.14 + breathe * 0.045 + energy * 0.04;
          padGain.gain.setTargetAtTime(targetGain, now, 0.3);
        }

        // Gentle glass sparkle when gliding smoothly across the living mist
        if (mouseSpeed > 0.75 && performance.now() - lastSwishAt > 1100) {
          lastSwishAt = performance.now();
          const idx = Math.min(
            AMBIENT_NOTES.length - 1,
            Math.max(0, Math.floor((1 - mouseY) * AMBIENT_NOTES.length))
          );
          playGlassNote(AMBIENT_NOTES[idx], 0.05, 0.08, 2.2, (mouseX - 0.5) * 1.1);
        }
      },
      hover() {
        playGlassNote(587.33, 0.085, 0.015, 0.55, 0);
      },
      success() {
        playGlassNote(523.25, 0.13, 0.02, 1.4, -0.2);
        setTimeout(() => playGlassNote(659.25, 0.12, 0.02, 1.6, 0.0), 110);
        setTimeout(() => playGlassNote(783.99, 0.11, 0.02, 2.0, 0.25), 220);
      },
      hint() {
        playGlassNote(493.88, 0.10, 0.02, 1.0, 0);
      },
    };
  })();

  /* ------------------------------------------------------------------------
     3. FLUID STUDIO CURSOR + MAGNETIC PILL PHYSICS
     ------------------------------------------------------------------------ */
  function initCursorAndMagnetics() {
    window.addEventListener(
      "pointermove",
      (e) => {
        shaderState.targetMouseX = e.clientX / Math.max(window.innerWidth, 1);
        shaderState.targetMouseY = e.clientY / Math.max(window.innerHeight, 1);
      },
      { passive: true }
    );

    if (!FINE_POINTER.matches || REDUCED_MOTION.matches) return;

    const dot = document.getElementById("cursorDot");
    const ring = document.getElementById("cursorRing");
    if (!dot || !ring) return;

    let rx = window.innerWidth * 0.5;
    let ry = window.innerHeight * 0.5;
    let mx = rx;
    let my = ry;

    window.addEventListener(
      "pointermove",
      (e) => {
        mx = e.clientX;
        my = e.clientY;
        document.body.classList.add("cursor-active");
        dot.style.transform = `translate3d(${mx}px, ${my}px, 0)`;
      },
      { passive: true }
    );

    document.addEventListener("pointerleave", () => {
      document.body.classList.remove("cursor-active");
    });

    const ringLoop = () => {
      rx += (mx - rx) * 0.16;
      ry += (my - ry) * 0.16;
      ring.style.transform = `translate3d(${rx.toFixed(2)}px, ${ry.toFixed(2)}px, 0)`;
      requestAnimationFrame(ringLoop);
    };
    requestAnimationFrame(ringLoop);

    document.querySelectorAll("button, a").forEach((el) => {
      el.addEventListener("pointerenter", () => {
        document.body.classList.add("cursor-hover");
        sound.hover();
      });
      el.addEventListener("pointerleave", () => {
        document.body.classList.remove("cursor-hover");
      });
    });

    document.querySelectorAll("[data-magnetic]").forEach((el) => {
      const strength = el.classList.contains("magnetic-btn") ? 0.13 : 0.22;
      el.addEventListener("pointermove", (e) => {
        const rect = el.getBoundingClientRect();
        const dx = (e.clientX - (rect.left + rect.width / 2)) * strength;
        const dy = (e.clientY - (rect.top + rect.height / 2)) * strength;
        el.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
      });
      el.addEventListener("pointerleave", () => {
        el.style.transform = "";
      });
    });
  }

  /* ------------------------------------------------------------------------
     4. BOOKMARKLET LOADER + COPY CONTROLLER
     ------------------------------------------------------------------------ */
  async function initBookmarklet() {
    const bookmarkLink = document.getElementById("bookmarkletLink");
    const copyBtn = document.getElementById("copyScriptBtn");
    const copyLabel = document.getElementById("copyBtnLabel");
    const statusLine = document.getElementById("statusLine");
    const statusText = document.getElementById("statusText");
    const soundToggle = document.getElementById("soundToggle");
    const soundLabel = document.getElementById("soundLabel");

    let clearStatusTimer = null;
    let bookmarkletHref = "";
    let rawScript = "";

    function showStatus(state, message, duration = 4200) {
      clearTimeout(clearStatusTimer);
      statusLine.dataset.state = state;
      statusText.textContent = message;
      if (duration > 0) {
        clearStatusTimer = setTimeout(() => {
          statusLine.dataset.state = "idle";
          shaderState.targetTone = 0.0;
          shaderState.targetEnergy = 0.0;
        }, duration);
      }
    }

    soundToggle.addEventListener("click", () => {
      const isOn = sound.toggle();
      soundToggle.setAttribute("aria-pressed", String(isOn));
      soundLabel.textContent = isOn ? "SOUND ON" : "SOUND OFF";
    });

    // Build self-contained bookmarklet URI from /autofill.js so zero external requests run on portals.au.edu.pk
    try {
      const res = await fetch("/autofill.js");
      rawScript = await res.text();
      const compact = rawScript
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "")
        .replace(/\n\s*/g, " ")
        .trim();
      bookmarkletHref = "javascript:" + encodeURIComponent(compact);
      bookmarkLink.setAttribute("href", bookmarkletHref);
    } catch {
      showStatus("info", "Reload page to initialize bookmarklet script.", 0);
    }

    // Drag start feedback
    bookmarkLink.addEventListener("dragstart", () => {
      shaderState.targetEnergy = 0.7;
      sound.hint();
      showStatus("info", "Drop onto your browser’s bookmarks bar.", 3600);
    });

    bookmarkLink.addEventListener("dragend", () => {
      shaderState.targetEnergy = 0.0;
    });

    // Clicking on this landing page guides the user to drag it (or copy it)
    bookmarkLink.addEventListener("click", (e) => {
      e.preventDefault();
      sound.hint();
      showStatus("info", "Drag this button to your bookmarks bar — or click Copy Script below.", 4800);
    });

    copyBtn.addEventListener("click", async () => {
      const toCopy = bookmarkletHref || rawScript;
      if (!toCopy) return;
      try {
        await navigator.clipboard.writeText(toCopy);
        shaderState.targetTone = 1.0;
        sound.success();
        copyLabel.textContent = "Copied";
        showStatus("success", "Bookmarklet copied — paste as a new bookmark URL.", 4200);
        setTimeout(() => {
          copyLabel.textContent = "Copy Script";
        }, 2200);
      } catch {
        showStatus("info", "Drag the AU QEC Auto-Fill button straight to your bookmarks bar.");
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    sound.init();
    initLivingMist();
    initCursorAndMagnetics();
    initBookmarklet();
  });
})();
