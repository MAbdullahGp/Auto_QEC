/**
 * Air University QEC In-Tab Auto-Filler (runs inside portals.au.edu.pk/qec after manual login + CAPTCHA).
 * Uses same-origin browser fetch() + native DOMParser so execution survives ASP.NET postbacks
 * across P-1 (Course), P-10 (Teacher), and P-10A (Online Learning) in a single click.
 */
(async () => {
  if (window.__auQecRunning) return;

  if (!/portals\.au\.edu\.pk$/i.test(location.hostname)) {
    alert("Open https://portals.au.edu.pk/qec/login.aspx, sign in & complete the CAPTCHA first, then click this bookmark.");
    return;
  }

  if (/login\.aspx/i.test(location.pathname)) {
    alert("Complete your login and CAPTCHA on this page first, then click the AU QEC Auto-Fill bookmark once signed in.");
    return;
  }

  window.__auQecRunning = true;
  let cancelled = false;

  const BASE = location.origin + "/qec/";
  const FORMS = [
    { code: "P-1", title: "Course Evaluation", url: BASE + "p1.aspx", comments: ["Great course overall!"] },
    { code: "P-10", title: "Teacher Evaluation", url: BASE + "p10.aspx", comments: ["Good.", "Excellent teaching!"] },
    { code: "P-10A", title: "Online Learning", url: BASE + "p10a_learning_online_form.aspx", comments: ["Smooth online experience!"] },
  ];

  // Inject minimalist obsidian HUD into the active AU QEC tab
  const oldHud = document.getElementById("__au_qec_hud");
  if (oldHud) oldHud.remove();

  const hud = document.createElement("div");
  hud.id = "__au_qec_hud";
  Object.assign(hud.style, {
    position: "fixed",
    right: "20px",
    bottom: "20px",
    zIndex: "2147483647",
    width: "320px",
    padding: "16px 18px",
    borderRadius: "14px",
    background: "rgba(6, 8, 12, 0.94)",
    color: "#f5f4ee",
    border: "1px solid rgba(245, 244, 238, 0.22)",
    boxShadow: "0 20px 50px rgba(0, 0, 0, 0.55)",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    fontSize: "12px",
    lineHeight: "1.5",
    backdropFilter: "blur(12px)",
  });
  hud.innerHTML =
    '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">' +
    '<span style="letter-spacing:0.12em;font-size:11px;color:#dfc278;">AU QEC AUTO-FILL</span>' +
    '<button id="__au_qec_stop" style="border:1px solid rgba(245,244,238,0.28);background:transparent;color:#f5f4ee;border-radius:999px;padding:2px 10px;font:inherit;font-size:10px;cursor:pointer;">STOP</button>' +
    '</div>' +
    '<div id="__au_qec_msg" style="color:rgba(245,244,238,0.88);">Preparing evaluation forms…</div>' +
    '<div id="__au_qec_sub" style="margin-top:4px;font-size:11px;color:rgba(245,244,238,0.52);">0 entries submitted</div>';
  document.body.appendChild(hud);

  const msgEl = hud.querySelector("#__au_qec_msg");
  const subEl = hud.querySelector("#__au_qec_sub");
  const stopBtn = hud.querySelector("#__au_qec_stop");
  stopBtn.onclick = () => {
    cancelled = true;
    stopBtn.textContent = "STOPPING";
    stopBtn.disabled = true;
  };

  const parser = new DOMParser();
  const stripNonBmp = (s) => Array.from(String(s || "")).filter((c) => c.codePointAt(0) <= 0xffff).join("");

  function extractFields(doc) {
    const params = new URLSearchParams();
    const form = doc.querySelector("form") || doc;
    form.querySelectorAll("input").forEach((el) => {
      const name = el.getAttribute("name");
      if (!name) return;
      const t = (el.getAttribute("type") || "text").toLowerCase();
      if (["submit", "button", "image", "reset"].includes(t)) return;
      if ((t === "checkbox" || t === "radio") && !el.hasAttribute("checked")) return;
      params.set(name, el.getAttribute("value") || "");
    });
    form.querySelectorAll("select").forEach((sel) => {
      const name = sel.getAttribute("name");
      if (!name) return;
      const opt = sel.querySelector("option[selected]") || sel.options[0];
      if (opt) params.set(name, opt.getAttribute("value") ?? opt.textContent.trim());
    });
    form.querySelectorAll("textarea").forEach((ta) => {
      const name = ta.getAttribute("name");
      if (name) params.set(name, ta.textContent || "");
    });
    const action = form.getAttribute ? form.getAttribute("action") || "" : "";
    return { params, action };
  }

  async function req(url, body) {
    const res = await fetch(url, {
      method: body ? "POST" : "GET",
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/x-www-form-urlencoded" } : undefined,
      body: body ? body.toString() : undefined,
    });
    const html = await res.text();
    if (/login\.aspx/i.test(res.url)) {
      throw new Error("Session expired — please sign in on portals.au.edu.pk/qec and retry.");
    }
    return { url: res.url, html };
  }

  let total = 0;

  try {
    for (const formMeta of FORMS) {
      if (cancelled) break;
      msgEl.textContent = `[${formMeta.code}] Checking ${formMeta.title}…`;
      let page = await req(formMeta.url);
      const attempts = new Map();
      let formCount = 0;

      while (!cancelled && formCount < 35) {
        const doc = parser.parseFromString(page.html, "text/html");
        let targetSel = null;
        let chosenVal = "";
        let chosenLbl = "";

        for (const sel of doc.querySelectorAll("select")) {
          const name = sel.getAttribute("name");
          if (!name || sel.options.length <= 1) continue;
          for (let i = 1; i < sel.options.length; i++) {
            const val = (sel.options[i].getAttribute("value") || "").trim();
            const lbl = (sel.options[i].textContent || "").trim();
            if (!val || (attempts.get(val) || 0) >= 2) continue;
            targetSel = sel;
            chosenVal = val;
            chosenLbl = lbl || `Entry #${formCount + 1}`;
            break;
          }
          if (targetSel) break;
        }

        if (!targetSel) break;

        attempts.set(chosenVal, (attempts.get(chosenVal) || 0) + 1);
        const selName = targetSel.getAttribute("name");
        msgEl.textContent = `[${formMeta.code}] Filling: ${chosenLbl}`;

        // 1. Trigger ASP.NET dropdown AutoPostBack
        const { params: selParams, action: selAction } = extractFields(doc);
        selParams.set("__EVENTTARGET", selName);
        selParams.set("__EVENTARGUMENT", "");
        selParams.set(selName, chosenVal);

        const postBackUrl = selAction ? new URL(selAction, page.url).toString() : formMeta.url;
        const formPage = await req(postBackUrl, selParams);
        const formDoc = parser.parseFromString(formPage.html, "text/html");
        const radios = Array.from(formDoc.querySelectorAll("input[type='radio']"));
        if (!radios.length) {
          page = formPage;
          continue;
        }

        // 2. Select 'A' for every radio group + fill textareas + submit
        const { params: subParams, action: subAction } = extractFields(formDoc);
        const groups = new Map();
        for (const r of radios) {
          const name = r.getAttribute("name");
          const val = (r.getAttribute("value") || "").trim();
          if (!name) continue;
          if (!groups.has(name)) groups.set(name, []);
          groups.get(name).push(val);
        }
        for (const [gName, vals] of groups.entries()) {
          const pickA = vals.find((v) => v.toUpperCase() === "A");
          subParams.set(gName, pickA ?? vals[0] ?? "A");
        }

        formDoc.querySelectorAll("textarea").forEach((ta, idx) => {
          const name = ta.getAttribute("name");
          if (!name) return;
          const txt = formMeta.comments[idx] ?? formMeta.comments[formMeta.comments.length - 1] ?? "No comments.";
          subParams.set(name, stripNonBmp(txt));
        });

        const submitBtn = formDoc.querySelector("input[type='submit'], button[type='submit']");
        if (!submitBtn) break;
        const btnName = submitBtn.getAttribute("name");
        const btnVal = submitBtn.getAttribute("value") || submitBtn.textContent.trim() || "Submit";
        if (btnName) subParams.set(btnName, btnVal);

        const submitUrl = subAction ? new URL(subAction, formPage.url).toString() : formMeta.url;
        page = await req(submitUrl, subParams);
        formCount += 1;
        total += 1;
        subEl.textContent = `${total} ${total === 1 ? "entry" : "entries"} submitted`;
      }
    }

    stopBtn.textContent = "CLOSE";
    stopBtn.disabled = false;
    stopBtn.onclick = () => hud.remove();
    if (cancelled) {
      msgEl.style.color = "#dfc278";
      msgEl.textContent = `Stopped — ${total} ${total === 1 ? "entry" : "entries"} submitted.`;
    } else {
      msgEl.style.color = "#7fd4a8";
      msgEl.textContent = total > 0 ? `Done — all ${total} QEC forms submitted.` : "All QEC forms were already completed.";
    }
  } catch (err) {
    stopBtn.textContent = "CLOSE";
    stopBtn.disabled = false;
    stopBtn.onclick = () => hud.remove();
    msgEl.style.color = "#e87a7a";
    msgEl.textContent = err?.message || "Could not submit forms.";
  } finally {
    window.__auQecRunning = false;
  }
})();
