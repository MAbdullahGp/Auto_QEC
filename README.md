# Air University QEC Auto-Filler (AU QEC Auto-Fill)

**Live Website:** [https://au-qec-autofiller.netlify.app/](https://au-qec-autofiller.netlify.app/)

A fast, free, open-source browser bookmarklet for **Air University (AU)** students to complete pending HEC Quality Enhancement Cell (**QEC**) evaluation surveys (`P-1` Course Evaluation, `P-10` Teacher Evaluation, and `P-10A` Online Learning Feedback) on `portals.au.edu.pk/qec` in one click after manual CAPTCHA login.

## How to Use

1. Open [Air University QEC Auto-Filler](https://au-qec-autofiller.netlify.app/) and drag the **AU QEC Auto-Fill** button onto your browser's bookmarks bar (press `Ctrl+Shift+B` / `Cmd+Shift+B` if hidden — or click **Copy Script** and save it as a bookmark URL).
2. Sign in and solve the CAPTCHA directly on [portals.au.edu.pk/qec/login.aspx](https://portals.au.edu.pk/qec/login.aspx).
3. Once logged in, click your **AU QEC Auto-Fill** bookmark — a compact in-tab status HUD completes all pending `P-1`, `P-10`, and `P-10A` evaluations automatically.

## Highlights

- **100% Client-Side & Private** — runs strictly inside your authenticated browser tab; your Air University Registration ID and password never leave `portals.au.edu.pk`.
- **Full CAPTCHA Compatibility** — sign in normally on Air University's portal, then trigger auto-fill once authenticated.
- **No Chrome Extension Required** — works natively across Chrome, Edge, Brave, Firefox, Opera, and Safari without requesting all-site extension permissions.
- **Zero Dependencies** — lightweight vanilla HTML, CSS, and JavaScript with a real-time WebGL atmospheric shader.
- **Safe Controls** — live floating HUD with a one-click **STOP** button and duplicate-entry loop protection.

## Run Locally

```bash
git clone https://github.com/MAbdullahGp/au-qec-autofiller.git
cd au-qec-autofiller
npm run dev
```

Open `http://localhost:8888`.

## Disclaimer & License

Independent open-source student project by [MAbdullahGp](https://github.com/MAbdullahGp). Not affiliated with or endorsed by Air University or its Quality Enhancement Cell. Released under the [MIT License](LICENSE).
