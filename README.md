<img src="assets/icon.svg" width="72" height="72" alt="WorkPulse">

# WorkPulse

A quiet Windows desktop app for your workday: capture what you finish in three seconds, plan up to three priorities, run focus sessions, and turn your logs into a standup, brag doc or meeting summary. Everything is stored locally; AI is optional.

## Download

Get the latest build from the [Releases](../../releases/latest) page:

| File | For |
|---|---|
| `WorkPulse.exe` | Quickest: download and double-click, no installer or admin rights needed |
| `WorkPulse-Portable-win-x64.zip` | The same `WorkPulse.exe` in a zip, for networks that block direct `.exe` downloads |
| `WorkPulse_*_x64-setup.exe` | Regular installer for your own PC |
| `WorkPulse_*_x64_en-US.msi` | MSI installer |

The builds are not code-signed, so Windows SmartScreen may warn on first launch: choose **More info → Run anyway**.

## Features

- **Quick Log**: global shortcut (`Ctrl+Alt+Space`) opens a floating bar; type, press Enter, done
- **Today**: Top 3 priorities, Parking Lot, tagged work log
- **Focus timer** that survives sleep, lock and restart
- **AI Standup & Brag**, **Message Polisher** and **Meeting Notes** (Groq, Gemini or local Ollama; summaries also work without AI)
- **End my day**: review, note for tomorrow, and unfinished priorities offered again the next morning
- **Obsidian sync**: one-way Markdown mirror that never overwrites your manual edits
- Light, Dark and System themes, collapsible sidebar (`Ctrl+B`)

## Privacy

Data lives in a local SQLite database. API keys are kept in Windows Credential Manager. When you turn on a cloud AI provider, the text you choose to send leaves your PC; you can review and redact it first.

## Development

Requires Node 22+, Rust (stable) and the Tauri prerequisites for Windows (WebView2, MSVC build tools).

```powershell
npm install
npm run tauri dev      # run the desktop app
npm test               # frontend tests
npm run tauri build    # installers in src-tauri/target/release/bundle
```

Design notes are in [DESIGN.md](DESIGN.md) and [PRD.md](PRD.md).

## Releasing

Push a version tag; GitHub Actions builds the installers and attaches them to a release.

```powershell
git tag v0.2.0
git push origin v0.2.0
```
