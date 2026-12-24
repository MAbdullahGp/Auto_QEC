# AU QEC Auto-Filler

Minimalist web experience for automatically completing Air University QEC evaluation surveys (`P-1`, `P-10`, `P-10A`), built to deploy straight to **Netlify** with zero backend server setup.

## Features

- **Living Mist WebGL Shader** — real-time domain-warped GLSL volumetric mist that reacts organically to pointer movement and form state.
- **Minimal Two-Field Interface** — enter your AU Registration ID and password, click submit, done.
- **Spatial Micro-Sound** — optional synthesized Web Audio tactile cues (`SOUND ON / OFF`).
- **Netlify Serverless Function** — pure-HTTP ASP.NET WebForms automation in `netlify/functions/submit-qec.mjs` with zero browser binary dependencies. Credentials exist strictly in memory during the request and are never stored.

## Deploy to Netlify

1. Push this repository to GitHub (`MAbdullahGp/au-qec-autofiller`).
2. In Netlify, choose **Add new site → Import an existing project** and connect this repository.
3. Netlify reads `netlify.toml` automatically (publish directory `.`, functions directory `netlify/functions`) and deploys the site and `/api/submit-qec` endpoint together.

## Local Development

```bash
npm install
npx netlify dev
```

## Disclaimer & License

Independent open-source student project by [MAbdullahGp](https://github.com/MAbdullahGp). Not affiliated with Air University or its Quality Enhancement Cell. Licensed under the [MIT License](LICENSE).
