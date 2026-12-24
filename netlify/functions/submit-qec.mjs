/**
 * Netlify Serverless Function — Air University QEC Auto-Filler
 * Zero-dependency pure-HTTP ASP.NET WebForms client (Node 18+ native fetch).
 * Credentials live strictly in memory for this single invocation and are never stored or logged.
 */

const PORTAL_BASE = "https://portals.au.edu.pk/qec/";
const LOGIN_URL = `${PORTAL_BASE}login.aspx`;

const PROFORMAS = [
  {
    id: "course",
    code: "P-1",
    title: "Student Course Evaluation",
    url: `${PORTAL_BASE}p1.aspx`,
    comments: ["Great course overall!"],
  },
  {
    id: "teacher",
    code: "P-10",
    title: "Teacher Evaluation",
    url: `${PORTAL_BASE}p10.aspx`,
    comments: ["Good.", "Excellent teaching!"],
  },
  {
    id: "online",
    code: "P-10A",
    title: "Online Learning Feedback",
    url: `${PORTAL_BASE}p10a_learning_online_form.aspx`,
    comments: ["Smooth online experience!"],
  },
];

const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

const MAX_ENTRIES_PER_FORM = 35;

/* ── HTML Entity & Lightweight Form Parser (Zero Dependencies) ──────────── */

function decodeEntities(str) {
  return String(str || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&");
}

function stripTags(html) {
  return decodeEntities(String(html || "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function parseAttributes(rawAttrs) {
  const attrs = Object.create(null);
  const re = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(rawAttrs)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? "";
    attrs[key] = decodeEntities(val);
    if (m[2] === undefined && m[3] === undefined && m[4] === undefined) {
      attrs[`__bool_${key}`] = true;
    }
  }
  return attrs;
}

function stripNonBmp(text) {
  return Array.from(String(text || ""))
    .filter((ch) => ch.codePointAt(0) <= 0xffff)
    .join("");
}

function parseFormDocument(html) {
  // Remove HTML comments before scanning tags
  const clean = String(html || "").replace(/<!--[\s\S]*?-->/g, "");

  const formMatch = clean.match(/<form\b([^>]*)>([\s\S]*?)<\/form>/i);
  const formAttrs = formMatch ? parseAttributes(formMatch[1]) : Object.create(null);
  const scope = formMatch ? formMatch[2] : clean;

  const inputs = [];
  const inputRe = /<input\b([^>]*?)\/?>/gi;
  let m;
  while ((m = inputRe.exec(scope)) !== null) {
    inputs.push(parseAttributes(m[1]));
  }

  const buttons = [];
  const btnRe = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi;
  while ((m = btnRe.exec(scope)) !== null) {
    const attrs = parseAttributes(m[1]);
    attrs._text = stripTags(m[2]);
    buttons.push(attrs);
  }

  const selects = [];
  const selRe = /<select\b([^>]*)>([\s\S]*?)<\/select>/gi;
  while ((m = selRe.exec(scope)) !== null) {
    const attrs = parseAttributes(m[1]);
    const options = [];
    const optRe = /<option\b([^>]*)>([\s\S]*?)<\/option>/gi;
    let om;
    while ((om = optRe.exec(m[2])) !== null) {
      const oAttrs = parseAttributes(om[1]);
      const text = stripTags(om[2]);
      const value = "value" in oAttrs ? oAttrs.value : text;
      options.push({
        value,
        text,
        selected: "selected" in oAttrs,
      });
    }
    selects.push({ attrs, options });
  }

  const textareas = [];
  const taRe = /<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi;
  while ((m = taRe.exec(scope)) !== null) {
    const attrs = parseAttributes(m[1]);
    textareas.push({ attrs, value: decodeEntities(m[2]) });
  }

  return {
    action: formAttrs.action || "",
    inputs,
    buttons,
    selects,
    textareas,
    cleanHtml: clean,
  };
}

function buildDefaultFields(doc) {
  const fields = new URLSearchParams();

  for (const inp of doc.inputs) {
    const name = inp.name;
    if (!name) continue;
    const type = (inp.type || "text").toLowerCase();
    if (type === "submit" || type === "button" || type === "image" || type === "reset") continue;
    if ((type === "checkbox" || type === "radio") && !("checked" in inp)) continue;
    fields.set(name, inp.value ?? "");
  }

  for (const sel of doc.selects) {
    const name = sel.attrs.name;
    if (!name || !sel.options.length) continue;
    const picked = sel.options.find((o) => o.selected) || sel.options[0];
    if (picked) fields.set(name, picked.value ?? "");
  }

  for (const ta of doc.textareas) {
    const name = ta.attrs.name;
    if (!name) continue;
    fields.set(name, ta.value ?? "");
  }

  return fields;
}

function findMatchingOptionValue(selectObj, target) {
  if (!selectObj) return target;
  const wanted = target.trim().toLowerCase();
  let partial = null;

  for (const opt of selectObj.options) {
    const val = (opt.value || "").trim();
    const txt = (opt.text || "").trim();
    if (val.toLowerCase() === wanted || txt.toLowerCase() === wanted) {
      return opt.value;
    }
    if (!partial && (txt.toLowerCase().includes(wanted) || val.toLowerCase().includes(wanted))) {
      partial = opt.value;
    }
  }
  return partial ?? target;
}

function extractInlineAlert(html) {
  const match = String(html || "").match(/alert\(\s*(['"`])([\s\S]*?)\1\s*\)/i);
  return match ? match[2].replace(/\\n/g, " ").trim() : "";
}

function detectLoginError(html) {
  const clean = String(html || "").replace(/<!--[\s\S]*?-->/g, "");
  const patterns = [
    /<[a-z0-9]+\b[^>]*\bid=["'](?:ctl00_ContentPlaceHolder2_lblError|lblError|[^"']*lblError[^"']*|[^"']*lblMsg[^"']*)["'][^>]*>([\s\S]*?)<\/[a-z0-9]+>/gi,
    /<[a-z0-9]+\b[^>]*\bclass=["'][^"']*(?:\berror\b|\balert-danger\b|\bvalidation-summary-errors\b)[^"']*["'][^>]*>([\s\S]*?)<\/[a-z0-9]+>/gi,
  ];

  for (const re of patterns) {
    let m;
    while ((m = re.exec(clean)) !== null) {
      const txt = stripTags(m[1]);
      if (txt) return txt;
    }
  }

  const alertMsg = extractInlineAlert(clean);
  if (alertMsg && /invalid|wrong|error|incorrect|failed|not found/i.test(alertMsg)) {
    return alertMsg;
  }
  return "";
}

function hasCaptchaChallenge(html) {
  return /<(?:input|img)\b[^>]*(?:id|name)=["'][^"']*captcha[^"']*["'][^>]*>/i.test(html);
}

/* ── Per-Request Cookie Jar & Redirect-Preserving Fetch ─────────────────── */

class CookieJar {
  constructor() {
    this.map = new Map();
  }

  capture(response) {
    let setCookies = [];
    if (typeof response.headers.getSetCookie === "function") {
      setCookies = response.headers.getSetCookie();
    } else {
      const raw = response.headers.get("set-cookie");
      if (raw) setCookies = raw.split(/,(?=\s*[^;=,\s]+=[^;]+)/);
    }

    for (const entry of setCookies) {
      const pair = entry.split(";")[0]?.trim();
      if (!pair) continue;
      const eq = pair.indexOf("=");
      if (eq <= 0) continue;
      this.map.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  }

  header() {
    return Array.from(this.map.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
}

async function portalFetch(jar, url, options = {}, maxRedirects = 6) {
  let currentUrl = url;
  let method = options.method || "GET";
  let body = options.body;
  let contentType = options.contentType;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const headers = {
      "User-Agent": USER_AGENT,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    };
    const cookieHeader = jar.header();
    if (cookieHeader) headers.Cookie = cookieHeader;
    if (contentType && method === "POST") headers["Content-Type"] = contentType;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);

    let res;
    try {
      res = await fetch(currentUrl, {
        method,
        headers,
        body: method === "POST" ? body : undefined,
        redirect: "manual",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    jar.capture(res);

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) break;
      currentUrl = new URL(loc, currentUrl).toString();
      if (res.status === 301 || res.status === 302 || res.status === 303) {
        method = "GET";
        body = undefined;
        contentType = undefined;
      }
      continue;
    }

    const html = await res.text();
    return { status: res.status, url: currentUrl, html };
  }

  throw new Error("Too many redirects from Air University QEC portal.");
}

/* ── Portal Workflow: Login + P-1 / P-10 / P-10A Proformas ──────────────── */

async function loginToPortal(jar, regId, password) {
  const initial = await portalFetch(jar, LOGIN_URL);

  if (hasCaptchaChallenge(initial.html)) {
    return {
      ok: false,
      error: "The QEC portal requested a CAPTCHA verification. Please complete it directly on portals.au.edu.pk/qec.",
    };
  }

  const doc = parseFormDocument(initial.html);
  const byId = (id) => (el) => (el.id || "").toLowerCase() === id.toLowerCase();

  const campusSel = doc.selects.find((s) => byId("ctl00_ContentPlaceHolder2_ddlcampus")(s.attrs));
  const userTypeSel = doc.selects.find((s) => byId("ctl00_ContentPlaceHolder2_ddlUserType")(s.attrs));
  const regInp = doc.inputs.find(byId("ctl00_ContentPlaceHolder2_txt_regid"));
  const pwInp = doc.inputs.find(byId("ctl00_ContentPlaceHolder2_txt_password"));
  const submitInp = doc.inputs.find(byId("ctl00_ContentPlaceHolder2_btnAccountlogin"));

  if (!regInp || !pwInp) {
    return {
      ok: false,
      error: "Could not locate login fields on portals.au.edu.pk/qec (portal layout may have changed).",
    };
  }

  const fields = buildDefaultFields(doc);
  const postUrl = doc.action ? new URL(doc.action, initial.url).toString() : LOGIN_URL;

  const campusName = campusSel?.attrs.name || "ctl00$ContentPlaceHolder2$ddlcampus";
  const userTypeName = userTypeSel?.attrs.name || "ctl00$ContentPlaceHolder2$ddlUserType";
  const regName = regInp.name || "ctl00$ContentPlaceHolder2$txt_regid";
  const pwName = pwInp.name || "ctl00$ContentPlaceHolder2$txt_password";
  const submitName = submitInp?.name || "ctl00$ContentPlaceHolder2$btnAccountlogin";
  const submitVal = submitInp?.value || "Login";

  fields.set(campusName, findMatchingOptionValue(campusSel, "Islamabad"));
  fields.set(userTypeName, findMatchingOptionValue(userTypeSel, "Student/Alumni"));
  fields.set(regName, regId);
  fields.set(pwName, password);
  fields.set(submitName, submitVal);

  const loginRes = await portalFetch(jar, postUrl, {
    method: "POST",
    contentType: "application/x-www-form-urlencoded",
    body: fields.toString(),
  });

  const errorMsg = detectLoginError(loginRes.html);
  if (errorMsg) {
    return { ok: false, error: errorMsg };
  }

  if (loginRes.url.toLowerCase().includes("login.aspx")) {
    return {
      ok: false,
      error: "Invalid Registration ID or Password. Please double-check your AU QEC credentials.",
    };
  }

  return { ok: true };
}

async function processProforma(jar, proforma) {
  let page = await portalFetch(jar, proforma.url);
  let count = 0;
  const entries = [];
  const attempts = new Map();

  while (count < MAX_ENTRIES_PER_FORM) {
    const doc = parseFormDocument(page.html);
    let targetSelect = null;
    let chosenValue = "";
    let chosenLabel = "";

    for (const sel of doc.selects) {
      if (!sel.attrs.name || sel.options.length <= 1) continue;
      for (let i = 1; i < sel.options.length; i++) {
        const val = (sel.options[i].value || "").trim();
        const lbl = (sel.options[i].text || "").trim();
        if (!val) continue;
        if ((attempts.get(val) || 0) >= 2) continue;
        targetSelect = sel;
        chosenValue = val;
        chosenLabel = lbl || `Entry #${count + 1}`;
        break;
      }
      if (targetSelect) break;
    }

    if (!targetSelect) break;

    attempts.set(chosenValue, (attempts.get(chosenValue) || 0) + 1);
    const selectName = targetSelect.attrs.name;

    // Step 1: ASP.NET AutoPostBack for the selected dropdown entry
    const selectFields = buildDefaultFields(doc);
    selectFields.set("__EVENTTARGET", selectName);
    selectFields.set("__EVENTARGUMENT", "");
    selectFields.set(selectName, chosenValue);

    const postBackUrl = doc.action ? new URL(doc.action, page.url).toString() : proforma.url;
    const formPage = await portalFetch(jar, postBackUrl, {
      method: "POST",
      contentType: "application/x-www-form-urlencoded",
      body: selectFields.toString(),
    });

    const formDoc = parseFormDocument(formPage.html);
    const radios = formDoc.inputs.filter((inp) => (inp.type || "").toLowerCase() === "radio" && inp.name);
    if (!radios.length) {
      page = formPage;
      continue;
    }

    // Step 2: Mark all radio groups 'A' (Strongly Agree) and fill textareas
    const submitFields = buildDefaultFields(formDoc);
    const radioGroups = new Map();
    for (const r of radios) {
      if (!radioGroups.has(r.name)) radioGroups.set(r.name, []);
      radioGroups.get(r.name).push((r.value || "").trim());
    }

    for (const [groupName, vals] of radioGroups.entries()) {
      const pickA = vals.find((v) => v.toUpperCase() === "A");
      submitFields.set(groupName, pickA ?? vals[0] ?? "A");
    }

    formDoc.textareas.forEach((ta, idx) => {
      if (!ta.attrs.name) return;
      const comment = proforma.comments[idx] ?? proforma.comments[proforma.comments.length - 1] ?? "No comments.";
      submitFields.set(ta.attrs.name, stripNonBmp(comment));
    });

    const submitInput = formDoc.inputs.find((inp) => (inp.type || "").toLowerCase() === "submit");
    const submitButton = formDoc.buttons.find((btn) => (btn.type || "submit").toLowerCase() === "submit");
    const submitControl = submitInput || submitButton;
    if (!submitControl) break;

    if (submitControl.name) {
      submitFields.set(submitControl.name, submitControl.value || submitControl._text || "Submit");
    }

    const submitUrl = formDoc.action ? new URL(formDoc.action, formPage.url).toString() : proforma.url;
    const afterSubmit = await portalFetch(jar, submitUrl, {
      method: "POST",
      contentType: "application/x-www-form-urlencoded",
      body: submitFields.toString(),
    });

    count += 1;
    entries.push(chosenLabel);
    page = afterSubmit;
  }

  return {
    id: proforma.id,
    code: proforma.code,
    title: proforma.title,
    count,
    entries,
  };
}

function jsonResponse(statusCode, payload) {
  return new Response(JSON.stringify(payload), {
    status: statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export default async function handler(request) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  if (request.method !== "POST") {
    return jsonResponse(405, { ok: false, error: "Method not allowed." });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { ok: false, error: "Invalid request payload." });
  }

  const regId = String(body?.regId || "").trim();
  const password = String(body?.password || "");

  if (!regId || !password) {
    return jsonResponse(400, {
      ok: false,
      error: "Enter both your AU Registration ID and password.",
    });
  }

  const startedAt = Date.now();
  const jar = new CookieJar();

  try {
    const auth = await loginToPortal(jar, regId, password);
    if (!auth.ok) {
      return jsonResponse(401, { ok: false, error: auth.error });
    }

    const results = [];
    let totalEntries = 0;

    for (const proforma of PROFORMAS) {
      const summary = await processProforma(jar, proforma);
      results.push(summary);
      totalEntries += summary.count;
    }

    return jsonResponse(200, {
      ok: true,
      totalEntries,
      proformas: results,
      elapsedMs: Date.now() - startedAt,
    });
  } catch (err) {
    const isTimeout = err?.name === "AbortError";
    return jsonResponse(502, {
      ok: false,
      error: isTimeout
        ? "Air University QEC portal timed out. Please try again in a moment."
        : "Could not reach portals.au.edu.pk/qec right now. Verify the portal is online.",
    });
  }
}
