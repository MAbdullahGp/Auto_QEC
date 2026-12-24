/* ==========================================================================
   AU QEC Portal — WebGL Living-Mist Shader, Spatial Web Audio & Form Engine
   ========================================================================== */

(() => {
  "use strict";

  const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");
  const FINE_POINTER = window.matchMedia("(hover: hover) and (pointer: fine)");

  // Shared reactive state read by the WebGL shader every frame
  const shaderState = {
    mouseX: 0.5,
    mouseY: 0.5,
    targetMouseX: 0.5,
    targetMouseY: 0.5,
    energy: 0.0,
    targetEnergy: 0.0,
    focus: 0.0,
    targetFocus: 0.0,
    tone: 0.0,       // 0 = neutral mist, +1 = warm gold completion, -1 = crimson error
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
      uniform float u_focus;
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

        // Subtle organic swirl & cursor gravitational pull
        float t = u_time * (0.075 + u_energy * 0.14);
        vec2 toMouse = p - mouseP;
        float distMouse = length(toMouse);
        vec2 cursorWarp = -toMouse * exp(-distMouse * 2.4) * (0.18 + u_focus * 0.08);

        vec2 q = vec2(
          fbm(p * 1.45 + cursorWarp + vec2(t * 0.65, -t * 0.42)),
          fbm(p * 1.45 + cursorWarp + vec2(-t * 0.48, t * 0.58) + vec2(5.2, 1.3))
        );

        vec2 r = vec2(
          fbm(p * 1.85 + 2.35 * q + vec2(1.7, 9.2) + t * 0.38),
          fbm(p * 1.85 + 2.35 * q + vec2(8.3, 2.8) - t * 0.31)
        );

        float mist = fbm(p * 1.55 + 2.1 * r);

        // Volumetric shading layers: obsidian -> deep Air Force indigo -> atmospheric silver -> champagne plume
        vec3 colVoid    = vec3(0.018, 0.021, 0.029);
        vec3 colIndigo  = vec3(0.075, 0.145, 0.260);
        vec3 colSilver  = vec3(0.240, 0.280, 0.345);
        vec3 colGold    = vec3(0.875, 0.760, 0.470);
        vec3 colSuccess = vec3(0.320, 0.680, 0.520);
        vec3 colError   = vec3(0.680, 0.240, 0.260);

        float ridge = smoothstep(0.22, 0.84, mist);
        float wisp  = smoothstep(0.42, 0.90, length(q));

        vec3 color = mix(colVoid, colIndigo, ridge * (0.92 + u_energy * 0.38));
        color = mix(color, colSilver, wisp * ridge * (0.46 + u_focus * 0.18));

        // Champagne-gold living light cresting inside the mist
        float goldMask = smoothstep(0.54, 0.94, mist * length(r)) * (0.34 + u_energy * 0.44 + max(u_tone, 0.0) * 0.30);
        vec3 accent = colGold;
        if (u_tone > 0.01) {
          accent = mix(colGold, colSuccess, u_tone * 0.45);
        } else if (u_tone < -0.01) {
          accent = mix(colGold, colError, -u_tone * 0.75);
        }
        color += accent * goldMask;

        // Soft volumetric light bloom following pointer
        float cursorHalo = exp(-distMouse * 2.6) * (0.18 + u_focus * 0.06);
        color += mix(colSilver, accent, 0.38) * cursorHalo * (0.55 + 0.45 * mist);

        // Center clarity dip so typography reads effortlessly over the void
        float centerCalm = exp(-dot(p * vec2(0.88, 1.18), p * vec2(0.88, 1.18)) * 2.5);
        color = mix(color, color * 0.62 + colVoid * 0.38, centerCalm * 0.48);

        // Cinema edge vignette
        float vig = smoothstep(1.42, 0.30, length(p * vec2(0.75, 1.05)));
        color *= mix(0.52, 1.0, vig);

        // Analog film grain (Psychoactive post-process texture)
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
    const uFocus = gl.getUniformLocation(program, "u_focus");
    const uTone = gl.getUniformLocation(program, "u_tone");

    function resize() {
      // Cap resolution scale cleanly for silky 60fps on 4K displays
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

    let simTime = 8.4; // Start on an aesthetically sculpted mist phase
    let lastNow = performance.now();

    function render(now) {
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;

      shaderState.mouseX += (shaderState.targetMouseX - shaderState.mouseX) * 0.06;
      shaderState.mouseY += (shaderState.targetMouseY - shaderState.mouseY) * 0.06;
      shaderState.energy += (shaderState.targetEnergy - shaderState.energy) * 0.045;
      shaderState.focus += (shaderState.targetFocus - shaderState.focus) * 0.06;
      shaderState.tone += (shaderState.targetTone - shaderState.tone) * 0.045;

      if (!REDUCED_MOTION.matches) {
        simTime += dt;
      }

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, simTime);
      gl.uniform2f(uMouse, shaderState.mouseX, 1.0 - shaderState.mouseY);
      gl.uniform1f(uEnergy, shaderState.energy);
      gl.uniform1f(uFocus, shaderState.focus);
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
      g.addColorStop(0.5, "rgba(216, 188, 116, 0.07)");
      g.addColorStop(1, "rgba(5, 6, 8, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    draw();
    window.addEventListener("resize", draw, { passive: true });
  }

  /* ------------------------------------------------------------------------
     2. OPTIONAL SPATIAL WEB AUDIO MICRO-ACOUSTICS (Zero External Audio Files)
     ------------------------------------------------------------------------ */
  const sound = (() => {
    let enabled = false;
    let ctx = null;

    function ensureContext() {
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) ctx = new AudioCtx();
      }
      if (ctx && ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    function tone(freq, duration = 0.08, gainPeak = 0.028, type = "sine", glideTo = null) {
      if (!enabled) return;
      const ac = ensureContext();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (glideTo) {
        osc.frequency.exponentialRampToValueAtTime(glideTo, now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    return {
      toggle() {
        enabled = !enabled;
        if (enabled) {
          ensureContext();
          tone(392, 0.12, 0.024, "sine", 523.25);
        }
        return enabled;
      },
      focus() {
        tone(310, 0.065, 0.016, "triangle", 370);
      },
      hover() {
        tone(440, 0.045, 0.011, "sine");
      },
      submit() {
        tone(196, 0.24, 0.032, "sine", 293.66);
      },
      success() {
        tone(523.25, 0.24, 0.026, "sine");
        setTimeout(() => tone(659.25, 0.34, 0.024, "sine"), 110);
      },
      error() {
        tone(220, 0.18, 0.028, "triangle", 174.61);
      },
    };
  })();

  /* ------------------------------------------------------------------------
     3. FLUID STUDIO CURSOR + MAGNETIC BUTTON SPRING PHYSICS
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

    // Cursor states on interactive controls
    document.querySelectorAll("button, a").forEach((el) => {
      el.addEventListener("pointerenter", () => {
        document.body.classList.add("cursor-hover");
        sound.hover();
      });
      el.addEventListener("pointerleave", () => {
        document.body.classList.remove("cursor-hover");
      });
    });

    document.querySelectorAll("input").forEach((el) => {
      el.addEventListener("pointerenter", () => document.body.classList.add("cursor-input"));
      el.addEventListener("pointerleave", () => document.body.classList.remove("cursor-input"));
    });

    // Subtle magnetic pull on tagged elements
    document.querySelectorAll("[data-magnetic]").forEach((el) => {
      const strength = el.classList.contains("magnetic-btn") ? 0.14 : 0.22;
      el.addEventListener("pointermove", (e) => {
        if (el.disabled) return;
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
     4. MINIMAL TWO-FIELD PORTAL FORM CONTROLLER
     ------------------------------------------------------------------------ */
  function initFormController() {
    const form = document.getElementById("qecForm");
    const regInput = document.getElementById("regId");
    const pwInput = document.getElementById("password");
    const revealBtn = document.getElementById("revealBtn");
    const submitBtn = document.getElementById("submitBtn");
    const btnLabel = document.getElementById("btnLabel");
    const statusLine = document.getElementById("statusLine");
    const statusText = document.getElementById("statusText");
    const resetBtn = document.getElementById("resetBtn");
    const soundToggle = document.getElementById("soundToggle");
    const soundLabel = document.getElementById("soundLabel");

    let phaseTimer = null;

    function setStatus(state, message, allowReset = false) {
      statusLine.dataset.state = state;
      statusText.textContent = message;
      resetBtn.hidden = !allowReset;
    }

    function setBusy(busy) {
      regInput.disabled = busy;
      pwInput.disabled = busy;
      submitBtn.disabled = busy;
      submitBtn.classList.toggle("is-loading", busy);
      btnLabel.textContent = busy ? "Submitting…" : "Auto-Fill Forms";
      shaderState.targetEnergy = busy ? 1.0 : 0.0;
    }

    // Sound toggle
    soundToggle.addEventListener("click", () => {
      const isOn = sound.toggle();
      soundToggle.setAttribute("aria-pressed", String(isOn));
      soundLabel.textContent = isOn ? "SOUND ON" : "SOUND OFF";
    });

    // Focus energy & micro-sound
    [regInput, pwInput].forEach((input) => {
      input.addEventListener("focus", () => {
        shaderState.targetFocus = 1.0;
        sound.focus();
      });
      input.addEventListener("blur", () => {
        if (document.activeElement !== regInput && document.activeElement !== pwInput) {
          shaderState.targetFocus = 0.0;
        }
      });
    });

    // Password reveal
    revealBtn.addEventListener("click", () => {
      const show = pwInput.type === "password";
      pwInput.type = show ? "text" : "password";
      revealBtn.setAttribute("aria-pressed", String(show));
      revealBtn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      sound.focus();
    });

    // Reset feedback state
    resetBtn.addEventListener("click", () => {
      shaderState.targetTone = 0.0;
      setStatus("idle", "", false);
      regInput.value = "";
      pwInput.value = "";
      regInput.focus();
    });

    // Submit credentials to Netlify Serverless Function
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (submitBtn.disabled) return;

      const regId = regInput.value.trim();
      const password = pwInput.value;

      if (!regId || !password) {
        shaderState.targetTone = -0.7;
        sound.error();
        setStatus("error", !regId ? "Enter your AU Registration ID." : "Enter your portal password.");
        (!regId ? regInput : pwInput).focus();
        setTimeout(() => {
          if (statusLine.dataset.state === "error") shaderState.targetTone = 0.0;
        }, 2600);
        return;
      }

      shaderState.targetTone = 0.0;
      setBusy(true);
      sound.submit();

      const stages = [
        "Authenticating with portals.au.edu.pk…",
        "Filling Student Course & Teacher evaluations…",
        "Submitting Online Learning feedback…",
      ];
      let stageIdx = 0;
      setStatus("loading", stages[0]);

      clearInterval(phaseTimer);
      phaseTimer = setInterval(() => {
        stageIdx = Math.min(stageIdx + 1, stages.length - 1);
        setStatus("loading", stages[stageIdx]);
      }, 2400);

      try {
        const res = await fetch("/api/submit-qec", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ regId, password }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok || !data.ok) {
          throw new Error(data.error || `Portal returned status ${res.status}.`);
        }

        // Scrub password immediately after submission
        pwInput.value = "";
        shaderState.targetTone = 1.0;
        sound.success();

        const count = Number(data.totalEntries || 0);
        const secs = data.elapsedMs ? ` in ${(data.elapsedMs / 1000).toFixed(1)}s` : "";
        const msg =
          count > 0
            ? `Completed — ${count} ${count === 1 ? "evaluation" : "evaluations"} submitted${secs}.`
            : "Signed in — all QEC evaluations were already submitted.";
        setStatus("success", msg, true);
      } catch (err) {
        shaderState.targetTone = -1.0;
        sound.error();
        setStatus("error", err.message || "Unable to complete QEC submission.", true);
      } finally {
        clearInterval(phaseTimer);
        setBusy(false);
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initLivingMist();
    initCursorAndMagnetics();
    initFormController();
  });
})();
