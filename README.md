# AU QEC Auto-Filler

Minimalist **Netlify-hosted** Air University QEC auto-fill tool with full CAPTCHA compatibility — you log in and solve the CAPTCHA directly on `portals.au.edu.pk/qec/login.aspx`, then trigger the bookmark once to complete all pending evaluation forms (`P-1`, `P-10`, `P-10A`) inside your authenticated browser tab.

## How It Works

1. Open the hosted site and drag **AU QEC Auto-Fill** to your browser's bookmarks bar (or click **Copy Script** and save it as a bookmark URL).
2. Sign in and complete the CAPTCHA directly on [portals.au.edu.pk/qec/login.aspx](https://portals.au.edu.pk/qec/login.aspx).
3. Click the **AU QEC Auto-Fill** bookmark once signed in — a compact status HUD completes all pending Course, Teacher, and Online Learning evaluations using your active session.

- **Zero backend / zero password collection:** Your credentials never leave `portals.au.edu.pk`.
- **Zero npm dependencies:** Pure static HTML/CSS/JS + WebGL GLSL living-mist shader.

## Run Locally

```bash
npm run dev
```

Open `http://localhost:8888`.

## Deploy to Netlify

1. Push to GitHub (`MAbdullahGp/au-qec-autofiller`).
2. In Netlify, choose **Add new site → Import an existing project** and connect the repository.
3. Netlify reads `netlify.toml` and publishes directly from `.`.

## Disclaimer & License

Independent open-source student utility by [MAbdullahGp](https://github.com/MAbdullahGp). Not affiliated with or endorsed by Air University or its Quality Enhancement Cell. Licensed under the [MIT License](LICENSE).
