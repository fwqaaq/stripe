const ADMIN_FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='%230A84FF'/%3E%3Cstop offset='1' stop-color='%230058CC'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='16' fill='url(%23g)'/%3E%3Crect x='17' y='21' width='30' height='22' rx='5' fill='none' stroke='%23fff' stroke-width='4.5'/%3E%3Cpath d='M17 29h30' stroke='%23fff' stroke-width='4'/%3E%3C/svg%3E"

export function adminPage(authenticated: boolean): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <link rel="icon" type="image/svg+xml" href="${ADMIN_FAVICON}">
  <title>支付与授权控制台 v2</title>
  <script>
    (function () {
      try {
        var t = localStorage.getItem('stripe_admin_theme');
        if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
      } catch (_) {}
    })();
  </script>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #ECEEF3;
      --bg-mesh-1: rgba(0, 113, 227, 0.08);
      --bg-mesh-2: rgba(94, 92, 230, 0.06);
      --bezel-bg: rgba(255, 255, 255, 0.52);
      --surface: #FFFFFF;
      --surface-2: #F5F6FA;
      --surface-3: #ECEEF4;
      --nav-bg: rgba(255, 255, 255, 0.72);
      --label: #16171A;
      --secondary: rgba(22, 23, 26, 0.62);
      --tertiary: rgba(22, 23, 26, 0.44);
      --sep: rgba(22, 23, 26, 0.09);
      --sep-strong: rgba(22, 23, 26, 0.16);
      --specular: rgba(255, 255, 255, 0.94);
      --ctl-bg: #F6F7FA;
      --ctl-border: rgba(22, 23, 26, 0.13);
      --ctl-hover: rgba(22, 23, 26, 0.24);
      --ctl-inset: rgba(22, 23, 26, 0.03);
      --select-arrow: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%235B606B' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4.5 6.2L8 9.8l3.5-3.6'/%3E%3C/svg%3E");
      --accent: #0071E3;
      --accent-hover: #0077ED;
      --accent-tint: rgba(0, 113, 227, 0.10);
      --indigo: #5856D6;
      --indigo-tint: rgba(88, 86, 214, 0.11);
      --green: #1B873F;
      --green-tint: rgba(27, 135, 63, 0.12);
      --red: #D70015;
      --red-tint: rgba(215, 0, 21, 0.10);
      --orange: #B85D00;
      --orange-tint: rgba(255, 149, 0, 0.14);
      --focus: rgba(0, 113, 227, 0.26);
      --shadow-bezel: 0 1px 2px rgba(15, 23, 42, 0.04), 0 14px 36px -14px rgba(15, 23, 42, 0.10);
      --shadow-island: 0 10px 34px -10px rgba(15, 23, 42, 0.14), 0 1px 2px rgba(15, 23, 42, 0.05);
      --shadow-sheet: 0 32px 80px -16px rgba(15, 23, 42, 0.32);
      --spotlight-bg: linear-gradient(135deg, #0071E3 0%, #2463EB 52%, #4F46E5 100%);
      --spotlight-shadow: 0 22px 46px -16px rgba(0, 113, 227, 0.45);
      --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
      --ease-apple: cubic-bezier(0.32, 0.72, 0, 1);
      --font: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "PingFang SC", system-ui, sans-serif;
      --mono: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
    }

    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) {
        --bg: #08090C;
        --bg-mesh-1: rgba(10, 132, 255, 0.14);
        --bg-mesh-2: rgba(94, 92, 230, 0.11);
        --bezel-bg: rgba(255, 255, 255, 0.045);
        --surface: #15161A;
        --surface-2: #1D1F25;
        --surface-3: #262932;
        --nav-bg: rgba(22, 24, 30, 0.72);
        --label: #F5F6F9;
        --secondary: rgba(235, 238, 248, 0.66);
        --tertiary: rgba(235, 238, 248, 0.42);
        --sep: rgba(255, 255, 255, 0.085);
        --sep-strong: rgba(255, 255, 255, 0.16);
        --specular: rgba(255, 255, 255, 0.09);
        --ctl-bg: #1B1D24;
        --ctl-border: rgba(255, 255, 255, 0.12);
        --ctl-hover: rgba(255, 255, 255, 0.24);
        --ctl-inset: rgba(0, 0, 0, 0.28);
        --select-arrow: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23A6AEBE' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4.5 6.2L8 9.8l3.5-3.6'/%3E%3C/svg%3E");
        --accent: #0A84FF;
        --accent-hover: #3197FF;
        --accent-tint: rgba(10, 132, 255, 0.18);
        --indigo: #7D7AFF;
        --indigo-tint: rgba(125, 122, 255, 0.18);
        --green: #30D158;
        --green-tint: rgba(48, 209, 88, 0.18);
        --red: #FF453A;
        --red-tint: rgba(255, 69, 58, 0.18);
        --orange: #FF9F0A;
        --orange-tint: rgba(255, 159, 10, 0.20);
        --focus: rgba(10, 132, 255, 0.36);
        --shadow-bezel: 0 22px 50px -20px rgba(0, 0, 0, 0.78);
        --shadow-island: 0 18px 46px -14px rgba(0, 0, 0, 0.80);
        --shadow-sheet: 0 36px 90px -16px rgba(0, 0, 0, 0.92);
        --spotlight-bg: linear-gradient(135deg, #0A84FF 0%, #2563EB 54%, #4338CA 100%);
        --spotlight-shadow: 0 24px 56px -18px rgba(10, 132, 255, 0.42);
      }
    }

    :root[data-theme="light"] {
      color-scheme: light;
    }

    :root[data-theme="dark"] {
      color-scheme: dark;
      --bg: #08090C;
      --bg-mesh-1: rgba(10, 132, 255, 0.14);
      --bg-mesh-2: rgba(94, 92, 230, 0.11);
      --bezel-bg: rgba(255, 255, 255, 0.045);
      --surface: #15161A;
      --surface-2: #1D1F25;
      --surface-3: #262932;
      --nav-bg: rgba(22, 24, 30, 0.72);
      --label: #F5F6F9;
      --secondary: rgba(235, 238, 248, 0.66);
      --tertiary: rgba(235, 238, 248, 0.42);
      --sep: rgba(255, 255, 255, 0.085);
      --sep-strong: rgba(255, 255, 255, 0.16);
      --specular: rgba(255, 255, 255, 0.09);
      --ctl-bg: #1B1D24;
      --ctl-border: rgba(255, 255, 255, 0.12);
      --ctl-hover: rgba(255, 255, 255, 0.24);
      --ctl-inset: rgba(0, 0, 0, 0.28);
      --select-arrow: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23A6AEBE' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4.5 6.2L8 9.8l3.5-3.6'/%3E%3C/svg%3E");
      --accent: #0A84FF;
      --accent-hover: #3197FF;
      --accent-tint: rgba(10, 132, 255, 0.18);
      --indigo: #7D7AFF;
      --indigo-tint: rgba(125, 122, 255, 0.18);
      --green: #30D158;
      --green-tint: rgba(48, 209, 88, 0.18);
      --red: #FF453A;
      --red-tint: rgba(255, 69, 58, 0.18);
      --orange: #FF9F0A;
      --orange-tint: rgba(255, 159, 10, 0.20);
      --focus: rgba(10, 132, 255, 0.36);
      --shadow-bezel: 0 22px 50px -20px rgba(0, 0, 0, 0.78);
      --shadow-island: 0 18px 46px -14px rgba(0, 0, 0, 0.80);
      --shadow-sheet: 0 36px 90px -16px rgba(0, 0, 0, 0.92);
      --spotlight-bg: linear-gradient(135deg, #0A84FF 0%, #2563EB 54%, #4338CA 100%);
      --spotlight-shadow: 0 24px 56px -18px rgba(10, 132, 255, 0.42);
    }

    * { box-sizing: border-box; }
    [hidden] { display: none !important; }

    body {
      margin: 0;
      min-height: 100dvh;
      font-family: var(--font);
      font-size: 14px;
      line-height: 1.5;
      color: var(--label);
      background-color: var(--bg);
      background-image:
        radial-gradient(ellipse 68% 42% at 20% -6%, var(--bg-mesh-1), transparent 65%),
        radial-gradient(ellipse 56% 36% at 88% -8%, var(--bg-mesh-2), transparent 65%);
      background-attachment: fixed;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      transition: background-color 260ms var(--ease-out), color 220ms var(--ease-out);
      overflow-x: hidden;
    }

    button, input, select { font: inherit; }
    .num { font-variant-numeric: tabular-nums; }
    .mono { font-family: var(--mono); font-variant-numeric: tabular-nums; word-break: break-all; }

    /* App Stage for Apple Sheet Scale-Back Choreography */
    .app-stage {
      min-height: 100dvh;
      transform-origin: center top;
      transition: transform 380ms var(--ease-apple), border-radius 380ms var(--ease-apple), filter 320ms var(--ease-out), opacity 320ms var(--ease-out);
      padding-bottom: calc(44px + env(safe-area-inset-bottom));
    }
    .app-stage.stage-receded {
      transform: scale(0.968) translateY(6px);
      border-radius: 26px;
      filter: brightness(0.9);
      pointer-events: none;
    }

    /* Double-Bezel Machined Architecture */
    .bezel {
      padding: 6px;
      border-radius: 26px;
      background: var(--bezel-bg);
      border: 0.5px solid var(--sep);
      box-shadow: var(--shadow-bezel);
    }
    .bezel-core {
      border-radius: 20px;
      background: var(--surface);
      border: 0.5px solid var(--sep);
      box-shadow: inset 0 1px 0 var(--specular);
      overflow: hidden;
    }
    .bezel-sm {
      padding: 5px;
      border-radius: 20px;
      background: var(--bezel-bg);
      border: 0.5px solid var(--sep);
    }
    .bezel-sm > .bezel-core {
      border-radius: 15px;
    }

    /* Precision Controls — 100% Locked 44px Geometry */
    .ctl {
      display: block;
      width: 100%;
      height: 44px;
      margin: 0;
      padding: 0 14px;
      border-radius: 12px;
      border: 1px solid var(--ctl-border);
      background: var(--ctl-bg);
      color: var(--label);
      font-family: var(--font);
      font-size: 14px;
      font-weight: 450;
      line-height: 1.2;
      box-shadow: inset 0 1px 1px var(--ctl-inset);
      transition: border-color 170ms var(--ease-out), box-shadow 200ms var(--ease-out), background-color 170ms var(--ease-out);
    }
    .ctl::placeholder { color: var(--tertiary); font-weight: 400; }
    .ctl.mono {
      font-family: var(--mono);
      font-size: 13.5px;
      font-weight: 500;
      letter-spacing: -0.01em;
    }
    .ctl:focus {
      outline: none;
      border-color: var(--accent);
      background: var(--surface);
      box-shadow: 0 0 0 3.5px var(--focus);
    }
    .ctl[readonly] {
      opacity: 0.64;
      cursor: default;
      background: var(--surface-2);
    }
    select.ctl {
      appearance: none;
      -webkit-appearance: none;
      padding-right: 36px;
      cursor: pointer;
      background-image: var(--select-arrow);
      background-repeat: no-repeat;
      background-position: right 12px center;
      background-size: 14px 14px;
    }

    /* Unified Compound Money Input ([ USD $ ▾ | 4.99 ]) */
    .money-group {
      display: grid;
      grid-template-columns: 112px 1px minmax(0, 1fr);
      align-items: center;
      height: 44px;
      border-radius: 12px;
      border: 1px solid var(--ctl-border);
      background: var(--ctl-bg);
      box-shadow: inset 0 1px 1px var(--ctl-inset);
      overflow: hidden;
      transition: border-color 170ms var(--ease-out), box-shadow 200ms var(--ease-out), background-color 170ms var(--ease-out);
    }
    .money-group:focus-within {
      border-color: var(--accent);
      background: var(--surface);
      box-shadow: 0 0 0 3.5px var(--focus);
    }
    .money-group select {
      appearance: none;
      -webkit-appearance: none;
      width: 100%;
      height: 100%;
      border: 0;
      background: transparent var(--select-arrow) no-repeat right 10px center / 13px 13px;
      color: var(--label);
      padding: 0 28px 0 12px;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      outline: none;
    }
    .money-div { width: 1px; height: 22px; background: var(--sep-strong); }
    .money-group input {
      width: 100%;
      height: 100%;
      border: 0;
      background: transparent;
      color: var(--label);
      padding: 0 14px;
      font-size: 15px;
      font-weight: 650;
      font-variant-numeric: tabular-nums;
      outline: none;
    }
    .money-group input::placeholder { color: var(--tertiary); font-weight: 450; }

    /* Mathematical Form Field Alignment */
    .form-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      align-items: start;
    }
    .field {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      min-width: 0;
    }
    .field.full { grid-column: 1 / -1; }
    .field-label {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      height: 18px;
      line-height: 18px;
      margin-bottom: 7px;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--secondary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .field-opt { font-size: 11px; font-weight: 500; color: var(--tertiary); flex-shrink: 0; }
    .field-hint { margin-top: 5px; font-size: 11.5px; line-height: 1.4; color: var(--tertiary); }

    /* Apple Spring Segmented Controls */
    .seg {
      position: relative;
      display: inline-grid;
      grid-auto-flow: column;
      grid-auto-columns: 1fr;
      align-items: center;
      height: 44px;
      padding: 4px;
      border-radius: 12px;
      background: var(--surface-3);
      border: 0.5px solid var(--sep);
      user-select: none;
    }
    .seg.compact { height: 38px; padding: 3px; border-radius: 11px; }
    .seg.pill { border-radius: 999px; height: 40px; padding: 3.5px; }
    .seg.full { display: grid; width: 100%; }
    .seg-thumb {
      position: absolute;
      top: 4px;
      bottom: 4px;
      left: 0;
      border-radius: 9px;
      background: var(--surface);
      border: 0.5px solid var(--sep);
      box-shadow: 0 2px 8px -2px rgba(15, 23, 42, 0.14), inset 0 1px 0 var(--specular);
      pointer-events: none;
      will-change: transform, width;
      z-index: 0;
    }
    .seg.compact .seg-thumb { top: 3px; bottom: 3px; border-radius: 8px; }
    .seg.pill .seg-thumb { top: 3.5px; bottom: 3.5px; border-radius: 999px; }
    .seg-btn {
      position: relative;
      z-index: 1;
      height: 100%;
      padding: 0 14px;
      border: 0;
      border-radius: 9px;
      background: transparent;
      color: var(--secondary);
      font-size: 13.5px;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
      transition: color 180ms var(--ease-out), transform 110ms var(--ease-out);
      -webkit-tap-highlight-color: transparent;
    }
    .seg.compact .seg-btn { padding: 0 12px; font-size: 13px; }
    .seg-btn.active { color: var(--label); }
    .seg-btn:active { transform: scale(0.965); }

    /* Buttons & Button-in-Button Architecture */
    .btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      height: 44px;
      padding: 0 18px;
      border: 0;
      border-radius: 12px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
      white-space: nowrap;
      user-select: none;
      background: var(--accent-tint);
      color: var(--accent);
      -webkit-tap-highlight-color: transparent;
      transition: transform 110ms var(--ease-out), background-color 170ms var(--ease-out), color 170ms var(--ease-out), border-color 170ms var(--ease-out), box-shadow 180ms var(--ease-out), opacity 160ms var(--ease-out);
    }
    .btn svg { width: 16px; height: 16px; flex-shrink: 0; }
    .btn:active { transform: scale(0.968); }
    .btn:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }
    .btn.primary {
      background: var(--accent);
      color: #FFFFFF;
      box-shadow: 0 6px 18px -8px rgba(0, 113, 227, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.24);
    }
    .btn.secondary {
      background: var(--surface-2);
      color: var(--label);
      border: 1px solid var(--ctl-border);
    }
    .btn.ghost {
      background: transparent;
      color: var(--secondary);
    }
    .btn.danger { background: var(--red-tint); color: var(--red); }
    .btn.danger-solid { background: var(--red); color: #FFFFFF; }
    .btn.sm { height: 36px; padding: 0 13px; font-size: 13px; border-radius: 10px; }
    .btn.xs { height: 32px; padding: 0 11px; font-size: 12.5px; border-radius: 9px; }
    .btn.pill { border-radius: 999px; }
    .btn.icon-only { width: 38px; height: 38px; padding: 0; border-radius: 999px; }
    .btn.full { width: 100%; }

    /* Button-in-Button trailing icon badge */
    .btn-bib {
      border-radius: 999px;
      padding: 0 6px 0 18px;
      gap: 10px;
    }
    .btn-bib .bib-orb {
      width: 32px;
      height: 32px;
      border-radius: 999px;
      display: grid;
      place-items: center;
      background: rgba(255, 255, 255, 0.20);
      transition: transform 240ms var(--ease-apple), background-color 200ms var(--ease-out);
    }
    .btn-bib.light-pill {
      background: #FFFFFF;
      color: #0F172A;
      box-shadow: 0 8px 20px -8px rgba(0, 0, 0, 0.28);
    }
    .btn-bib.light-pill .bib-orb { background: rgba(15, 23, 42, 0.08); color: #0F172A; }
    .btn-bib.glass-pill {
      background: rgba(255, 255, 255, 0.16);
      color: #FFFFFF;
      border: 0.5px solid rgba(255, 255, 255, 0.26);
    }

    /* Blur-morph Copy Button */
    .copy-btn { overflow: hidden; }
    .copy-state {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      transition: opacity 200ms var(--ease-out), transform 220ms var(--ease-apple), filter 200ms var(--ease-out);
    }
    .copy-state.done {
      position: absolute;
      inset: 0;
      opacity: 0;
      transform: scale(0.92);
      filter: blur(2.5px);
      color: var(--green);
    }
    .btn.glass-pill .copy-state.done { color: #FFFFFF; }
    .copy-btn.is-copied .copy-state.idle { opacity: 0; transform: scale(0.92); filter: blur(2.5px); }
    .copy-btn.is-copied .copy-state.done { opacity: 1; transform: scale(1); filter: blur(0); }

    /* Smooth Apple Accordion Disclosure (Grid Row + Blur) */
    .accordion {
      display: grid;
      grid-template-rows: 0fr;
      opacity: 0;
      transition: grid-template-rows 340ms var(--ease-apple), opacity 240ms var(--ease-out);
    }
    .accordion.open {
      grid-template-rows: 1fr;
      opacity: 1;
    }
    .accordion-inner {
      overflow: hidden;
      min-height: 0;
      transform: translateY(-6px);
      filter: blur(3px);
      transition: transform 340ms var(--ease-apple), filter 260ms var(--ease-out);
    }
    .accordion.open > .accordion-inner {
      transform: translateY(0);
      filter: blur(0);
    }

    /* Floating Glass Island Navbar */
    .island-wrap {
      position: sticky;
      top: calc(12px + env(safe-area-inset-top));
      z-index: 30;
      width: min(1240px, calc(100% - 28px));
      margin: calc(14px + env(safe-area-inset-top)) auto 0;
    }
    .island-nav {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 12px;
      padding: 8px 10px 8px 14px;
      border-radius: 999px;
      background: var(--nav-bg);
      backdrop-filter: blur(24px) saturate(190%);
      -webkit-backdrop-filter: blur(24px) saturate(190%);
      border: 0.5px solid var(--sep-strong);
      box-shadow: inset 0 1px 0 var(--specular), var(--shadow-island);
    }
    .brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .brand-mark {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      display: grid;
      place-items: center;
      background: linear-gradient(145deg, #0A84FF, #0058CC);
      color: #FFFFFF;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 6px 14px -6px rgba(0, 113, 227, 0.65);
      flex-shrink: 0;
    }
    .brand-mark svg { width: 17px; height: 17px; }
    .brand-title { font-size: 15px; font-weight: 700; letter-spacing: -0.02em; white-space: nowrap; }
    .brand-tag {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--accent-tint);
      color: var(--accent);
    }
    .nav-right { display: flex; align-items: center; justify-content: flex-end; gap: 6px; }
    .spin-ico { animation: spin 0.75s linear infinite; }

    /* Main Container */
    .page {
      width: min(1240px, calc(100% - 28px));
      margin: 22px auto 0;
    }

    /* Asymmetric Bento Spotlight Band */
    .bento-hero {
      display: grid;
      grid-template-columns: minmax(0, 1.32fr) minmax(0, 1fr);
      gap: 16px;
      margin-bottom: 20px;
    }
    .spotlight-shell {
      padding: 6px;
      border-radius: 28px;
      background: var(--bezel-bg);
      border: 0.5px solid var(--sep);
      box-shadow: var(--shadow-bezel);
      animation: springReveal 460ms var(--ease-apple) both;
    }
    .spotlight-card {
      position: relative;
      height: 100%;
      padding: 22px 24px;
      border-radius: 22px;
      background: var(--spotlight-bg);
      color: #FFFFFF;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.32), var(--spotlight-shadow);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 18px;
    }
    .spotlight-card::after {
      content: "";
      position: absolute;
      width: 260px;
      height: 260px;
      right: -70px;
      top: -90px;
      border-radius: 999px;
      background: radial-gradient(circle, rgba(255, 255, 255, 0.24), transparent 68%);
      pointer-events: none;
    }
    .spot-top {
      position: relative;
      z-index: 1;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
    }
    .spot-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.16);
      border: 0.5px solid rgba(255, 255, 255, 0.24);
      font-size: 11.5px;
      font-weight: 650;
      letter-spacing: 0.01em;
    }
    .spot-dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: #4ADE80;
      box-shadow: 0 0 0 3px rgba(74, 222, 128, 0.28);
    }
    .spot-dot.off { background: #FDA4AF; box-shadow: none; }
    .spot-title {
      margin: 10px 0 4px;
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1.18;
      text-wrap: balance;
    }
    .spot-sub { font-size: 13.5px; color: rgba(255, 255, 255, 0.80); }
    .spot-actions {
      position: relative;
      z-index: 1;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }

    /* Right Metric Tiles (Asymmetric 3-up) */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
    }
    .kpi-tile {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      height: 100%;
      padding: 18px 18px 16px;
      animation: springReveal 460ms var(--ease-apple) calc(var(--i, 0) * 55ms) both;
    }
    .kpi-icon {
      width: 38px;
      height: 38px;
      border-radius: 12px;
      display: grid;
      place-items: center;
      margin-bottom: 16px;
    }
    .kpi-icon svg { width: 19px; height: 19px; }
    .kpi-icon.blue { background: var(--accent-tint); color: var(--accent); }
    .kpi-icon.green { background: var(--green-tint); color: var(--green); }
    .kpi-icon.orange { background: var(--orange-tint); color: var(--orange); }
    .kpi-val {
      font-size: 30px;
      font-weight: 750;
      letter-spacing: -0.04em;
      line-height: 1.05;
      font-variant-numeric: tabular-nums;
    }
    .kpi-lbl { margin-top: 6px; font-size: 12.5px; font-weight: 600; color: var(--secondary); }
    .kpi-meta { margin-top: 2px; font-size: 11.5px; color: var(--tertiary); }

    /* Views & Workspace */
    .view { animation: viewMorph 280ms var(--ease-apple) both; }
    .workspace {
      display: grid;
      grid-template-columns: 310px minmax(0, 1fr);
      gap: 18px;
      align-items: start;
    }
    .panel-h {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      padding: 16px 20px;
      border-bottom: 0.5px solid var(--sep);
    }
    .panel-h h2 { margin: 0; font-size: 16.5px; font-weight: 700; letter-spacing: -0.02em; }
    .panel-b { padding: 20px; }

    /* Sidebar Project List with Spring Gliding Active Highlight */
    .proj-list-wrap { position: relative; padding: 8px; }
    .proj-spring-pill {
      position: absolute;
      left: 8px;
      right: 8px;
      top: 0;
      border-radius: 14px;
      background: var(--accent-tint);
      border: 0.5px solid rgba(0, 113, 227, 0.20);
      pointer-events: none;
      opacity: 0;
      will-change: transform, height;
      transition: opacity 180ms var(--ease-out);
      z-index: 0;
    }
    .proj-spring-pill.visible { opacity: 1; }
    .proj-list { position: relative; z-index: 1; display: grid; gap: 4px; }
    .proj-row {
      width: 100%;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 12px 14px;
      border: 0;
      border-radius: 14px;
      background: transparent;
      color: var(--label);
      text-align: left;
      cursor: pointer;
      transition: background-color 160ms var(--ease-out), transform 110ms var(--ease-out);
    }
    .proj-row:active { transform: scale(0.98); }
    .proj-name { font-size: 14.5px; font-weight: 650; letter-spacing: -0.015em; }
    .proj-sub { font-size: 12px; color: var(--secondary); margin-top: 2px; }

    /* Apple iOS Spring Toggle Switch */
    .ios-switch {
      position: relative;
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
      cursor: pointer;
      user-select: none;
      -webkit-tap-highlight-color: transparent;
    }
    .ios-switch input {
      position: absolute;
      opacity: 0;
      width: 1px;
      height: 1px;
      margin: 0;
    }
    .ios-track {
      position: relative;
      display: block;
      width: 50px;
      height: 30px;
      border-radius: 999px;
      background: var(--ctl-border);
      box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.12);
      transition: background-color 240ms var(--ease-apple);
    }
    .ios-knob {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 26px;
      height: 26px;
      border-radius: 999px;
      background: #FFFFFF;
      box-shadow: 0 3px 8px rgba(0, 0, 0, 0.16), 0 1px 1px rgba(0, 0, 0, 0.08);
      transition: transform 280ms var(--ease-apple), width 160ms var(--ease-out);
      will-change: transform, width;
    }
    .ios-switch input:checked + .ios-track { background: #34C759; }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) .ios-switch input:checked + .ios-track { background: #30D158; }
    }
    :root[data-theme="dark"] .ios-switch input:checked + .ios-track { background: #30D158; }
    .ios-switch input:checked + .ios-track .ios-knob { transform: translate3d(20px, 0, 0); }
    .ios-switch:active .ios-knob { width: 31px; }
    .ios-switch input:checked:active + .ios-track .ios-knob,
    .ios-switch:active input:checked + .ios-track .ios-knob { transform: translate3d(15px, 0, 0); width: 31px; }
    .ios-switch input:focus-visible + .ios-track { outline: 3px solid var(--focus); outline-offset: 2px; }

    /* Apple Switch Pricing Matrix */
    .matrix-toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 16px;
    }
    .matrix-toolbar-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .matrix-layout {
      display: grid;
      grid-template-columns: minmax(0, 1.52fr) minmax(250px, 0.88fr);
      gap: 18px;
      align-items: start;
    }
    .tier-list { display: grid; gap: 10px; }
    .tier-row {
      border-radius: 18px;
      background: var(--surface-2);
      border: 0.5px solid var(--sep);
      transition: background-color 220ms var(--ease-out), border-color 220ms var(--ease-out), box-shadow 240ms var(--ease-out);
      animation: springReveal 360ms var(--ease-apple) calc(var(--i, 0) * 40ms) both;
    }
    .tier-row.is-on {
      background: var(--surface);
      border-color: var(--sep-strong);
      box-shadow: inset 0 1px 0 var(--specular), 0 10px 26px -16px rgba(15, 23, 42, 0.16);
    }
    .tier-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 14px 16px;
    }
    .tier-head-left { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .tier-ico {
      width: 36px;
      height: 36px;
      border-radius: 11px;
      display: grid;
      place-items: center;
      background: var(--surface-3);
      color: var(--tertiary);
      flex-shrink: 0;
      transition: background-color 220ms var(--ease-out), color 220ms var(--ease-out);
    }
    .tier-ico svg { width: 17px; height: 17px; }
    .tier-row.is-on .tier-ico { background: var(--accent-tint); color: var(--accent); }
    .tier-row.is-on.is-once .tier-ico { background: var(--green-tint); color: var(--green); }
    .tier-title-wrap { min-width: 0; }
    .tier-title {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 15px;
      font-weight: 700;
      letter-spacing: -0.015em;
      color: var(--secondary);
      transition: color 180ms var(--ease-out);
    }
    .tier-row.is-on .tier-title { color: var(--label); }
    .tier-sub { font-size: 12px; color: var(--tertiary); margin-top: 2px; }
    .tier-head-right { display: flex; align-items: center; gap: 14px; flex-shrink: 0; }
    .tier-summary-price {
      font-size: 15px;
      font-weight: 700;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      color: var(--tertiary);
      transition: color 180ms var(--ease-out);
      white-space: nowrap;
    }
    .tier-row.is-on .tier-summary-price { color: var(--label); }

    .tier-body-pad {
      padding: 16px 16px 16px;
      border-top: 0.5px solid var(--sep);
      display: grid;
      gap: 14px;
    }
    .tier-meta-strip {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      padding-top: 12px;
      border-top: 0.5px solid var(--sep);
    }
    .plan-card-id {
      font-family: var(--mono);
      font-size: 11.5px;
      color: var(--tertiary);
      background: var(--surface-2);
      border: 0.5px solid var(--sep);
      padding: 4px 9px;
      border-radius: 8px;
      display: inline-block;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Sticky Matrix Save Action Strip */
    .matrix-save-bar {
      margin-top: 16px;
      padding: 14px 16px;
      border-radius: 16px;
      background: var(--surface-2);
      border: 0.5px solid var(--sep);
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      transition: border-color 200ms var(--ease-out), background-color 200ms var(--ease-out);
    }
    .matrix-save-bar.is-dirty {
      border-color: rgba(0, 113, 227, 0.34);
      background: var(--accent-tint);
    }
    .matrix-save-status { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: var(--secondary); }
    .matrix-save-bar.is-dirty .matrix-save-status { color: var(--label); }
    .dirty-dot { width: 8px; height: 8px; border-radius: 999px; background: var(--tertiary); flex-shrink: 0; }
    .matrix-save-bar.is-dirty .dirty-dot { background: var(--accent); box-shadow: 0 0 0 3px var(--focus); }
    .matrix-save-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

    /* Live Buyer Preview Sidebar */
    .preview-sticky { position: sticky; top: 88px; }
    .preview-shell {
      padding: 5px;
      border-radius: 22px;
      background: var(--bezel-bg);
      border: 0.5px solid var(--sep);
    }
    .preview-card {
      padding: 18px;
      border-radius: 17px;
      background: var(--surface);
      border: 0.5px solid var(--sep);
      box-shadow: inset 0 1px 0 var(--specular);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .preview-eyebrow {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: var(--accent);
      text-transform: uppercase;
    }
    .preview-tier-list { display: grid; gap: 8px; }
    .preview-tier-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 12px 13px;
      border-radius: 13px;
      background: var(--surface-2);
      border: 0.5px solid var(--sep);
      animation: springReveal 260ms var(--ease-apple) both;
    }
    .preview-tier-item.featured {
      border-color: rgba(0, 113, 227, 0.34);
      background: var(--accent-tint);
    }
    .preview-tier-name { font-size: 13.5px; font-weight: 700; letter-spacing: -0.015em; }
    .preview-tier-price { font-size: 16px; font-weight: 750; letter-spacing: -0.025em; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
    .preview-tier-price span { display: block; font-size: 11px; font-weight: 550; color: var(--secondary); }
    .preview-note {
      padding-top: 10px;
      border-top: 0.5px solid var(--sep);
      font-size: 12px;
      color: var(--tertiary);
      line-height: 1.45;
    }

    /* Extra Custom Plans Section */
    .custom-section {
      margin-top: 22px;
      padding-top: 18px;
      border-top: 0.5px solid var(--sep);
    }
    .custom-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
    .custom-plan-card {
      padding: 16px;
      border-radius: 16px;
      background: var(--surface-2);
      border: 0.5px solid var(--sep);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
    }
    .plan-card-foot { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 10px; border-top: 0.5px solid var(--sep); }

    /* Accordion Disclosure Trigger */
    .disclosure-btn {
      width: 100%;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      height: 46px;
      padding: 0 14px;
      margin-top: 16px;
      border-radius: 12px;
      border: 0.5px solid var(--sep);
      background: var(--surface-2);
      color: var(--label);
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 160ms var(--ease-out), border-color 160ms var(--ease-out);
    }
    .disclosure-btn svg {
      width: 16px;
      height: 16px;
      color: var(--secondary);
      transition: transform 280ms var(--ease-apple);
    }
    .disclosure-btn[aria-expanded="true"] svg { transform: rotate(180deg); }

    /* Badges */
    .badges { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 24px;
      padding: 0 9px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      background: var(--surface-3);
      color: var(--secondary);
      white-space: nowrap;
    }
    .badge.green { background: var(--green-tint); color: var(--green); }
    .badge.red { background: var(--red-tint); color: var(--red); }
    .badge.blue { background: var(--accent-tint); color: var(--accent); }
    .badge.orange { background: var(--orange-tint); color: var(--orange); }
    .badge-btn {
      border: 0;
      height: 28px;
      padding: 0 11px;
      cursor: pointer;
      transition: transform 110ms var(--ease-out), opacity 160ms var(--ease-out);
    }
    .badge-btn:active { transform: scale(0.95); }

    /* Strictly Aligned License & Filter Grids */
    .issue-grid {
      display: grid;
      grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.25fr) minmax(0, 1.05fr) minmax(0, 1.15fr) auto;
      gap: 12px;
      align-items: end;
    }
    .issue-expiry-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px 14px;
      flex-wrap: wrap;
      margin-top: 12px;
      padding: 10px 13px;
      border-radius: 12px;
      background: var(--surface-2);
      border: 0.5px solid var(--sep);
      font-size: 12.5px;
      color: var(--secondary);
    }
    .issue-expiry-bar[hidden] { display: none; }
    .issue-expiry-info {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .issue-expiry-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .field-opt.accent { color: var(--accent); font-weight: 600; }
    .field-opt.warn { color: var(--orange); font-weight: 600; }

    /* Apple Sequoia Glass Date-Time Picker */
    .dtp-trigger {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 0 12px;
      text-align: left;
      cursor: pointer;
      user-select: none;
      -webkit-tap-highlight-color: transparent;
      transition: border-color 170ms var(--ease-out), box-shadow 200ms var(--ease-out), background-color 170ms var(--ease-out), transform 110ms var(--ease-out);
    }
    .dtp-trigger:active { transform: scale(0.985); }
    .dtp-trigger[aria-expanded="true"] {
      border-color: var(--accent);
      background: var(--surface);
      box-shadow: 0 0 0 3.5px var(--focus);
    }
    .dtp-trigger-main {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex: 1;
    }
    .dtp-ico {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
      color: var(--accent);
      display: grid;
      place-items: center;
      transition: color 180ms var(--ease-out);
    }
    .dtp-ico svg { width: 16px; height: 16px; }
    .dtp-trigger.is-lifetime .dtp-ico { color: var(--green); }
    .dtp-date-text {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--label);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      letter-spacing: -0.01em;
    }
    .dtp-time-chip {
      display: inline-flex;
      align-items: center;
      height: 22px;
      padding: 0 7px;
      border-radius: 7px;
      background: var(--surface-3);
      color: var(--secondary);
      font-family: var(--mono);
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: -0.01em;
      flex-shrink: 0;
    }
    .dtp-trigger.is-lifetime .dtp-time-chip {
      background: var(--green-tint);
      color: var(--green);
      font-family: var(--font);
    }
    .dtp-chevron {
      width: 14px;
      height: 14px;
      color: var(--tertiary);
      flex-shrink: 0;
      transition: transform 240ms var(--ease-apple), color 160ms var(--ease-out);
    }
    .dtp-trigger[aria-expanded="true"] .dtp-chevron {
      transform: rotate(180deg);
      color: var(--accent);
    }
    .dtp-backdrop {
      position: fixed;
      inset: 0;
      z-index: 88;
      background: transparent;
      opacity: 0;
      pointer-events: none;
      transition: opacity 200ms var(--ease-out);
    }
    .dtp-backdrop.open {
      opacity: 1;
      pointer-events: auto;
    }
    .dtp-popover {
      position: fixed;
      top: 0;
      left: 0;
      z-index: 90;
      width: 344px;
      max-width: calc(100vw - 24px);
      padding: 6px;
      border-radius: 24px;
      background: var(--bezel-bg);
      backdrop-filter: blur(28px) saturate(190%);
      -webkit-backdrop-filter: blur(28px) saturate(190%);
      border: 0.5px solid var(--sep-strong);
      box-shadow: var(--shadow-sheet);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transform: translate3d(0, -8px, 0) scale(0.94);
      filter: blur(5px);
      transform-origin: top center;
      will-change: transform, opacity, filter;
      transition:
        opacity 180ms var(--ease-out),
        transform 260ms var(--ease-apple),
        filter 200ms var(--ease-out),
        visibility 0s linear 220ms;
    }
    .dtp-popover.open {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
      transform: translate3d(0, 0, 0) scale(1);
      filter: blur(0);
      transition:
        opacity 180ms var(--ease-out),
        transform 300ms var(--ease-apple),
        filter 200ms var(--ease-out),
        visibility 0s linear 0s;
    }
    .dtp-popover.above { transform: translate3d(0, 8px, 0) scale(0.94); }
    .dtp-popover.above.open { transform: translate3d(0, 0, 0) scale(1); }
    .dtp-core {
      border-radius: 18px;
      background: var(--surface);
      border: 0.5px solid var(--sep);
      box-shadow: inset 0 1px 0 var(--specular);
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .dtp-presets {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 4px;
      padding: 3.5px;
      border-radius: 12px;
      background: var(--surface-2);
      border: 0.5px solid var(--sep);
    }
    .dtp-preset-btn {
      height: 30px;
      padding: 0 4px;
      border: 0;
      border-radius: 9px;
      background: transparent;
      color: var(--secondary);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 150ms var(--ease-out), color 150ms var(--ease-out), box-shadow 150ms var(--ease-out), transform 100ms var(--ease-out);
    }
    .dtp-preset-btn:active { transform: scale(0.94); }
    .dtp-preset-btn.active {
      background: var(--surface);
      color: var(--accent);
      box-shadow: 0 2px 8px -2px rgba(15, 23, 42, 0.14), inset 0 1px 0 var(--specular);
    }
    .dtp-preset-btn.is-life.active { color: var(--green); }
    .dtp-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .dtp-nav-btn {
      width: 32px;
      height: 32px;
      border-radius: 10px;
      border: 0.5px solid var(--sep);
      background: var(--surface-2);
      color: var(--label);
      display: grid;
      place-items: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color 150ms var(--ease-out), border-color 150ms var(--ease-out), transform 100ms var(--ease-out);
    }
    .dtp-nav-btn svg { width: 15px; height: 15px; }
    .dtp-nav-btn:active { transform: scale(0.92); }
    .dtp-ym-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 32px;
      padding: 0 12px;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: var(--label);
      font-size: 14.5px;
      font-weight: 700;
      letter-spacing: -0.02em;
      cursor: pointer;
      transition: background-color 150ms var(--ease-out), color 150ms var(--ease-out), transform 100ms var(--ease-out);
    }
    .dtp-ym-btn svg { width: 13px; height: 13px; color: var(--tertiary); transition: transform 200ms var(--ease-apple), color 150ms var(--ease-out); }
    .dtp-ym-btn.is-drill svg { transform: rotate(180deg); color: var(--accent); }
    .dtp-ym-btn:active { transform: scale(0.96); }
    .dtp-weekdays {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 2px;
      margin-bottom: 4px;
    }
    .dtp-weekday {
      text-align: center;
      font-size: 11px;
      font-weight: 650;
      color: var(--tertiary);
      padding: 2px 0;
      user-select: none;
    }
    .dtp-days {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 3px;
    }
    .dtp-day {
      position: relative;
      height: 36px;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: var(--label);
      font-size: 13px;
      font-weight: 550;
      font-variant-numeric: tabular-nums;
      display: grid;
      place-items: center;
      cursor: pointer;
      user-select: none;
      transition: background-color 130ms var(--ease-out), color 130ms var(--ease-out), transform 100ms var(--ease-out), box-shadow 160ms var(--ease-out);
    }
    .dtp-day:active:not(:disabled) { transform: scale(0.91); }
    .dtp-day.is-out { color: var(--tertiary); opacity: 0.48; }
    .dtp-day.is-today { color: var(--accent); font-weight: 700; }
    .dtp-day.is-today::after {
      content: "";
      position: absolute;
      bottom: 4px;
      width: 4px;
      height: 4px;
      border-radius: 999px;
      background: var(--accent);
    }
    .dtp-day.is-selected {
      background: var(--accent);
      color: #FFFFFF;
      font-weight: 700;
      opacity: 1;
      box-shadow: 0 5px 14px -4px rgba(0, 113, 227, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.25);
    }
    .dtp-day.is-selected::after { background: rgba(255, 255, 255, 0.85); }
    .dtp-day:disabled {
      opacity: 0.24;
      cursor: not-allowed;
    }
    .dtp-ym-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
      padding: 4px 0;
      animation: viewMorph 180ms var(--ease-apple);
    }
    .dtp-ym-cell {
      height: 40px;
      border: 0.5px solid transparent;
      border-radius: 11px;
      background: var(--surface-2);
      color: var(--label);
      font-size: 13.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), border-color 140ms var(--ease-out), transform 100ms var(--ease-out);
    }
    .dtp-ym-cell:active:not(:disabled) { transform: scale(0.95); }
    .dtp-ym-cell.is-current { border-color: rgba(0, 113, 227, 0.35); color: var(--accent); }
    .dtp-ym-cell.is-selected {
      background: var(--accent);
      color: #FFFFFF;
      box-shadow: 0 5px 14px -4px rgba(0, 113, 227, 0.50);
    }
    .dtp-ym-cell:disabled { opacity: 0.26; cursor: not-allowed; }
    .dtp-time-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 11px;
      border-top: 0.5px solid var(--sep);
    }
    .dtp-time-label {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 12px;
      font-weight: 600;
      color: var(--secondary);
      white-space: nowrap;
    }
    .dtp-time-label svg { width: 14px; height: 14px; color: var(--tertiary); }
    .dtp-time-controls {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .dtp-time-pill {
      display: inline-flex;
      align-items: center;
      height: 32px;
      padding: 0 4px;
      border-radius: 10px;
      background: var(--surface-2);
      border: 0.5px solid var(--sep-strong);
      box-shadow: inset 0 1px 1px var(--ctl-inset);
    }
    .dtp-time-sel {
      appearance: none;
      -webkit-appearance: none;
      height: 28px;
      padding: 0 7px;
      border: 0;
      border-radius: 7px;
      background: transparent;
      color: var(--label);
      font-family: var(--mono);
      font-size: 13px;
      font-weight: 650;
      text-align: center;
      text-align-last: center;
      cursor: pointer;
      outline: none;
      transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out);
    }
    .dtp-time-sel:focus { background: var(--accent-tint); color: var(--accent); }
    .dtp-time-colon {
      font-family: var(--mono);
      font-size: 13px;
      font-weight: 700;
      color: var(--tertiary);
      padding: 0 1px;
      user-select: none;
    }
    .dtp-eod-btn {
      height: 32px;
      padding: 0 9px;
      border-radius: 10px;
      border: 0.5px solid var(--sep-strong);
      background: var(--surface-2);
      color: var(--secondary);
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 650;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), border-color 140ms var(--ease-out), transform 100ms var(--ease-out);
    }
    .dtp-eod-btn:active { transform: scale(0.95); }
    .dtp-eod-btn.active {
      background: var(--accent-tint);
      border-color: rgba(0, 113, 227, 0.36);
      color: var(--accent);
    }
    .dtp-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 10px;
      border-top: 0.5px solid var(--sep);
    }
    .filter-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.5fr) auto;
      gap: 10px;
      align-items: center;
      margin-bottom: 14px;
    }
    .lic-row {
      display: grid;
      grid-template-columns: minmax(230px, 1.6fr) minmax(170px, 1fr) minmax(150px, 0.9fr) auto;
      gap: 12px;
      align-items: center;
      padding: 15px 20px;
      border-bottom: 0.5px solid var(--sep);
      transition: background-color 150ms var(--ease-out);
    }
    .lic-row:last-child { border-bottom: 0; }
    .order-filter-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.3fr) auto;
      gap: 10px;
      align-items: center;
      margin-bottom: 14px;
    }
    .order-row, .delivery-row {
      display: grid;
      grid-template-columns: minmax(230px, 1.5fr) minmax(170px, 1.1fr) minmax(150px, 0.9fr) auto;
      gap: 12px;
      align-items: center;
      padding: 15px 20px;
      border-bottom: 0.5px solid var(--sep);
      transition: background-color 150ms var(--ease-out);
    }
    .order-row:last-child, .delivery-row:last-child { border-bottom: 0; }
    .fulfill-panel {
      margin-top: 16px;
      padding: 16px;
      border-radius: 16px;
      background: var(--surface-2);
      border: 0.5px solid var(--sep);
      display: grid;
      gap: 14px;
    }
    .fulfill-panel[hidden] { display: none; }
    .fulfill-panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .fulfill-switch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      border-radius: 12px;
      background: var(--surface);
      border: 0.5px solid var(--sep);
    }
    .fulfill-secret-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 12px 14px;
      border-radius: 12px;
      background: var(--surface);
      border: 0.5px solid var(--sep);
    }
    .callout-warn {
      padding: 12px 14px;
      border-radius: 12px;
      background: var(--orange-tint);
      border: 0.5px solid rgba(255, 149, 0, 0.28);
      color: var(--label);
      font-size: 13px;
      line-height: 1.55;
    }
    .callout-err {
      padding: 10px 14px;
      border-radius: 12px;
      background: var(--red-tint);
      border: 0.5px solid rgba(255, 59, 48, 0.28);
      color: var(--red);
      font-size: 13px;
      line-height: 1.5;
      margin-top: 14px;
    }
    .callout-err[hidden] { display: none; }
    .secret-box {
      margin-top: 12px;
      padding: 12px 14px;
      border-radius: 12px;
      background: var(--surface-2);
      border: 0.5px solid var(--sep-strong);
      font-family: var(--mono);
      font-size: 13px;
      line-height: 1.55;
      word-break: break-all;
      user-select: all;
    }
    .key-line { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .meta { color: var(--secondary); font-size: 12.5px; }

    /* Check row */
    .check-row {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      margin-top: 8px;
      font-size: 13px;
      color: var(--secondary);
      cursor: pointer;
      user-select: none;
    }
    .check-row input { width: 16px; height: 16px; accent-color: var(--accent); }

    /* Skeleton & Empty States */
    .skeleton-wrap { padding: 16px 20px; display: grid; gap: 10px; }
    .skel {
      height: 52px;
      border-radius: 14px;
      background: linear-gradient(90deg, var(--surface-2) 25%, var(--surface-3) 50%, var(--surface-2) 75%);
      background-size: 200% 100%;
      animation: shimmer 1.2s linear infinite;
    }
    .empty-state {
      padding: 40px 20px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 8px;
    }
    .empty-ico {
      width: 48px;
      height: 48px;
      border-radius: 15px;
      display: grid;
      place-items: center;
      background: var(--surface-2);
      border: 0.5px solid var(--sep);
      color: var(--tertiary);
      margin-bottom: 4px;
    }
    .empty-ico svg { width: 22px; height: 22px; }
    .empty-title { font-size: 15px; font-weight: 650; }

    /* Login Shell */
    .login-shell {
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: 24px 16px;
    }
    .login-top-toggle {
      position: fixed;
      top: calc(16px + env(safe-area-inset-top));
      right: calc(16px + env(safe-area-inset-right));
      z-index: 20;
    }
    .login-bezel { width: min(432px, 100%); animation: springReveal 460ms var(--ease-apple) both; }
    .login-card { padding: 34px 30px 30px; }
    .login-card.shake { animation: shake 300ms var(--ease-out); }
    .login-head { display: flex; flex-direction: column; align-items: center; text-align: center; margin-bottom: 26px; }
    .login-head .brand-mark { width: 56px; height: 56px; border-radius: 17px; margin-bottom: 16px; }
    .login-head .brand-mark svg { width: 26px; height: 26px; }
    .login-head h1 { margin: 0 0 6px; font-size: 23px; font-weight: 700; letter-spacing: -0.025em; }
    .pass-wrap { position: relative; display: flex; align-items: center; }
    .pass-wrap .ctl { padding-right: 46px; height: 46px; }
    .eye-btn {
      position: absolute;
      right: 6px;
      width: 34px;
      height: 34px;
      border: 0;
      border-radius: 9px;
      display: grid;
      place-items: center;
      background: transparent;
      color: var(--secondary);
      cursor: pointer;
      transition: background-color 150ms var(--ease-out), color 150ms var(--ease-out);
    }
    .eye-btn svg { width: 18px; height: 18px; }
    .login-err {
      margin-top: 12px;
      padding: 10px 14px;
      border-radius: 12px;
      background: var(--red-tint);
      color: var(--red);
      font-size: 13px;
      font-weight: 550;
    }

    /* Apple Dynamic Island Toast (Top-Center Floating Pill) */
    .island-toast {
      position: fixed;
      top: calc(14px + env(safe-area-inset-top));
      left: 50%;
      z-index: 100;
      display: inline-flex;
      align-items: center;
      gap: 10px;
      max-width: min(92vw, 480px);
      padding: 10px 18px 10px 12px;
      border-radius: 999px;
      background: rgba(18, 19, 24, 0.90);
      backdrop-filter: blur(22px) saturate(180%);
      -webkit-backdrop-filter: blur(22px) saturate(180%);
      border: 0.5px solid rgba(255, 255, 255, 0.16);
      box-shadow: 0 18px 44px -10px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.14);
      color: #F8FAFC;
      font-size: 13.5px;
      font-weight: 600;
      pointer-events: none;
      opacity: 0;
      transform: translate3d(-50%, -28px, 0) scale(0.86);
      filter: blur(4px);
      touch-action: none;
      will-change: transform, opacity;
      transition: opacity 220ms var(--ease-out), filter 220ms var(--ease-out);
    }
    .island-toast.visible {
      pointer-events: auto;
      opacity: 1;
      filter: blur(0);
    }
    .island-dot {
      width: 22px;
      height: 22px;
      border-radius: 999px;
      display: grid;
      place-items: center;
      background: rgba(48, 209, 88, 0.20);
      color: #30D158;
      flex-shrink: 0;
    }
    .island-dot svg { width: 13px; height: 13px; }
    .island-toast.err .island-dot { background: rgba(255, 69, 58, 0.22); color: #FF453A; }

    /* Apple Sheet Modals with Drag-to-Dismiss Grabber */
    dialog.sheet {
      width: min(540px, calc(100vw - 24px));
      padding: 6px;
      border: 0.5px solid var(--sep-strong);
      border-radius: 28px;
      background: var(--bezel-bg);
      backdrop-filter: blur(24px) saturate(180%);
      -webkit-backdrop-filter: blur(24px) saturate(180%);
      color: var(--label);
      box-shadow: var(--shadow-sheet);
      overflow: visible;
      opacity: 1;
      transform: translate3d(0, 0, 0) scale(1);
      filter: blur(0);
      transition: opacity 220ms var(--ease-out), transform 340ms var(--ease-apple), filter 240ms var(--ease-out), display 240ms allow-discrete, overlay 240ms allow-discrete;
    }
    @starting-style {
      dialog.sheet[open] {
        opacity: 0;
        transform: translate3d(0, 26px, 0) scale(0.94);
        filter: blur(6px);
      }
    }
    dialog.sheet::backdrop {
      background: rgba(8, 10, 15, 0.44);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      transition: opacity 240ms var(--ease-out);
    }
    .sheet-core {
      border-radius: 22px;
      background: var(--surface);
      border: 0.5px solid var(--sep);
      box-shadow: inset 0 1px 0 var(--specular);
      overflow: hidden;
    }
    .sheet-grab-zone {
      display: flex;
      justify-content: center;
      padding: 10px 0 4px;
      cursor: grab;
      touch-action: none;
    }
    .sheet-grab-zone:active { cursor: grabbing; }
    .sheet-grabber {
      width: 40px;
      height: 4.5px;
      border-radius: 999px;
      background: var(--sep-strong);
    }
    .sheet-h {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 8px 20px 14px;
      border-bottom: 0.5px solid var(--sep);
    }
    .sheet-h h3 { margin: 0; font-size: 17px; font-weight: 700; letter-spacing: -0.02em; }
    .sheet-b { padding: 18px 20px; max-height: 68dvh; overflow-y: auto; }
    .sheet-f {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      padding: 14px 20px;
      border-top: 0.5px solid var(--sep);
      background: var(--surface-2);
    }
    .act-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 12px 14px;
      border-radius: 14px;
      background: var(--surface-2);
      border: 0.5px solid var(--sep);
      margin-bottom: 8px;
    }

    a:focus-visible, button:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }

    @media (hover: hover) and (pointer: fine) {
      .ctl:hover:not(:focus):not([readonly]) { border-color: var(--ctl-hover); }
      .money-group:hover:not(:focus-within) { border-color: var(--ctl-hover); }
      .btn.primary:hover { background: var(--accent-hover); }
      .btn.secondary:hover { background: var(--surface-3); }
      .btn.ghost:hover { background: var(--surface-2); color: var(--label); }
      .btn-bib:hover .bib-orb { transform: translate(2px, -1px) scale(1.07); }
      .plan-card:hover { transform: translateY(-2px); border-color: var(--sep-strong); }
      .proj-row:hover { background: var(--surface-2); }
      .lic-row:hover { background: var(--surface-2); }
      .order-row:hover, .delivery-row:hover { background: var(--surface-2); }
      .disclosure-btn:hover { background: var(--surface-3); }
      .eye-btn:hover { background: var(--surface-3); color: var(--label); }
      .dtp-preset-btn:hover:not(.active) { color: var(--label); background: var(--surface-3); }
      .dtp-nav-btn:hover { background: var(--surface-3); border-color: var(--sep-strong); }
      .dtp-ym-btn:hover { background: var(--surface-2); }
      .dtp-day:hover:not(:disabled):not(.is-selected) { background: var(--surface-2); }
      .dtp-ym-cell:hover:not(:disabled):not(.is-selected) { background: var(--surface-3); }
      .dtp-eod-btn:hover:not(.active) { background: var(--surface-3); color: var(--label); }
      .dtp-time-sel:hover { background: var(--surface-3); }
    }

    @media (max-width: 1040px) {
      .bento-hero { grid-template-columns: 1fr; }
      .matrix-layout { grid-template-columns: 1fr; }
      .preview-sticky { position: static; }
      .workspace { grid-template-columns: 1fr; }
      .issue-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .issue-grid > button { grid-column: 1 / -1; }
      .filter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .order-filter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .order-row, .delivery-row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
    }
    @media (max-width: 900px) {
      .island-center .seg-btn { padding: 0 11px; font-size: 13px; }
    }
    @media (max-width: 720px) {
      .island-nav { grid-template-columns: 1fr auto; border-radius: 22px; padding: 10px 12px; }
      .island-center { grid-column: 1 / -1; order: 3; width: 100%; }
      .island-center .seg { width: 100%; display: grid; }
      .kpi-grid { grid-template-columns: 1fr; }
      .custom-grid, .form-grid, .issue-grid, .filter-grid, .order-filter-grid, .lic-row, .order-row, .delivery-row { grid-template-columns: 1fr; }
    }
    @media (max-width: 640px) {
      .dtp-backdrop {
        background: rgba(8, 10, 15, 0.40);
        backdrop-filter: blur(6px);
        -webkit-backdrop-filter: blur(6px);
      }
      .dtp-popover {
        top: 50% !important;
        left: 50% !important;
        transform-origin: center center !important;
        transform: translate3d(-50%, calc(-50% + 14px), 0) scale(0.94);
      }
      .dtp-popover.open, .dtp-popover.above.open {
        transform: translate3d(-50%, -50%, 0) scale(1);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 120ms !important;
      }
      .app-stage.stage-receded { transform: none; }
      .dtp-popover { filter: none !important; }
    }
    @media (prefers-reduced-transparency: reduce) {
      .island-nav, .island-toast, dialog.sheet, .dtp-popover { backdrop-filter: none; -webkit-backdrop-filter: none; background: var(--surface); }
      .island-toast { background: #141519; }
    }
    @media (prefers-contrast: more) {
      :root { --sep: rgba(22, 23, 26, 0.28); --ctl-border: rgba(22, 23, 26, 0.42); }
    }

    @keyframes springReveal {
      from { opacity: 0; transform: translateY(16px) scale(0.975); filter: blur(3px); }
      to { opacity: 1; transform: none; filter: blur(0); }
    }
    @keyframes viewMorph {
      from { opacity: 0; transform: translateY(10px) scale(0.99); filter: blur(2.5px); }
      to { opacity: 1; transform: none; filter: blur(0); }
    }
    @keyframes shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
    @keyframes spin { to { transform: rotate(360deg); } }
    @keyframes shake {
      0%, 100% { transform: translateX(0); }
      22% { transform: translateX(-7px); }
      52% { transform: translateX(6px); }
      78% { transform: translateX(-3px); }
    }
    .morph-pulse { animation: fieldMorph 220ms var(--ease-apple); }
    @keyframes fieldMorph {
      0% { opacity: 0.52; filter: blur(2px); transform: scale(0.988); }
      100% { opacity: 1; filter: blur(0); transform: scale(1); }
    }
  </style>
</head>
<body>
  <div class="island-toast" id="islandToast" role="status" aria-live="polite">
    <span class="island-dot" id="islandDot">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-6.2"/></svg>
    </span>
    <span id="islandText"></span>
  </div>

  <div class="app-stage" id="appStage">
    ${authenticated ? managementMarkup() : loginMarkup()}
  </div>

  ${authenticated ? modalsMarkup() : ''}
  ${authenticated ? managementScript() : loginScript()}
</body>
</html>`
}

function loginMarkup(): string {
  return `<button class="btn secondary icon-only login-top-toggle" id="themeToggle" type="button" aria-label="切换亮暗主题" title="切换亮暗主题"></button>
  <main class="login-shell">
    <div class="bezel login-bezel">
      <section class="bezel-core login-card" id="loginCard">
        <div class="login-head">
          <div class="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h4"/></svg>
          </div>
          <h1>支付与授权控制台</h1>
          <p class="meta" style="margin:0">输入 ADMIN_SECRET 管理项目定价、授权密钥与设备激活</p>
        </div>
        <form id="loginForm" style="display:grid;gap:14px">
          <div class="field">
            <label class="field-label" for="secretInput"><span>管理员密钥</span><span class="field-opt">ADMIN_SECRET</span></label>
            <div class="pass-wrap">
              <input class="ctl" id="secretInput" type="password" autocomplete="current-password" placeholder="请输入管理员密钥" required autofocus>
              <button class="eye-btn" id="toggleEye" type="button" aria-label="显示或隐藏密钥">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5z"/><circle cx="10" cy="10" r="2.2"/></svg>
              </button>
            </div>
          </div>
          <button class="btn primary btn-bib full" id="loginSubmit" type="submit">
            <span id="loginBtnLabel">进入控制台</span>
            <span class="bib-orb"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8h9M9 4.5L12.5 8 9 11.5"/></svg></span>
          </button>
          <div class="login-err" id="loginErr" hidden role="alert"></div>
        </form>
      </section>
    </div>
  </main>`
}

function managementMarkup(): string {
  return `<div class="island-wrap">
    <header class="island-nav">
      <div class="brand">
        <div class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h4"/></svg>
        </div>
        <span class="brand-title">支付与授权控制台</span>
        <span class="brand-tag">v2</span>
      </div>

      <div class="island-center">
        <div class="seg pill" id="mainTabs" role="tablist">
          <span class="seg-thumb" aria-hidden="true"></span>
          <button class="seg-btn active" data-tab="products" role="tab" aria-selected="true" type="button">项目与定价</button>
          <button class="seg-btn" data-tab="licenses" role="tab" aria-selected="false" type="button">授权密钥</button>
          <button class="seg-btn" data-tab="orders" role="tab" aria-selected="false" type="button">订单与履约</button>
          <button class="seg-btn" data-tab="donations" role="tab" aria-selected="false" type="button">赞赏记录</button>
        </div>
      </div>

      <div class="nav-right">
        <button class="btn ghost icon-only" id="themeToggle" type="button" aria-label="切换亮暗主题" title="切换亮暗主题"></button>
        <button class="btn ghost icon-only" id="refreshBtn" type="button" aria-label="刷新全部数据" title="刷新全部数据">
          <svg id="refreshIcon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 9a5.5 5.5 0 1 1-1.4-3.7"/><path d="M14.5 3.5v2.7h-2.7"/></svg>
        </button>
        <button class="btn danger sm pill" id="logoutBtn" type="button">退出</button>
      </div>
    </header>
  </div>

  <main class="page">
    <!-- Asymmetric Bento Spotlight Band -->
    <section class="bento-hero" aria-label="核心概览">
      <div class="spotlight-shell">
        <div class="spotlight-card" id="spotlightCard">
          <div class="spot-top">
            <div>
              <div class="spot-pill"><span class="spot-dot" id="spotDot"></span><span id="spotBadge">平台就绪</span></div>
              <h1 class="spot-title" id="spotTitle">正在加载项目...</h1>
              <div class="spot-sub num" id="spotSub">支持直接填写价格调用 Stripe API 自动生成 Price ID</div>
            </div>
          </div>
          <div class="spot-actions" id="spotActions">
            <button class="btn btn-bib light-pill" id="spotPrimaryBtn" type="button">
              <span>+ 新建收款项目</span>
              <span class="bib-orb"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3.5v9M3.5 8h9"/></svg></span>
            </button>
          </div>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="bezel-sm">
          <div class="bezel-core kpi-tile" style="--i:1">
            <div class="kpi-icon blue"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 10h18"/></svg></div>
            <div>
              <div class="kpi-val" id="kpiProducts">0</div>
              <div class="kpi-lbl">已接入项目</div>
              <div class="kpi-meta num" id="kpiPlansMeta">0 个启用套餐</div>
            </div>
          </div>
        </div>
        <div class="bezel-sm">
          <div class="bezel-core kpi-tile" style="--i:2">
            <div class="kpi-icon green"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5.5c0 4.6-3 8.4-7 9.5-4-1.1-7-4.9-7-9.5V6l7-3z"/><path d="M9 12.2l2 2 4-4"/></svg></div>
            <div>
              <div class="kpi-val" id="kpiLicenses">0</div>
              <div class="kpi-lbl">活跃授权密钥</div>
              <div class="kpi-meta">实时同步订阅/退款</div>
            </div>
          </div>
        </div>
        <div class="bezel-sm">
          <div class="bezel-core kpi-tile" style="--i:3">
            <div class="kpi-icon orange"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19.5 12.6L12 20l-7.5-7.4a5 5 0 0 1 7.5-6.6 5 5 0 0 1 7.5 6.6z"/></svg></div>
            <div>
              <div class="kpi-val" id="kpiDonations">0</div>
              <div class="kpi-lbl">赞赏入账笔数</div>
              <div class="kpi-meta">支持一次性与月度赞助</div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- View 1: Projects & Direct Pricing -->
    <section class="view" id="view-products" role="tabpanel">
      <div class="workspace">
        <div class="bezel">
          <div class="bezel-core">
            <div class="panel-h">
              <h2>全部项目</h2>
              <button class="btn primary xs pill" id="newProductBtn" type="button">+ 新建</button>
            </div>
            <div class="proj-list-wrap" id="projListWrap">
              <div class="proj-spring-pill" id="projSpringPill" aria-hidden="true"></div>
              <div class="proj-list" id="productList"></div>
            </div>
          </div>
        </div>

        <div class="bezel">
          <div class="bezel-core">
            <div class="panel-h">
              <div>
                <h2 id="detailStageTitle">套餐与定价</h2>
                <div class="meta" id="detailStageSub" style="margin-top:2px">选择左侧项目或新建一个项目开始定价</div>
              </div>
              <div class="seg compact" id="detailSubTabs" role="tablist" hidden>
                <span class="seg-thumb" aria-hidden="true"></span>
                <button class="seg-btn active" data-subtab="plans" role="tab" aria-selected="true" type="button">套餐与定价</button>
                <button class="seg-btn" data-subtab="settings" role="tab" aria-selected="false" type="button">项目设置</button>
              </div>
            </div>

            <!-- Sub-view A: Apple Switch Pricing Matrix (Default Star!) -->
            <div class="panel-b" id="subview-plans" hidden>
              <div class="callout-warn" id="apiOnlyPlansBanner" hidden style="margin-bottom:14px">
                当前项目已开启「仅 API 结账（隐藏公开页）」，所有套餐均不会对外公开展示，公开购买链接也将返回 403/404。
              </div>
              <div class="matrix-toolbar">
                <div>
                  <div style="font-size:15px;font-weight:700;letter-spacing:-0.015em">定价档位开关</div>
                  <div class="meta">打开要售卖的档位并设价，不想按周或按季直接保持关闭即可</div>
                </div>
                <div class="matrix-toolbar-right">
                  <select class="ctl" id="matrixDefaultCurrency" aria-label="新建档位默认币种" style="width:118px;height:36px;font-size:13px;padding:0 30px 0 11px">
                    <option value="usd">默认 USD $</option>
                    <option value="cny">默认 CNY ¥</option>
                    <option value="hkd">默认 HKD</option>
                    <option value="eur">默认 EUR €</option>
                    <option value="gbp">默认 GBP £</option>
                    <option value="jpy">默认 JPY ¥</option>
                    <option value="sgd">默认 SGD</option>
                    <option value="twd">默认 TWD</option>
                  </select>
                  <button class="btn secondary sm pill" id="openCustomPlanBtn" type="button">+ 自定义套餐 / 绑定 Price ID</button>
                </div>
              </div>

              <div class="matrix-layout">
                <div>
                  <div class="tier-list" id="tierMatrix"></div>

                  <div class="matrix-save-bar" id="matrixSaveBar">
                    <div class="matrix-save-status">
                      <span class="dirty-dot" aria-hidden="true"></span>
                      <span id="matrixSaveSummary">打开上方任意开关即可配置对应定价</span>
                    </div>
                    <div class="matrix-save-actions">
                      <button class="btn secondary sm" id="revertMatrixBtn" type="button" hidden>撤销改动</button>
                      <button class="btn primary btn-bib sm" id="saveMatrixBtn" type="button" disabled style="height:40px">
                        <span id="saveMatrixBtnLabel">保存定价方案</span>
                        <span class="bib-orb" style="width:28px;height:28px"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-6.2"/></svg></span>
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Live Buyer Page Preview (Shows ONLY enabled tiers!) -->
                <div class="preview-sticky">
                  <div class="preview-shell">
                    <div class="preview-card" id="matrixPreviewCard">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                        <div class="preview-eyebrow">买家定价页实时预览</div>
                        <span class="badge blue num" id="previewEnabledCount">0 个上架</span>
                      </div>
                      <div class="preview-tier-list" id="matrixPreviewList"></div>
                      <div class="preview-note">右侧仅显示已打开开关的档位。关闭的档位不会展示在买家落地页，也不会产生多余 Stripe Price。</div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Extra Custom Plans Section -->
              <div class="custom-section" id="customPlansWrap" hidden>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
                  <div>
                    <div style="font-size:15px;font-weight:700">其他自定义套餐</div>
                    <div class="meta">独立于 5 档标准矩阵之外的扩展或绑定套餐</div>
                  </div>
                </div>
                <div class="custom-grid" id="customPlanList"></div>
              </div>
            </div>

            <!-- Sub-view B: Project Settings (Also used for Create Project) -->
            <div class="panel-b" id="subview-settings">
              <form id="productForm">
                <input type="hidden" name="kind" id="prodKindInput" value="license">
                <input type="hidden" name="active" id="prodActiveInput" value="1">
                <input type="hidden" name="public_checkout" id="prodPublicInput" value="1">

                <div class="form-grid">
                  <div class="field">
                    <label class="field-label" for="prodId"><span>项目 ID</span><span class="field-opt">URL Slug</span></label>
                    <input class="ctl mono" id="prodId" name="id" placeholder="icloud-bili" required>
                    <span class="field-hint">仅支持小写字母、数字与短横线，创建后不可更改</span>
                  </div>
                  <div class="field">
                    <label class="field-label" for="prodName"><span>显示名称</span><span class="field-opt">必填</span></label>
                    <input class="ctl" id="prodName" name="name" placeholder="Bilibili 视频下载 Pro" required>
                  </div>
                  <div class="field">
                    <span class="field-label"><span>项目类型</span><span class="field-opt">计费模型</span></span>
                    <div class="seg full" id="prodKindSeg" role="group" aria-label="项目类型">
                      <span class="seg-thumb" aria-hidden="true"></span>
                      <button type="button" class="seg-btn active" data-kind="license">授权密钥</button>
                      <button type="button" class="seg-btn" data-kind="digital">数字直付</button>
                      <button type="button" class="seg-btn" data-kind="donation">赞赏支持</button>
                    </div>
                  </div>
                  <div class="field" id="prodPrefixField">
                    <label class="field-label" for="prodPrefix"><span>密钥前缀</span><span class="field-opt">最多 8 位</span></label>
                    <input class="ctl mono" id="prodPrefix" name="key_prefix" placeholder="BILI" maxlength="8">
                  </div>
                  <div class="field full">
                    <span class="field-label"><span>结账可见性（Public Checkout）</span><span class="field-opt">隐藏后需 Bearer 履约密钥下单</span></span>
                    <div class="seg full" id="prodPublicSeg" role="group" aria-label="结账可见性">
                      <span class="seg-thumb" aria-hidden="true"></span>
                      <button type="button" class="seg-btn active" data-public="1">公开页面与接口可购</button>
                      <button type="button" class="seg-btn" data-public="0">仅 API 结账（隐藏 /p/ 页面）</button>
                    </div>
                    <span class="field-hint" id="prodPublicHint">切换为「仅 API 结账」前，请先在下方的履约配置生成履约密钥；公开访问 /p/:productId 将返回 404，仅允许带 Authorization: Bearer 密钥调用 POST /v1/checkout-sessions。</span>
                  </div>
                </div>

                <div class="fulfill-panel" id="digitalFulfillmentPanel" hidden>
                  <div class="fulfill-panel-head">
                    <div>
                      <div style="font-size:14px;font-weight:700">外部履约配置</div>
                      <div class="meta">适用于由下游业务系统（如 ShopAnything）交付资源的数字直付商品</div>
                    </div>
                    <span class="badge blue">Digital 直付</span>
                  </div>
                  <div class="fulfill-switch-row">
                    <div>
                      <div style="font-size:13.5px;font-weight:600">发送平台购买确认邮件</div>
                      <div class="meta">若下游系统已发送含下载链接的邮件，建议保持关闭以避免重复发信</div>
                    </div>
                    <label class="ios-switch" aria-label="发送平台购买确认邮件">
                      <input type="checkbox" id="prodSendBuyerEmail" name="send_buyer_email">
                      <span class="ios-track"><span class="ios-knob"></span></span>
                    </label>
                  </div>
                  <div class="form-grid">
                    <div class="field full">
                      <label class="field-label" for="prodFulfillmentWebhookUrl"><span>履约 Webhook URL</span><span class="field-opt">HTTPS</span></label>
                      <input class="ctl mono" id="prodFulfillmentWebhookUrl" name="fulfillment_webhook_url" placeholder="https://shop.example.com/api/billing/webhook">
                      <span class="field-hint">支付、退款、争议与订阅生命周期事件将通过 HMAC-SHA256 签名推送到此地址</span>
                    </div>
                    <div class="field full">
                      <label class="field-label" for="prodFulfillmentRedirectUrl"><span>履约成功回跳 URL</span><span class="field-opt">可选占位符</span></label>
                      <input class="ctl mono" id="prodFulfillmentRedirectUrl" name="fulfillment_redirect_url" placeholder="https://shop.example.com/done?sid={session_id}&amp;oid={order_id}&amp;item={external_item_id}">
                      <span class="field-hint">支持 {session_id}、{order_id}、{external_item_id} 模板变量</span>
                    </div>
                  </div>
                  <div class="fulfill-secret-row">
                    <div>
                      <div class="key-line">
                        <span style="font-size:13.5px;font-weight:600">履约签名密钥</span>
                        <span class="badge orange" id="fulfillmentSecretStatus">未配置</span>
                      </div>
                      <div class="meta" id="fulfillmentSecretHint" style="margin-top:3px">用于 Webhook HMAC-SHA256 签名与过渡期兼容鉴权</div>
                    </div>
                    <button class="btn secondary sm" id="fulfillmentSecretBtn" type="button">生成履约密钥</button>
                  </div>
                </div>

                <div class="fulfill-secret-row" style="margin-bottom:14px">
                  <div>
                    <div class="key-line">
                      <span style="font-size:13.5px;font-weight:600">独立 API Key</span>
                      <span class="badge orange" id="productApiKeyStatus">未配置</span>
                    </div>
                    <div class="meta" id="productApiKeyHint" style="margin-top:3px">用于 POST /v1/checkout-sessions、订单 Pull 与状态查询鉴权</div>
                  </div>
                  <button class="btn secondary sm" id="productApiKeyBtn" type="button">生成 API Key</button>
                </div>

                <!-- Smooth Spring Accordion for Advanced Project Settings -->
                <button class="disclosure-btn" id="advToggleBtn" type="button" aria-expanded="false">
                  <span>高级配置（跨域来源、发件人、设备上限、支付回跳激活模板）</span>
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4"/></svg>
                </button>
                <div class="accordion" id="advSettingsAccordion">
                  <div class="accordion-inner">
                    <div class="form-grid" style="padding-top:16px">
                      <div class="field full">
                        <label class="field-label" for="prodOrigins"><span>允许的来源 Allowed Origins</span><span class="field-opt">逗号分隔或 *</span></label>
                        <input class="ctl mono" id="prodOrigins" name="allowed_origins" placeholder="https://app.example.com, chrome-extension://xxx">
                      </div>
                      <div class="field">
                        <label class="field-label" for="prodFromName"><span>邮件发件人名称</span><span class="field-opt">可选</span></label>
                        <input class="ctl" id="prodFromName" name="from_name" placeholder="默认使用项目名称">
                      </div>
                      <div class="field">
                        <label class="field-label" for="prodSupport"><span>售后支持邮箱</span><span class="field-opt">可选</span></label>
                        <input class="ctl" id="prodSupport" name="support_email" placeholder="support@example.com">
                      </div>
                      <div class="field" id="prodMaxActField">
                        <label class="field-label" for="prodMaxAct"><span>默认最大激活设备</span><span class="field-opt">留空不限</span></label>
                        <input class="ctl num" id="prodMaxAct" name="max_activations" type="number" min="1" max="1000" placeholder="不限制">
                      </div>
                      <div class="field">
                        <span class="field-label"><span>项目状态</span><span class="field-opt">公开访问开关</span></span>
                        <div class="seg full" id="prodActiveSeg" role="group" aria-label="项目状态">
                          <span class="seg-thumb" aria-hidden="true"></span>
                          <button type="button" class="seg-btn active" data-active="1">启用中</button>
                          <button type="button" class="seg-btn" data-active="0">已停用</button>
                        </div>
                      </div>
                      <div class="field full" id="prodRedirectField">
                        <label class="field-label" for="prodRedirect"><span>回跳激活模板</span><span class="field-opt">支持 {{key}}</span></label>
                        <input class="ctl mono" id="prodRedirect" name="activation_redirect_template" placeholder="shortcuts://run-shortcut?name=bilibili&amp;input=text&amp;text=ACTIVATE:{{key}}">
                      </div>
                    </div>
                  </div>
                </div>

                <div class="callout-err" id="productFormError" role="alert" hidden></div>

                <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-top:20px;padding-top:16px;border-top:0.5px solid var(--sep)">
                  <button class="btn danger sm" id="deactivateProductBtn" type="button" hidden>停用此项目</button>
                  <button class="btn primary btn-bib" id="saveProductBtn" type="submit" style="margin-left:auto">
                    <span id="saveProductBtnLabel">保存项目配置</span>
                    <span class="bib-orb"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-6.2"/></svg></span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- View 2: Licenses -->
    <section class="view" id="view-licenses" role="tabpanel" hidden>
      <div class="bezel" style="margin-bottom:16px">
        <div class="bezel-core">
          <div class="panel-h"><h2>手动签发授权密钥</h2></div>
          <div class="panel-b">
            <form id="issueForm" class="issue-grid">
              <div class="field">
                <label class="field-label" for="issueProductSelect"><span>所属项目</span></label>
                <select class="ctl" name="productId" id="issueProductSelect" required></select>
              </div>
              <div class="field">
                <label class="field-label" for="issuePlanCode"><span>套餐代码</span><span class="field-opt" id="issuePlanCycleHint">按套餐自动</span></label>
                <select class="ctl" name="planCode" id="issuePlanCode"></select>
              </div>
              <div class="field">
                <label class="field-label" for="issueEmail"><span>接收邮箱</span></label>
                <input class="ctl" id="issueEmail" name="email" type="email" placeholder="user@example.com" required>
              </div>
              <div class="field">
                <label class="field-label" for="issueExpiresTrigger"><span>到期时间</span><span class="field-opt" id="issueExpiresHint">留空终身</span></label>
                <input type="hidden" id="issueExpires" name="expiresAt" value="">
                <button type="button" class="ctl dtp-trigger is-lifetime" id="issueExpiresTrigger" aria-haspopup="dialog" aria-expanded="false" aria-controls="issueDatePopover">
                  <span class="dtp-trigger-main">
                    <span class="dtp-ico" id="issueExpiresIco" aria-hidden="true"></span>
                    <span class="dtp-date-text num" id="issueExpiresDateText">终身有效</span>
                    <span class="dtp-time-chip" id="issueExpiresTimeChip">永不过期</span>
                  </span>
                  <svg class="dtp-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.2L8 9.8l3.5-3.6"/></svg>
                </button>
              </div>
              <button class="btn primary" id="issueSubmitBtn" type="submit">签发密钥</button>
            </form>
            <div class="issue-expiry-bar" id="issueExpiryBar" hidden>
              <div class="issue-expiry-info">
                <span class="badge blue" id="issueExpiryBadge">按套餐自动</span>
                <span id="issueExpirySummary" class="num">选择套餐后将自动计算到期时间</span>
              </div>
              <div class="issue-expiry-actions">
                <button type="button" class="btn secondary xs pill" id="issueResetExpiryBtn" hidden>按套餐重算</button>
                <button type="button" class="btn ghost xs pill" id="issueLifetimeBtn" hidden>设为终身</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="filter-grid">
        <select class="ctl" id="licFilterProduct" aria-label="按项目筛选"><option value="">全部项目</option></select>
        <select class="ctl" id="licFilterStatus" aria-label="按状态筛选">
          <option value="">全部状态</option>
          <option value="active">活跃 (active)</option>
          <option value="past_due">逾期 (past_due)</option>
          <option value="revoked">已撤销 (revoked)</option>
          <option value="refunded">已退款 (refunded)</option>
          <option value="expired">已过期 (expired)</option>
        </select>
        <input class="ctl" id="licFilterEmail" placeholder="输入邮箱搜索（回车查询）">
        <button class="btn secondary" id="licSearchBtn" type="button">筛选</button>
      </div>

      <div class="bezel">
        <div class="bezel-core" id="licenseList"></div>
      </div>
    </section>

    <!-- View 3: Orders & Fulfillments -->
    <section class="view" id="view-orders" role="tabpanel" hidden>
      <div class="order-filter-grid">
        <select class="ctl" id="orderFilterProduct" aria-label="按项目筛选"><option value="">全部项目</option></select>
        <select class="ctl" id="orderFilterStatus" aria-label="按订单状态筛选">
          <option value="">全部订单状态</option>
          <option value="paid">已支付 (paid)</option>
          <option value="past_due">逾期 (past_due)</option>
          <option value="partially_refunded">部分退款 (partially_refunded)</option>
          <option value="refunded">已退款 (refunded)</option>
          <option value="disputed">争议 (disputed)</option>
          <option value="expired">已过期 (expired)</option>
        </select>
        <select class="ctl" id="orderFilterFulfillmentStatus" aria-label="按履约状态筛选">
          <option value="">全部履约状态</option>
          <option value="pending">待投递 (pending)</option>
          <option value="delivered">已投递 (delivered)</option>
          <option value="failed">投递失败 (failed)</option>
          <option value="not_applicable">无需履约 (not_applicable)</option>
        </select>
        <input class="ctl" id="orderFilterEmail" placeholder="输入买家邮箱（回车查询）">
        <button class="btn secondary" id="orderSearchBtn" type="button">筛选</button>
      </div>

      <div class="bezel" style="margin-bottom:16px">
        <div class="bezel-core">
          <div class="panel-h">
            <h2>订单列表</h2>
            <span class="meta num" id="ordersCountMeta"></span>
          </div>
          <div id="orderList"></div>
        </div>
      </div>

      <div class="bezel">
        <div class="bezel-core">
          <div class="panel-h">
            <h2>履约投递记录</h2>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
              <select class="ctl" id="deliveryFilterStatus" aria-label="按投递状态筛选" style="width:auto;height:34px;font-size:12.5px;padding:0 28px 0 10px">
                <option value="">全部投递状态</option>
                <option value="pending">待投递 (pending)</option>
                <option value="delivered">已投递 (delivered)</option>
                <option value="failed">投递失败 (failed)</option>
              </select>
              <span class="meta num" id="deliveriesCountMeta"></span>
            </div>
          </div>
          <div id="fulfillmentDeliveryList"></div>
        </div>
      </div>
    </section>

    <!-- View 4: Donations -->
    <section class="view" id="view-donations" role="tabpanel" hidden>
      <div class="bezel">
        <div class="bezel-core">
          <div class="panel-h"><h2>赞赏与赞助记录</h2></div>
          <div id="donationList"></div>
        </div>
      </div>
    </section>
  </main>`
}

function modalsMarkup(): string {
  return `<!-- Sheet 1: Confirm Destructive Action -->
  <dialog class="sheet" id="confirmDialog">
    <div class="sheet-core">
      <div class="sheet-grab-zone" data-sheet-drag><span class="sheet-grabber"></span></div>
      <div class="sheet-h">
        <h3 id="confirmTitle">确认操作</h3>
        <button class="btn secondary xs pill" type="button" data-close-dialog="confirmDialog">关闭</button>
      </div>
      <div class="sheet-b">
        <p id="confirmDesc" style="margin:0;color:var(--secondary);line-height:1.65"></p>
      </div>
      <div class="sheet-f">
        <button class="btn secondary sm" type="button" data-close-dialog="confirmDialog">取消</button>
        <button class="btn danger-solid sm" id="confirmOkBtn" type="button">确认执行</button>
      </div>
    </div>
  </dialog>

  <!-- Sheet 2: Device Activations Inspector -->
  <dialog class="sheet" id="activationsDialog">
    <div class="sheet-core">
      <div class="sheet-grab-zone" data-sheet-drag><span class="sheet-grabber"></span></div>
      <div class="sheet-h">
        <div>
          <h3>设备激活管理</h3>
          <div class="meta mono" id="actDialogKey" style="margin-top:2px"></div>
        </div>
        <button class="btn secondary xs pill" type="button" data-close-dialog="activationsDialog">关闭</button>
      </div>
      <div class="sheet-b">
        <div class="badges" style="margin-bottom:12px" id="actDialogSummary"></div>
        <div id="actDialogList"></div>
      </div>
    </div>
  </dialog>

  <!-- Sheet 3: Edit Plan & Seamless Re-pricing -->
  <dialog class="sheet" id="editPlanDialog">
    <div class="sheet-core">
      <div class="sheet-grab-zone" data-sheet-drag><span class="sheet-grabber"></span></div>
      <div class="sheet-h">
        <div>
          <h3 id="editPlanTitle">编辑与改价</h3>
          <div class="meta mono" id="editPlanSub" style="margin-top:2px"></div>
        </div>
        <button class="btn secondary xs pill" type="button" data-close-dialog="editPlanDialog">关闭</button>
      </div>
      <form id="editPlanForm">
        <div class="sheet-b">
          <div class="form-grid">
            <input type="hidden" name="planId" id="editPlanId">
            <div class="field full">
              <label class="field-label" for="editPlanName"><span>套餐名称</span></label>
              <input class="ctl" id="editPlanName" name="name" required>
            </div>
            <div class="field">
              <label class="field-label" for="editPlanMode"><span>计费方式</span></label>
              <select class="ctl" id="editPlanMode" name="mode">
                <option value="subscription">周期订阅</option>
                <option value="payment">一次买断</option>
              </select>
            </div>
            <div class="field" id="editPlanCycleWrap">
              <label class="field-label" for="editPlanCycle"><span>订阅周期</span></label>
              <select class="ctl" id="editPlanCycle" name="cycle">
                <option value="month:1">按月</option>
                <option value="month:3">按季（每 3 月）</option>
                <option value="year:1">按年</option>
                <option value="week:1">按周</option>
                <option value="day:1">按天</option>
              </select>
            </div>
            <div class="field full">
              <label class="field-label" for="editPlanAmount"><span>价格与货币</span><span class="field-opt">修改后自动生成新 Price ID</span></label>
              <div class="money-group">
                <select id="editPlanCurrency" name="currency" aria-label="货币">
                  <option value="usd">USD $</option>
                  <option value="cny">CNY ¥</option>
                  <option value="hkd">HKD HK$</option>
                  <option value="eur">EUR €</option>
                  <option value="gbp">GBP £</option>
                  <option value="jpy">JPY ¥</option>
                  <option value="sgd">SGD S$</option>
                  <option value="twd">TWD NT$</option>
                </select>
                <span class="money-div" aria-hidden="true"></span>
                <input id="editPlanAmount" name="amount" type="number" step="0.01" min="0.01" placeholder="留空保持当前价格">
              </div>
            </div>
            <div class="field">
              <label class="field-label" for="editPlanEnts"><span>权限标签</span><span class="field-opt">逗号分隔</span></label>
              <input class="ctl" id="editPlanEnts" name="entitlements" placeholder="pro, hd_4k">
            </div>
            <div class="field">
              <label class="field-label" for="editPlanMaxAct"><span>最大激活设备</span><span class="field-opt">继承项目请留空</span></label>
              <input class="ctl num" id="editPlanMaxAct" name="max_activations" type="number" min="1" max="1000" placeholder="继承项目">
            </div>
            <div class="field full">
              <label class="check-row" style="margin-top:4px">
                <input type="checkbox" id="editPlanPublic" name="is_public" checked>
                <span>对外公开展示与可购买（取消勾选则仅允许带密钥 API 调用）</span>
              </label>
            </div>
          </div>
          <p class="field-hint" style="margin-top:12px">改价时会自动调用 Stripe API 创建新的 Price ID 并无缝替换，对外结账链接保持不变。</p>
        </div>
        <div class="sheet-f">
          <button class="btn secondary sm" type="button" data-close-dialog="editPlanDialog">取消</button>
          <button class="btn primary sm" id="editPlanSubmitBtn" type="submit">保存更改</button>
        </div>
      </form>
    </div>
  </dialog>

  <!-- Sheet 4: Add Custom Plan / Bind Existing Stripe Price ID -->
  <dialog class="sheet" id="customPlanDialog">
    <div class="sheet-core">
      <div class="sheet-grab-zone" data-sheet-drag><span class="sheet-grabber"></span></div>
      <div class="sheet-h">
        <div>
          <h3>添加自定义套餐</h3>
          <div class="meta" style="margin-top:2px">创建扩展档位（如 Ultra / 团队版）或直接绑定已有 Stripe Price ID</div>
        </div>
        <button class="btn secondary xs pill" type="button" data-close-dialog="customPlanDialog">关闭</button>
      </div>
      <form id="customPlanForm">
        <div class="sheet-b">
          <input type="hidden" name="mode" id="cpModeInput" value="subscription">
          <div style="margin-bottom:16px">
            <div class="seg full compact" id="cpPriceModeSeg" role="group" aria-label="定价来源">
              <span class="seg-thumb" aria-hidden="true"></span>
              <button type="button" class="seg-btn active" data-cp-mode="auto">直接定价（自动生成）</button>
              <button type="button" class="seg-btn" data-cp-mode="manual">绑定已有 Price ID</button>
            </div>
          </div>

          <div class="form-grid">
            <div class="field">
              <label class="field-label" for="cpCode"><span>套餐代码</span><span class="field-opt">slug</span></label>
              <input class="ctl mono" id="cpCode" name="code" placeholder="ultra-yearly" required>
            </div>
            <div class="field">
              <label class="field-label" for="cpName"><span>套餐名称</span></label>
              <input class="ctl" id="cpName" name="name" placeholder="Ultra 旗舰版" required>
            </div>
            <div class="field">
              <label class="field-label" for="cpModeSel"><span>计费方式</span></label>
              <select class="ctl" id="cpModeSel" name="modeSelect">
                <option value="subscription">周期订阅</option>
                <option value="payment">一次买断</option>
              </select>
            </div>
            <div class="field" id="cpCycleWrap">
              <label class="field-label" for="cpCycle"><span>订阅周期</span></label>
              <select class="ctl" id="cpCycle" name="cycle">
                <option value="month:1">按月</option>
                <option value="month:3">按季（每 3 月）</option>
                <option value="year:1">按年</option>
                <option value="week:1">按周</option>
                <option value="day:1">按天</option>
              </select>
            </div>

            <div class="field full">
              <div class="accordion open" id="cpAutoAccordion">
                <div class="accordion-inner">
                  <label class="field-label" for="cpAmount"><span>定价与货币</span><span class="field-opt">自动生成 Stripe Price</span></label>
                  <div class="money-group">
                    <select id="cpCurrency" name="currency" aria-label="货币">
                      <option value="usd">USD $</option>
                      <option value="cny">CNY ¥</option>
                      <option value="hkd">HKD HK$</option>
                      <option value="eur">EUR €</option>
                      <option value="gbp">GBP £</option>
                      <option value="jpy">JPY ¥</option>
                      <option value="sgd">SGD S$</option>
                      <option value="twd">TWD NT$</option>
                    </select>
                    <span class="money-div" aria-hidden="true"></span>
                    <input id="cpAmount" name="amount" type="number" step="0.01" min="0.01" placeholder="19.99" required>
                  </div>
                </div>
              </div>
              <div class="accordion" id="cpManualAccordion">
                <div class="accordion-inner">
                  <label class="field-label" for="cpPriceId"><span>已有 Stripe Price ID</span><span class="field-opt">price_xxx</span></label>
                  <input class="ctl mono" id="cpPriceId" name="stripe_price_id" placeholder="price_1Qx...">
                  <label class="check-row">
                    <input type="checkbox" id="cpSyncStripe" name="sync_from_stripe" checked>
                    <span>保存时自动从 Stripe 同步该价格的金额与周期</span>
                  </label>
                </div>
              </div>
            </div>

            <div class="field">
              <label class="field-label" for="cpEnts"><span>权限标签</span><span class="field-opt">逗号分隔</span></label>
              <input class="ctl" id="cpEnts" name="entitlements" placeholder="pro, hd_4k">
            </div>
            <div class="field">
              <label class="field-label" for="cpMaxAct"><span>最大激活设备</span><span class="field-opt">可选</span></label>
              <input class="ctl num" id="cpMaxAct" name="max_activations" type="number" min="1" max="1000" placeholder="继承项目">
            </div>
            <div class="field full">
              <label class="check-row" style="margin-top:4px">
                <input type="checkbox" id="cpIsPublic" name="is_public" checked>
                <span>对外公开展示与可购买（取消勾选则仅 API 下单）</span>
              </label>
            </div>
          </div>
        </div>
        <div class="sheet-f">
          <button class="btn secondary sm" type="button" data-close-dialog="customPlanDialog">取消</button>
          <button class="btn primary sm" id="cpSubmitBtn" type="submit">创建自定义套餐</button>
        </div>
      </form>
    </div>
  </dialog>

  <!-- Sheet 5: One-time Fulfillment Secret Viewer -->
  <dialog class="sheet" id="fulfillmentSecretDialog">
    <div class="sheet-core">
      <div class="sheet-grab-zone" data-sheet-drag><span class="sheet-grabber"></span></div>
      <div class="sheet-h">
        <div>
          <h3 id="fulfillmentSecretDialogTitle">履约密钥（仅显示一次）</h3>
          <div class="meta mono" id="fulfillmentSecretProdMeta" style="margin-top:2px"></div>
        </div>
        <button class="btn secondary xs pill" type="button" data-close-dialog="fulfillmentSecretDialog">关闭</button>
      </div>
      <div class="sheet-b">
        <div class="callout-warn">
          <strong>请立即保存此密钥：</strong>明文履约密钥<strong>仅显示一次</strong>，请立即复制到下游业务系统（如 ShopAnything）。关闭此弹窗后明文将从页面清除且服务端无法再次查看，如需更换只能轮换生成新密钥。
        </div>
        <div class="secret-box" id="fulfillmentSecretValue" aria-label="履约密钥明文"></div>
        <div style="display:flex;justify-content:flex-end;margin-top:12px">
          <button class="btn primary sm copy-btn" id="copyFulfillmentSecretBtn" type="button">
            <span class="copy-state idle">复制履约密钥</span>
            <span class="copy-state done">✓ 已复制</span>
          </button>
        </div>
      </div>
      <div class="sheet-f">
        <button class="btn secondary sm" type="button" data-close-dialog="fulfillmentSecretDialog">我已保存并关闭</button>
      </div>
    </div>
  </dialog>

  <!-- Apple Sequoia Floating Glass Date-Time Picker -->
  <div class="dtp-backdrop" id="issueDateBackdrop" aria-hidden="true"></div>
  <div class="dtp-popover" id="issueDatePopover" role="dialog" aria-label="选择授权到期时间" aria-hidden="true">
    <div class="dtp-core">
      <div class="dtp-presets" id="dtpPresets" role="group" aria-label="快捷时长">
        <button type="button" class="dtp-preset-btn" data-dtp-preset="week:1">+7天</button>
        <button type="button" class="dtp-preset-btn" data-dtp-preset="month:1">+1月</button>
        <button type="button" class="dtp-preset-btn" data-dtp-preset="month:3">+3月</button>
        <button type="button" class="dtp-preset-btn" data-dtp-preset="year:1">+1年</button>
        <button type="button" class="dtp-preset-btn is-life" data-dtp-preset="lifetime">终身</button>
      </div>

      <div class="dtp-head">
        <button type="button" class="dtp-nav-btn" id="dtpPrevBtn" aria-label="上一页">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9.8 3.8L5.6 8l4.2 4.2"/></svg>
        </button>
        <button type="button" class="dtp-ym-btn num" id="dtpYmBtn" aria-label="切换年月选择">
          <span id="dtpYmLabel">2026 年 12 月</span>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.2L8 9.8l3.5-3.6"/></svg>
        </button>
        <button type="button" class="dtp-nav-btn" id="dtpNextBtn" aria-label="下一页">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6.2 3.8L10.4 8l-4.2 4.2"/></svg>
        </button>
      </div>

      <div id="dtpGrid"></div>

      <div class="dtp-time-bar">
        <span class="dtp-time-label">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><path d="M8 4.8V8l2.2 1.4"/></svg>
          <span>到期时刻</span>
        </span>
        <div class="dtp-time-controls">
          <div class="dtp-time-pill">
            <select class="dtp-time-sel num" id="dtpHour" aria-label="小时"></select>
            <span class="dtp-time-colon" aria-hidden="true">:</span>
            <select class="dtp-time-sel num" id="dtpMinute" aria-label="分钟"></select>
          </div>
          <button type="button" class="dtp-eod-btn" id="dtpEodBtn" title="设为当天 23:59 截止">23:59</button>
        </div>
      </div>

      <div class="dtp-foot">
        <button type="button" class="btn ghost xs pill" id="dtpPlanDefaultBtn">按套餐默认</button>
        <button type="button" class="btn primary xs pill" id="dtpDoneBtn">完成</button>
      </div>
    </div>
  </div>`
}

const SHARED_APPLE_PHYSICS_JS = `
  var REDUCED_MOTION = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Apple WWDC Fluid Interfaces Spring Solver (interruptible, carries live velocity) */
  function createSpring(opts) {
    var x = opts.value || 0;
    var target = x;
    var v = 0;
    var response = opts.response || 0.34;
    var damping = opts.dampingRatio || 0.84;
    var onUpdate = opts.onUpdate;
    var raf = 0;
    var last = 0;

    function tick(now) {
      var dt = Math.min(Math.max((now - last) / 1000, 0.001), 0.032);
      last = now;
      var w = (2 * Math.PI) / response;
      var a = -w * w * (x - target) - 2 * damping * w * v;
      v += a * dt;
      x += v * dt;
      onUpdate(x, v);
      if (Math.abs(x - target) < 0.12 && Math.abs(v) < 0.6) {
        x = target;
        v = 0;
        onUpdate(x, 0);
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(tick);
    }

    return {
      to: function (next, initialVel) {
        target = next;
        if (typeof initialVel === 'number') v = initialVel;
        if (REDUCED_MOTION) {
          x = target; v = 0; onUpdate(x, 0); return;
        }
        if (!raf) {
          last = performance.now();
          raf = requestAnimationFrame(tick);
        }
      },
      jump: function (val) {
        x = val; target = val; v = 0;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        onUpdate(x, 0);
      },
      get: function () { return x; }
    };
  }

  /* Apple Rubber-Banding & Momentum Projection */
  function rubberband(overshoot, dim, c) {
    c = c || 0.55;
    return (overshoot * dim * c) / (dim + c * Math.abs(overshoot));
  }
  function projectMomentum(velocityPxPerSec, decel) {
    decel = decel || 0.996;
    return (velocityPxPerSec / 1000) * decel / (1 - decel);
  }

  /* Theme Switcher (System + Manual Override) */
  var SUN_SVG = '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="9" r="3.4"/><path d="M9 1.8v1.8M9 14.4v1.8M3.9 3.9l1.3 1.3M12.8 12.8l1.3 1.3M1.8 9h1.8M14.4 9h1.8M3.9 14.1l1.3-1.3M12.8 5.2l1.3-1.3"/></svg>';
  var MOON_SVG = '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 10.7A6.2 6.2 0 0 1 7.3 3.3a6.2 6.2 0 1 0 7.4 7.4z"/></svg>';

  function isDarkNow() {
    var explicit = document.documentElement.dataset.theme;
    if (explicit === 'dark') return true;
    if (explicit === 'light') return false;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function initThemeToggle() {
    var btn = document.getElementById('themeToggle');
    if (!btn) return;
    function render() { btn.innerHTML = isDarkNow() ? SUN_SVG : MOON_SVG; }
    render();
    btn.addEventListener('click', function () {
      var next = isDarkNow() ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('stripe_admin_theme', next); } catch (_) {}
      render();
    });
  }

  /* Apple Dynamic Island Notification Pill */
  var islandEl = document.getElementById('islandToast');
  var islandText = document.getElementById('islandText');
  var islandDot = document.getElementById('islandDot');
  var islandHideTimer = null;
  var islandOpen = false;
  var islandY = createSpring({
    value: -44,
    response: 0.36,
    dampingRatio: 0.76,
    onUpdate: function (y) {
      var progress = Math.max(0, Math.min(1, (y + 44) / 44));
      var sc = 0.88 + 0.12 * progress;
      islandEl.style.transform = 'translate3d(-50%, ' + y.toFixed(2) + 'px, 0) scale(' + sc.toFixed(3) + ')';
    }
  });

  function hideIsland() {
    islandOpen = false;
    islandEl.classList.remove('visible');
    islandY.to(-44);
  }

  function showToast(msg, isErr) {
    islandText.textContent = msg;
    islandEl.classList.toggle('err', Boolean(isErr));
    islandDot.innerHTML = isErr
      ? '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M8 4.2v4.2M8 11.4h.01"/></svg>'
      : '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-6.2"/></svg>';
    islandEl.classList.add('visible');
    if (islandOpen) {
      islandY.to(0, 180);
    } else {
      islandOpen = true;
      islandY.to(0, 80);
    }
    if (islandHideTimer) clearTimeout(islandHideTimer);
    islandHideTimer = setTimeout(hideIsland, 3000);
  }

  /* Swipe-up to dismiss Dynamic Island */
  (function () {
    var startY = 0;
    var dragging = false;
    islandEl.addEventListener('pointerdown', function (e) {
      if (!islandOpen) return;
      dragging = true;
      startY = e.clientY;
      islandEl.setPointerCapture(e.pointerId);
      if (islandHideTimer) clearTimeout(islandHideTimer);
    });
    islandEl.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dy = e.clientY - startY;
      var clamped = dy > 0 ? rubberband(dy, 60, 0.45) : dy;
      islandY.jump(clamped);
    });
    islandEl.addEventListener('pointerup', function (e) {
      if (!dragging) return;
      dragging = false;
      if (e.clientY - startY < -18) hideIsland();
      else {
        islandY.to(0);
        islandHideTimer = setTimeout(hideIsland, 2200);
      }
    });
  })();
`

function loginScript(): string {
  return `<script>
    (function () {
      ${SHARED_APPLE_PHYSICS_JS}
      initThemeToggle();

      var loginCard = document.getElementById('loginCard');
      var errBox = document.getElementById('loginErr');
      var input = document.getElementById('secretInput');
      var submitBtn = document.getElementById('loginSubmit');
      var btnLabel = document.getElementById('loginBtnLabel');

      document.getElementById('toggleEye').addEventListener('click', function () {
        input.type = input.type === 'password' ? 'text' : 'password';
        input.focus();
      });

      document.getElementById('loginForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        errBox.hidden = true;
        submitBtn.disabled = true;
        btnLabel.textContent = '验证密钥中...';
        try {
          var res = await fetch('/admin/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ secret: input.value }),
          });
          if (!res.ok) {
            var err = await res.json().catch(function () { return {}; });
            var msg = err.error || '密钥验证失败，请检查后重试';
            errBox.textContent = msg;
            errBox.hidden = false;
            loginCard.classList.remove('shake');
            void loginCard.offsetWidth;
            loginCard.classList.add('shake');
            showToast(msg, true);
            return;
          }
          showToast('验证通过，正在进入...');
          window.location.reload();
        } catch (_) {
          showToast('网络请求失败，请检查连接', true);
        } finally {
          submitBtn.disabled = false;
          btnLabel.textContent = '进入控制台';
        }
      });
    })();
  </script>`
}

function managementScript(): string {
  return `<script>
    (function () {
      ${SHARED_APPLE_PHYSICS_JS}
      initThemeToggle();

      var products = [];
      var selectedId = null;
      var activeSubTab = 'plans';
      var planPriceMode = 'auto';
      var confirmHandler = null;
      var activeLicenseCount = 0;
      var activeDonationCount = 0;
      var springControllers = [];

      var SYMBOLS = { usd: '$', cny: '¥', jpy: '¥', hkd: 'HK$', eur: '€', gbp: '£', sgd: 'S$', cad: 'CA$', aud: 'A$', twd: 'NT$' };
      var ZERO_DEC = { jpy: 1, krw: 1, vnd: 1, clp: 1 };
      var STATUS_LABELS = { active: '活跃', past_due: '逾期', revoked: '已撤销', refunded: '已退款', expired: '已过期', cancelled: '已取消' };
      var KIND_LABELS = { license: '授权密钥', digital: '数字直付', donation: '赞赏支持' };
      var ORDER_STATUS_LABELS = { paid: '已支付', past_due: '逾期', partially_refunded: '部分退款', refunded: '已退款', disputed: '争议', expired: '已过期' };
      var FULFILLMENT_STATUS_LABELS = { not_applicable: '无需履约', pending: '待投递', delivered: '已投递', failed: '投递失败' };
      var CYCLE_LABELS = { 'month:1': '/ 月', 'month:3': '/ 季', 'year:1': '/ 年', 'week:1': '/ 周', 'day:1': '/ 天' };

      function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
        });
      }

      async function api(url, opts) {
        var res = await fetch(url, opts);
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) {
          var err = new Error(data.error || ('请求失败 (HTTP ' + res.status + ')'));
          err.code = data.code;
          err.status = res.status;
          throw err;
        }
        return data;
      }

      function animateNumber(el, targetVal) {
        if (!el) return;
        var startVal = Number(el.dataset.numVal || 0);
        el.dataset.numVal = String(targetVal);
        if (REDUCED_MOTION || startVal === targetVal) {
          el.textContent = String(targetVal);
          return;
        }
        var t0 = performance.now();
        var dur = 380;
        function frame(now) {
          var p = Math.min(1, (now - t0) / dur);
          var eased = 1 - Math.pow(1 - p, 3);
          el.textContent = String(Math.round(startVal + (targetVal - startVal) * eased));
          if (p < 1) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      }

      /* Spring-driven Horizontal Segmented Control Controller */
      function initSpringSeg(containerId, onSelect) {
        var box = document.getElementById(containerId);
        if (!box) return null;
        var thumb = box.querySelector('.seg-thumb');
        var curX = 0;
        var curW = 0;
        var initialized = false;

        function apply() {
          thumb.style.width = Math.max(0, curW).toFixed(2) + 'px';
          thumb.style.transform = 'translate3d(' + curX.toFixed(2) + 'px, 0, 0)';
        }

        var xSpring = createSpring({ value: 0, response: 0.34, dampingRatio: 0.82, onUpdate: function (v) { curX = v; apply(); } });
        var wSpring = createSpring({ value: 0, response: 0.34, dampingRatio: 0.86, onUpdate: function (v) { curW = v; apply(); } });

        function sync(instant) {
          var active = box.querySelector('.seg-btn.active');
          if (!active || box.offsetWidth === 0) return;
          var x = active.offsetLeft;
          var w = active.offsetWidth;
          if (instant || !initialized) {
            initialized = true;
            xSpring.jump(x);
            wSpring.jump(w);
          } else {
            xSpring.to(x);
            wSpring.to(w);
          }
        }

        function selectBtn(btn, silent) {
          box.querySelectorAll('.seg-btn').forEach(function (b) {
            var isAct = b === btn;
            b.classList.toggle('active', isAct);
            if (b.getAttribute('role') === 'tab') b.setAttribute('aria-selected', isAct ? 'true' : 'false');
          });
          sync(false);
          if (!silent && onSelect) onSelect(btn);
        }

        box.querySelectorAll('.seg-btn').forEach(function (btn) {
          btn.addEventListener('click', function () { selectBtn(btn, false); });
        });

        var ctrl = { sync: sync, selectBtn: selectBtn, box: box };
        springControllers.push(ctrl);
        requestAnimationFrame(function () { sync(true); });
        return ctrl;
      }

      window.addEventListener('resize', function () {
        springControllers.forEach(function (c) { c.sync(true); });
        syncProjSpringPill(true);
      });

      /* Vertical Spring Highlight Pill for Project Sidebar */
      var projPill = document.getElementById('projSpringPill');
      var projPillY = 0;
      var projPillH = 0;
      var projPillReady = false;
      function applyProjPill() {
        projPill.style.height = Math.max(0, projPillH).toFixed(2) + 'px';
        projPill.style.transform = 'translate3d(0, ' + projPillY.toFixed(2) + 'px, 0)';
      }
      var projYSpring = createSpring({ value: 0, response: 0.34, dampingRatio: 0.84, onUpdate: function (v) { projPillY = v; applyProjPill(); } });
      var projHSpring = createSpring({ value: 0, response: 0.34, dampingRatio: 0.88, onUpdate: function (v) { projPillH = v; applyProjPill(); } });

      function syncProjSpringPill(instant) {
        var sel = document.querySelector('#productList .proj-row.selected');
        if (!sel) {
          projPill.classList.remove('visible');
          return;
        }
        var y = sel.offsetTop + 8;
        var h = sel.offsetHeight;
        projPill.classList.add('visible');
        if (instant || !projPillReady) {
          projPillReady = true;
          projYSpring.jump(y);
          projHSpring.jump(h);
        } else {
          projYSpring.to(y);
          projHSpring.to(h);
        }
      }

      /* Apple Sheet Stage Scale-Back & 1:1 Drag-to-Dismiss with Momentum Projection */
      var appStage = document.getElementById('appStage');
      function updateStageRecede() {
        var anyOpen = Array.from(document.querySelectorAll('dialog.sheet')).some(function (d) { return d.open; });
        appStage.classList.toggle('stage-receded', anyOpen);
      }

      function openSheet(id) {
        var d = document.getElementById(id);
        if (!d) return;
        d.style.transform = '';
        d.style.opacity = '';
        if (!d.open) d.showModal();
        updateStageRecede();
      }

      function clearFulfillmentSecretDialog() {
        var valEl = document.getElementById('fulfillmentSecretValue');
        var metaEl = document.getElementById('fulfillmentSecretProdMeta');
        if (valEl) valEl.textContent = '';
        if (metaEl) metaEl.textContent = '';
      }

      function closeSheet(d) {
        if (!d) return;
        d.style.transform = '';
        d.style.opacity = '';
        if (d.id === 'fulfillmentSecretDialog') clearFulfillmentSecretDialog();
        if (d.open) d.close();
        updateStageRecede();
      }

      var secretDialogEl = document.getElementById('fulfillmentSecretDialog');
      if (secretDialogEl) secretDialogEl.addEventListener('close', clearFulfillmentSecretDialog);
      var copySecretBtn = document.getElementById('copyFulfillmentSecretBtn');
      if (copySecretBtn) {
        copySecretBtn.addEventListener('click', function () {
          var secretVal = (document.getElementById('fulfillmentSecretValue').textContent || '').trim();
          if (secretVal) copyText(secretVal, copySecretBtn, '已复制履约密钥');
        });
      }

      document.querySelectorAll('dialog.sheet').forEach(function (dialog) {
        dialog.addEventListener('close', updateStageRecede);
        dialog.addEventListener('cancel', updateStageRecede);
        dialog.addEventListener('click', function (e) {
          if (e.target === dialog) closeSheet(dialog);
        });

        var grab = dialog.querySelector('[data-sheet-drag]');
        if (!grab) return;
        var dragging = false;
        var startY = 0;
        var lastY = 0;
        var lastT = 0;
        var velocity = 0;
        var offsetSpring = createSpring({
          value: 0,
          response: 0.32,
          dampingRatio: 0.82,
          onUpdate: function (y) {
            dialog.style.transform = 'translate3d(0, ' + y.toFixed(2) + 'px, 0)';
          }
        });

        grab.addEventListener('pointerdown', function (e) {
          dragging = true;
          startY = e.clientY;
          lastY = startY;
          lastT = performance.now();
          velocity = 0;
          dialog.style.transition = 'none';
          grab.setPointerCapture(e.pointerId);
        });

        grab.addEventListener('pointermove', function (e) {
          if (!dragging) return;
          var now = performance.now();
          var dt = Math.max(now - lastT, 1) / 1000;
          velocity = (e.clientY - lastY) / dt;
          lastY = e.clientY;
          lastT = now;
          var raw = e.clientY - startY;
          var dy = raw < 0 ? rubberband(raw, 220, 0.5) : raw;
          offsetSpring.jump(dy);
        });

        grab.addEventListener('pointerup', function (e) {
          if (!dragging) return;
          dragging = false;
          var dy = e.clientY - startY;
          var projected = dy + projectMomentum(velocity, 0.994);
          if (dy > 110 || projected > 160) {
            dialog.style.transition = 'transform 220ms cubic-bezier(0.32, 0.72, 0, 1), opacity 180ms ease-out';
            dialog.style.transform = 'translate3d(0, 120px, 0) scale(0.95)';
            dialog.style.opacity = '0';
            setTimeout(function () {
              dialog.style.transition = '';
              closeSheet(dialog);
            }, 190);
          } else {
            offsetSpring.to(0, velocity);
            setTimeout(function () { dialog.style.transition = ''; dialog.style.transform = ''; }, 360);
          }
        });
      });

      document.querySelectorAll('[data-close-dialog]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          closeSheet(document.getElementById(btn.dataset.closeDialog));
        });
      });

      /* Clipboard Helper */
      function fallbackCopy(text) {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (_) {}
        document.body.removeChild(ta);
      }

      function copyText(text, btn, toastMsg) {
        var finish = function () {
          if (btn) {
            btn.classList.add('is-copied');
            if (btn._copyTimer) clearTimeout(btn._copyTimer);
            btn._copyTimer = setTimeout(function () { btn.classList.remove('is-copied'); }, 1700);
          }
          showToast(toastMsg || '已复制到剪贴板');
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(finish).catch(function () { fallbackCopy(text); finish(); });
        } else {
          fallbackCopy(text);
          finish();
        }
      }

      function setBusy(btn, busy, labelEl, busyText) {
        if (!btn) return;
        var target = labelEl || btn;
        if (busy) {
          btn.dataset.orig = target.textContent;
          btn.disabled = true;
          if (busyText) target.textContent = busyText;
        } else {
          btn.disabled = false;
          if (btn.dataset.orig) target.textContent = btn.dataset.orig;
        }
      }

      function skeletonHtml(count) {
        var html = '';
        for (var i = 0; i < count; i += 1) html += '<div class="skel"></div>';
        return '<div class="skeleton-wrap">' + html + '</div>';
      }

      function emptyHtml(title, desc) {
        return '<div class="empty-state">' +
          '<div class="empty-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18"/></svg></div>' +
          '<div class="empty-title">' + esc(title) + '</div>' +
          '<div class="meta">' + esc(desc) + '</div>' +
        '</div>';
      }

      function openConfirm(title, desc, okLabel, onConfirm) {
        document.getElementById('confirmTitle').textContent = title;
        document.getElementById('confirmDesc').textContent = desc;
        document.getElementById('confirmOkBtn').textContent = okLabel || '确认执行';
        confirmHandler = onConfirm;
        openSheet('confirmDialog');
      }

      document.getElementById('confirmOkBtn').addEventListener('click', async function () {
        if (!confirmHandler) return;
        setBusy(this, true, this, '处理中...');
        try {
          await confirmHandler();
          closeSheet(document.getElementById('confirmDialog'));
        } catch (err) {
          showToast(err.message, true);
        } finally {
          setBusy(this, false, this);
        }
      });

      /* Initialize All Spring Segmented Controls */
      initSpringSeg('mainTabs', function (btn) {
        if (typeof closeDatePopover === 'function') closeDatePopover(false);
        var target = btn.dataset.tab;
        document.querySelectorAll('.view').forEach(function (v) { v.hidden = v.id !== 'view-' + target; });
        if (target === 'licenses') loadLicenses();
        if (target === 'orders') loadOrdersAndFulfillments();
        if (target === 'donations') loadDonations();
        requestAnimationFrame(function () {
          springControllers.forEach(function (c) { c.sync(true); });
          syncProjSpringPill(true);
        });
      });

      var detailSubCtrl = initSpringSeg('detailSubTabs', function (btn) {
        activeSubTab = btn.dataset.subtab;
        renderDetailSubView();
      });

      var cpPriceMode = 'auto';
      var cpPriceModeCtrl = initSpringSeg('cpPriceModeSeg', function (btn) {
        cpPriceMode = btn.dataset.cpMode;
        syncCustomPlanModalUI();
      });

      function updateFulfillmentSecretStatusUI(prod) {
        var badgeEl = document.getElementById('fulfillmentSecretStatus');
        var hintEl = document.getElementById('fulfillmentSecretHint');
        var btnEl = document.getElementById('fulfillmentSecretBtn');
        if (!badgeEl || !hintEl || !btnEl) return;
        if (!selectedId || !prod) {
          badgeEl.className = 'badge';
          badgeEl.textContent = '待保存项目';
          hintEl.textContent = '请先保存创建项目，再生成用于 Webhook 与 Pull 鉴权的履约密钥';
          btnEl.textContent = '保存后可生成';
          btnEl.disabled = true;
          return;
        }
        btnEl.disabled = false;
        if (prod.has_fulfillment_secret) {
          badgeEl.className = 'badge green';
          badgeEl.textContent = '已配置';
          hintEl.textContent = '已生成加密存储的履约密钥；轮换后旧密钥将立即失效';
          btnEl.textContent = '轮换履约密钥';
        } else {
          badgeEl.className = 'badge orange';
          badgeEl.textContent = '未配置';
          hintEl.textContent = '用于 Webhook HMAC-SHA256 签名与订单 Pull 接口鉴权';
          btnEl.textContent = '生成履约密钥';
        }
      }

      function updateApiKeyStatusUI(prod) {
        var badgeEl = document.getElementById('productApiKeyStatus');
        var hintEl = document.getElementById('productApiKeyHint');
        var btnEl = document.getElementById('productApiKeyBtn');
        if (!badgeEl || !hintEl || !btnEl) return;
        if (!selectedId || !prod) {
          badgeEl.className = 'badge';
          badgeEl.textContent = '待保存项目';
          hintEl.textContent = '请先保存创建项目，再生成用于服务端 API 调用的独立 API Key';
          btnEl.textContent = '保存后可生成';
          btnEl.disabled = true;
          return;
        }
        btnEl.disabled = false;
        if (prod.has_api_key) {
          badgeEl.className = 'badge green';
          badgeEl.textContent = prod.api_key_prefix ? ('已配置 ' + prod.api_key_prefix + '...') : '已配置';
          hintEl.textContent = '已生成加密存储的独立 API Key；轮换后旧 API Key 将立即失效';
          btnEl.textContent = '轮换 API Key';
        } else {
          badgeEl.className = 'badge orange';
          badgeEl.textContent = '未配置';
          hintEl.textContent = '用于 POST /v1/checkout-sessions、订单 Pull 与状态查询鉴权';
          btnEl.textContent = '生成 API Key';
        }
      }

      function syncProductKindUI(kind) {
        var normKind = kind === 'digital' ? 'digital' : (kind === 'donation' ? 'donation' : 'license');
        var isDigital = normKind === 'digital';
        var prefixField = document.getElementById('prodPrefixField');
        var maxActField = document.getElementById('prodMaxActField');
        var redirectField = document.getElementById('prodRedirectField');
        var digitalPanel = document.getElementById('digitalFulfillmentPanel');
        if (prefixField) prefixField.hidden = isDigital;
        if (maxActField) maxActField.hidden = isDigital;
        if (redirectField) redirectField.hidden = isDigital;
        if (digitalPanel) digitalPanel.hidden = !isDigital;
        var prod = products.find(function (p) { return p.id === selectedId; }) || null;
        updateApiKeyStatusUI(prod);
        if (isDigital) {
          updateFulfillmentSecretStatusUI(prod);
        }
      }

      var prodKindCtrl = initSpringSeg('prodKindSeg', function (btn) {
        var nextKind = btn.dataset.kind;
        document.getElementById('prodKindInput').value = nextKind;
        syncProductKindUI(nextKind);
        if (selectedId) syncMatrixDefaultsForKind(nextKind);
      });

      var prodActiveCtrl = initSpringSeg('prodActiveSeg', function (btn) {
        document.getElementById('prodActiveInput').value = btn.dataset.active;
      });

      var prodPublicCtrl = initSpringSeg('prodPublicSeg', function (btn) {
        document.getElementById('prodPublicInput').value = btn.dataset.public;
      });

      function setSegByData(ctrl, attr, value) {
        if (!ctrl) return;
        var btn = ctrl.box.querySelector('[' + attr + '="' + value + '"]');
        if (btn) ctrl.selectBtn(btn, true);
      }

      /* Advanced Settings Accordion */
      var advBtn = document.getElementById('advToggleBtn');
      var advAcc = document.getElementById('advSettingsAccordion');
      advBtn.addEventListener('click', function () {
        var next = !advAcc.classList.contains('open');
        advAcc.classList.toggle('open', next);
        advBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
        if (next) requestAnimationFrame(function () { if (prodActiveCtrl) prodActiveCtrl.sync(true); if (prodPublicCtrl) prodPublicCtrl.sync(true); });
      });

      function renderDetailSubView() {
        var plansPane = document.getElementById('subview-plans');
        var settingsPane = document.getElementById('subview-settings');
        if (!selectedId) {
          plansPane.hidden = true;
          settingsPane.hidden = false;
          document.getElementById('detailSubTabs').hidden = true;
          requestAnimationFrame(function () {
            if (prodKindCtrl) prodKindCtrl.sync(true);
            if (prodActiveCtrl) prodActiveCtrl.sync(true);
            if (prodPublicCtrl) prodPublicCtrl.sync(true);
          });
          return;
        }
        document.getElementById('detailSubTabs').hidden = false;
        plansPane.hidden = activeSubTab !== 'plans';
        settingsPane.hidden = activeSubTab !== 'settings';
        requestAnimationFrame(function () {
          springControllers.forEach(function (c) { c.sync(true); });
        });
      }

      /* Apple Switch Pricing Matrix Definitions (5 Standard Tiers) */
      var PLAN_PRESETS = [
        {
          key: 'subscription:month:1',
          label: '按月订阅',
          sub: '每月自动续费，最常见的入门会员档位',
          mode: 'subscription',
          interval: 'month',
          intervalCount: 1,
          sortOrder: 20,
          suffix: '/ 月',
          icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="14" height="12" rx="2.5"/><path d="M3 8.5h14M7 2.8v3M13 2.8v3"/></svg>',
          license: { code: 'pro-monthly', name: 'Pro 月度会员', entitlements: 'pro' },
          digital: { code: 'digital-monthly', name: '数字商品月付', entitlements: '' },
          donation: { code: 'sponsor-monthly', name: '月度赞助', entitlements: '' },
          prices: { usd: '4.99', cny: '19.90', hkd: '38', eur: '4.99', gbp: '3.99', jpy: '700', sgd: '6.90', twd: '150' }
        },
        {
          key: 'subscription:month:3',
          label: '按季订阅',
          sub: '每 3 个月扣款一次，兼顾折扣与灵活性',
          mode: 'subscription',
          interval: 'month',
          intervalCount: 3,
          sortOrder: 30,
          suffix: '/ 季',
          icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7"/><path d="M10 6.2V10l2.8 1.6"/></svg>',
          license: { code: 'pro-quarterly', name: 'Pro 季度会员', entitlements: 'pro' },
          digital: { code: 'digital-quarterly', name: '数字商品季付', entitlements: '' },
          donation: { code: 'sponsor-quarterly', name: '季度赞助', entitlements: '' },
          prices: { usd: '12.99', cny: '49.90', hkd: '98', eur: '12.99', gbp: '9.99', jpy: '1900', sgd: '17.90', twd: '390' }
        },
        {
          key: 'subscription:year:1',
          label: '按年订阅',
          sub: '每年扣款一次，高留存高性价比主推档',
          mode: 'subscription',
          interval: 'year',
          intervalCount: 1,
          sortOrder: 40,
          suffix: '/ 年',
          icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.8l2 4.3 4.7.6-3.4 3.3.8 4.7L10 13.4l-4.1 2.3.8-4.7-3.4-3.3 4.7-.6 2-4.3z"/></svg>',
          license: { code: 'pro-yearly', name: 'Pro 年度会员', entitlements: 'pro' },
          digital: { code: 'digital-yearly', name: '数字商品年付', entitlements: '' },
          donation: { code: 'sponsor-yearly', name: '年度赞助', entitlements: '' },
          prices: { usd: '39.99', cny: '168', hkd: '298', eur: '39.99', gbp: '32.99', jpy: '5800', sgd: '54.90', twd: '1190' }
        },
        {
          key: 'subscription:week:1',
          label: '按周订阅',
          sub: '每周扣款，适合短期试用或高频工具（不需要直接关掉）',
          mode: 'subscription',
          interval: 'week',
          intervalCount: 1,
          sortOrder: 10,
          suffix: '/ 周',
          icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3v2M10 15v2M3 10h2M15 10h2"/><circle cx="10" cy="10" r="4"/></svg>',
          license: { code: 'pro-weekly', name: 'Pro 周度会员', entitlements: 'pro' },
          digital: { code: 'digital-weekly', name: '数字商品周付', entitlements: '' },
          donation: { code: 'sponsor-weekly', name: '每周赞助', entitlements: '' },
          prices: { usd: '1.99', cny: '9.90', hkd: '15', eur: '1.99', gbp: '1.49', jpy: '300', sgd: '2.90', twd: '60' }
        },
        {
          key: 'payment:once',
          label: '一次买断',
          sub: '单次付款终身有效，不循环续费',
          mode: 'payment',
          interval: null,
          intervalCount: 1,
          sortOrder: 50,
          suffix: '买断',
          icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3l6 2.5v4.6c0 3.7-2.4 6.8-6 7.9-3.6-1.1-6-4.2-6-7.9V5.5L10 3z"/><path d="M7.5 10.2l1.8 1.8 3.3-3.4"/></svg>',
          license: { code: 'pro-lifetime', name: 'Pro 终身买断', entitlements: 'pro' },
          digital: { code: 'digital-once', name: '数字商品单次购买', entitlements: '' },
          donation: { code: 'coffee-once', name: '一次性打赏', entitlements: '' },
          prices: { usd: '49.99', cny: '198', hkd: '388', eur: '49.99', gbp: '39.99', jpy: '6800', sgd: '68', twd: '1490' }
        }
      ];

      var matrixState = {};
      var customPlansState = [];

      function syncAmountInputStep(inputEl, currency) {
        if (!inputEl) return;
        var isZero = Boolean(ZERO_DEC[(currency || '').toLowerCase()]);
        inputEl.step = isZero ? '1' : '0.01';
        inputEl.min = isZero ? '1' : '0.01';
      }

      function formatMinorToMajorInput(unitAmount, currency) {
        if (unitAmount == null || !currency) return '';
        var cur = currency.toLowerCase();
        if (ZERO_DEC[cur]) return String(Math.round(unitAmount));
        return (unitAmount / 100).toFixed(2);
      }

      function formatDisplayAmount(amountStr, currency) {
        var cur = (currency || 'usd').toLowerCase();
        var sym = SYMBOLS[cur] || (cur.toUpperCase() + ' ');
        var clean = String(amountStr || '').trim();
        if (!clean) return '未设定';
        var num = Number(clean);
        if (!Number.isFinite(num)) return sym + clean;
        if (ZERO_DEC[cur]) return sym + Math.round(num).toLocaleString('en-US');
        return Number.isInteger(num) ? (sym + num.toLocaleString('en-US')) : (sym + num.toFixed(2));
      }

      function isPresetDefaultField(def, field, val) {
        var clean = String(val == null ? '' : val).trim();
        return ['license', 'digital', 'donation'].some(function (k) {
          return def[k] && String(def[k][field] || '').trim() === clean;
        });
      }

      function syncMatrixDefaultsForKind(nextKind) {
        var normKind = nextKind === 'donation' ? 'donation' : (nextKind === 'digital' ? 'digital' : 'license');
        var host = document.getElementById('tierMatrix');
        if (!host) return;
        PLAN_PRESETS.forEach(function (def) {
          var st = matrixState[def.key];
          if (!st) return;
          var maxEl = host.querySelector('[data-tier-key="' + def.key + '"][data-tier-field="maxActivations"]');
          if (maxEl && maxEl.closest('.field')) {
            maxEl.closest('.field').hidden = normKind === 'digital';
          }
          if (st.planId) return;
          var targetCopy = def[normKind];
          if (!st.codeTouched || isPresetDefaultField(def, 'code', st.code)) {
            st.code = targetCopy.code;
            st.codeTouched = false;
            var codeIn = host.querySelector('[data-tier-key="' + def.key + '"][data-tier-field="code"]');
            if (codeIn) codeIn.value = st.code;
          }
          if (!st.nameTouched || isPresetDefaultField(def, 'name', st.name)) {
            st.name = targetCopy.name;
            st.nameTouched = false;
            var nameIn = host.querySelector('[data-tier-key="' + def.key + '"][data-tier-field="name"]');
            if (nameIn) nameIn.value = st.name;
          }
          if (!st.entitlementsTouched || isPresetDefaultField(def, 'entitlements', st.entitlements)) {
            st.entitlements = targetCopy.entitlements;
            st.entitlementsTouched = false;
            var entIn = host.querySelector('[data-tier-key="' + def.key + '"][data-tier-field="entitlements"]');
            if (entIn) entIn.value = st.entitlements;
          }
        });
        updateMatrixSummaryAndPreview();
      }

      function buildMatrixStateForProduct(product) {
        var plans = (product && product.plans) || [];
        var kind = product && product.kind === 'donation' ? 'donation' : (product && product.kind === 'digital' ? 'digital' : 'license');
        var defaultCur = document.getElementById('matrixDefaultCurrency').value || 'usd';
        var consumedIds = {};
        matrixState = {};

        PLAN_PRESETS.forEach(function (def) {
          var matched = null;
          for (var pass = 0; pass < 2 && !matched; pass += 1) {
            for (var i = 0; i < plans.length; i += 1) {
              var pl = plans[i];
              if (consumedIds[pl.id]) continue;
              if (pass === 0 && !pl.active) continue;
              var codeHit = pl.code === def.license.code || pl.code === def.digital.code || pl.code === def.donation.code;
              var shapeHit =
                pl.mode === def.mode &&
                (def.mode === 'payment' ||
                  ((pl.billing_interval || 'month') === def.interval && (pl.billing_interval_count || 1) === def.intervalCount));
              if (codeHit || shapeHit) {
                matched = pl;
                break;
              }
            }
          }

          if (matched) {
            consumedIds[matched.id] = true;
            var cur = (matched.currency || defaultCur).toLowerCase();
            var amt = formatMinorToMajorInput(matched.unit_amount, matched.currency);
            var entsStr = (matched.entitlements || []).join(', ');
            var maxStr = matched.max_activations == null ? '' : String(matched.max_activations);
            matrixState[def.key] = {
              key: def.key,
              def: def,
              planId: matched.id,
              stripePriceId: matched.stripe_price_id,
              hasUnitAmount: matched.unit_amount != null,
              enabled: Boolean(matched.active),
              code: matched.code,
              name: matched.name,
              currency: cur,
              amount: amt,
              entitlements: entsStr,
              maxActivations: maxStr,
              amountTouched: Boolean(amt),
              codeTouched: true,
              nameTouched: true,
              entitlementsTouched: true,
              orig: {
                active: Boolean(matched.active),
                name: matched.name,
                currency: cur,
                amount: amt,
                entitlements: entsStr,
                maxActivations: maxStr
              }
            };
          } else {
            var copy = def[kind];
            var presetAmt = def.prices[defaultCur] || def.prices.usd;
            matrixState[def.key] = {
              key: def.key,
              def: def,
              planId: null,
              stripePriceId: null,
              hasUnitAmount: false,
              enabled: false,
              code: copy.code,
              name: copy.name,
              currency: defaultCur,
              amount: presetAmt,
              entitlements: copy.entitlements,
              maxActivations: '',
              amountTouched: false,
              codeTouched: false,
              nameTouched: false,
              entitlementsTouched: false,
              orig: null
            };
          }
        });

        customPlansState = plans.filter(function (pl) { return !consumedIds[pl.id]; });
      }

      function computeTierAction(st) {
        if (!st.planId) {
          return st.enabled ? 'create' : 'none';
        }
        if (!st.enabled) {
          return st.orig && st.orig.active ? 'disable' : 'none';
        }
        var o = st.orig;
        var changed =
          !o.active ||
          st.name.trim() !== o.name ||
          st.currency !== o.currency ||
          st.amount.trim() !== o.amount ||
          st.entitlements.trim() !== o.entitlements ||
          st.maxActivations.trim() !== o.maxActivations;
        return changed ? 'update' : 'none';
      }

      function getTierBadgeHtml(st) {
        var act = computeTierAction(st);
        if (act === 'create') return '<span class="badge blue">待上架 · 将生成 Price</span>';
        if (act === 'disable') return '<span class="badge orange">保存后下线</span>';
        if (act === 'update') return '<span class="badge blue">有未保存修改</span>';
        if (st.planId && st.enabled) return '<span class="badge green">上线中</span>';
        if (st.planId && !st.enabled) return '<span class="badge">已关闭</span>';
        return '<span class="badge">未开启</span>';
      }

      function updateMatrixSummaryAndPreview() {
        var creates = 0, updates = 0, disables = 0, enabledTiers = [];
        PLAN_PRESETS.forEach(function (def) {
          var st = matrixState[def.key];
          if (!st) return;
          var act = computeTierAction(st);
          if (act === 'create') creates += 1;
          else if (act === 'update') updates += 1;
          else if (act === 'disable') disables += 1;
          if (st.enabled) enabledTiers.push(st);

          var rowEl = document.querySelector('[data-tier-row="' + def.key + '"]');
          if (rowEl) {
            rowEl.classList.toggle('is-on', st.enabled);
            var badgeHost = rowEl.querySelector('[data-tier-badge]');
            if (badgeHost) badgeHost.innerHTML = getTierBadgeHtml(st);
            var sumEl = rowEl.querySelector('[data-tier-price-sum]');
            if (sumEl) {
              sumEl.textContent = st.enabled
                ? (formatDisplayAmount(st.amount, st.currency) + ' ' + def.suffix)
                : (st.planId ? '已关闭' : '未开启');
            }
          }
        });

        var totalDirty = creates + updates + disables;
        var bar = document.getElementById('matrixSaveBar');
        var sumText = document.getElementById('matrixSaveSummary');
        var saveBtn = document.getElementById('saveMatrixBtn');
        var revertBtn = document.getElementById('revertMatrixBtn');

        bar.classList.toggle('is-dirty', totalDirty > 0);
        saveBtn.disabled = totalDirty === 0;
        revertBtn.hidden = totalDirty === 0;

        if (totalDirty === 0) {
          sumText.textContent = enabledTiers.length
            ? ('当前已上架 ' + enabledTiers.length + ' 个标准档位，全部已同步')
            : '打开上方任意档位开关即可配置并生成 Stripe Price';
        } else {
          var parts = [];
          if (creates) parts.push('新上架 ' + creates + ' 项');
          if (updates) parts.push('更新 ' + updates + ' 项');
          if (disables) parts.push('关闭下线 ' + disables + ' 项');
          sumText.textContent = '待同步：' + parts.join(' · ');
        }

        /* Live Buyer Preview (ONLY enabled standard tiers + active public custom plans!) */
        var currentProd = products.find(function (p) { return p.id === selectedId; });
        var isProductPublic = !currentProd || currentProd.public_checkout !== 0;
        var apiOnlyBanner = document.getElementById('apiOnlyPlansBanner');
        if (apiOnlyBanner) apiOnlyBanner.hidden = isProductPublic;

        var previewItems = enabledTiers.map(function (st) {
          return {
            name: st.name.trim() || st.def.label,
            mode: st.def.mode,
            priceText: formatDisplayAmount(st.amount, st.currency),
            intervalText: st.def.suffix,
            sortOrder: st.def.sortOrder,
            ents: st.entitlements ? st.entitlements.split(',').map(function (x) { return x.trim(); }).filter(Boolean) : []
          };
        });
        customPlansState.forEach(function (pl) {
          if (!pl.active || pl.is_public === 0) return;
          var intKey = (pl.billing_interval || 'month') + ':' + (pl.billing_interval_count || 1);
          previewItems.push({
            name: pl.name,
            mode: pl.mode,
            priceText: pl.unit_amount != null && pl.currency ? formatDisplayAmount(formatMinorToMajorInput(pl.unit_amount, pl.currency), pl.currency) : '见结账页',
            intervalText: pl.mode === 'payment' ? '买断' : (CYCLE_LABELS[intKey] || '/ 期'),
            sortOrder: pl.sort_order || 99,
            ents: pl.entitlements || []
          });
        });
        previewItems.sort(function (a, b) { return a.sortOrder - b.sortOrder; });
        if (!isProductPublic) previewItems = [];

        document.getElementById('previewEnabledCount').textContent = previewItems.length + ' 个上架';
        var prevList = document.getElementById('matrixPreviewList');
        if (!previewItems.length) {
          prevList.innerHTML = isProductPublic
            ? '<div class="empty-state" style="padding:24px 10px"><div class="meta">当前没有已开启的档位<br>打开左侧开关即可实时预览</div></div>'
            : '<div class="empty-state" style="padding:24px 10px"><div class="meta">当前项目已关闭公开结账<br>仅允许带密钥的 API 结账，公开落地页将返回 404</div></div>';
        } else {
          var firstSubIdx = previewItems.length > 1 ? previewItems.findIndex(function (x) { return x.mode === 'subscription'; }) : -1;
          prevList.innerHTML = previewItems.map(function (item, idx) {
            var feat = idx === firstSubIdx ? ' featured' : '';
            var entsHtml = item.ents.slice(0, 3).map(function (e) { return '<span class="badge">' + esc(e) + '</span>'; }).join('');
            return '<div class="preview-tier-item' + feat + '">' +
              '<div style="min-width:0">' +
                '<div class="preview-tier-name">' + esc(item.name) + '</div>' +
                (entsHtml ? '<div class="badges" style="margin-top:4px">' + entsHtml + '</div>' : '') +
              '</div>' +
              '<div class="preview-tier-price">' + esc(item.priceText) + '<span>' + esc(item.intervalText) + '</span></div>' +
            '</div>';
          }).join('');
        }
      }

      function renderPricingMatrix(product) {
        buildMatrixStateForProduct(product);
        var host = document.getElementById('tierMatrix');
        var curOptionsHtml = function (selectedCur) {
          var list = [
            ['usd', 'USD $'], ['cny', 'CNY ¥'], ['hkd', 'HKD HK$'], ['eur', 'EUR €'],
            ['gbp', 'GBP £'], ['jpy', 'JPY ¥'], ['sgd', 'SGD S$'], ['twd', 'TWD NT$']
          ];
          return list.map(function (pair) {
            return '<option value="' + pair[0] + '"' + (pair[0] === selectedCur ? ' selected' : '') + '>' + pair[1] + '</option>';
          }).join('');
        };

        host.innerHTML = PLAN_PRESETS.map(function (def, idx) {
          var st = matrixState[def.key];
          var isZero = Boolean(ZERO_DEC[st.currency]);
          var isDigitalKind = (document.getElementById('prodKindInput').value || product.kind) === 'digital';
          var checkoutUrl = window.location.origin + '/v1/checkout/' + encodeURIComponent(product.id) + '/' + encodeURIComponent(st.code);
          var isOnceCls = def.mode === 'payment' ? ' is-once' : '';
          var onCls = st.enabled ? ' is-on' : '';

          var footerRight = st.planId
            ? ('<div style="display:flex;gap:6px;flex-wrap:wrap">' +
                '<button type="button" class="btn secondary xs copy-btn" data-copy-checkout="' + esc(checkoutUrl) + '">' +
                  '<span class="copy-state idle">复制结账链接</span><span class="copy-state done">✓ 已复制</span>' +
                '</button>' +
                (!st.hasUnitAmount ? '<button type="button" class="btn xs" data-sync-plan="' + esc(st.planId) + '">同步 Stripe 价格</button>' : '') +
              '</div>')
            : '<span class="meta">保存后自动调用 Stripe API 生成 Price ID</span>';

          return '<div class="tier-row' + onCls + isOnceCls + '" data-tier-row="' + esc(def.key) + '" style="--i:' + idx + '">' +
            '<div class="tier-head">' +
              '<div class="tier-head-left">' +
                '<div class="tier-ico">' + def.icon + '</div>' +
                '<div class="tier-title-wrap">' +
                  '<div class="tier-title"><span>' + esc(def.label) + '</span><span data-tier-badge>' + getTierBadgeHtml(st) + '</span></div>' +
                  '<div class="tier-sub">' + esc(def.sub) + '</div>' +
                '</div>' +
              '</div>' +
              '<div class="tier-head-right">' +
                '<span class="tier-summary-price" data-tier-price-sum>' + esc(st.enabled ? (formatDisplayAmount(st.amount, st.currency) + ' ' + def.suffix) : (st.planId ? '已关闭' : '未开启')) + '</span>' +
                '<label class="ios-switch" aria-label="开启或关闭' + esc(def.label) + '">' +
                  '<input type="checkbox" data-tier-toggle="' + esc(def.key) + '"' + (st.enabled ? ' checked' : '') + '>' +
                  '<span class="ios-track"><span class="ios-knob"></span></span>' +
                '</label>' +
              '</div>' +
            '</div>' +

            '<div class="accordion' + (st.enabled ? ' open' : '') + '" data-tier-acc="' + esc(def.key) + '">' +
              '<div class="accordion-inner">' +
                '<div class="tier-body-pad">' +
                  '<div class="form-grid">' +
                    '<div class="field">' +
                      '<label class="field-label"><span>定价与货币</span><span class="field-opt">' + esc(def.suffix) + '</span></label>' +
                      '<div class="money-group">' +
                        '<select data-tier-field="currency" data-tier-key="' + esc(def.key) + '" aria-label="货币">' + curOptionsHtml(st.currency) + '</select>' +
                        '<span class="money-div" aria-hidden="true"></span>' +
                        '<input type="number" step="' + (isZero ? '1' : '0.01') + '" min="' + (isZero ? '1' : '0.01') + '" data-tier-field="amount" data-tier-key="' + esc(def.key) + '" value="' + esc(st.amount) + '" placeholder="' + esc(def.prices[st.currency] || def.prices.usd) + '">' +
                      '</div>' +
                    '</div>' +
                    '<div class="field">' +
                      '<label class="field-label"><span>展示名称</span><span class="field-opt">买家可见</span></label>' +
                      '<input class="ctl" data-tier-field="name" data-tier-key="' + esc(def.key) + '" value="' + esc(st.name) + '">' +
                    '</div>' +
                    '<div class="field">' +
                      '<label class="field-label"><span>权限标签</span><span class="field-opt">逗号分隔</span></label>' +
                      '<input class="ctl" data-tier-field="entitlements" data-tier-key="' + esc(def.key) + '" value="' + esc(st.entitlements) + '" placeholder="pro, hd_4k">' +
                    '</div>' +
                    '<div class="field"' + (isDigitalKind ? ' hidden' : '') + '>' +
                      '<label class="field-label"><span>最大激活设备</span><span class="field-opt">留空继承项目</span></label>' +
                      '<input class="ctl num" type="number" min="1" max="1000" data-tier-field="maxActivations" data-tier-key="' + esc(def.key) + '" value="' + esc(st.maxActivations) + '" placeholder="继承项目设置">' +
                    '</div>' +
                  '</div>' +
                  '<div class="tier-meta-strip">' +
                    '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
                      (st.planId
                        ? ('<span class="badge blue mono">' + esc(st.code) + '</span><span class="plan-card-id">' + esc(st.stripePriceId) + '</span>')
                        : ('<span class="meta">代码</span><input class="ctl mono" style="height:32px;width:154px;font-size:12.5px;padding:0 10px" data-tier-field="code" data-tier-key="' + esc(def.key) + '" value="' + esc(st.code) + '">')) +
                    '</div>' +
                    footerRight +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>';
        }).join('');

        /* Bind Switch Toggles */
        host.querySelectorAll('[data-tier-toggle]').forEach(function (chk) {
          chk.addEventListener('change', function () {
            var key = chk.dataset.tierToggle;
            var st = matrixState[key];
            if (!st) return;
            st.enabled = chk.checked;
            var acc = host.querySelector('[data-tier-acc="' + key + '"]');
            if (acc) acc.classList.toggle('open', st.enabled);
            updateMatrixSummaryAndPreview();
          });
        });

        /* Bind Matrix Inputs */
        host.querySelectorAll('[data-tier-field]').forEach(function (el) {
          var handler = function () {
            var key = el.dataset.tierKey;
            var field = el.dataset.tierField;
            var st = matrixState[key];
            if (!st) return;
            if (field === 'currency') {
              st.currency = el.value;
              var amtInput = host.querySelector('[data-tier-key="' + key + '"][data-tier-field="amount"]');
              syncAmountInputStep(amtInput, st.currency);
              var suggested = st.def.prices[st.currency] || st.def.prices.usd;
              if (amtInput) amtInput.placeholder = suggested;
              if (!st.planId && !st.amountTouched) {
                st.amount = suggested;
                if (amtInput) amtInput.value = suggested;
              } else if (ZERO_DEC[st.currency] && st.amount) {
                var rounded = Math.max(1, Math.round(Number(st.amount)));
                if (Number.isFinite(rounded)) {
                  st.amount = String(rounded);
                  if (amtInput) amtInput.value = st.amount;
                }
              }
            } else if (field === 'amount') {
              st.amount = el.value;
              st.amountTouched = el.value.trim().length > 0;
            } else {
              st[field] = el.value;
              if (field === 'code') st.codeTouched = true;
              if (field === 'name') st.nameTouched = true;
              if (field === 'entitlements') st.entitlementsTouched = true;
            }
            updateMatrixSummaryAndPreview();
          };
          el.addEventListener('input', handler);
          el.addEventListener('change', handler);
        });

        /* Bind Copy & Sync buttons inside Matrix */
        host.querySelectorAll('[data-copy-checkout]').forEach(function (btn) {
          btn.addEventListener('click', function () { copyText(btn.dataset.copyCheckout, btn, '已复制直达结账链接'); });
        });
        host.querySelectorAll('[data-sync-plan]').forEach(function (btn) {
          btn.addEventListener('click', async function () {
            setBusy(btn, true, btn, '同步中...');
            try {
              await api('/admin/api/plans/' + encodeURIComponent(btn.dataset.syncPlan) + '/sync-price', { method: 'POST' });
              showToast('已从 Stripe 同步最新金额');
              await loadProducts();
            } catch (err) {
              showToast(err.message, true);
              setBusy(btn, false, btn);
            }
          });
        });

        renderCustomPlans(product);
        updateMatrixSummaryAndPreview();
      }

      function renderCustomPlans(product) {
        var wrap = document.getElementById('customPlansWrap');
        var listEl = document.getElementById('customPlanList');
        if (!customPlansState.length) {
          wrap.hidden = true;
          listEl.innerHTML = '';
          return;
        }
        wrap.hidden = false;
        listEl.innerHTML = customPlansState.map(function (pl) {
          var checkoutUrl = window.location.origin + '/v1/checkout/' + encodeURIComponent(product.id) + '/' + encodeURIComponent(pl.code);
          var intKey = (pl.billing_interval || 'month') + ':' + (pl.billing_interval_count || 1);
          var suffix = pl.mode === 'payment' ? '买断' : (CYCLE_LABELS[intKey] || '/ 期');
          var priceStr = pl.unit_amount != null && pl.currency
            ? (formatDisplayAmount(formatMinorToMajorInput(pl.unit_amount, pl.currency), pl.currency) + ' ' + suffix)
            : '未同步金额';
          var ents = (pl.entitlements || []).map(function (e) { return '<span class="badge">' + esc(e) + '</span>'; }).join('');
          return '<article class="custom-plan-card">' +
            '<div>' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px">' +
                '<div>' +
                  '<div style="font-size:15px;font-weight:700">' + esc(pl.name) + '</div>' +
                  '<div class="badges" style="margin-top:4px"><span class="badge blue mono">' + esc(pl.code) + '</span><span class="badge">' + esc(priceStr) + '</span>' + (pl.is_public === 0 ? '<span class="badge orange">API-only</span>' : '') + '</div>' +
                '</div>' +
                '<label class="ios-switch" aria-label="切换套餐状态">' +
                  '<input type="checkbox" data-custom-toggle="' + esc(pl.id) + '"' + (pl.active ? ' checked' : '') + '>' +
                  '<span class="ios-track"><span class="ios-knob"></span></span>' +
                '</label>' +
              '</div>' +
              '<div style="margin-top:10px"><span class="plan-card-id">' + esc(pl.stripe_price_id) + '</span></div>' +
              (ents ? '<div class="badges" style="margin-top:8px">' + ents + '</div>' : '') +
            '</div>' +
            '<div class="plan-card-foot">' +
              '<button type="button" class="btn secondary xs copy-btn" data-copy-checkout="' + esc(checkoutUrl) + '">' +
                '<span class="copy-state idle">复制结账链接</span><span class="copy-state done">✓ 已复制</span>' +
              '</button>' +
              '<button type="button" class="btn secondary xs" data-edit-plan="' + esc(pl.id) + '">编辑 / 改价</button>' +
              (pl.unit_amount == null ? '<button type="button" class="btn xs" data-sync-plan="' + esc(pl.id) + '">同步价格</button>' : '') +
            '</div>' +
          '</article>';
        }).join('');

        listEl.querySelectorAll('[data-copy-checkout]').forEach(function (btn) {
          btn.addEventListener('click', function () { copyText(btn.dataset.copyCheckout, btn, '已复制直达结账链接'); });
        });
        listEl.querySelectorAll('[data-edit-plan]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var pl = customPlansState.find(function (x) { return x.id === btn.dataset.editPlan; });
            if (pl) openEditPlanModal(pl);
          });
        });
        listEl.querySelectorAll('[data-sync-plan]').forEach(function (btn) {
          btn.addEventListener('click', async function () {
            setBusy(btn, true, btn, '同步中...');
            try {
              await api('/admin/api/plans/' + encodeURIComponent(btn.dataset.syncPlan) + '/sync-price', { method: 'POST' });
              showToast('已从 Stripe 同步最新金额');
              await loadProducts();
            } catch (err) {
              showToast(err.message, true);
              setBusy(btn, false, btn);
            }
          });
        });
        listEl.querySelectorAll('[data-custom-toggle]').forEach(function (chk) {
          chk.addEventListener('change', async function () {
            var nextActive = chk.checked ? 1 : 0;
            try {
              await api('/admin/api/plans/' + encodeURIComponent(chk.dataset.customToggle), {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ active: nextActive }),
              });
              showToast(nextActive ? '套餐已上线' : '套餐已下线');
              await loadProducts();
            } catch (err) {
              chk.checked = !chk.checked;
              showToast(err.message, true);
            }
          });
        });
      }

      /* Matrix Default Currency & Batch Save */
      document.getElementById('matrixDefaultCurrency').addEventListener('change', function () {
        var cur = this.value;
        var host = document.getElementById('tierMatrix');
        PLAN_PRESETS.forEach(function (def) {
          var st = matrixState[def.key];
          if (!st || st.planId || st.amountTouched) return;
          st.currency = cur;
          st.amount = def.prices[cur] || def.prices.usd;
          var curSel = host.querySelector('[data-tier-key="' + def.key + '"][data-tier-field="currency"]');
          var amtIn = host.querySelector('[data-tier-key="' + def.key + '"][data-tier-field="amount"]');
          if (curSel) curSel.value = cur;
          if (amtIn) {
            syncAmountInputStep(amtIn, cur);
            amtIn.value = st.amount;
            amtIn.placeholder = st.amount;
          }
        });
        updateMatrixSummaryAndPreview();
      });

      document.getElementById('revertMatrixBtn').addEventListener('click', function () {
        var prod = products.find(function (p) { return p.id === selectedId; });
        if (prod) {
          renderPricingMatrix(prod);
          showToast('已撤销未保存的定价修改');
        }
      });

      document.getElementById('saveMatrixBtn').addEventListener('click', async function () {
        if (!selectedId) return;
        var ops = [];
        for (var i = 0; i < PLAN_PRESETS.length; i += 1) {
          var st = matrixState[PLAN_PRESETS[i].key];
          if (!st) continue;
          var act = computeTierAction(st);
          if (act === 'none') continue;
          if (act === 'create' || act === 'update') {
            if (!st.name.trim()) { showToast(st.def.label + '：请填写展示名称', true); return; }
            if (act === 'create') {
              if (!st.code.trim()) { showToast(st.def.label + '：请填写套餐代码', true); return; }
              if (!st.amount.trim() || Number(st.amount) <= 0) { showToast(st.def.label + '：请填写大于 0 的金额', true); return; }
            }
          }
          ops.push({ action: act, state: st });
        }
        if (!ops.length) return;

        var btn = this;
        var lbl = document.getElementById('saveMatrixBtnLabel');
        setBusy(btn, true, lbl, '正在同步 Stripe...');
        var created = 0, updated = 0, disabled = 0;
        try {
          for (var j = 0; j < ops.length; j += 1) {
            var op = ops[j];
            var s = op.state;
            if (op.action === 'create') {
              await api('/admin/api/products/' + encodeURIComponent(selectedId) + '/plans', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  code: s.code.trim(),
                  name: s.name.trim(),
                  mode: s.def.mode,
                  amount: s.amount.trim(),
                  currency: s.currency,
                  billing_interval: s.def.interval,
                  billing_interval_count: s.def.intervalCount,
                  entitlements: s.entitlements.trim(),
                  max_activations: s.maxActivations.trim() ? Number(s.maxActivations) : null,
                  sort_order: s.def.sortOrder
                })
              });
              created += 1;
            } else if (op.action === 'disable') {
              await api('/admin/api/plans/' + encodeURIComponent(s.planId), {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ active: 0 })
              });
              disabled += 1;
            } else if (op.action === 'update') {
              var patch = {
                active: 1,
                name: s.name.trim(),
                entitlements: s.entitlements.trim(),
                max_activations: s.maxActivations.trim() ? Number(s.maxActivations) : null
              };
              if (s.amount.trim()) {
                patch.amount = s.amount.trim();
                patch.currency = s.currency;
                patch.mode = s.def.mode;
                if (s.def.mode === 'subscription') {
                  patch.billing_interval = s.def.interval;
                  patch.billing_interval_count = s.def.intervalCount;
                }
              }
              await api('/admin/api/plans/' + encodeURIComponent(s.planId), {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(patch)
              });
              updated += 1;
            }
          }
          var summary = [];
          if (created) summary.push('新上架 ' + created + ' 项');
          if (updated) summary.push('更新 ' + updated + ' 项');
          if (disabled) summary.push('关闭下线 ' + disabled + ' 项');
          showToast('定价方案已同步：' + summary.join('，'));
          await loadProducts();
        } catch (err) {
          showToast(err.message, true);
        } finally {
          setBusy(btn, false, lbl);
        }
      });

      /* Custom Plan Modal Logic */
      function syncCustomPlanModalUI() {
        var isAuto = cpPriceMode === 'auto';
        var isSub = document.getElementById('cpModeSel').value === 'subscription';
        document.getElementById('cpAutoAccordion').classList.toggle('open', isAuto);
        document.getElementById('cpManualAccordion').classList.toggle('open', !isAuto);
        document.getElementById('cpAmount').required = isAuto;
        document.getElementById('cpPriceId').required = !isAuto;
        document.getElementById('cpCycleWrap').style.opacity = isSub ? '1' : '0.42';
        document.getElementById('cpCycle').disabled = !isSub;
        document.getElementById('cpSubmitBtn').textContent = isAuto ? '生成 Stripe 价格并创建' : '保存并绑定套餐';
      }

      document.getElementById('openCustomPlanBtn').addEventListener('click', function () {
        document.getElementById('customPlanForm').reset();
        document.getElementById('cpSyncStripe').checked = true;
        if (document.getElementById('cpIsPublic')) document.getElementById('cpIsPublic').checked = true;
        document.getElementById('cpCurrency').value = document.getElementById('matrixDefaultCurrency').value || 'usd';
        syncAmountInputStep(document.getElementById('cpAmount'), document.getElementById('cpCurrency').value);
        cpPriceMode = 'auto';
        setSegByData(cpPriceModeCtrl, 'data-cp-mode', 'auto');
        syncCustomPlanModalUI();
        openSheet('customPlanDialog');
        requestAnimationFrame(function () { if (cpPriceModeCtrl) cpPriceModeCtrl.sync(true); });
      });

      document.getElementById('cpModeSel').addEventListener('change', syncCustomPlanModalUI);
      document.getElementById('cpCurrency').addEventListener('change', function () {
        syncAmountInputStep(document.getElementById('cpAmount'), this.value);
      });

      document.getElementById('customPlanForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        if (!selectedId) return;
        var f = e.target;
        var btn = document.getElementById('cpSubmitBtn');
        var mode = f.elements.modeSelect.value;
        var body = {
          code: f.elements.code.value.trim(),
          name: f.elements.name.value.trim(),
          mode: mode,
          entitlements: f.elements.entitlements.value.trim(),
          max_activations: f.elements.max_activations.value.trim() ? Number(f.elements.max_activations.value) : null,
          is_public: f.elements.is_public && !f.elements.is_public.checked ? 0 : 1,
          sort_order: 60
        };
        if (cpPriceMode === 'auto') {
          body.amount = f.elements.amount.value.trim();
          body.currency = f.elements.currency.value;
          if (mode === 'subscription') {
            var parts = f.elements.cycle.value.split(':');
            body.billing_interval = parts[0];
            body.billing_interval_count = Number(parts[1] || 1);
          }
        } else {
          body.stripe_price_id = f.elements.stripe_price_id.value.trim();
          body.sync_from_stripe = f.elements.sync_from_stripe.checked;
        }
        setBusy(btn, true, btn, cpPriceMode === 'auto' ? '正在调用 Stripe...' : '保存中...');
        try {
          var res = await api('/admin/api/products/' + encodeURIComponent(selectedId) + '/plans', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          closeSheet(document.getElementById('customPlanDialog'));
          showToast('自定义套餐已创建 · ' + res.stripe_price_id);
          await loadProducts();
        } catch (err) {
          showToast(err.message, true);
        } finally {
          setBusy(btn, false, btn);
        }
      });

      /* Edit Plan Modal Cycle & Currency Precision */
      document.getElementById('editPlanMode').addEventListener('change', function () {
        document.getElementById('editPlanCycleWrap').style.opacity = this.value === 'subscription' ? '1' : '0.42';
        document.getElementById('editPlanCycle').disabled = this.value !== 'subscription';
      });
      document.getElementById('editPlanCurrency').addEventListener('change', function () {
        syncAmountInputStep(document.getElementById('editPlanAmount'), this.value);
      });

      /* Spotlight Focal Card + Rolling KPIs */
      function updateSpotlightAndKpis() {
        var totalPlans = products.reduce(function (sum, p) {
          return sum + (p.plans || []).filter(function (pl) { return pl.active; }).length;
        }, 0);
        animateNumber(document.getElementById('kpiProducts'), products.length);
        document.getElementById('kpiPlansMeta').textContent = totalPlans + ' 个启用套餐';
        animateNumber(document.getElementById('kpiLicenses'), activeLicenseCount);
        animateNumber(document.getElementById('kpiDonations'), activeDonationCount);

        var activeProd = products.find(function (p) { return p.id === selectedId; }) || products[0] || null;
        var spotDot = document.getElementById('spotDot');
        var spotBadge = document.getElementById('spotBadge');
        var spotTitle = document.getElementById('spotTitle');
        var spotSub = document.getElementById('spotSub');
        var spotActions = document.getElementById('spotActions');

        if (!activeProd) {
          spotDot.className = 'spot-dot';
          spotBadge.textContent = '准备就绪';
          spotTitle.textContent = '创建你的第一个收款项目';
          spotSub.textContent = '注册项目后即可直接填价格，自动调用 Stripe API 生成 Price ID 并生成买家定价页';
          spotActions.innerHTML = '<button class="btn btn-bib light-pill" id="spotCreateTrigger" type="button"><span>+ 立即新建项目</span><span class="bib-orb"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M8 3.5v9M3.5 8h9"/></svg></span></button>';
          document.getElementById('spotCreateTrigger').addEventListener('click', resetProductForm);
          return;
        }

        var planCount = (activeProd.plans || []).length;
        var activeCount = (activeProd.plans || []).filter(function (pl) { return pl.active; }).length;
        var landingPath = '/p/' + encodeURIComponent(activeProd.id);
        var fullLanding = window.location.origin + landingPath;

        spotDot.className = 'spot-dot' + (activeProd.active ? '' : ' off');
        spotBadge.textContent = activeProd.active ? ('运行中 · ' + activeProd.id) : ('已停用 · ' + activeProd.id);
        spotTitle.textContent = activeProd.name;
        var kindDesc = activeProd.kind === 'donation' ? '赞赏支持项目' : (activeProd.kind === 'digital' ? '数字直付项目' : '授权密钥项目');
        var secretDesc = activeProd.kind === 'digital'
          ? (' · ' + (activeProd.has_fulfillment_secret ? '已配置履约密钥' : '未配置履约密钥'))
          : '';
        var isPublic = activeProd.public_checkout !== 0;
        var visDesc = isPublic ? '' : ' · 仅 API 结账（公开页已隐藏）';
        spotSub.textContent = kindDesc + ' · 共 ' + planCount + ' 个套餐（' + activeCount + ' 个启用中）' + secretDesc + visDesc;
        if (isPublic) {
          spotActions.innerHTML =
            '<a class="btn btn-bib light-pill" href="' + landingPath + '" target="_blank" rel="noopener"><span>预览买家定价页</span><span class="bib-orb"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 11L11 5M6 5h5v5"/></svg></span></a>' +
            '<button class="btn btn-bib glass-pill copy-btn" id="spotCopyLanding" type="button">' +
              '<span class="copy-state idle"><span>复制落地页链接</span></span>' +
              '<span class="copy-state done"><span>✓ 已复制链接</span></span>' +
              '<span class="bib-orb"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.6"/><path d="M10.5 5.5V4.2A1.2 1.2 0 0 0 9.3 3H4.2A1.2 1.2 0 0 0 3 4.2v5.1a1.2 1.2 0 0 0 1.2 1.2h1.3"/></svg></span>' +
            '</button>';
          document.getElementById('spotCopyLanding').addEventListener('click', function () {
            copyText(fullLanding, this, '已复制商品落地页链接');
          });
        } else {
          spotActions.innerHTML = '<span class="badge orange" style="font-size:13px;padding:7px 14px">仅 API 结账 · /p/' + esc(activeProd.id) + ' 已关闭</span>';
        }
      }

      /* Load & Render Products */
      async function loadProducts() {
        var listEl = document.getElementById('productList');
        if (!products.length) listEl.innerHTML = skeletonHtml(3);
        try {
          var data = await api('/admin/api/products');
          products = data.products || [];
          renderProductList();
          syncProductSelects();
          if (selectedId) {
            var found = products.find(function (p) { return p.id === selectedId; });
            if (found) fillProductForm(found, false);
          } else if (products.length && !document.getElementById('prodId').value) {
            fillProductForm(products[0], true);
          } else if (!products.length) {
            resetProductForm();
          }
          updateSpotlightAndKpis();
        } catch (err) {
          listEl.innerHTML = emptyHtml('加载项目失败', err.message);
          showToast(err.message, true);
        }
      }

      function renderProductList() {
        var el = document.getElementById('productList');
        if (!products.length) {
          projPill.classList.remove('visible');
          el.innerHTML = emptyHtml('暂无项目', '点击右上角「+ 新建」创建项目');
          return;
        }
        el.innerHTML = products.map(function (p) {
          var sel = p.id === selectedId ? ' selected' : '';
          var planCount = p.plans ? p.plans.length : 0;
          var kindBadgeCls = p.kind === 'digital' ? 'blue' : (p.kind === 'donation' ? 'orange' : '');
          var kindLabel = KIND_LABELS[p.kind] || p.kind;
          var secretMeta = p.kind === 'digital'
            ? (' · ' + (p.has_fulfillment_secret ? '已配密钥' : '未配密钥'))
            : '';
          return '<button type="button" class="proj-row' + sel + '" data-id="' + esc(p.id) + '">' +
            '<div style="min-width:0">' +
              '<div class="proj-name">' + esc(p.name) + '</div>' +
              '<div class="proj-sub num">' + esc(p.id) + ' · ' + planCount + ' 个套餐' + esc(secretMeta) + '</div>' +
            '</div>' +
            '<div class="badges" style="flex-shrink:0">' +
              (p.public_checkout === 0 ? '<span class="badge orange">API-only</span>' : '') +
              '<span class="badge ' + kindBadgeCls + '">' + esc(kindLabel) + '</span>' +
              '<span class="badge ' + (p.active ? 'green' : 'red') + '">' + (p.active ? '启用' : '停用') + '</span>' +
            '</div>' +
          '</button>';
        }).join('');

        el.querySelectorAll('.proj-row').forEach(function (b) {
          b.addEventListener('click', function () {
            var p = products.find(function (x) { return x.id === b.dataset.id; });
            if (p) fillProductForm(p, false);
          });
        });
        requestAnimationFrame(function () { syncProjSpringPill(false); });
      }

      var issueExpiryCustom = false;
      var issueLastProductId = '';
      var issueLastPlanCode = '';
      var dtpOpen = false;
      var dtpMode = 'day';
      var dtpViewYear = new Date().getFullYear();
      var dtpViewMonth = new Date().getMonth();
      var dtpActivePreset = '';

      var DTP_ICO_CAL = '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="2.6" y="3.8" width="12.8" height="11.6" rx="2.6"/><path d="M2.6 7.5h12.8M6.1 2.2v2.8M11.9 2.2v2.8"/></svg>';
      var DTP_ICO_INF = '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6.4 11.8a2.8 2.8 0 1 1 0-5.6c1.5 0 2.4 1.3 2.6 2.8.2 1.5 1.1 2.8 2.6 2.8a2.8 2.8 0 1 0 0-5.6c-1.5 0-2.4 1.3-2.6 2.8-.2 1.5-1.1 2.8-2.6 2.8z"/></svg>';

      (function initDtpTimeOptions() {
        var hSel = document.getElementById('dtpHour');
        var mSel = document.getElementById('dtpMinute');
        var hOpts = '';
        for (var h = 0; h < 24; h += 1) hOpts += '<option value="' + pad2(h) + '">' + pad2(h) + '</option>';
        var mOpts = '';
        for (var m = 0; m < 60; m += 1) mOpts += '<option value="' + pad2(m) + '">' + pad2(m) + '</option>';
        hSel.innerHTML = hOpts;
        mSel.innerHTML = mOpts;
      })();

      function parseIssueExpiryDate() {
        var raw = document.getElementById('issueExpires').value.trim();
        if (!raw) return null;
        var d = new Date(raw);
        return isNaN(d.getTime()) ? null : d;
      }

      function renderIssueTrigger() {
        var trigger = document.getElementById('issueExpiresTrigger');
        var ico = document.getElementById('issueExpiresIco');
        var dateEl = document.getElementById('issueExpiresDateText');
        var chip = document.getElementById('issueExpiresTimeChip');
        var d = parseIssueExpiryDate();
        if (!d) {
          trigger.classList.add('is-lifetime');
          ico.innerHTML = DTP_ICO_INF;
          dateEl.textContent = '终身有效';
          chip.textContent = '永不过期';
          return;
        }
        trigger.classList.remove('is-lifetime');
        ico.innerHTML = DTP_ICO_CAL;
        dateEl.textContent = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
        chip.textContent = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
      }

      function setIssueExpiryValue(localVal, isCustom, presetKey) {
        document.getElementById('issueExpires').value = localVal || '';
        issueExpiryCustom = Boolean(isCustom);
        dtpActivePreset = presetKey || '';
        renderIssueTrigger();
        renderIssueExpiryStatus();
        if (dtpOpen) renderDatePopover();
      }

      function positionDatePopover() {
        var pop = document.getElementById('issueDatePopover');
        var trigger = document.getElementById('issueExpiresTrigger');
        if (!pop || !trigger) return;
        if (window.innerWidth <= 640) {
          pop.classList.remove('above');
          return;
        }
        var rect = trigger.getBoundingClientRect();
        var popW = Math.min(344, window.innerWidth - 24);
        var popH = pop.offsetHeight || 430;
        var spaceBelow = window.innerHeight - rect.bottom - 12;
        var spaceAbove = rect.top - 12;
        var openAbove = spaceBelow < popH && spaceAbove > spaceBelow;
        var top = openAbove ? Math.max(12, rect.top - popH - 8) : Math.min(window.innerHeight - popH - 12, rect.bottom + 8);
        var left = rect.right - popW;
        if (left < 12) left = 12;
        if (left + popW > window.innerWidth - 12) left = window.innerWidth - popW - 12;
        var originX = Math.max(24, Math.min(popW - 24, (rect.left + rect.width / 2) - left));
        pop.style.top = Math.round(top) + 'px';
        pop.style.left = Math.round(left) + 'px';
        pop.style.transformOrigin = Math.round(originX) + 'px ' + (openAbove ? 'bottom' : 'top');
        pop.classList.toggle('above', openAbove);
      }

      function renderDatePopover() {
        var selected = parseIssueExpiryDate();
        var now = new Date();
        var todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        var selDayKey = selected
          ? (selected.getFullYear() + '-' + selected.getMonth() + '-' + selected.getDate())
          : '';
        var todayKey = now.getFullYear() + '-' + now.getMonth() + '-' + now.getDate();

        document.querySelectorAll('#dtpPresets [data-dtp-preset]').forEach(function (btn) {
          var key = btn.dataset.dtpPreset;
          var active = (key === 'lifetime' && !selected) || (Boolean(selected) && dtpActivePreset === key);
          btn.classList.toggle('active', active);
        });

        var ymBtn = document.getElementById('dtpYmBtn');
        var ymLabel = document.getElementById('dtpYmLabel');
        ymBtn.classList.toggle('is-drill', dtpMode !== 'day');

        var grid = document.getElementById('dtpGrid');
        if (dtpMode === 'day') {
          ymLabel.textContent = dtpViewYear + ' 年 ' + (dtpViewMonth + 1) + ' 月';
          var firstDay = new Date(dtpViewYear, dtpViewMonth, 1);
          var startOffset = (firstDay.getDay() + 6) % 7;
          var startDate = new Date(dtpViewYear, dtpViewMonth, 1 - startOffset);
          var html = '<div class="dtp-weekdays">' +
            ['一', '二', '三', '四', '五', '六', '日'].map(function (w) { return '<span class="dtp-weekday">' + w + '</span>'; }).join('') +
            '</div><div class="dtp-days">';
          for (var i = 0; i < 42; i += 1) {
            var cell = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
            var y = cell.getFullYear();
            var m = cell.getMonth();
            var day = cell.getDate();
            var cellKey = y + '-' + m + '-' + day;
            var isOut = m !== dtpViewMonth;
            var isPast = cell.getTime() < todayStart;
            var isToday = cellKey === todayKey;
            var isSel = cellKey === selDayKey;
            var cls = 'dtp-day' + (isOut ? ' is-out' : '') + (isToday ? ' is-today' : '') + (isSel ? ' is-selected' : '');
            html += '<button type="button" class="' + cls + '" data-dtp-date="' + y + '-' + pad2(m + 1) + '-' + pad2(day) + '"' + (isPast ? ' disabled' : '') + '>' + day + '</button>';
          }
          html += '</div>';
          grid.innerHTML = html;
        } else if (dtpMode === 'month') {
          ymLabel.textContent = dtpViewYear + ' 年';
          var mHtml = '<div class="dtp-ym-grid">';
          for (var mo = 0; mo < 12; mo += 1) {
            var isPastMonth = dtpViewYear < now.getFullYear() || (dtpViewYear === now.getFullYear() && mo < now.getMonth());
            var isCurMonth = dtpViewYear === now.getFullYear() && mo === now.getMonth();
            var isSelMonth = Boolean(selected) && selected.getFullYear() === dtpViewYear && selected.getMonth() === mo;
            var mCls = 'dtp-ym-cell' + (isCurMonth ? ' is-current' : '') + (isSelMonth ? ' is-selected' : '');
            mHtml += '<button type="button" class="' + mCls + '" data-dtp-month="' + mo + '"' + (isPastMonth ? ' disabled' : '') + '>' + (mo + 1) + ' 月</button>';
          }
          mHtml += '</div>';
          grid.innerHTML = mHtml;
        } else {
          var baseYear = Math.floor(dtpViewYear / 12) * 12;
          if (baseYear < now.getFullYear()) baseYear = now.getFullYear();
          ymLabel.textContent = baseYear + ' – ' + (baseYear + 11);
          var yHtml = '<div class="dtp-ym-grid">';
          for (var k = 0; k < 12; k += 1) {
            var yr = baseYear + k;
            var isCurYear = yr === now.getFullYear();
            var isSelYear = Boolean(selected) && selected.getFullYear() === yr;
            var yCls = 'dtp-ym-cell' + (isCurYear ? ' is-current' : '') + (isSelYear ? ' is-selected' : '');
            yHtml += '<button type="button" class="' + yCls + '" data-dtp-year="' + yr + '">' + yr + '</button>';
          }
          yHtml += '</div>';
          grid.innerHTML = yHtml;
        }

        var timeRef = selected || now;
        var hh = pad2(timeRef.getHours());
        var mm = pad2(timeRef.getMinutes());
        document.getElementById('dtpHour').value = hh;
        document.getElementById('dtpMinute').value = mm;
        document.getElementById('dtpEodBtn').classList.toggle('active', Boolean(selected) && hh === '23' && mm === '59');

        var ctx = getSelectedIssueContext();
        document.getElementById('dtpPlanDefaultBtn').hidden = !ctx.plan;
      }

      function openDatePopover() {
        var pop = document.getElementById('issueDatePopover');
        var backdrop = document.getElementById('issueDateBackdrop');
        var trigger = document.getElementById('issueExpiresTrigger');
        var d = parseIssueExpiryDate() || new Date();
        dtpMode = 'day';
        dtpViewYear = d.getFullYear();
        dtpViewMonth = d.getMonth();
        dtpOpen = true;
        renderDatePopover();
        positionDatePopover();
        pop.classList.add('open');
        pop.setAttribute('aria-hidden', 'false');
        backdrop.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
        requestAnimationFrame(positionDatePopover);
      }

      function closeDatePopover(restoreFocus) {
        if (!dtpOpen) return;
        dtpOpen = false;
        var pop = document.getElementById('issueDatePopover');
        var backdrop = document.getElementById('issueDateBackdrop');
        var trigger = document.getElementById('issueExpiresTrigger');
        pop.classList.remove('open');
        pop.setAttribute('aria-hidden', 'true');
        backdrop.classList.remove('open');
        trigger.setAttribute('aria-expanded', 'false');
        if (restoreFocus) trigger.focus();
      }

      function applyDtpTimeChange(hourStr, minStr) {
        var now = new Date();
        var base = parseIssueExpiryDate();
        if (!base) {
          base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(hourStr), Number(minStr), 0, 0);
          if (base.getTime() <= now.getTime()) base.setDate(base.getDate() + 1);
        } else {
          base = new Date(base.getFullYear(), base.getMonth(), base.getDate(), Number(hourStr), Number(minStr), 0, 0);
        }
        dtpViewYear = base.getFullYear();
        dtpViewMonth = base.getMonth();
        setIssueExpiryValue(toDatetimeLocalValue(base), true, '');
      }

      document.getElementById('issueExpiresTrigger').addEventListener('click', function () {
        if (dtpOpen) closeDatePopover(false);
        else openDatePopover();
      });
      document.getElementById('issueDateBackdrop').addEventListener('click', function () {
        closeDatePopover(false);
      });
      document.getElementById('dtpDoneBtn').addEventListener('click', function () {
        closeDatePopover(true);
      });
      document.getElementById('dtpPlanDefaultBtn').addEventListener('click', function () {
        applyDefaultIssueExpiry();
        var d = parseIssueExpiryDate() || new Date();
        dtpMode = 'day';
        dtpViewYear = d.getFullYear();
        dtpViewMonth = d.getMonth();
        renderDatePopover();
      });
      document.getElementById('dtpPrevBtn').addEventListener('click', function () {
        if (dtpMode === 'day') {
          dtpViewMonth -= 1;
          if (dtpViewMonth < 0) { dtpViewMonth = 11; dtpViewYear -= 1; }
        } else if (dtpMode === 'month') {
          dtpViewYear = Math.max(new Date().getFullYear(), dtpViewYear - 1);
        } else {
          dtpViewYear = Math.max(new Date().getFullYear(), dtpViewYear - 12);
        }
        renderDatePopover();
      });
      document.getElementById('dtpNextBtn').addEventListener('click', function () {
        if (dtpMode === 'day') {
          dtpViewMonth += 1;
          if (dtpViewMonth > 11) { dtpViewMonth = 0; dtpViewYear += 1; }
        } else if (dtpMode === 'month') {
          dtpViewYear += 1;
        } else {
          dtpViewYear += 12;
        }
        renderDatePopover();
      });
      document.getElementById('dtpYmBtn').addEventListener('click', function () {
        if (dtpMode === 'day') dtpMode = 'month';
        else if (dtpMode === 'month') dtpMode = 'year';
        else dtpMode = 'day';
        renderDatePopover();
      });
      document.getElementById('dtpPresets').addEventListener('click', function (e) {
        var btn = e.target.closest('[data-dtp-preset]');
        if (!btn) return;
        var key = btn.dataset.dtpPreset;
        if (key === 'lifetime') {
          setIssueExpiryValue('', true, 'lifetime');
          closeDatePopover(true);
          return;
        }
        var parts = key.split(':');
        var target = addLocalBillingInterval(new Date(), parts[0], Number(parts[1] || 1));
        dtpMode = 'day';
        dtpViewYear = target.getFullYear();
        dtpViewMonth = target.getMonth();
        setIssueExpiryValue(toDatetimeLocalValue(target), true, key);
      });
      document.getElementById('dtpGrid').addEventListener('click', function (e) {
        var dayBtn = e.target.closest('[data-dtp-date]');
        if (dayBtn && !dayBtn.disabled) {
          var p = dayBtn.dataset.dtpDate.split('-');
          var h = Number(document.getElementById('dtpHour').value || 0);
          var m = Number(document.getElementById('dtpMinute').value || 0);
          var chosen = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), h, m, 0, 0);
          var now = new Date();
          if (chosen.getTime() <= now.getTime()) {
            var eod = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 23, 59, 0, 0);
            chosen = eod.getTime() > now.getTime() ? eod : new Date(now.getTime() + 60 * 60 * 1000);
            chosen.setSeconds(0, 0);
          }
          dtpViewYear = chosen.getFullYear();
          dtpViewMonth = chosen.getMonth();
          setIssueExpiryValue(toDatetimeLocalValue(chosen), true, '');
          return;
        }
        var monthBtn = e.target.closest('[data-dtp-month]');
        if (monthBtn && !monthBtn.disabled) {
          dtpViewMonth = Number(monthBtn.dataset.dtpMonth);
          dtpMode = 'day';
          renderDatePopover();
          return;
        }
        var yearBtn = e.target.closest('[data-dtp-year]');
        if (yearBtn) {
          dtpViewYear = Number(yearBtn.dataset.dtpYear);
          dtpMode = 'month';
          renderDatePopover();
        }
      });
      document.getElementById('dtpHour').addEventListener('change', function () {
        applyDtpTimeChange(this.value, document.getElementById('dtpMinute').value);
      });
      document.getElementById('dtpMinute').addEventListener('change', function () {
        applyDtpTimeChange(document.getElementById('dtpHour').value, this.value);
      });
      document.getElementById('dtpEodBtn').addEventListener('click', function () {
        applyDtpTimeChange('23', '59');
      });
      window.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && dtpOpen) {
          e.preventDefault();
          closeDatePopover(true);
        }
      });
      window.addEventListener('resize', function () { if (dtpOpen) positionDatePopover(); });
      window.addEventListener('scroll', function () { if (dtpOpen) positionDatePopover(); }, true);
      renderIssueTrigger();

      function pad2(n) { return String(n).padStart(2, '0'); }

      function toDatetimeLocalValue(d) {
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
          'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
      }

      function formatLocalDateTime(val) {
        if (!val) return '';
        var d = val instanceof Date ? val : new Date(val);
        if (isNaN(d.getTime())) return String(val);
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
          ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
      }

      function resolveIssuePlanCycle(plan) {
        if (!plan || plan.mode === 'payment') return null;
        if (plan.billing_interval) {
          var rawCount = Number(plan.billing_interval_count || 1);
          var count = isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : 1;
          return { interval: plan.billing_interval, count: count, source: 'plan' };
        }
        var normalized = String(plan.code || '').trim().replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
        if (!normalized) return null;
        var tokens = normalized.split(/[^a-z0-9]+/).filter(Boolean);
        var hasToken = function (list) { return tokens.some(function (t) { return list.indexOf(t) !== -1; }); };
        if (hasToken(['year', 'yearly', 'annual', 'annually', '1y', '1yr'])) return { interval: 'year', count: 1, source: 'code' };
        if (hasToken(['semiannual', 'halfyear', 'biannual', '6m', '6mo']) || /half[-_]?year/.test(normalized)) return { interval: 'month', count: 6, source: 'code' };
        if (hasToken(['quarter', 'quarterly', '3m', '3mo'])) return { interval: 'month', count: 3, source: 'code' };
        if (hasToken(['month', 'monthly', '1m', '1mo'])) return { interval: 'month', count: 1, source: 'code' };
        if (hasToken(['week', 'weekly', '1w', '1wk'])) return { interval: 'week', count: 1, source: 'code' };
        if (hasToken(['day', 'daily', '1d'])) return { interval: 'day', count: 1, source: 'code' };
        return null;
      }

      function describeIssueCycle(plan, cycle) {
        if (!plan) return { shortLabel: '终身', modeBadge: '默认签发', deltaText: '终身有效' };
        if (plan.mode === 'payment') return { shortLabel: '终身买断', modeBadge: '一次买断', deltaText: '终身有效' };
        if (!cycle) return { shortLabel: '未设周期', modeBadge: '未配置周期', deltaText: '未配置周期' };
        var c = cycle.count;
        if (cycle.interval === 'day') {
          return { shortLabel: c === 1 ? '按天' : ('每 ' + c + ' 天'), modeBadge: c === 1 ? '按天订阅' : ('每 ' + c + ' 天订阅'), deltaText: '+' + c + ' 天' };
        }
        if (cycle.interval === 'week') {
          return { shortLabel: c === 1 ? '按周' : ('每 ' + c + ' 周'), modeBadge: c === 1 ? '按周订阅' : ('每 ' + c + ' 周订阅'), deltaText: '+' + c + ' 周' };
        }
        if (cycle.interval === 'month') {
          if (c === 3) return { shortLabel: '按季', modeBadge: '按季订阅', deltaText: '+3 个月' };
          return { shortLabel: c === 1 ? '按月' : ('每 ' + c + ' 个月'), modeBadge: c === 1 ? '按月订阅' : ('每 ' + c + ' 个月订阅'), deltaText: '+' + c + ' 个月' };
        }
        return { shortLabel: c === 1 ? '按年' : ('每 ' + c + ' 年'), modeBadge: c === 1 ? '按年订阅' : ('每 ' + c + ' 年订阅'), deltaText: '+' + c + ' 年' };
      }

      function addLocalBillingInterval(base, interval, count) {
        var safeCount = Math.max(1, Math.floor(Number(count) || 1));
        if (interval === 'day') {
          var d1 = new Date(base.getTime());
          d1.setDate(d1.getDate() + safeCount);
          d1.setSeconds(0, 0);
          return d1;
        }
        if (interval === 'week') {
          var d2 = new Date(base.getTime());
          d2.setDate(d2.getDate() + safeCount * 7);
          d2.setSeconds(0, 0);
          return d2;
        }
        var monthsToAdd = interval === 'year' ? safeCount * 12 : safeCount;
        var totalMonths = base.getFullYear() * 12 + base.getMonth() + monthsToAdd;
        var targetYear = Math.floor(totalMonths / 12);
        var targetMonth = ((totalMonths % 12) + 12) % 12;
        var maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
        var clampedDay = Math.min(base.getDate(), maxDay);
        return new Date(targetYear, targetMonth, clampedDay, base.getHours(), base.getMinutes(), 0, 0);
      }

      function getSelectedIssueContext() {
        var pid = document.getElementById('issueProductSelect').value;
        var prod = products.find(function (p) { return p.id === pid; }) || null;
        var planCode = document.getElementById('issuePlanCode').value;
        var plans = (prod && prod.plans) || [];
        var plan = planCode ? (plans.find(function (pl) { return pl.code === planCode; }) || null) : null;
        var cycle = resolveIssuePlanCycle(plan);
        var desc = describeIssueCycle(plan, cycle);
        return { prod: prod, plan: plan, cycle: cycle, desc: desc };
      }

      function renderIssueExpiryStatus() {
        var ctx = getSelectedIssueContext();
        var bar = document.getElementById('issueExpiryBar');
        var badge = document.getElementById('issueExpiryBadge');
        var summary = document.getElementById('issueExpirySummary');
        var resetBtn = document.getElementById('issueResetExpiryBtn');
        var lifeBtn = document.getElementById('issueLifetimeBtn');
        var planHint = document.getElementById('issuePlanCycleHint');
        var expHint = document.getElementById('issueExpiresHint');
        var expVal = document.getElementById('issueExpires').value.trim();

        if (!ctx.prod) {
          bar.hidden = true;
          planHint.textContent = '无可用项目';
          expHint.textContent = '留空终身';
          expHint.className = 'field-opt';
          return;
        }

        bar.hidden = false;
        planHint.textContent = ctx.desc.shortLabel;

        if (issueExpiryCustom) {
          if (expVal) {
            var customDate = new Date(expVal);
            var validCustom = !isNaN(customDate.getTime());
            expHint.textContent = '已手动指定';
            expHint.className = 'field-opt warn';
            badge.className = 'badge orange';
            badge.textContent = '手动覆盖';
            summary.textContent = (validCustom ? ('将签发至 ' + formatLocalDateTime(customDate)) : '自定义到期时间格式无效') +
              (ctx.plan ? ('（已覆盖 ' + ctx.plan.code + ' 默认规则）') : '');
            resetBtn.hidden = !ctx.plan;
            lifeBtn.hidden = false;
            return;
          }
          if (ctx.cycle) {
            expHint.textContent = '手动设为终身';
            expHint.className = 'field-opt warn';
            badge.className = 'badge orange';
            badge.textContent = '手动覆盖';
            summary.textContent = '将签发为 终身有效（已覆盖 ' + ctx.plan.code + ' 的 ' + ctx.desc.deltaText + ' 规则）';
            resetBtn.hidden = false;
            lifeBtn.hidden = true;
            return;
          }
          issueExpiryCustom = false;
        }

        if (ctx.cycle && expVal) {
          var autoDate = new Date(expVal);
          expHint.textContent = '自动 ' + ctx.desc.deltaText;
          expHint.className = 'field-opt accent';
          badge.className = 'badge blue';
          badge.textContent = ctx.desc.modeBadge;
          summary.textContent = '将签发至 ' + formatLocalDateTime(autoDate) +
            '（按 ' + ctx.plan.code + ' 自动 ' + ctx.desc.deltaText +
            (ctx.cycle.source === 'code' ? '，由套餐代码推断' : '') + '）';
          resetBtn.hidden = true;
          lifeBtn.hidden = false;
          return;
        }

        if (ctx.plan && ctx.plan.mode === 'payment') {
          expHint.textContent = '一次买断 · 终身';
          expHint.className = 'field-opt';
          badge.className = 'badge green';
          badge.textContent = '一次买断';
          summary.textContent = '将签发为 终身有效（' + ctx.plan.code + ' 无到期限制，如需限时可手动选择时间）';
          resetBtn.hidden = true;
          lifeBtn.hidden = true;
          return;
        }

        if (ctx.plan && ctx.plan.mode === 'subscription') {
          expHint.textContent = '未设周期 · 可手选';
          expHint.className = 'field-opt warn';
          badge.className = 'badge orange';
          badge.textContent = '未配置周期';
          summary.textContent = '套餐 ' + ctx.plan.code + ' 未配置计费周期，留空将签发为终身有效，请按需手动指定到期时间';
          resetBtn.hidden = true;
          lifeBtn.hidden = true;
          return;
        }

        expHint.textContent = '留空终身';
        expHint.className = 'field-opt';
        badge.className = 'badge';
        badge.textContent = '默认签发';
        summary.textContent = '该项目暂未配置套餐，将以 manual 签发；留空为终身有效';
        resetBtn.hidden = true;
        lifeBtn.hidden = true;
      }

      function applyDefaultIssueExpiry() {
        var ctx = getSelectedIssueContext();
        var now = new Date();
        if (ctx.cycle) {
          var target = addLocalBillingInterval(now, ctx.cycle.interval, ctx.cycle.count);
          var presetKey = ctx.cycle.interval + ':' + ctx.cycle.count;
          setIssueExpiryValue(toDatetimeLocalValue(target), false, presetKey);
        } else {
          setIssueExpiryValue('', false, 'lifetime');
        }
      }

      function syncProductSelects() {
        var licProds = products.filter(function (p) { return p.kind === 'license'; });
        var issueSel = document.getElementById('issueProductSelect');
        var prevIssue = issueSel.value;
        issueSel.innerHTML = licProds.length
          ? licProds.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + ' (' + esc(p.id) + ')</option>'; }).join('')
          : '<option value="">暂无授权项目</option>';
        if (prevIssue && licProds.some(function (p) { return p.id === prevIssue; })) issueSel.value = prevIssue;
        syncIssuePlanOptions(true);

        var f = document.getElementById('licFilterProduct');
        var cur = f.value;
        f.innerHTML = '<option value="">全部项目</option>' + products.map(function (p) {
          return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>';
        }).join('');
        f.value = cur;

        var ofp = document.getElementById('orderFilterProduct');
        if (ofp) {
          var ocur = ofp.value;
          ofp.innerHTML = '<option value="">全部项目</option>' + products.map(function (p) {
            return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>';
          }).join('');
          ofp.value = ocur;
        }
      }

      function syncIssuePlanOptions(preserveSelection) {
        var pid = document.getElementById('issueProductSelect').value;
        var prod = products.find(function (p) { return p.id === pid; });
        var planSel = document.getElementById('issuePlanCode');
        var prevPlan = preserveSelection ? planSel.value : '';
        var plans = (prod && prod.plans) || [];

        if (plans.length) {
          planSel.innerHTML = plans.map(function (pl) {
            var cycle = resolveIssuePlanCycle(pl);
            var desc = describeIssueCycle(pl, cycle);
            var statusSuffix = pl.active ? '' : ' [已停用]';
            return '<option value="' + esc(pl.code) + '">' +
              esc(pl.name) + ' · ' + esc(pl.code) + ' (' + esc(desc.shortLabel) + ')' + statusSuffix +
            '</option>';
          }).join('');
          if (prevPlan && plans.some(function (pl) { return pl.code === prevPlan; })) {
            planSel.value = prevPlan;
          } else {
            var firstActive = plans.find(function (pl) { return pl.active; }) || plans[0];
            planSel.value = firstActive.code;
          }
        } else {
          planSel.innerHTML = '<option value="">默认手动签发 · manual (终身)</option>';
          planSel.value = '';
        }

        var nextPlan = planSel.value;
        var selectionChanged = pid !== issueLastProductId || nextPlan !== issueLastPlanCode;
        issueLastProductId = pid;
        issueLastPlanCode = nextPlan;

        if (selectionChanged || !issueExpiryCustom) {
          applyDefaultIssueExpiry();
        } else {
          renderIssueExpiryStatus();
        }
      }

      document.getElementById('issueProductSelect').addEventListener('change', function () {
        syncIssuePlanOptions(false);
      });
      document.getElementById('issuePlanCode').addEventListener('change', function () {
        issueLastPlanCode = this.value;
        applyDefaultIssueExpiry();
      });
      document.getElementById('issueResetExpiryBtn').addEventListener('click', function () {
        applyDefaultIssueExpiry();
      });
      document.getElementById('issueLifetimeBtn').addEventListener('click', function () {
        setIssueExpiryValue('', true, 'lifetime');
      });

      function resetProductForm() {
        selectedId = null;
        var f = document.getElementById('productForm');
        f.reset();
        f.elements.id.readOnly = false;
        document.getElementById('prodKindInput').value = 'license';
        document.getElementById('prodActiveInput').value = '1';
        document.getElementById('prodPublicInput').value = '1';
        setSegByData(prodKindCtrl, 'data-kind', 'license');
        setSegByData(prodActiveCtrl, 'data-active', '1');
        setSegByData(prodPublicCtrl, 'data-public', '1');
        if (f.elements.send_buyer_email) f.elements.send_buyer_email.checked = false;
        if (f.elements.fulfillment_webhook_url) f.elements.fulfillment_webhook_url.value = '';
        if (f.elements.fulfillment_redirect_url) f.elements.fulfillment_redirect_url.value = '';
        var errBox = document.getElementById('productFormError');
        if (errBox) { errBox.hidden = true; errBox.textContent = ''; }
        syncProductKindUI('license');
        advAcc.classList.remove('open');
        advBtn.setAttribute('aria-expanded', 'false');
        document.getElementById('detailStageTitle').textContent = '新建收款项目';
        document.getElementById('detailStageSub').textContent = '填写基础信息保存后，即可进入「套餐与定价」直接定价';
        document.getElementById('saveProductBtnLabel').textContent = '创建项目并前往定价';
        document.getElementById('deactivateProductBtn').hidden = true;
        renderDetailSubView();
        renderProductList();
        updateSpotlightAndKpis();
        f.elements.id.focus();
      }

      function fillProductForm(p, preferPlans) {
        selectedId = p.id;
        var f = document.getElementById('productForm');
        f.elements.id.value = p.id;
        f.elements.id.readOnly = true;
        f.elements.name.value = p.name;
        document.getElementById('prodKindInput').value = p.kind;
        document.getElementById('prodActiveInput').value = String(p.active);
        document.getElementById('prodPublicInput').value = String(p.public_checkout ?? 1);
        setSegByData(prodKindCtrl, 'data-kind', p.kind);
        setSegByData(prodActiveCtrl, 'data-active', String(p.active));
        setSegByData(prodPublicCtrl, 'data-public', String(p.public_checkout ?? 1));
        f.elements.key_prefix.value = p.key_prefix || '';
        f.elements.allowed_origins.value = p.allowed_origins || '';
        f.elements.from_name.value = p.from_name || '';
        f.elements.support_email.value = p.support_email || '';
        f.elements.max_activations.value = p.max_activations == null ? '' : String(p.max_activations);
        f.elements.activation_redirect_template.value = p.activation_redirect_template || '';
        if (f.elements.send_buyer_email) f.elements.send_buyer_email.checked = Boolean(p.send_buyer_email);
        if (f.elements.fulfillment_webhook_url) f.elements.fulfillment_webhook_url.value = p.fulfillment_webhook_url || '';
        if (f.elements.fulfillment_redirect_url) f.elements.fulfillment_redirect_url.value = p.fulfillment_redirect_url || '';
        var errBox = document.getElementById('productFormError');
        if (errBox) { errBox.hidden = true; errBox.textContent = ''; }
        syncProductKindUI(p.kind);

        var kindTxt = KIND_LABELS[p.kind] || p.kind;
        var secretTxt = p.kind === 'digital'
          ? (' · 履约密钥: ' + (p.has_fulfillment_secret ? '已配置' : '未配置'))
          : '';
        document.getElementById('detailStageTitle').textContent = p.name;
        document.getElementById('detailStageSub').textContent = kindTxt + ' · ID: ' + p.id + (p.stripe_product_id ? (' · Stripe: ' + p.stripe_product_id) : '') + secretTxt;
        document.getElementById('saveProductBtnLabel').textContent = '保存项目配置';
        document.getElementById('deactivateProductBtn').hidden = !p.active;

        if (preferPlans) {
          activeSubTab = 'plans';
          setSegByData(detailSubCtrl, 'data-subtab', 'plans');
        }
        renderPricingMatrix(p);
        renderDetailSubView();
        renderProductList();
        updateSpotlightAndKpis();
      }

      function openEditPlanModal(pl) {
        document.getElementById('editPlanId').value = pl.id;
        document.getElementById('editPlanTitle').textContent = '编辑与改价 · ' + pl.code;
        document.getElementById('editPlanSub').textContent = pl.stripe_price_id;
        document.getElementById('editPlanName').value = pl.name;
        document.getElementById('editPlanMode').value = pl.mode;
        var isSub = pl.mode === 'subscription';
        document.getElementById('editPlanCycleWrap').style.opacity = isSub ? '1' : '0.42';
        document.getElementById('editPlanCycle').disabled = !isSub;
        var curCycle = (pl.billing_interval || 'month') + ':' + (pl.billing_interval_count || 1);
        var cSel = document.getElementById('editPlanCycle');
        cSel.value = Array.from(cSel.options).some(function (o) { return o.value === curCycle; }) ? curCycle : 'month:1';
        var cur = (pl.currency || 'usd').toLowerCase();
        var curSel = document.getElementById('editPlanCurrency');
        if (Array.from(curSel.options).some(function (o) { return o.value === cur; })) curSel.value = cur;
        syncAmountInputStep(document.getElementById('editPlanAmount'), curSel.value);
        document.getElementById('editPlanAmount').value =
          pl.unit_amount != null && pl.currency
            ? (ZERO_DEC[cur] ? String(pl.unit_amount) : (pl.unit_amount / 100).toFixed(2))
            : '';
        document.getElementById('editPlanEnts').value = (pl.entitlements || []).join(', ');
        document.getElementById('editPlanMaxAct').value = pl.max_activations == null ? '' : String(pl.max_activations);
        if (document.getElementById('editPlanPublic')) document.getElementById('editPlanPublic').checked = pl.is_public !== 0;
        openSheet('editPlanDialog');
      }

      document.getElementById('editPlanForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        var f = e.target;
        var btn = document.getElementById('editPlanSubmitBtn');
        var planId = f.elements.planId.value;
        var mode = f.elements.mode.value;
        var payload = {
          name: f.elements.name.value.trim(),
          mode: mode,
          entitlements: f.elements.entitlements.value.trim(),
          max_activations: f.elements.max_activations.value.trim() ? Number(f.elements.max_activations.value) : null,
          is_public: f.elements.is_public && !f.elements.is_public.checked ? 0 : 1,
        };
        var amt = f.elements.amount.value.trim();
        if (amt) {
          payload.amount = amt;
          payload.currency = f.elements.currency.value;
          if (mode === 'subscription') {
            var parts = f.elements.cycle.value.split(':');
            payload.billing_interval = parts[0];
            payload.billing_interval_count = Number(parts[1] || 1);
          }
        }
        setBusy(btn, true, btn, '保存中...');
        try {
          var res = await api('/admin/api/plans/' + encodeURIComponent(planId), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          closeSheet(document.getElementById('editPlanDialog'));
          showToast('已更新 · Price: ' + res.stripe_price_id);
          await loadProducts();
        } catch (err) {
          showToast(err.message, true);
        } finally {
          setBusy(btn, false, btn);
        }
      });

      document.getElementById('newProductBtn').addEventListener('click', resetProductForm);

      document.getElementById('productForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        var f = e.target;
        var btn = document.getElementById('saveProductBtn');
        var label = document.getElementById('saveProductBtnLabel');
        var errBox = document.getElementById('productFormError');
        if (errBox) { errBox.hidden = true; errBox.textContent = ''; }
        var kind = f.elements.kind.value;
        var payload = {
          id: f.elements.id.value.trim(),
          name: f.elements.name.value.trim(),
          kind: kind,
          allowed_origins: f.elements.allowed_origins.value.trim(),
          from_name: f.elements.from_name.value.trim() || null,
          support_email: f.elements.support_email.value.trim() || null,
          active: Number(f.elements.active.value),
          public_checkout: Number(f.elements.public_checkout ? f.elements.public_checkout.value : 1),
        };
        if (kind === 'digital') {
          payload.send_buyer_email = f.elements.send_buyer_email && f.elements.send_buyer_email.checked ? 1 : 0;
          payload.fulfillment_webhook_url = f.elements.fulfillment_webhook_url ? (f.elements.fulfillment_webhook_url.value.trim() || null) : null;
          payload.fulfillment_redirect_url = f.elements.fulfillment_redirect_url ? (f.elements.fulfillment_redirect_url.value.trim() || null) : null;
        } else {
          payload.key_prefix = f.elements.key_prefix.value.trim();
          payload.max_activations = f.elements.max_activations.value.trim() ? Number(f.elements.max_activations.value) : null;
          payload.activation_redirect_template = f.elements.activation_redirect_template.value.trim() || null;
        }
        setBusy(btn, true, label, '保存中...');
        try {
          var createdNew = !selectedId;
          if (selectedId) {
            await api('/admin/api/products/' + encodeURIComponent(selectedId), {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            showToast('项目配置已保存');
          } else {
            await api('/admin/api/products', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            selectedId = payload.id.toLowerCase();
            activeSubTab = 'plans';
            setSegByData(detailSubCtrl, 'data-subtab', 'plans');
            showToast('项目已创建，现在可以直接添加定价了');
          }
          await loadProducts();
          if (createdNew) {
            var p = products.find(function (x) { return x.id === selectedId; });
            if (p) fillProductForm(p, true);
          }
        } catch (err) {
          if (errBox) {
            errBox.textContent = err.message;
            errBox.hidden = false;
          }
          showToast(err.message, true);
        } finally {
          setBusy(btn, false, label);
        }
      });

      var secretBtn = document.getElementById('fulfillmentSecretBtn');
      if (secretBtn) {
        secretBtn.addEventListener('click', function () {
          if (!selectedId) return;
          var prod = products.find(function (p) { return p.id === selectedId; });
          if (!prod) return;
          var runGenerateSecret = async function () {
            var errBox = document.getElementById('productFormError');
            if (errBox) { errBox.hidden = true; errBox.textContent = ''; }
            setBusy(secretBtn, true, secretBtn, '生成中...');
            try {
              var res = await api('/admin/api/products/' + encodeURIComponent(prod.id) + '/fulfillment-secret', {
                method: 'POST',
              });
              var titleEl = document.getElementById('fulfillmentSecretDialogTitle');
              if (titleEl) titleEl.textContent = '履约密钥（仅显示一次）';
              document.getElementById('fulfillmentSecretProdMeta').textContent = '项目：' + prod.name + ' (' + prod.id + ')';
              document.getElementById('fulfillmentSecretValue').textContent = res.secret || '';
              openSheet('fulfillmentSecretDialog');
              await loadProducts();
            } catch (err) {
              var msg = (err.code === 'MISSING_MASTER_KEY' || /FULFILLMENT_MASTER_KEY/i.test(err.message))
                ? '服务端未配置 FULFILLMENT_MASTER_KEY，无法生成或轮换履约密钥，请先在 Worker Secret 中配置后再试。'
                : err.message;
              if (errBox) {
                errBox.textContent = msg;
                errBox.hidden = false;
              }
              showToast(msg, true);
              if (prod.has_fulfillment_secret) throw new Error(msg);
            } finally {
              setBusy(secretBtn, false, secretBtn);
            }
          };

          if (prod.has_fulfillment_secret) {
            openConfirm(
              '轮换履约密钥',
              '确认要轮换「' + prod.name + '」的履约密钥吗？旧密钥将在生成新密钥后立即失效，下游系统需同步更新配置。',
              '确认轮换',
              runGenerateSecret
            );
          } else {
            runGenerateSecret();
          }
        });
      }

      var apiKeyBtn = document.getElementById('productApiKeyBtn');
      if (apiKeyBtn) {
        apiKeyBtn.addEventListener('click', function () {
          if (!selectedId) return;
          var prod = products.find(function (p) { return p.id === selectedId; });
          if (!prod) return;
          var runGenerateApiKey = async function () {
            var errBox = document.getElementById('productFormError');
            if (errBox) { errBox.hidden = true; errBox.textContent = ''; }
            setBusy(apiKeyBtn, true, apiKeyBtn, '生成中...');
            try {
              var res = await api('/admin/api/products/' + encodeURIComponent(prod.id) + '/api-key', {
                method: 'POST',
              });
              var titleEl = document.getElementById('fulfillmentSecretDialogTitle');
              if (titleEl) titleEl.textContent = '独立 API Key（仅显示一次）';
              document.getElementById('fulfillmentSecretProdMeta').textContent = '项目：' + prod.name + ' (' + prod.id + ')';
              document.getElementById('fulfillmentSecretValue').textContent = res.apiKey || '';
              openSheet('fulfillmentSecretDialog');
              await loadProducts();
            } catch (err) {
              var msg = (err.code === 'MISSING_MASTER_KEY' || /FULFILLMENT_MASTER_KEY/i.test(err.message))
                ? '服务端未配置 FULFILLMENT_MASTER_KEY，无法生成或轮换 API Key，请先在 Worker Secret 中配置后再试。'
                : err.message;
              if (errBox) {
                errBox.textContent = msg;
                errBox.hidden = false;
              }
              showToast(msg, true);
              if (prod.has_api_key) throw new Error(msg);
            } finally {
              setBusy(apiKeyBtn, false, apiKeyBtn);
            }
          };

          if (prod.has_api_key) {
            openConfirm(
              '轮换独立 API Key',
              '确认要轮换「' + prod.name + '」的独立 API Key 吗？旧 API Key 将在生成新 Key 后立即失效。',
              '确认轮换',
              runGenerateApiKey
            );
          } else {
            runGenerateApiKey();
          }
        });
      }

      document.getElementById('deactivateProductBtn').addEventListener('click', function () {
        if (!selectedId) return;
        var idToDeactivate = selectedId;
        openConfirm(
          '停用项目',
          '确认要停用项目「' + idToDeactivate + '」吗？停用后公开落地页与新结账入口将暂停访问，历史有效授权记录不受影响。',
          '确认停用',
          async function () {
            await api('/admin/api/products/' + encodeURIComponent(idToDeactivate), { method: 'DELETE' });
            showToast('项目已停用');
            await loadProducts();
          }
        );
      });

      /* Licenses & Device Activations */
      async function loadLicenses(silent) {
        var el = document.getElementById('licenseList');
        if (!silent) el.innerHTML = skeletonHtml(4);
        var qs = new URLSearchParams();
        var pid = document.getElementById('licFilterProduct').value;
        var st = document.getElementById('licFilterStatus').value;
        var em = document.getElementById('licFilterEmail').value.trim();
        if (pid) qs.set('productId', pid);
        if (st) qs.set('status', st);
        if (em) qs.set('email', em);
        try {
          var data = await api('/admin/api/licenses?' + qs.toString());
          var list = data.licenses || [];
          if (!pid && !st && !em) {
            activeLicenseCount = list.filter(function (l) { return l.status === 'active'; }).length;
            updateSpotlightAndKpis();
          }
          if (!list.length) {
            el.innerHTML = emptyHtml('暂无匹配的授权密钥', '调整筛选条件或在上方手动签发一枚新密钥');
            return;
          }
          el.innerHTML = list.map(function (l) {
            var stCls = l.status === 'active' ? 'green' : (l.status === 'past_due' ? 'orange' : 'red');
            var stText = STATUS_LABELS[l.status] || l.status;
            var actLabel = l.max_activations == null ? (l.activation_count + '/∞') : (l.activation_count + '/' + l.max_activations);
            var ents = (l.entitlements || []).slice(0, 3).map(function (e) {
              return '<span class="badge">' + esc(e) + '</span>';
            }).join('');
            return '<div class="lic-row">' +
              '<div>' +
                '<div class="key-line">' +
                  '<span class="mono" style="font-size:13px;font-weight:650">' + esc(l.key) + '</span>' +
                  '<button type="button" class="btn secondary xs copy-btn" data-copy-key="' + esc(l.key) + '">' +
                    '<span class="copy-state idle">复制</span>' +
                    '<span class="copy-state done">✓ 已复制</span>' +
                  '</button>' +
                '</div>' +
                '<div class="badges" style="margin-top:6px">' +
                  '<span class="meta">' + esc(l.product_id) + ' · ' + esc(l.plan_code) + '</span>' +
                  ents +
                '</div>' +
              '</div>' +
              '<div>' +
                '<div style="font-weight:550">' + esc(l.email) + '</div>' +
                '<div class="meta num"' + (l.expires_at ? (' title="' + esc(l.expires_at) + '"') : '') + '>' + esc(l.expires_at ? ('到期：' + formatLocalDateTime(l.expires_at)) : '终身有效') + '</div>' +
              '</div>' +
              '<div class="badges">' +
                '<span class="badge ' + stCls + '">' + esc(stText) + '</span>' +
                '<button type="button" class="badge blue badge-btn num" data-inspect-act="' + esc(l.key) + '">设备 ' + esc(actLabel) + ' ▸</button>' +
              '</div>' +
              '<div style="display:flex;gap:6px;justify-content:flex-end">' +
                (l.status === 'active'
                  ? '<button class="btn danger xs" data-revoke="' + esc(l.key) + '" type="button">撤销</button>'
                  : '<button class="btn secondary xs" data-restore="' + esc(l.key) + '" type="button">恢复</button>') +
              '</div>' +
            '</div>';
          }).join('');

          el.querySelectorAll('[data-copy-key]').forEach(function (b) {
            b.addEventListener('click', function () { copyText(b.dataset.copyKey, b, '已复制授权密钥'); });
          });
          el.querySelectorAll('[data-inspect-act]').forEach(function (b) {
            b.addEventListener('click', function () { openActivationsModal(b.dataset.inspectAct); });
          });
          el.querySelectorAll('[data-revoke]').forEach(function (b) {
            b.addEventListener('click', function () {
              var k = b.dataset.revoke;
              openConfirm(
                '撤销授权密钥',
                '确认撤销密钥 ' + k + ' 吗？撤销后对应客户端下次校验将被立即拒绝，后续可随时恢复。',
                '确认撤销',
                async function () {
                  await api('/admin/api/licenses/' + encodeURIComponent(k) + '/revoke', { method: 'POST' });
                  showToast('授权密钥已撤销');
                  await loadLicenses(true);
                }
              );
            });
          });
          el.querySelectorAll('[data-restore]').forEach(function (b) {
            b.addEventListener('click', async function () {
              setBusy(b, true, b, '恢复中...');
              try {
                await api('/admin/api/licenses/' + encodeURIComponent(b.dataset.restore) + '/restore', { method: 'POST' });
                showToast('授权密钥已恢复');
                await loadLicenses(true);
              } catch (err) {
                showToast(err.message, true);
                setBusy(b, false, b);
              }
            });
          });
        } catch (err) {
          el.innerHTML = emptyHtml('加载授权列表失败', err.message);
          showToast(err.message, true);
        }
      }

      async function openActivationsModal(licenseKey) {
        document.getElementById('actDialogKey').textContent = licenseKey;
        document.getElementById('actDialogSummary').innerHTML = '';
        document.getElementById('actDialogList').innerHTML = skeletonHtml(2);
        openSheet('activationsDialog');

        try {
          var data = await api('/admin/api/licenses/' + encodeURIComponent(licenseKey) + '/activations');
          var list = data.activations || [];
          var cap = data.max == null ? '不限' : (data.max + ' 台');
          document.getElementById('actDialogSummary').innerHTML =
            '<span class="badge blue num">已激活 ' + data.count + ' 台</span>' +
            '<span class="badge num">上限：' + cap + '</span>';

          var container = document.getElementById('actDialogList');
          if (!list.length) {
            container.innerHTML = emptyHtml('暂无绑定设备', '该授权密钥尚未在任何设备上登记激活记录');
            return;
          }
          container.innerHTML = list.map(function (a) {
            return '<div class="act-item">' +
              '<div style="min-width:0">' +
                '<div style="font-weight:650">' + esc(a.instance_name || '未命名设备') + '</div>' +
                '<div class="meta mono" style="font-size:12px">' + esc(a.instance_id) + '</div>' +
                '<div class="meta num" style="margin-top:2px">首次激活：' + esc((a.created_at || '').slice(0, 16)) + ' · 最近活跃：' + esc((a.last_seen_at || '').slice(0, 16)) + '</div>' +
              '</div>' +
              '<button type="button" class="btn danger xs" data-unbind="' + esc(a.id) + '">解绑设备</button>' +
            '</div>';
          }).join('');

          container.querySelectorAll('[data-unbind]').forEach(function (btn) {
            btn.addEventListener('click', async function () {
              setBusy(btn, true, btn, '解绑中...');
              try {
                await api('/admin/api/activations/' + encodeURIComponent(btn.dataset.unbind), { method: 'DELETE' });
                showToast('已强制解绑该设备');
                await openActivationsModal(licenseKey);
                await loadLicenses(true);
              } catch (err) {
                showToast(err.message, true);
                setBusy(btn, false, btn);
              }
            });
          });
        } catch (err) {
          document.getElementById('actDialogList').innerHTML = emptyHtml('查询设备失败', err.message);
        }
      }

      document.getElementById('licSearchBtn').addEventListener('click', function () { loadLicenses(); });
      document.getElementById('licFilterProduct').addEventListener('change', function () { loadLicenses(); });
      document.getElementById('licFilterStatus').addEventListener('change', function () { loadLicenses(); });
      document.getElementById('licFilterEmail').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); loadLicenses(); }
      });

      document.getElementById('issueForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        closeDatePopover(false);
        var f = e.target;
        var btn = document.getElementById('issueSubmitBtn');
        var rawExpires = f.elements.expiresAt.value.trim();
        var expiresAtPayload = null;
        if (rawExpires) {
          var parsedExpires = new Date(rawExpires);
          if (isNaN(parsedExpires.getTime()) || parsedExpires.getTime() <= Date.now()) {
            showToast('到期时间必须晚于当前时间', true);
            return;
          }
          expiresAtPayload = parsedExpires.toISOString();
        }
        setBusy(btn, true, btn, '签发中...');
        try {
          var res = await api('/admin/api/licenses', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              productId: f.elements.productId.value,
              planCode: f.elements.planCode.value.trim() || undefined,
              email: f.elements.email.value.trim(),
              expiresAt: expiresAtPayload,
            }),
          });
          f.elements.email.value = '';
          applyDefaultIssueExpiry();
          copyText(res.key, null, '已签发并复制密钥：' + res.key);
          await loadLicenses(true);
        } catch (err) {
          showToast(err.message, true);
        } finally {
          setBusy(btn, false, btn);
        }
      });

      /* Orders & Fulfillment Deliveries */
      async function loadOrdersAndFulfillments(silent) {
        var orderEl = document.getElementById('orderList');
        var delEl = document.getElementById('fulfillmentDeliveryList');
        var orderMetaEl = document.getElementById('ordersCountMeta');
        var delMetaEl = document.getElementById('deliveriesCountMeta');
        if (!orderEl || !delEl) return;
        if (!silent) {
          orderEl.innerHTML = skeletonHtml(3);
          delEl.innerHTML = skeletonHtml(3);
        }

        var pid = document.getElementById('orderFilterProduct').value;
        var st = document.getElementById('orderFilterStatus').value;
        var fst = document.getElementById('orderFilterFulfillmentStatus').value;
        var em = document.getElementById('orderFilterEmail').value.trim();
        var delSt = document.getElementById('deliveryFilterStatus').value;

        var orderQs = new URLSearchParams();
        if (pid) orderQs.set('productId', pid);
        if (st) orderQs.set('status', st);
        if (fst) orderQs.set('fulfillmentStatus', fst);
        if (em) orderQs.set('email', em);
        orderQs.set('limit', '50');

        var delQs = new URLSearchParams();
        if (pid) delQs.set('productId', pid);
        if (delSt) delQs.set('status', delSt);
        delQs.set('limit', '50');

        try {
          var results = await Promise.all([
            api('/admin/api/orders?' + orderQs.toString()),
            api('/admin/api/fulfillments?' + delQs.toString()),
          ]);
          var orders = (results[0] && results[0].orders) || [];
          var deliveries = (results[1] && results[1].deliveries) || [];

          if (orderMetaEl) orderMetaEl.textContent = orders.length + ' 笔';
          if (delMetaEl) delMetaEl.textContent = deliveries.length + ' 条';

          if (!orders.length) {
            orderEl.innerHTML = emptyHtml('暂无匹配订单', '调整筛选条件，或等待买家完成结账后在此查看');
          } else {
            orderEl.innerHTML = orders.map(function (o) {
              var cur = (o.currency || '').toLowerCase();
              var sym = SYMBOLS[cur] || (cur ? cur.toUpperCase() + ' ' : '');
              var amt = o.amount_total != null
                ? (ZERO_DEC[cur] ? (sym + o.amount_total) : (sym + (o.amount_total / 100).toFixed(2)))
                : '—';
              var ordCls = o.status === 'paid' ? 'green' : (o.status === 'past_due' || o.status === 'partially_refunded' ? 'orange' : 'red');
              var ordTxt = ORDER_STATUS_LABELS[o.status] || o.status;
              var fulCls = o.fulfillment_status === 'delivered' ? 'green' : (o.fulfillment_status === 'pending' ? 'orange' : (o.fulfillment_status === 'failed' ? 'red' : ''));
              var fulTxt = FULFILLMENT_STATUS_LABELS[o.fulfillment_status] || o.fulfillment_status;
              var extItem = o.external_item_name || o.external_item_id
                ? ((o.external_item_name ? (esc(o.external_item_name) + ' ') : '') + (o.external_item_id ? ('<span class="mono">(' + esc(o.external_item_id) + ')</span>') : '') + (o.quantity > 1 ? (' ×' + esc(o.quantity)) : ''))
                : '—';
              return '<div class="order-row">' +
                '<div>' +
                  '<div class="mono" style="font-size:12.5px;font-weight:700">' + esc(o.id) + '</div>' +
                  '<div style="font-weight:550;margin-top:2px">' + esc(o.email) + '</div>' +
                  '<div class="meta num" style="margin-top:2px">' + esc(formatLocalDateTime(o.created_at)) + '</div>' +
                '</div>' +
                '<div>' +
                  '<div><strong>' + esc(o.product_id) + '</strong> · <span class="badge blue mono">' + esc(o.plan_code || '—') + '</span></div>' +
                  '<div class="meta" style="margin-top:4px">外部商品：' + extItem + '</div>' +
                '</div>' +
                '<div class="mono num" style="font-size:14.5px;font-weight:700">' + esc(amt) + ' <span class="meta" style="font-weight:500">' + esc((o.currency || '').toUpperCase()) + '</span></div>' +
                '<div class="badges" style="justify-content:flex-end">' +
                  '<span class="badge ' + ordCls + '">' + esc(ordTxt) + '</span>' +
                  '<span class="badge ' + fulCls + '">' + esc(fulTxt) + '</span>' +
                '</div>' +
              '</div>';
            }).join('');
          }

          if (!deliveries.length) {
            delEl.innerHTML = emptyHtml('暂无履约投递记录', '数字直付商品的 Webhook 投递日志会展示在这里');
          } else {
            delEl.innerHTML = deliveries.map(function (d) {
              var stCls = d.status === 'delivered' ? 'green' : (d.status === 'pending' ? 'orange' : 'red');
              var stTxt = FULFILLMENT_STATUS_LABELS[d.status] || d.status;
              var canRetry = d.status === 'pending' || d.status === 'failed';
              var httpMeta = d.last_http_status != null ? ('HTTP ' + d.last_http_status) : '未响应';
              var errLine = d.last_error ? ('<div class="meta" style="color:var(--red);margin-top:3px;word-break:break-all">' + esc(d.last_error) + '</div>') : '';
              return '<div class="delivery-row">' +
                '<div style="min-width:0">' +
                  '<div class="badges">' +
                    '<span class="badge blue mono">' + esc(d.event_type) + '</span>' +
                    '<span class="mono" style="font-size:12px;font-weight:650">' + esc(d.event_id) + '</span>' +
                  '</div>' +
                  '<div class="meta mono" style="margin-top:4px;word-break:break-all">' + esc(d.target_url || '未配置 Webhook URL') + '</div>' +
                  errLine +
                '</div>' +
                '<div>' +
                  '<div class="badges">' +
                    '<span class="badge ' + stCls + '">' + esc(stTxt) + '</span>' +
                    '<span class="badge num">尝试 ' + esc(d.attempt_count) + ' 次</span>' +
                    '<span class="badge num">' + esc(httpMeta) + '</span>' +
                  '</div>' +
                  '<div class="meta num" style="margin-top:4px">' + esc(formatLocalDateTime(d.delivered_at || d.updated_at || d.created_at)) + '</div>' +
                '</div>' +
                '<div style="display:flex;justify-content:flex-end">' +
                  (canRetry
                    ? '<button type="button" class="btn secondary xs" data-retry-fulfillment="' + esc(d.event_id) + '">重推</button>'
                    : '<span class="meta">已完成</span>') +
                '</div>' +
              '</div>';
            }).join('');

            delEl.querySelectorAll('[data-retry-fulfillment]').forEach(function (btn) {
              btn.addEventListener('click', async function () {
                var eventId = btn.dataset.retryFulfillment;
                setBusy(btn, true, btn, '重推中...');
                try {
                  var res = await api('/admin/api/fulfillments/' + encodeURIComponent(eventId) + '/retry', { method: 'POST' });
                  if (res.ok) {
                    var already = res.result && res.result.status === 'already_delivered';
                    showToast(already ? '该履约事件此前已投递成功' : '履约事件重推成功');
                  } else {
                    var reason = (res.result && res.result.error) || '投递失败，请查看错误详情';
                    showToast('重推失败：' + reason, true);
                  }
                  await loadOrdersAndFulfillments(true);
                } catch (err) {
                  showToast(err.message, true);
                  setBusy(btn, false, btn);
                }
              });
            });
          }
        } catch (err) {
          orderEl.innerHTML = emptyHtml('加载订单与履约失败', err.message);
          delEl.innerHTML = emptyHtml('加载履约记录失败', err.message);
          showToast(err.message, true);
        }
      }

      document.getElementById('orderSearchBtn').addEventListener('click', function () { loadOrdersAndFulfillments(); });
      document.getElementById('orderFilterProduct').addEventListener('change', function () { loadOrdersAndFulfillments(); });
      document.getElementById('orderFilterStatus').addEventListener('change', function () { loadOrdersAndFulfillments(); });
      document.getElementById('orderFilterFulfillmentStatus').addEventListener('change', function () { loadOrdersAndFulfillments(); });
      document.getElementById('deliveryFilterStatus').addEventListener('change', function () { loadOrdersAndFulfillments(); });
      document.getElementById('orderFilterEmail').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); loadOrdersAndFulfillments(); }
      });

      /* Donations */
      async function loadDonations(silent) {
        var el = document.getElementById('donationList');
        if (!silent) el.innerHTML = skeletonHtml(3);
        try {
          var data = await api('/admin/api/donations');
          var list = data.donations || [];
          activeDonationCount = list.length;
          updateSpotlightAndKpis();
          if (!list.length) {
            el.innerHTML = emptyHtml('暂无赞赏记录', '当用户通过赞赏项目完成支付后，记录会实时展示在这里');
            return;
          }
          el.innerHTML = list.map(function (d) {
            var cur = (d.currency || '').toLowerCase();
            var sym = SYMBOLS[cur] || (cur ? cur.toUpperCase() + ' ' : '');
            var amt = d.amount_total != null
              ? (ZERO_DEC[cur] ? (sym + d.amount_total) : (sym + (d.amount_total / 100).toFixed(2)))
              : '—';
            var stText = STATUS_LABELS[d.status] || d.status;
            return '<div class="lic-row">' +
              '<div><strong>' + esc(d.product_id) + '</strong> <span class="badge blue">' + esc(d.plan_code) + '</span></div>' +
              '<div><div>' + esc(d.email) + '</div><div class="meta num">' + esc((d.created_at || '').slice(0, 16)) + '</div></div>' +
              '<div class="mono num" style="font-size:15px;font-weight:700">' + esc(amt) + '</div>' +
              '<div style="display:flex;justify-content:flex-end"><span class="badge ' + (d.status === 'active' ? 'green' : 'red') + '">' + esc(stText) + '</span></div>' +
            '</div>';
          }).join('');
        } catch (err) {
          el.innerHTML = emptyHtml('加载赞赏记录失败', err.message);
          showToast(err.message, true);
        }
      }

      document.getElementById('refreshBtn').addEventListener('click', async function () {
        var ico = document.getElementById('refreshIcon');
        ico.classList.add('spin-ico');
        await Promise.all([loadProducts(), loadLicenses(true), loadOrdersAndFulfillments(true), loadDonations(true)]);
        ico.classList.remove('spin-ico');
        showToast('已同步最新数据');
      });

      document.getElementById('logoutBtn').addEventListener('click', async function () {
        await fetch('/admin/logout', { method: 'POST' });
        window.location.reload();
      });

      Promise.all([loadProducts(), loadLicenses(true), loadDonations(true)]);
    })();
  </script>`
}
