import type { Order, Plan, Product, ProductKind } from './types.ts'
import { formatMoney, formatPlanPrice } from './services/pricing.ts'
import { escapeHtml, parseEntitlements } from './services/security.ts'

const FAVICON_DATA_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='%230A84FF'/%3E%3Cstop offset='1' stop-color='%230058CC'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='16' fill='url(%23g)'/%3E%3Cpath d='M22 33.5L28.5 40L43 24.5' fill='none' stroke='%23fff' stroke-width='5.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E"

const ICONS = {
  spark: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3z"/></svg>`,
  heart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 12.6L12 20l-7.5-7.4a5 5 0 0 1 7.5-6.6 5 5 0 0 1 7.5 6.6z"/></svg>`,
  checkAnimated: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="check-path" d="M5 12.5l4.6 4.6L19 7.8"/></svg>`,
  spinner: `<svg class="ring-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-opacity="0.20" stroke-width="2.4"/><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  cancel: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>`,
  mail: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 7l8 6 8-6"/></svg>`,
  card: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 10h19M6.5 15h4"/></svg>`,
  key: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="10" r="3.4"/><path d="M10.4 10h6.6M14.5 10v2.6M17 10v2"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5.5c0 4.6-3 8.4-7 9.5-4-1.1-7-4.9-7-9.5V6l7-3z"/><path d="M9 12.2l2 2 4-4"/></svg>`,
  lock: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.8"/><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"/></svg>`,
  copy: `<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="9" height="9" rx="2"/><path d="M12 6V4.5A1.5 1.5 0 0 0 10.5 3h-6A1.5 1.5 0 0 0 3 4.5v6A1.5 1.5 0 0 0 4.5 12H6"/></svg>`,
  checkSm: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-6.2"/></svg>`,
  arrowRight: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8h9M9 4.5L12.5 8 9 11.5"/></svg>`,
  arrowUpRight: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11L11 5M6 5h5v5"/></svg>`,
  arrowLeft: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3.5L5.5 8 10 12.5"/></svg>`,
  alert: `<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="9" r="7"/><path d="M9 5.8v3.6M9 12.2h.01"/></svg>`,
}

const BASE_STYLE = `
  :root {
    color-scheme: light dark;
    --bg: #ECEEF3;
    --mesh-1: rgba(0, 113, 227, 0.09);
    --mesh-2: rgba(88, 86, 214, 0.06);
    --bezel-bg: rgba(255, 255, 255, 0.56);
    --surface: #FFFFFF;
    --surface-2: #F5F6FA;
    --surface-3: #ECEEF4;
    --border: rgba(22, 23, 26, 0.10);
    --border-strong: rgba(22, 23, 26, 0.18);
    --specular: rgba(255, 255, 255, 0.94);
    --label: #16171A;
    --secondary: rgba(22, 23, 26, 0.64);
    --tertiary: rgba(22, 23, 26, 0.44);
    --accent: #0071E3;
    --accent-hover: #0077ED;
    --accent-tint: rgba(0, 113, 227, 0.10);
    --featured-bg: linear-gradient(180deg, rgba(0, 113, 227, 0.06) 0%, rgba(255, 255, 255, 0.96) 100%);
    --featured-border: rgba(0, 113, 227, 0.34);
    --green: #1B873F;
    --green-tint: rgba(27, 135, 63, 0.12);
    --red: #D70015;
    --red-tint: rgba(215, 0, 21, 0.10);
    --focus: rgba(0, 113, 227, 0.28);
    --shadow-bezel: 0 2px 4px rgba(15, 23, 42, 0.04), 0 26px 60px -20px rgba(15, 23, 42, 0.14);
    --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
    --ease-apple: cubic-bezier(0.32, 0.72, 0, 1);
    --ease-bounce: cubic-bezier(0.22, 1.24, 0.36, 1);
    --font: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", system-ui, sans-serif;
    --mono: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
  }

  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #08090C;
      --mesh-1: rgba(10, 132, 255, 0.15);
      --mesh-2: rgba(94, 92, 230, 0.11);
      --bezel-bg: rgba(255, 255, 255, 0.05);
      --surface: #15161A;
      --surface-2: #1D1F25;
      --surface-3: #262932;
      --border: rgba(255, 255, 255, 0.09);
      --border-strong: rgba(255, 255, 255, 0.18);
      --specular: rgba(255, 255, 255, 0.09);
      --label: #F5F6F9;
      --secondary: rgba(235, 238, 248, 0.66);
      --tertiary: rgba(235, 238, 248, 0.42);
      --accent: #0A84FF;
      --accent-hover: #3197FF;
      --accent-tint: rgba(10, 132, 255, 0.18);
      --featured-bg: linear-gradient(180deg, rgba(10, 132, 255, 0.14) 0%, rgba(21, 22, 26, 0.98) 100%);
      --featured-border: rgba(10, 132, 255, 0.44);
      --green: #30D158;
      --green-tint: rgba(48, 209, 88, 0.18);
      --red: #FF453A;
      --red-tint: rgba(255, 69, 58, 0.18);
      --focus: rgba(10, 132, 255, 0.38);
      --shadow-bezel: 0 32px 76px -18px rgba(0, 0, 0, 0.86);
    }
  }

  * { box-sizing: border-box; }
  [hidden] { display: none !important; }

  body {
    margin: 0;
    min-height: 100dvh;
    font-family: var(--font);
    font-size: 15px;
    line-height: 1.5;
    color: var(--label);
    background-color: var(--bg);
    background-image:
      radial-gradient(ellipse 75% 48% at 24% -10%, var(--mesh-1), transparent 68%),
      radial-gradient(ellipse 64% 42% at 86% -12%, var(--mesh-2), transparent 68%);
    background-attachment: fixed;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding:
      max(28px, env(safe-area-inset-top))
      max(16px, env(safe-area-inset-right))
      max(28px, env(safe-area-inset-bottom))
      max(16px, env(safe-area-inset-left));
  }

  /* Double-Bezel Machined Shell */
  .bezel {
    width: min(588px, 100%);
    padding: 6px;
    border-radius: 30px;
    background: var(--bezel-bg);
    border: 0.5px solid var(--border);
    box-shadow: var(--shadow-bezel);
    animation: cardSpring 480ms var(--ease-apple) both;
  }
  .card {
    background: var(--surface);
    border: 0.5px solid var(--border);
    border-radius: 24px;
    padding: 32px 28px 26px;
    box-shadow: inset 0 1px 0 var(--specular);
  }

  .back-row { display: flex; justify-content: flex-start; margin-bottom: 14px; }
  .back-link {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 32px;
    padding: 0 12px 0 8px;
    margin-left: -8px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 550;
    color: var(--secondary);
    text-decoration: none;
    transition: background-color 160ms var(--ease-out), color 160ms var(--ease-out), transform 110ms var(--ease-out);
  }
  .back-link svg { width: 15px; height: 15px; }
  .back-link:active { transform: scale(0.96); }

  .hero { display: flex; flex-direction: column; align-items: center; text-align: center; }

  .emblem-wrap {
    position: relative;
    display: grid;
    place-items: center;
    margin-bottom: 18px;
  }
  .emblem-ring {
    position: absolute;
    inset: -8px;
    border-radius: 22px;
    border: 2px solid var(--green);
    opacity: 0;
    pointer-events: none;
    animation: ringBurst 720ms 120ms var(--ease-out) forwards;
  }
  .emblem {
    width: 56px;
    height: 56px;
    border-radius: 17px;
    display: grid;
    place-items: center;
    background: var(--accent-tint);
    color: var(--accent);
    box-shadow: inset 0 1px 0 var(--specular);
    animation: emblemPop 520ms 60ms var(--ease-bounce) both;
  }
  .emblem svg { width: 26px; height: 26px; }
  .emblem.green { background: var(--green-tint); color: var(--green); }
  .emblem.neutral { background: var(--surface-2); color: var(--secondary); border: 0.5px solid var(--border); }

  .check-path {
    stroke-dasharray: 28;
    stroke-dashoffset: 28;
    animation: drawCheck 380ms 160ms var(--ease-apple) forwards;
  }
  .ring-spin { animation: spin 0.85s linear infinite; }

  h1 {
    margin: 0 0 8px;
    font-size: 27px;
    font-weight: 750;
    line-height: 1.18;
    letter-spacing: -0.03em;
    text-wrap: balance;
  }

  .lead {
    margin: 0;
    max-width: 44ch;
    color: var(--secondary);
    font-size: 15px;
    line-height: 1.55;
    text-wrap: pretty;
  }
  .lead strong { color: var(--label); font-weight: 650; }

  /* Pricing Plan Cards */
  .plans { display: grid; gap: 14px; margin: 26px 0 8px; }
  .plan {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    padding: 20px;
    border-radius: 18px;
    background: var(--surface-2);
    border: 0.5px solid var(--border);
    box-shadow: inset 0 1px 0 var(--specular);
    transition: transform 220ms var(--ease-apple), border-color 180ms var(--ease-out), box-shadow 220ms var(--ease-out);
    animation: planSpring 440ms var(--ease-apple) calc(var(--i, 0) * 55ms + 80ms) both;
  }
  .plan.featured {
    background: var(--featured-bg);
    border: 1px solid var(--featured-border);
    box-shadow: inset 0 1px 0 var(--specular), 0 14px 32px -18px rgba(0, 113, 227, 0.34);
  }
  .plan-main { min-width: 0; flex: 1; text-align: left; }
  .plan-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; }
  .plan-head h2 { margin: 0; font-size: 17px; font-weight: 700; letter-spacing: -0.02em; }

  .pill {
    display: inline-flex;
    align-items: center;
    height: 22px;
    padding: 0 9px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 650;
    letter-spacing: 0.01em;
    background: var(--surface);
    color: var(--secondary);
    border: 0.5px solid var(--border);
  }
  .pill.accent { background: var(--accent-tint); color: var(--accent); border-color: transparent; }
  .pill.green { background: var(--green-tint); color: var(--green); border-color: transparent; }
  .pill.featured-tag { background: var(--accent); color: #FFFFFF; border-color: transparent; }

  .feat-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .feat-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 13px;
    font-weight: 500;
    color: var(--secondary);
  }
  .feat-item svg { width: 14px; height: 14px; color: var(--green); flex-shrink: 0; }

  .plan-side {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 12px;
    flex-shrink: 0;
  }
  .price-block {
    display: flex;
    align-items: baseline;
    gap: 4px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .price-amount { font-size: 25px; font-weight: 750; letter-spacing: -0.035em; line-height: 1; }
  .price-interval { font-size: 12.5px; font-weight: 550; color: var(--secondary); }

  /* Machined License Key Vault with Shimmer Sweep */
  .key-vault {
    position: relative;
    width: 100%;
    margin: 24px 0 20px;
    padding: 20px 18px 16px;
    border-radius: 18px;
    background: var(--surface-2);
    border: 1px solid var(--border-strong);
    box-shadow: inset 0 1px 0 var(--specular);
    text-align: center;
    cursor: pointer;
    overflow: hidden;
    transition: border-color 180ms var(--ease-out), transform 110ms var(--ease-out);
  }
  .key-vault::after {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(110deg, transparent 25%, rgba(255, 255, 255, 0.34) 50%, transparent 75%);
    transform: translateX(-120%);
    pointer-events: none;
  }
  .key-vault.is-sweeping::after { animation: sweep 560ms var(--ease-apple); }
  .key-vault:active { transform: scale(0.985); }
  .key-code {
    display: block;
    font-family: var(--mono);
    font-size: 18px;
    font-weight: 700;
    letter-spacing: 0.08em;
    word-break: break-all;
    color: var(--label);
    font-variant-numeric: tabular-nums;
  }
  .key-hint { display: block; margin-top: 7px; font-size: 12px; font-weight: 500; color: var(--tertiary); }

  /* Buttons & Button-in-Button CTAs */
  .btn-row { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-top: 4px; }
  .btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 44px;
    padding: 0 20px;
    border: 0;
    border-radius: 12px;
    font: inherit;
    font-size: 14.5px;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition: transform 110ms var(--ease-out), background-color 170ms var(--ease-out), border-color 170ms var(--ease-out), box-shadow 180ms var(--ease-out), opacity 160ms var(--ease-out);
  }
  .btn:active { transform: scale(0.968); }
  .btn:disabled { opacity: 0.55; cursor: not-allowed; transform: none; }
  .btn.full { width: 100%; height: 48px; }
  .btn-primary {
    background: var(--accent);
    color: #FFFFFF;
    box-shadow: 0 8px 20px -8px rgba(0, 113, 227, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.24);
  }
  .btn-secondary { background: var(--surface-2); color: var(--label); border: 1px solid var(--border-strong); }
  .btn-tinted { background: var(--accent-tint); color: var(--accent); }

  .btn-bib { border-radius: 999px; padding: 0 6px 0 18px; gap: 10px; }
  .btn-bib .bib-orb {
    width: 32px;
    height: 32px;
    border-radius: 999px;
    display: grid;
    place-items: center;
    background: rgba(255, 255, 255, 0.20);
    transition: transform 240ms var(--ease-apple);
  }
  .btn-bib.btn-tinted .bib-orb { background: rgba(0, 113, 227, 0.14); }
  .btn-bib .bib-orb svg { width: 15px; height: 15px; }

  .copy-btn { overflow: hidden; min-width: 144px; border-radius: 999px; }
  .copy-state {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    transition: opacity 200ms var(--ease-out), transform 220ms var(--ease-apple), filter 200ms var(--ease-out);
  }
  .copy-state svg { width: 16px; height: 16px; }
  .copy-state.done {
    position: absolute;
    inset: 0;
    opacity: 0;
    transform: scale(0.92);
    filter: blur(2.5px);
    color: var(--green);
  }
  .btn-primary .copy-state.done { color: #FFFFFF; }
  .copy-btn.is-copied .copy-state.idle { opacity: 0; transform: scale(0.92); filter: blur(2.5px); }
  .copy-btn.is-copied .copy-state.done { opacity: 1; transform: scale(1); filter: blur(0); }

  /* Precision Icon-Prefixed 48px Form Inputs */
  .form-box { margin-top: 24px; text-align: left; }
  .field-label {
    display: block;
    height: 18px;
    line-height: 18px;
    margin-bottom: 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--secondary);
  }
  .input-wrap {
    position: relative;
    display: flex;
    align-items: center;
    margin-bottom: 16px;
  }
  .input-ico {
    position: absolute;
    left: 14px;
    width: 18px;
    height: 18px;
    color: var(--tertiary);
    pointer-events: none;
    display: grid;
    place-items: center;
    transition: color 180ms var(--ease-out);
  }
  .input-ico svg { width: 18px; height: 18px; }
  .input {
    width: 100%;
    height: 48px;
    padding: 0 14px 0 42px;
    border-radius: 13px;
    border: 1px solid var(--border-strong);
    background: var(--surface-2);
    color: var(--label);
    font: inherit;
    font-size: 15px;
    transition: border-color 170ms var(--ease-out), box-shadow 200ms var(--ease-out), background-color 170ms var(--ease-out);
  }
  .input.mono { font-family: var(--mono); font-size: 14px; letter-spacing: 0.04em; }
  .input:focus {
    outline: none;
    border-color: var(--accent);
    background: var(--surface);
    box-shadow: 0 0 0 3.5px var(--focus);
  }
  .input-wrap:focus-within .input-ico { color: var(--accent); }

  .alert {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    margin-top: 18px;
    padding: 13px 15px;
    border-radius: 14px;
    font-size: 13.5px;
    font-weight: 550;
    line-height: 1.45;
    text-align: left;
    background: var(--red-tint);
    color: var(--red);
    animation: fadeSlide 240ms var(--ease-apple) both;
  }
  .alert svg { width: 17px; height: 17px; flex-shrink: 0; margin-top: 1px; }

  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-top: 20px;
    padding: 8px 16px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 550;
    background: var(--surface-2);
    color: var(--secondary);
    border: 0.5px solid var(--border);
  }
  .pulse-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--accent);
    animation: pulseDot 1.5s var(--ease-out) infinite;
  }

  .policy-body {
    margin-top: 20px;
    padding: 18px 20px;
    border-radius: 16px;
    background: var(--surface-2);
    border: 0.5px solid var(--border);
    color: var(--secondary);
    font-size: 14.5px;
    line-height: 1.65;
    text-align: left;
  }

  .empty-box {
    margin: 24px 0 8px;
    padding: 22px 16px;
    border-radius: 16px;
    background: var(--surface-2);
    border: 0.5px solid var(--border);
    color: var(--secondary);
    font-size: 14px;
    text-align: center;
  }

  .footer {
    margin-top: 26px;
    padding-top: 18px;
    border-top: 0.5px solid var(--border);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    text-align: center;
    font-size: 12.5px;
    color: var(--secondary);
  }
  .footer-links { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 16px; }
  .footer a { color: var(--accent); text-decoration: none; font-weight: 550; transition: opacity 150ms var(--ease-out); }
  .trust { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--tertiary); }
  .trust svg { width: 13px; height: 13px; }

  a:focus-visible, button:focus-visible, .key-vault:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }

  @media (hover: hover) and (pointer: fine) {
    .back-link:hover { background: var(--surface-2); color: var(--label); }
    .plan:hover { transform: translateY(-2px); border-color: var(--border-strong); }
    .plan.featured:hover { border-color: var(--accent); }
    .key-vault:hover { border-color: var(--accent); }
    .btn-primary:hover { background: var(--accent-hover); }
    .btn-secondary:hover { background: var(--surface-3); }
    .btn-bib:hover .bib-orb { transform: translate(2px, -1px) scale(1.07); }
    .footer a:hover { opacity: 0.78; }
  }

  @media (max-width: 560px) {
    .bezel { border-radius: 26px; }
    .card { padding: 24px 18px 22px; border-radius: 20px; }
    .plan { flex-direction: column; align-items: stretch; gap: 16px; }
    .plan-side { flex-direction: row; align-items: center; justify-content: space-between; }
    .btn-row { flex-direction: column; }
    .btn-row .btn { width: 100%; }
  }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 120ms !important;
    }
    .check-path { stroke-dashoffset: 0; }
    .emblem-ring { display: none; }
  }
  @media (prefers-reduced-transparency: reduce) {
    .bezel { background: var(--surface-2); box-shadow: none; }
  }
  @media (prefers-contrast: more) {
    :root { --border: rgba(22, 23, 26, 0.34); --border-strong: rgba(22, 23, 26, 0.52); }
  }

  @keyframes cardSpring {
    from { opacity: 0; transform: translateY(18px) scale(0.975); filter: blur(4px); }
    to { opacity: 1; transform: none; filter: blur(0); }
  }
  @keyframes planSpring {
    from { opacity: 0; transform: translateY(14px) scale(0.98); filter: blur(3px); }
    to { opacity: 1; transform: none; filter: blur(0); }
  }
  @keyframes emblemPop {
    from { opacity: 0; transform: scale(0.84); }
    to { opacity: 1; transform: scale(1); }
  }
  @keyframes ringBurst {
    0% { opacity: 0.55; transform: scale(0.92); }
    100% { opacity: 0; transform: scale(1.42); }
  }
  @keyframes fadeSlide {
    from { opacity: 0; transform: translateY(-6px); }
    to { opacity: 1; transform: none; }
  }
  @keyframes drawCheck { to { stroke-dashoffset: 0; } }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes sweep { to { transform: translateX(120%); } }
  @keyframes pulseDot {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.38; transform: scale(0.84); }
  }
`

function pageShell(title: string, bodyHtml: string, scriptHtml = ''): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}">
  <title>${escapeHtml(title)}</title>
  <style>${BASE_STYLE}</style>
</head>
<body>
  <div class="bezel">
    <main class="card">${bodyHtml}</main>
  </div>
  ${scriptHtml}
</body>
</html>`
}

function backLinkHtml(backUrl?: string, label = 'Back to plans'): string {
  if (!backUrl) return ''
  return `<div class="back-row"><a class="back-link" href="${escapeHtml(backUrl)}">${ICONS.arrowLeft}<span>${escapeHtml(label)}</span></a></div>`
}

function trustFooter(extraHtml = ''): string {
  return `<footer class="footer">
    ${extraHtml}
    <div class="trust">${ICONS.lock}<span>Secured by Stripe</span></div>
  </footer>`
}

export function landingPage(product: Product, plans: Plan[], baseUrl: string): string {
  const isDonation = product.kind === 'donation'
  const isDigital = product.kind === 'digital'
  const isLicense = product.kind === 'license'
  const cleanBase = baseUrl.replace(/\/+$/, '')
  const encodedId = encodeURIComponent(product.id)

  const featuredIdx =
    plans.length > 1
      ? Math.max(
          0,
          plans.findIndex((p) => p.mode === 'subscription'),
        )
      : -1

  const planCards =
    plans.length > 0
      ? `<div class="plans">${plans
          .map((plan, index) => {
            const entitlements = parseEntitlements(plan.entitlements)
            const formatted = formatPlanPrice(plan, 'en')
            const modeLabel = plan.mode === 'subscription' ? 'Subscription' : 'One-Time'
            const isFeatured = index === featuredIdx
            const effectiveMax = plan.max_activations ?? product.max_activations
            const href = `${cleanBase}/v1/checkout/${encodedId}/${encodeURIComponent(plan.code)}`
            const cta = isDonation
              ? plan.mode === 'subscription'
                ? 'Sponsor'
                : 'Donate'
              : plan.mode === 'subscription'
                ? 'Subscribe'
                : 'Buy Now'

            const features = [
              ...entitlements,
              ...(isLicense && effectiveMax
                ? [`Up to ${effectiveMax} ${effectiveMax === 1 ? 'device' : 'devices'}`]
                : []),
            ]

            const featHtml = features.length
              ? `<ul class="feat-list">${features
                  .map((f) => `<li class="feat-item">${ICONS.checkSm}<span>${escapeHtml(f)}</span></li>`)
                  .join('')}</ul>`
              : ''

            const priceHtml = formatted
              ? `<div class="price-block"><span class="price-amount">${escapeHtml(formatted.amountText)}</span><span class="price-interval">${escapeHtml(formatted.intervalText)}</span></div>`
              : ''

            return `<article class="plan${isFeatured ? ' featured' : ''}" style="--i:${index}">
              <div class="plan-main">
                <div class="plan-head">
                  <h2>${escapeHtml(plan.name)}</h2>
                  ${isFeatured ? '<span class="pill featured-tag">Recommended</span>' : ''}
                  <span class="pill ${plan.mode === 'subscription' ? 'accent' : 'green'}">${escapeHtml(modeLabel)}</span>
                </div>
                ${featHtml}
              </div>
              <div class="plan-side">
                ${priceHtml}
                <a class="btn btn-bib ${isFeatured || plans.length === 1 ? 'btn-primary' : 'btn-tinted'}" href="${escapeHtml(href)}">
                  <span>${escapeHtml(cta)}</span>
                  <span class="bib-orb">${ICONS.arrowRight}</span>
                </a>
              </div>
            </article>`
          })
          .join('')}</div>`
      : `<div class="empty-box">No active plans are configured for this product yet.</div>`

  const hasSubPlan = plans.some((p) => p.mode === 'subscription')
  const links = isDonation
    ? [
        `<a href="${escapeHtml(`${cleanBase}/p/${encodedId}/privacy`)}">Privacy</a>`,
        `<a href="${escapeHtml(`${cleanBase}/p/${encodedId}/support`)}">Support</a>`,
      ]
    : isDigital
      ? [
          ...(hasSubPlan ? [`<a href="${escapeHtml(`${cleanBase}/p/${encodedId}/portal`)}">Manage Billing</a>`] : []),
          `<a href="${escapeHtml(`${cleanBase}/p/${encodedId}/privacy`)}">Privacy</a>`,
          `<a href="${escapeHtml(`${cleanBase}/p/${encodedId}/support`)}">Support</a>`,
        ]
      : [
          `<a href="${escapeHtml(`${cleanBase}/p/${encodedId}/resend-key`)}">Resend Key</a>`,
          `<a href="${escapeHtml(`${cleanBase}/p/${encodedId}/portal`)}">Manage Billing</a>`,
          `<a href="${escapeHtml(`${cleanBase}/p/${encodedId}/privacy`)}">Privacy</a>`,
          `<a href="${escapeHtml(`${cleanBase}/p/${encodedId}/support`)}">Support</a>`,
        ]

  const heading = isDonation ? `Support ${product.name}` : product.name
  const intro = isDonation
    ? 'Choose a tier below to support ongoing independent development.'
    : isDigital
      ? 'Choose an option below for instant checkout and automatic order fulfillment.'
      : 'Choose a plan below for instant license delivery and effortless activation.'

  return pageShell(
    heading,
    `<div class="hero">
      <div class="emblem-wrap"><div class="emblem ${isDonation ? 'green' : ''}">${isDonation ? ICONS.heart : ICONS.spark}</div></div>
      <h1>${escapeHtml(heading)}</h1>
      <p class="lead">${escapeHtml(intro)}</p>
    </div>
    ${planCards}
    ${trustFooter(`<nav class="footer-links" aria-label="Product links">${links.join('')}</nav>`)}`,
  )
}

export function successPage(params: {
  key: string
  email: string
  productName: string
  planName: string
  activationUrl: string | null
  portalUrl: string | null
  backUrl?: string
}): string {
  const safeKey = escapeHtml(params.key)
  const safeProduct = escapeHtml(params.productName)
  const safePlan = escapeHtml(params.planName)
  const safeEmail = escapeHtml(params.email)

  const activateBtn = params.activationUrl
    ? `<a class="btn btn-primary btn-bib" href="${escapeHtml(params.activationUrl)}"><span>Activate in ${safeProduct}</span><span class="bib-orb">${ICONS.arrowUpRight}</span></a>`
    : ''
  const footerLinks = [
    params.portalUrl ? `<a href="${escapeHtml(params.portalUrl)}">Manage subscription</a>` : '',
    params.backUrl ? `<a href="${escapeHtml(params.backUrl)}">Back to ${safeProduct}</a>` : '',
  ].filter(Boolean)

  return pageShell(
    `Payment Successful - ${params.productName}`,
    `<div class="hero">
      <div class="emblem-wrap">
        <span class="emblem-ring" aria-hidden="true"></span>
        <div class="emblem green">${ICONS.checkAnimated}</div>
      </div>
      <h1>Payment Successful</h1>
      <p class="lead">Your <strong>${safeProduct}</strong> (${safePlan}) license key is ready.</p>
    </div>
    <div class="key-vault" id="keyVault" role="button" tabindex="0" aria-label="Copy license key">
      <code class="key-code" id="lk">${safeKey}</code>
      <span class="key-hint" id="keyHint">Tap anywhere on this card to copy</span>
    </div>
    <div class="btn-row">
      ${activateBtn}
      <button class="btn copy-btn ${params.activationUrl ? 'btn-secondary' : 'btn-primary'}" id="copyBtn" type="button">
        <span class="copy-state idle">${ICONS.copy}<span>Copy Key</span></span>
        <span class="copy-state done">${ICONS.checkSm}<span>Copied</span></span>
      </button>
    </div>
    ${trustFooter(
      `<div>A copy has been emailed to <strong>${safeEmail}</strong>.</div>${
        footerLinks.length ? `<nav class="footer-links">${footerLinks.join('')}</nav>` : ''
      }`,
    )}`,
    `<script>
      (function () {
        var copyBtn = document.getElementById('copyBtn');
        var vault = document.getElementById('keyVault');
        var hint = document.getElementById('keyHint');
        var resetTimer = null;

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

        function doCopy() {
          var text = (document.getElementById('lk').textContent || '').trim();
          var done = function () {
            copyBtn.classList.add('is-copied');
            if (vault) {
              vault.classList.remove('is-sweeping');
              void vault.offsetWidth;
              vault.classList.add('is-sweeping');
            }
            if (hint) hint.textContent = 'Copied to clipboard';
            if (resetTimer) clearTimeout(resetTimer);
            resetTimer = setTimeout(function () {
              copyBtn.classList.remove('is-copied');
              if (hint) hint.textContent = 'Tap anywhere on this card to copy';
            }, 1900);
          };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text); done(); });
          } else {
            fallbackCopy(text);
            done();
          }
        }

        copyBtn.addEventListener('click', doCopy);
        if (vault) {
          vault.addEventListener('click', doCopy);
          vault.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); doCopy(); }
          });
        }
      })();
    </script>`,
  )
}

export function donationSuccessPage(
  productName: string,
  email: string,
  planName: string,
  backUrl?: string,
): string {
  return pageShell(
    `Thank You - ${productName}`,
    `<div class="hero">
      <div class="emblem-wrap">
        <span class="emblem-ring" aria-hidden="true"></span>
        <div class="emblem green">${ICONS.checkAnimated}</div>
      </div>
      <h1>Thank You!</h1>
      <p class="lead">Your support (<strong>${escapeHtml(planName)}</strong>) for <strong>${escapeHtml(productName)}</strong> has been confirmed.</p>
    </div>
    ${backUrl ? `<div class="btn-row" style="margin-top:24px"><a class="btn btn-secondary btn-bib" href="${escapeHtml(backUrl)}"><span>Back to ${escapeHtml(productName)}</span><span class="bib-orb">${ICONS.arrowRight}</span></a></div>` : ''}
    ${trustFooter(`<div>A confirmation email has been sent to <strong>${escapeHtml(email)}</strong>.</div>`)}`,
  )
}

export function digitalSuccessPage(params: {
  order: Order
  productName: string
  planName: string
  redirectUrl: string | null
  portalUrl: string | null
  backUrl?: string
}): string {
  const safeProduct = escapeHtml(params.productName)
  const safePlan = escapeHtml(params.planName)
  const safeOrderId = escapeHtml(params.order.id)
  const safeEmail = escapeHtml(params.order.email)
  const safeItemName = params.order.external_item_name ? escapeHtml(params.order.external_item_name) : null
  const amountFormatted =
    params.order.amount_total !== null && params.order.currency
      ? formatMoney(params.order.amount_total, params.order.currency)
      : null

  const redirectBtn = params.redirectUrl
    ? `<div class="btn-row" style="margin-top:20px"><a class="btn btn-primary btn-bib" href="${escapeHtml(params.redirectUrl)}"><span>Continue to ${safeProduct}</span><span class="bib-orb">${ICONS.arrowUpRight}</span></a></div>`
    : ''

  const footerLinks = [
    params.portalUrl ? `<a href="${escapeHtml(params.portalUrl)}">Manage subscription</a>` : '',
    params.backUrl ? `<a href="${escapeHtml(params.backUrl)}">Back to ${safeProduct}</a>` : '',
  ].filter(Boolean)

  return pageShell(
    `Order Confirmed - ${params.productName}`,
    `<div class="hero">
      <div class="emblem-wrap">
        <span class="emblem-ring" aria-hidden="true"></span>
        <div class="emblem green">${ICONS.checkAnimated}</div>
      </div>
      <h1>Order Confirmed</h1>
      <p class="lead">Your <strong>${safeProduct}</strong> (${safePlan}) order is complete. No license key is required.</p>
    </div>
    <div class="key-vault" style="cursor:default">
      <code class="key-code">${safeOrderId}</code>
      <span class="key-hint">Order ID${safeItemName ? ` &middot; ${safeItemName}` : ''}${params.order.quantity > 1 ? ` &middot; Qty ${params.order.quantity}` : ''}${amountFormatted ? ` &middot; ${escapeHtml(amountFormatted)}` : ''}</span>
    </div>
    ${redirectBtn}
    ${trustFooter(
      `<div>A confirmation email has been sent to <strong>${safeEmail}</strong>.</div>${
        footerLinks.length ? `<nav class="footer-links">${footerLinks.join('')}</nav>` : ''
      }`,
    )}`,
  )
}

export function pendingPage(params: {
  productName: string
  kind: ProductKind
  sessionId?: string
  statusEndpoint?: string
  backUrl?: string
}): string {
  const msg =
    params.kind === 'donation'
      ? 'Confirming your contribution with Stripe...'
      : params.kind === 'digital'
        ? 'Confirming your payment and finalizing your order...'
        : 'Confirming your payment and issuing your license key...'
  const timeoutHint =
    params.kind === 'license'
      ? 'Your receipt and license key will arrive by email shortly, or tap below to check again.'
      : 'Your receipt will arrive by email shortly, or tap below to check again.'

  const pollScript =
    params.sessionId && params.statusEndpoint
      ? `<script>
      (function () {
        var attempts = 0;
        var maxAttempts = 15;
        var statusText = document.getElementById('pendingStatus');
        var hint = document.getElementById('pendingHint');
        var retryRow = document.getElementById('retryRow');

        function poll() {
          attempts += 1;
          fetch(${JSON.stringify(params.statusEndpoint)})
            .then(function (r) { return r.json(); })
            .then(function (data) {
              if (data && data.status === 'ready') {
                if (statusText) statusText.textContent = 'Confirmed! Redirecting...';
                window.location.reload();
                return;
              }
              if (attempts < maxAttempts) {
                setTimeout(poll, 2000);
              } else {
                if (statusText) statusText.textContent = 'Taking slightly longer than usual';
                if (hint) hint.textContent = ${JSON.stringify(timeoutHint)};
                if (retryRow) retryRow.hidden = false;
              }
            })
            .catch(function () {
              if (attempts < maxAttempts) setTimeout(poll, 2500);
              else if (retryRow) retryRow.hidden = false;
            });
        }
        setTimeout(poll, 1400);
      })();
    </script>`
      : ''

  return pageShell(
    `Confirming Payment - ${params.productName}`,
    `${backLinkHtml(params.backUrl, `Back to ${params.productName}`)}
    <div class="hero">
      <div class="emblem-wrap"><div class="emblem">${ICONS.spinner}</div></div>
      <h1>Almost There</h1>
      <p class="lead">${escapeHtml(msg)}</p>
      <div class="status-pill"><span class="pulse-dot"></span><span id="pendingStatus">Confirming with Stripe...</span></div>
      <div class="btn-row" id="retryRow" hidden style="margin-top:20px">
        <button class="btn btn-primary btn-bib" type="button" onclick="window.location.reload()">
          <span>Check Again</span>
          <span class="bib-orb">${ICONS.arrowRight}</span>
        </button>
      </div>
    </div>
    ${trustFooter(`<div id="pendingHint">This page will automatically refresh once confirmed.</div>`)}`,
    pollScript,
  )
}

export function cancelPage(
  kind: ProductKind = 'license',
  options?: { productName?: string; backUrl?: string },
): string {
  const message =
    kind === 'donation'
      ? 'No contribution was charged. You can return anytime if you change your mind.'
      : 'Payment was cancelled and you have not been charged. You can close this tab or try again anytime.'
  const label = options?.productName ? `Return to ${options.productName}` : 'Return to plans'
  return pageShell(
    'Payment Cancelled',
    `<div class="hero">
      <div class="emblem-wrap"><div class="emblem neutral">${ICONS.cancel}</div></div>
      <h1>Payment Cancelled</h1>
      <p class="lead">${escapeHtml(message)}</p>
    </div>
    ${options?.backUrl ? `<div class="btn-row" style="margin-top:24px"><a class="btn btn-primary btn-bib" href="${escapeHtml(options.backUrl)}"><span>${escapeHtml(label)}</span><span class="bib-orb">${ICONS.arrowRight}</span></a></div>` : ''}
    ${trustFooter()}`,
  )
}

export function resendKeyPage(options?: {
  productName?: string
  error?: string | null
  sent?: boolean
  supportEmail?: string
  backUrl?: string
}): string {
  const productName = options?.productName ?? 'Product'
  const content = options?.sent
    ? `${backLinkHtml(options.backUrl, `Back to ${productName}`)}
      <div class="hero">
        <div class="emblem-wrap">
          <span class="emblem-ring" aria-hidden="true"></span>
          <div class="emblem green">${ICONS.checkAnimated}</div>
        </div>
        <h1>Check Your Inbox</h1>
        <p class="lead">If an active license exists for that email, we have resent your <strong>${escapeHtml(productName)}</strong> license key.</p>
      </div>
      ${trustFooter(
        options.supportEmail
          ? `<div>Still need help? <a href="mailto:${escapeHtml(options.supportEmail)}">Contact support</a></div>`
          : '',
      )}`
    : `${backLinkHtml(options?.backUrl, `Back to ${productName}`)}
      <div class="hero">
        <div class="emblem-wrap"><div class="emblem">${ICONS.mail}</div></div>
        <h1>Resend License Key</h1>
        <p class="lead">Enter the email address used when purchasing <strong>${escapeHtml(productName)}</strong>.</p>
      </div>
      ${options?.error ? `<div class="alert" role="alert">${ICONS.alert}<span>${escapeHtml(options.error)}</span></div>` : ''}
      <form class="form-box" method="POST" onsubmit="var b=this.querySelector('button[type=submit]');if(b){b.disabled=true;var s=b.querySelector('span');if(s)s.textContent='Sending...';}">
        <label class="field-label" for="resendEmail">Purchase Email</label>
        <div class="input-wrap">
          <span class="input-ico">${ICONS.mail}</span>
          <input class="input" id="resendEmail" name="email" type="email" autocomplete="email" placeholder="you@example.com" required>
        </div>
        <button type="submit" class="btn btn-primary btn-bib full">
          <span>Send License Key</span>
          <span class="bib-orb">${ICONS.arrowRight}</span>
        </button>
      </form>
      ${trustFooter()}`

  return pageShell(`Resend License Key - ${productName}`, content)
}

export function portalFormPage(options: {
  productName: string
  error?: string | null
  backUrl?: string
}): string {
  return pageShell(
    `Manage Billing - ${options.productName}`,
    `${backLinkHtml(options.backUrl, `Back to ${options.productName}`)}
    <div class="hero">
      <div class="emblem-wrap"><div class="emblem">${ICONS.card}</div></div>
      <h1>Manage Billing</h1>
      <p class="lead">Enter your <strong>${escapeHtml(options.productName)}</strong> license key to manage your subscription, payment method, or invoices.</p>
    </div>
    ${options.error ? `<div class="alert" role="alert">${ICONS.alert}<span>${escapeHtml(options.error)}</span></div>` : ''}
    <form class="form-box" method="POST" onsubmit="var b=this.querySelector('button[type=submit]');if(b){b.disabled=true;var s=b.querySelector('span');if(s)s.textContent='Opening Portal...';}">
      <label class="field-label" for="portalKey">License Key</label>
      <div class="input-wrap">
        <span class="input-ico">${ICONS.key}</span>
        <input class="input mono" id="portalKey" name="licenseKey" type="text" autocomplete="off" spellcheck="false" placeholder="PREFIX-XXXX-XXXX-XXXX-XXXX" required>
      </div>
      <button type="submit" class="btn btn-primary btn-bib full">
        <span>Open Billing Portal</span>
        <span class="bib-orb">${ICONS.arrowRight}</span>
      </button>
    </form>
    ${trustFooter()}`,
  )
}

export function donationNoLicensePage(
  productName: string,
  supportEmail: string,
  backUrl?: string,
): string {
  return pageShell(
    `${productName} - Support Only`,
    `${backLinkHtml(backUrl, `Back to ${productName}`)}
    <div class="hero">
      <div class="emblem-wrap"><div class="emblem green">${ICONS.heart}</div></div>
      <h1>${escapeHtml(productName)}</h1>
      <p class="lead">This project only accepts voluntary support and does not issue license keys.</p>
    </div>
    ${trustFooter(`<div>Need help? <a href="mailto:${escapeHtml(supportEmail)}">${escapeHtml(supportEmail)}</a></div>`)}`,
  )
}

export function digitalNoLicensePage(
  productName: string,
  supportEmail: string,
  backUrl?: string,
  options?: { portalUrl?: string | null },
): string {
  return pageShell(
    `${productName} - No License Key`,
    `${backLinkHtml(backUrl, `Back to ${productName}`)}
    <div class="hero">
      <div class="emblem-wrap"><div class="emblem">${ICONS.spark}</div></div>
      <h1>${escapeHtml(productName)}</h1>
      <p class="lead">Digital orders for this product are fulfilled directly and do not use license keys. Please check your purchase confirmation email or return to the product site.</p>
    </div>
    ${options?.portalUrl ? `<div class="btn-row" style="margin-top:20px"><a class="btn btn-secondary btn-bib" href="${escapeHtml(options.portalUrl)}"><span>Manage Billing</span><span class="bib-orb">${ICONS.arrowRight}</span></a></div>` : ''}
    ${trustFooter(`<div>Need help? <a href="mailto:${escapeHtml(supportEmail)}">${escapeHtml(supportEmail)}</a></div>`)}`,
  )
}

export function digitalPortalFormPage(options: {
  productName: string
  error?: string | null
  backUrl?: string
}): string {
  return pageShell(
    `Manage Billing - ${options.productName}`,
    `${backLinkHtml(options.backUrl, `Back to ${options.productName}`)}
    <div class="hero">
      <div class="emblem-wrap"><div class="emblem">${ICONS.card}</div></div>
      <h1>Manage Billing</h1>
      <p class="lead">Enter your <strong>${escapeHtml(options.productName)}</strong> purchase email and Order ID to manage your subscription, payment method, or invoices.</p>
    </div>
    ${options.error ? `<div class="alert" role="alert">${ICONS.alert}<span>${escapeHtml(options.error)}</span></div>` : ''}
    <form class="form-box" method="POST" onsubmit="var b=this.querySelector('button[type=submit]');if(b){b.disabled=true;var s=b.querySelector('span');if(s)s.textContent='Opening Portal...';}">
      <label class="field-label" for="portalEmail">Purchase Email</label>
      <div class="input-wrap">
        <span class="input-ico">${ICONS.mail}</span>
        <input class="input" id="portalEmail" name="email" type="email" autocomplete="email" placeholder="you@example.com" required>
      </div>
      <label class="field-label" for="portalOrderId">Order ID</label>
      <div class="input-wrap">
        <span class="input-ico">${ICONS.card}</span>
        <input class="input mono" id="portalOrderId" name="orderId" type="text" autocomplete="off" spellcheck="false" placeholder="ord_..." required>
      </div>
      <button type="submit" class="btn btn-primary btn-bib full">
        <span>Open Billing Portal</span>
        <span class="bib-orb">${ICONS.arrowRight}</span>
      </button>
    </form>
    ${trustFooter()}`,
  )
}

export function digitalNoPortalPage(
  productName: string,
  supportEmail: string,
  backUrl?: string,
): string {
  return pageShell(
    `${productName} - One-Time Purchases Only`,
    `${backLinkHtml(backUrl, `Back to ${productName}`)}
    <div class="hero">
      <div class="emblem-wrap"><div class="emblem">${ICONS.card}</div></div>
      <h1>${escapeHtml(productName)}</h1>
      <p class="lead">This product only offers one-time digital purchases and does not have recurring subscriptions to manage in the billing portal.</p>
    </div>
    ${trustFooter(`<div>Need help with an order? <a href="mailto:${escapeHtml(supportEmail)}">${escapeHtml(supportEmail)}</a></div>`)}`,
  )
}

export function privacyPage(
  product: Product | null,
  supportEmail: string,
  backUrl?: string,
): string {
  const name = product?.name ?? 'This Service'
  const text =
    product?.kind === 'donation'
      ? 'Payment processing is handled securely by Stripe. We store only your email address, contribution status, and Stripe identifiers to send receipts and manage recurring support.'
      : product?.kind === 'digital'
        ? 'Payment processing is handled securely by Stripe. We store only your email address, order details, and Stripe billing identifiers to fulfill orders, verify status, and provide support.'
        : 'Payment processing is handled securely by Stripe. We store only your email address, generated license key, plan entitlements, optional device activation IDs, and Stripe billing identifiers to validate access and deliver support.'

  return pageShell(
    `Privacy Policy - ${name}`,
    `${backLinkHtml(backUrl, product ? `Back to ${product.name}` : 'Back')}
    <div class="hero">
      <div class="emblem-wrap"><div class="emblem">${ICONS.shield}</div></div>
      <h1>Privacy Policy</h1>
      <p class="lead"><strong>${escapeHtml(name)}</strong></p>
    </div>
    <div class="policy-body">${escapeHtml(text)}</div>
    ${trustFooter(`<div>Questions or deletion requests: <a href="mailto:${escapeHtml(supportEmail)}">${escapeHtml(supportEmail)}</a></div>`)}`,
  )
}
