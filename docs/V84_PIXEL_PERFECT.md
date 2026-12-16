# Pixel Perfect — local Claude gate
Playwright is open source and installed separately from target repos. In PowerShell:
```powershell
$visual = "$env:USERPROFILE\.agent-trigger-lab\visual-tools"
New-Item -ItemType Directory -Force $visual | Out-Null
npm install --prefix $visual --no-save --package-lock=false playwright@1.56.1
$env:PLAYWRIGHT_BROWSERS_PATH = "$visual\browsers"
node "$visual\node_modules\playwright\cli.js" install chromium
```
When the authorized target has prototipo/design/maqueta.html, the last agent activity must pass strict comparison before commit (bounded repair loop) and again on the exact committed SHA before push. Backend independently requires the visual proof before marking that activity complete. The target uses existing dev:api and dev:web scripts, loopback ports 3001 and 5174 and /api/health. Free these ports before Play. No dependency added to target. Desktop new prototype execution is rejected in global mode until equivalent host verification exists.
Default: initial screen at 1440x900, 768x1024, 390x844. Optional tracked prototipo/visual-checks.json defines up to seven keyboard-driven scenarios; initial always tested. The k-Calc example manifest is supplied here; copy it into target main before Play. Same browser, locale es-CL, fixed clock, device scale, dark theme and fresh session for each capture. Reference served through isolated browser routing from tracked files only; Google Fonts requests allowed, other external requests blocked; no masks and zero pixel tolerance. Approved prototype HTML runs only in the browser; no arbitrary scripts from manifest. Fonts and browser must be available. No claim of complete functional verification beyond the captured states.
Reports and PNGs are stored locally in ~/.agent-trigger-lab/visual-evidence/<artifactId>; final PASS summary persists in existing Claude evidence and is shown in Fidelidad visual tab. Failed attempts emit log and keep artifacts. No screenshot upload or database migration. The current UI displays metrics and folder location, not inline PNGs. Plan the last activity with exact frontend correction scope; otherwise it fails closed. CI checks contract and scenario logic; real browser and Windows end-to-end testing are still required.
