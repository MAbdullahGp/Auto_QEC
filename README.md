# AU QEC Auto-Filler

A fast, minimalist browser tool for Air University students to complete pending QEC evaluation surveys (`P-1` Course Evaluation, `P-10` Teacher Evaluation, `P-10A` Online Learning Feedback) in one click after signing in.

## How to Use

1. Open the website and drag the **AU QEC Auto-Fill** button onto your browser's bookmarks bar (or click **Copy Script** and save it as a bookmark URL).
2. Sign in and complete the CAPTCHA directly on [portals.au.edu.pk/qec/login.aspx](https://portals.au.edu.pk/qec/login.aspx).
3. Once logged in, click your **AU QEC Auto-Fill** bookmark — a compact status HUD completes all pending evaluations right inside your tab.

## Highlights

- **100% Client-Side & Private** — runs entirely inside your authenticated browser tab; your Registration ID and password never leave `portals.au.edu.pk`.
- **CAPTCHA Friendly** — you log in normally on Air University's portal, then trigger auto-fill once signed in.
- **Zero Dependencies** — lightweight vanilla HTML, CSS, and JavaScript with a real-time WebGL atmospheric shader.
- **Safe Controls** — built-in **STOP** button and duplicate-entry loop protection.

## Run Locally

```bash
git clone https://github.com/MAbdullahGp/au-qec-autofiller.git
cd au-qec-autofiller
npm run dev
```

Open `http://localhost:8888`.

## Disclaimer & License

Independent open-source student project by [MAbdullahGp](https://github.com/MAbdullahGp). Not affiliated with or endorsed by Air University or its Quality Enhancement Cell. Released under the [MIT License](LICENSE).
