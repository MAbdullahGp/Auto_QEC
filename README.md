# AU QEC Auto-Filler

Minimalist web experience for automatically completing Air University QEC evaluation surveys (`P-1`, `P-10`, `P-10A`), built with **zero external npm dependencies** and ready to deploy straight to **Netlify**.

## Features

- **Living Mist WebGL Shader** — real-time domain-warped GLSL volumetric mist that reacts organically to pointer movement and form state.
- **Minimal Two-Field Interface** — enter your AU Registration ID and password, click submit, done.
- **Spatial Micro-Sound** — optional synthesized Web Audio tactile cues (`SOUND ON / OFF`).
- **Zero-Dependency Netlify Function** — pure-HTTP ASP.NET WebForms automation in `netlify/functions/submit-qec.mjs` with zero packages and zero vulnerabilities. Credentials exist strictly in memory during the request and are never stored.

## Run Locally

No `npm install` required (Node.js 18+):

```bash
npm run dev
```

Open `http://localhost:8888`.

## Deploy to Netlify

1. Push this repository to GitHub (`MAbdullahGp/au-qec-autofiller`).
2. In Netlify, choose **Add new site → Import an existing project** and connect this repository.
3. Netlify reads `netlify.toml` automatically (publish directory `.`, functions directory `netlify/functions`) and deploys both the site and `/api/submit-qec`.

## Disclaimer & License

Independent open-source student project by [MAbdullahGp](https://github.com/MAbdullahGp). Not affiliated with or endorsed by Air University or its Quality Enhancement Cell. Licensed under the [MIT License](LICENSE).
