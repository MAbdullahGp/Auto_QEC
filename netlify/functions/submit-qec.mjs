/**
 * Netlify Serverless Function — Air University QEC Auto-Filler
 * Pure HTTP ASP.NET WebForms client (cookie jar + __VIEWSTATE postbacks).
 * Credentials are used strictly in memory for this single invocation and never stored or logged.
 */

import * as cheerio from "cheerio";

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

/** Minimal per-request cookie jar preserving cookies across 302 redirects. */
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
      const key = pair.slice(0, eq).trim();
      const val = pair.slice(eq + 1).trim();
      this.map.set(key, val);
    }
  }

  header() {
    return Array.from(this.map.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
}

/** Fetch helper following HTTP 30x redirects manually so ASP.NET session cookies never drop. */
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

function stripNonBmp(text) {
  return Array.from(String(text || ""))
    .filter((ch) => ch.codePointAt(0) <= 0xffff)
    .join("");
}

/** Extract all hidden and current default values from the primary ASP.NET <form>. */
function extractFormFields($) {
  const fields = new URLSearchParams();
  const form = $("form").first();
  const action = form.attr("action") || "";

  form.find("input").each((_, el) => {
    const $el = $(el);
    const name = $el.attr("name");
    if (!name) return;
    const type = ($el.attr("type") || "text").toLowerCase();
    if (type === "submit" || type === "button" || type === "image" || type === "reset") return;
    if ((type === "checkbox" || type === "radio") && !$el.is(":checked")) return;
    fields.set(name, $el.attr("value") ?? "");
  });

  form.find("select").each((_, el) => {
    const $el = $(el);
    const name = $el.attr("name");
    if (!name) return;
    const selected = $el.find("option:selected").first();
    const first = $el.find("option").first();
    const val = selected.length ? selected.attr("value") : first.attr("value");
    if (val !== undefined) fields.set(name, val);
  });

  form.find("textarea").each((_, el) => {
    const $el = $(el);
    const name = $el.attr("name");
    if (!name) return;
    fields.set(name, $el.text() || "");
  });

  return { fields, action };
}

function findMatchingOptionValue($, selectEl, target) {
  const wanted = target.trim().toLowerCase();
  let partial = null;
  let exact = null;

  $(selectEl)
    .find("option")
    .each((_, opt) => {
      const val = ($(opt).attr("value") || "").trim();
      const txt = ($(opt).text() || "").trim();
      if (val.toLowerCase() === wanted || txt.toLowerCase() === wanted) {
        exact = val;
      } else if (!partial && (txt.toLowerCase().includes(wanted) || val.toLowerCase().includes(wanted))) {
        partial = val;
      }
    });

  return exact ?? partial ?? target;
}

function extractInlineAlert(html) {
  const match = html.match(/alert\(\s*(['"`])([\s\S]*?)\1\s*\)/i);
  return match ? match[2].replace(/\\n/g, " ").trim() : "";
}

function detectLoginError($, html) {
  const selectors = [
    ".error",
    ".alert-danger",
    "#lblError",
    "#ctl00_ContentPlaceHolder2_lblError",
    "[id*='lblError' i]",
    "[id*='lblMsg' i]",
    ".validation-summary-errors",
  ];

  for (const sel of selectors) {
    const text = $(sel).first().text().trim();
    if (text) return text;
  }

  const alertMsg = extractInlineAlert(html);
  if (alertMsg && /invalid|wrong|error|incorrect|failed|not found/i.test(alertMsg)) {
    return alertMsg;
  }
  return "";
}

async function loginToPortal(jar, regId, password) {
  const initial = await portalFetch(jar, LOGIN_URL);
  const $ = cheerio.load(initial.html);

  const hasCaptcha = $("input[id*='captcha' i], input[name*='captcha' i], img[id*='captcha' i]").length > 0;
  if (hasCaptcha) {
    return {
      ok: false,
      error: "The QEC portal requested a CAPTCHA verification. Please complete it directly on portals.au.edu.pk/qec.",
    };
  }

  const campusEl = $("#ctl00_ContentPlaceHolder2_ddlcampus");
  const userTypeEl = $("#ctl00_ContentPlaceHolder2_ddlUserType");
  const regEl = $("#ctl00_ContentPlaceHolder2_txt_regid");
  const pwEl = $("#ctl00_ContentPlaceHolder2_txt_password");
  const submitEl = $("#ctl00_ContentPlaceHolder2_btnAccountlogin");

  if (!regEl.length || !pwEl.length) {
    return {
      ok: false,
      error: "Could not locate login fields on portals.au.edu.pk/qec (portal layout may have changed).",
    };
  }

  const { fields, action } = extractFormFields($);
  const postUrl = action ? new URL(action, initial.url).toString() : LOGIN_URL;

  const campusName = campusEl.attr("name") || "ctl00$ContentPlaceHolder2$ddlcampus";
  const userTypeName = userTypeEl.attr("name") || "ctl00$ContentPlaceHolder2$ddlUserType";
  const regName = regEl.attr("name") || "ctl00$ContentPlaceHolder2$txt_regid";
  const pwName = pwEl.attr("name") || "ctl00$ContentPlaceHolder2$txt_password";
  const submitName = submitEl.attr("name") || "ctl00$ContentPlaceHolder2$btnAccountlogin";
  const submitVal = submitEl.attr("value") || "Login";

  fields.set(campusName, findMatchingOptionValue($, campusEl, "Islamabad"));
  fields.set(userTypeName, findMatchingOptionValue($, userTypeEl, "Student/Alumni"));
  fields.set(regName, regId);
  fields.set(pwName, password);
  fields.set(submitName, submitVal);

  const loginRes = await portalFetch(jar, postUrl, {
    method: "POST",
    contentType: "application/x-www-form-urlencoded",
    body: fields.toString(),
  });

  const $after = cheerio.load(loginRes.html);
  const errorMsg = detectLoginError($after, loginRes.html);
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
    const $ = cheerio.load(page.html);
    let targetSelect = null;
    let chosenValue = "";
    let chosenLabel = "";

    $("select").each((_, sel) => {
      if (targetSelect) return;
      const $sel = $(sel);
      const name = $sel.attr("name");
      if (!name) return;
      const options = $sel.find("option").toArray();
      if (options.length <= 1) return;

      for (let i = 1; i < options.length; i++) {
        const val = ($(options[i]).attr("value") || "").trim();
        const lbl = ($(options[i]).text() || "").trim();
        if (!val) continue;
        if ((attempts.get(val) || 0) >= 2) continue;
        targetSelect = $sel;
        chosenValue = val;
        chosenLabel = lbl || `Entry #${count + 1}`;
        break;
      }
    });

    if (!targetSelect) break;

    attempts.set(chosenValue, (attempts.get(chosenValue) || 0) + 1);
    const selectName = targetSelect.attr("name");

    // Step 1: Trigger ASP.NET AutoPostBack for the selected dropdown option
    const { fields: selectFields, action: selectAction } = extractFormFields($);
    selectFields.set("__EVENTTARGET", selectName);
    selectFields.set("__EVENTARGUMENT", "");
    selectFields.set(selectName, chosenValue);

    const postBackUrl = selectAction ? new URL(selectAction, page.url).toString() : proforma.url;
    const formPage = await portalFetch(jar, postBackUrl, {
      method: "POST",
      contentType: "application/x-www-form-urlencoded",
      body: selectFields.toString(),
    });

    const $form = cheerio.load(formPage.html);
    const radios = $form("input[type='radio']");
    if (!radios.length) {
      page = formPage;
      continue;
    }

    // Step 2: Select 'A' (Strongly Agree) for every radio group + populate textareas
    const { fields: submitFields, action: submitAction } = extractFormFields($form);
    const radioGroups = new Map();

    radios.each((_, r) => {
      const name = $form(r).attr("name");
      const val = ($form(r).attr("value") || "").trim();
      if (!name) return;
      if (!radioGroups.has(name)) radioGroups.set(name, []);
      radioGroups.get(name).push(val);
    });

    for (const [groupName, vals] of radioGroups.entries()) {
      const pickA = vals.find((v) => v.toUpperCase() === "A");
      submitFields.set(groupName, pickA ?? vals[0] ?? "A");
    }

    $form("textarea").each((idx, ta) => {
      const name = $form(ta).attr("name");
      if (!name) return;
      const comment = proforma.comments[idx] ?? proforma.comments[proforma.comments.length - 1] ?? "No comments.";
      submitFields.set(name, stripNonBmp(comment));
    });

    const submitBtn = $form("input[type='submit'], button[type='submit']").first();
    if (!submitBtn.length) break;

    const btnName = submitBtn.attr("name");
    const btnVal = submitBtn.attr("value") || "Submit";
    if (btnName) submitFields.set(btnName, btnVal);

    const submitUrl = submitAction ? new URL(submitAction, formPage.url).toString() : proforma.url;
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
