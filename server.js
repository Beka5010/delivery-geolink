const http = require('http');
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'requests.json');

async function ensureStorage() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, '[]\n', 'utf8');
  }
}

async function readRequests() {
  await ensureStorage();
  const raw = (await fs.readFile(DATA_FILE, 'utf8')).replace(/^\uFEFF/, '');
  return JSON.parse(raw || '[]');
}

async function writeRequests(requests) {
  await ensureStorage();
  await fs.writeFile(DATA_FILE, `${JSON.stringify(requests, null, 2)}\n`, 'utf8');
}

function send(res, statusCode, body, contentType = 'text/html; charset=utf-8') {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function sendJson(res, statusCode, payload) {
  send(res, statusCode, JSON.stringify(payload), 'application/json; charset=utf-8');
}

function notFound(res) {
  send(res, 404, renderPage('Не найдено', '<main class="card"><h1>Страница не найдена</h1><p>Проверьте ссылку.</p></main>'));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error('Body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function createToken() {
  return crypto.randomBytes(12).toString('base64url');
}

function formatRequest(request) {
  return {
    id: request.id,
    token: request.token,
    created_at: request.created_at,
    status: request.status,
    latitude: request.latitude,
    longitude: request.longitude,
    accuracy: request.accuracy,
    received_at: request.received_at
  };
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function renderPage(title, body) {
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f4f7fb;
      --card: #ffffff;
      --text: #172033;
      --muted: #667085;
      --primary: #1463ff;
      --primary-dark: #0f4ed0;
      --border: #d8e0ed;
      --success: #087443;
      --error: #b42318;
      --warning: #b54708;
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      min-height: 100vh;
      font-family: Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }

    .page {
      width: min(1040px, calc(100% - 32px));
      margin: 0 auto;
      padding: 32px 0;
    }

    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 18px;
      box-shadow: 0 18px 60px rgba(25, 39, 70, 0.08);
      padding: 24px;
      margin-bottom: 20px;
    }

    h1, h2, h3, p { margin-top: 0; }
    h1 { font-size: clamp(28px, 5vw, 42px); line-height: 1.1; }
    h2 { font-size: 22px; }
    h3 { font-size: 18px; }
    .muted { color: var(--muted); }
    .stack { display: grid; gap: 14px; }
    .actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }

    button, .button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 0;
      border-radius: 12px;
      min-height: 44px;
      padding: 10px 16px;
      background: var(--primary);
      color: #fff;
      font-size: 15px;
      font-weight: 700;
      text-decoration: none;
      cursor: pointer;
    }

    button:hover, .button:hover { background: var(--primary-dark); }
    button.secondary, .button.secondary {
      background: #edf3ff;
      color: var(--primary-dark);
      border: 1px solid #cfe0ff;
    }
    button.secondary:hover, .button.secondary:hover { background: #dfeaff; }
    button:disabled { opacity: 0.7; cursor: not-allowed; }

    .big-button {
      width: 100%;
      min-height: 58px;
      font-size: 18px;
    }

    .notice {
      border-radius: 12px;
      padding: 12px 14px;
      background: #f8fafc;
      border: 1px solid var(--border);
    }

    .notice.success { color: var(--success); background: #ecfdf3; border-color: #abefc6; }
    .notice.error { color: var(--error); background: #fef3f2; border-color: #fecdca; }
    .notice.warning { color: var(--warning); background: #fffaeb; border-color: #fedf89; }

    .link-box {
      display: grid;
      gap: 8px;
      padding: 14px;
      border: 1px dashed var(--border);
      border-radius: 14px;
      background: #f8fbff;
      overflow-wrap: anywhere;
    }

    .requests {
      display: grid;
      gap: 12px;
    }

    .request {
      display: grid;
      gap: 10px;
      padding: 16px;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: #fff;
    }

    .request-header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 8px;
    }

    .status {
      display: inline-flex;
      align-items: center;
      width: fit-content;
      border-radius: 999px;
      padding: 3px 10px;
      font-size: 13px;
      font-weight: 700;
      background: #eef4ff;
      color: #3538cd;
    }

    .status.received { background: #ecfdf3; color: var(--success); }
    .status.error { background: #fef3f2; color: var(--error); }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 8px;
    }
    code {
      padding: 2px 5px;
      border-radius: 6px;
      background: #eef2f7;
    }

    :root {
      --bg: #f6f8ff;
      --card: rgba(255, 255, 255, 0.92);
      --text: #101828;
      --muted: #667085;
      --primary: #1d4ed8;
      --primary-dark: #173ea5;
      --primary-soft: #e9efff;
      --border: rgba(25, 39, 70, 0.12);
      --success: #067647;
      --error: #b42318;
      --warning: #b54708;
      --shadow: 0 24px 80px rgba(31, 41, 55, 0.10);
      --shadow-soft: 0 14px 40px rgba(31, 41, 55, 0.07);
    }

    body {
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
      background:
        radial-gradient(circle at 10% 0%, rgba(37, 99, 235, 0.14), transparent 28rem),
        radial-gradient(circle at 90% 12%, rgba(20, 184, 166, 0.13), transparent 24rem),
        linear-gradient(135deg, #f8fbff 0%, #eef4ff 48%, #fbfcff 100%);
      color: var(--text);
    }

    a {
      color: var(--primary);
      font-weight: 700;
      text-decoration: none;
    }

    a:hover { text-decoration: underline; }

    .page {
      width: min(1120px, calc(100% - 40px));
      padding: 40px 0;
    }

    .app-shell { gap: 22px; }

    .card {
      border: 1px solid rgba(255, 255, 255, 0.72);
      border-radius: 28px;
      background: var(--card);
      box-shadow: var(--shadow);
      backdrop-filter: blur(18px);
      padding: clamp(22px, 4vw, 36px);
    }

    .hero-card {
      position: relative;
      overflow: hidden;
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.96), rgba(239, 246, 255, 0.90)),
        radial-gradient(circle at 86% 18%, rgba(29, 78, 216, 0.20), transparent 18rem);
    }

    .hero-card::after {
      content: "";
      position: absolute;
      inset: auto -42px -64px auto;
      width: 220px;
      height: 220px;
      border-radius: 999px;
      background: linear-gradient(135deg, rgba(20, 184, 166, 0.20), rgba(37, 99, 235, 0.10));
      pointer-events: none;
    }

    .hero-content {
      position: relative;
      z-index: 1;
      display: grid;
      gap: 18px;
      max-width: 760px;
    }

    .eyebrow {
      display: inline-flex;
      width: fit-content;
      align-items: center;
      gap: 8px;
      border: 1px solid rgba(29, 78, 216, 0.16);
      border-radius: 999px;
      padding: 6px 12px;
      background: rgba(233, 239, 255, 0.80);
      color: var(--primary-dark);
      font-size: 13px;
      font-weight: 800;
      letter-spacing: 0.02em;
    }

    h1 {
      margin-bottom: 12px;
      font-size: clamp(34px, 6vw, 56px);
      letter-spacing: -0.055em;
    }

    h2 {
      margin-bottom: 8px;
      font-size: clamp(23px, 3vw, 30px);
      letter-spacing: -0.03em;
    }

    h3 {
      margin-bottom: 4px;
      font-size: 18px;
      letter-spacing: -0.02em;
    }

    p { margin-bottom: 0; }

    .lead {
      max-width: 680px;
      color: #475467;
      font-size: clamp(17px, 2.4vw, 21px);
    }

    .muted { color: var(--muted); }
    .stack { gap: 16px; }
    .actions { gap: 12px; }

    button, .button {
      min-height: 50px;
      border-radius: 16px;
      padding: 12px 18px;
      background: linear-gradient(135deg, #2563eb, #1d4ed8);
      box-shadow: 0 12px 28px rgba(37, 99, 235, 0.24);
      transition: transform 160ms ease, box-shadow 160ms ease, background 160ms ease;
    }

    button:hover, .button:hover {
      transform: translateY(-1px);
      background: linear-gradient(135deg, #1d4ed8, #173ea5);
      box-shadow: 0 16px 34px rgba(37, 99, 235, 0.28);
      text-decoration: none;
    }

    button:focus-visible, .button:focus-visible, a:focus-visible {
      outline: 3px solid rgba(37, 99, 235, 0.24);
      outline-offset: 3px;
    }

    button.secondary, .button.secondary {
      background: rgba(255, 255, 255, 0.82);
      color: var(--primary-dark);
      border: 1px solid rgba(29, 78, 216, 0.16);
      box-shadow: 0 10px 26px rgba(31, 41, 55, 0.06);
    }

    button.secondary:hover, .button.secondary:hover {
      background: #eef4ff;
      box-shadow: 0 12px 28px rgba(31, 41, 55, 0.09);
    }

    .big-button {
      min-height: 64px;
      border-radius: 20px;
      font-size: 18px;
    }

    .notice {
      border-radius: 18px;
      padding: 14px 16px;
      background: rgba(248, 250, 252, 0.84);
      border: 1px solid var(--border);
    }

    .notice.success {
      color: #05603a;
      background: linear-gradient(135deg, #ecfdf3, #f6fef9);
      border-color: #abefc6;
    }

    .notice.error {
      color: #912018;
      background: linear-gradient(135deg, #fef3f2, #fff8f7);
      border-color: #fecdca;
    }

    .notice.warning {
      color: #93370d;
      background: linear-gradient(135deg, #fffaeb, #fffdf5);
      border-color: #fedf89;
    }

    .link-box {
      border-radius: 20px;
      padding: 16px;
      border: 1px dashed rgba(29, 78, 216, 0.24);
      background: rgba(248, 251, 255, 0.82);
    }

    .requests { gap: 14px; }

    .request {
      gap: 14px;
      padding: 20px;
      border-radius: 24px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.86);
      box-shadow: var(--shadow-soft);
    }

    .request-header {
      align-items: flex-start;
      gap: 12px;
    }

    .status {
      min-height: 30px;
      padding: 5px 12px;
      border: 1px solid #fedf89;
      background: #fffaeb;
      color: var(--warning);
    }

    .status.received {
      border-color: #abefc6;
      background: #ecfdf3;
      color: var(--success);
    }

    .status.error {
      border-color: #fecdca;
      background: #fef3f2;
      color: var(--error);
    }

    .grid, .location-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 10px;
    }

    .metric {
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 13px 14px;
      background: #ffffff;
    }

    .metric span {
      display: block;
      color: var(--muted);
      font-size: 13px;
      margin-bottom: 4px;
    }

    code {
      background: #f1f5ff;
      color: #1e3a8a;
      border-radius: 8px;
      overflow-wrap: anywhere;
    }

    .client-shell {
      width: min(560px, 100%);
      margin: 0 auto;
      text-align: center;
    }

    .brand {
      display: grid;
      justify-items: center;
      gap: 10px;
      margin-bottom: 6px;
    }

    .brand-logo {
      display: grid;
      place-items: center;
      width: 72px;
      height: 72px;
      border-radius: 24px;
      background: linear-gradient(135deg, #111827, #1d4ed8);
      color: #fff;
      box-shadow: 0 18px 38px rgba(29, 78, 216, 0.24);
      font-size: 28px;
      font-weight: 900;
    }

    .brand-name {
      color: #344054;
      font-size: 15px;
      font-weight: 800;
    }

    .trust-list {
      display: grid;
      gap: 10px;
      text-align: left;
    }

    @media (max-width: 640px) {
      .page {
        width: min(100% - 24px, 1120px);
        padding: 18px 0;
      }

      .card {
        border-radius: 24px;
        padding: 22px;
      }

      h1 {
        font-size: 34px;
        letter-spacing: -0.045em;
      }

      .lead {
        font-size: 17px;
      }

      .actions, .link-box .actions {
        display: grid;
        grid-template-columns: 1fr;
        width: 100%;
      }

      button, .button {
        width: 100%;
        min-height: 52px;
      }

      .request {
        padding: 16px;
        border-radius: 22px;
      }

      .request-header {
        display: grid;
      }

      .client-shell {
        min-height: calc(100vh - 36px);
        align-content: center;
      }
    }

    :root {
      --bg: #fff7ed;
      --card: #ffffff;
      --text: #111827;
      --muted: #6b7280;
      --primary: #f97316;
      --primary-dark: #ea580c;
      --primary-soft: #ffedd5;
      --border: #fed7aa;
      --success: #16a34a;
      --error: #dc2626;
      --warning: #f59e0b;
      --shadow: 0 24px 70px rgba(154, 52, 18, 0.12);
      --shadow-soft: 0 14px 34px rgba(154, 52, 18, 0.09);
    }

    body {
      background:
        radial-gradient(circle at 8% 2%, rgba(249, 115, 22, 0.18), transparent 26rem),
        radial-gradient(circle at 92% 12%, rgba(245, 158, 11, 0.14), transparent 24rem),
        linear-gradient(135deg, #fff7ed 0%, #fffbf5 48%, #fff1e6 100%);
    }

    .page {
      width: min(1080px, calc(100% - 36px));
      padding: 28px 0;
    }

    .card {
      border: 1px solid rgba(254, 215, 170, 0.85);
      border-radius: 30px;
      background: #ffffff;
      box-shadow: var(--shadow);
      backdrop-filter: none;
    }

    .hero-card {
      min-height: auto;
      padding: clamp(24px, 4vw, 38px);
      background:
        radial-gradient(circle at 82% 16%, rgba(255, 237, 213, 0.95), transparent 14rem),
        linear-gradient(135deg, #fff7ed 0%, #ffffff 52%, #ffedd5 100%);
      border-color: rgba(251, 146, 60, 0.28);
    }

    .hero-card::after {
      inset: 34px 34px auto auto;
      width: 158px;
      height: 158px;
      background: linear-gradient(135deg, rgba(249, 115, 22, 0.14), rgba(245, 158, 11, 0.20));
      box-shadow: inset 0 0 0 1px rgba(249, 115, 22, 0.16);
    }

    .hero-layout {
      position: relative;
      z-index: 1;
      display: grid;
      grid-template-columns: minmax(0, 1fr) 220px;
      gap: 24px;
      align-items: center;
    }

    .hero-content {
      max-width: 690px;
      gap: 16px;
    }

    .hero-visual {
      display: grid;
      gap: 12px;
      justify-items: center;
      padding: 18px;
      border: 1px solid rgba(249, 115, 22, 0.20);
      border-radius: 28px;
      background: rgba(255, 255, 255, 0.72);
      box-shadow: var(--shadow-soft);
    }

    .hero-icon {
      display: grid;
      place-items: center;
      width: 88px;
      height: 88px;
      border-radius: 28px;
      background: linear-gradient(135deg, #f97316, #fb923c);
      box-shadow: 0 18px 34px rgba(249, 115, 22, 0.26);
      font-size: 42px;
    }

    .hero-route {
      display: flex;
      align-items: center;
      gap: 8px;
      color: #9a3412;
      font-size: 13px;
      font-weight: 800;
    }

    .hero-route::before,
    .hero-route::after {
      content: "";
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: #f97316;
    }

    .eyebrow {
      border-color: rgba(249, 115, 22, 0.22);
      background: #ffedd5;
      color: #9a3412;
    }

    h1 {
      color: #111827;
      letter-spacing: -0.05em;
    }

    h2 {
      color: #111827;
    }

    .lead {
      color: #4b5563;
    }

    button, .button {
      background: linear-gradient(135deg, #f97316, #fb923c);
      box-shadow: 0 14px 28px rgba(249, 115, 22, 0.26);
    }

    button:hover, .button:hover {
      background: linear-gradient(135deg, #ea580c, #f97316);
      box-shadow: 0 18px 36px rgba(249, 115, 22, 0.32);
    }

    button:focus-visible, .button:focus-visible, a:focus-visible {
      outline-color: rgba(249, 115, 22, 0.28);
    }

    button.secondary, .button.secondary {
      background: #fff7ed;
      color: #9a3412;
      border-color: #fed7aa;
      box-shadow: 0 10px 22px rgba(154, 52, 18, 0.06);
    }

    button.secondary:hover, .button.secondary:hover {
      background: #ffedd5;
      box-shadow: 0 12px 24px rgba(154, 52, 18, 0.10);
    }

    .panel-card {
      padding: clamp(20px, 3vw, 28px);
    }

    .section-heading {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 12px;
      align-items: flex-start;
    }

    .section-pill {
      width: fit-content;
      border-radius: 999px;
      padding: 6px 11px;
      background: #ffedd5;
      color: #9a3412;
      font-size: 13px;
      font-weight: 800;
    }

    .notice {
      border-color: #fed7aa;
      background: #fffbf5;
    }

    .notice.success {
      color: #166534;
      background: #f0fdf4;
      border-color: #bbf7d0;
    }

    .notice.error {
      color: #991b1b;
      background: #fef2f2;
      border-color: #fecaca;
    }

    .notice.warning {
      color: #92400e;
      background: #fffbeb;
      border-color: #fde68a;
    }

    .empty-state {
      display: grid;
      justify-items: center;
      gap: 8px;
      padding: 30px 18px;
      text-align: center;
      border-radius: 24px;
      background: linear-gradient(135deg, #fff7ed, #ffffff);
      border: 1px dashed #fed7aa;
    }

    .empty-icon {
      display: grid;
      place-items: center;
      width: 58px;
      height: 58px;
      border-radius: 20px;
      background: #ffedd5;
      font-size: 28px;
    }

    .empty-state strong {
      font-size: 18px;
    }

    .request {
      border-color: rgba(254, 215, 170, 0.88);
      border-radius: 26px;
      box-shadow: var(--shadow-soft);
    }

    .status {
      border-color: #fde68a;
      background: #fffbeb;
      color: #b45309;
    }

    .status.received {
      border-color: #bbf7d0;
      background: #f0fdf4;
      color: #15803d;
    }

    .status.error {
      border-color: #fecaca;
      background: #fef2f2;
      color: #b91c1c;
    }

    .link-box {
      border-color: #fed7aa;
      background: #fffbf5;
    }

    .metric {
      border-color: rgba(254, 215, 170, 0.88);
      background: #fffaf5;
    }

    code {
      background: #ffedd5;
      color: #9a3412;
    }

    .actions .button,
    .actions button {
      border-radius: 999px;
    }

    .client-shell {
      border-radius: 32px;
      background:
        radial-gradient(circle at 50% -10%, rgba(255, 237, 213, 0.98), transparent 13rem),
        #ffffff;
      border-color: rgba(254, 215, 170, 0.96);
    }

    .brand-logo {
      width: 82px;
      height: 82px;
      border-radius: 999px;
      background: linear-gradient(135deg, #f97316, #fb923c);
      box-shadow: 0 18px 34px rgba(249, 115, 22, 0.26);
      font-size: 32px;
    }

    .brand-name {
      color: #111827;
      font-size: 17px;
    }

    .client-badge {
      display: inline-flex;
      width: fit-content;
      justify-self: center;
      border-radius: 999px;
      padding: 6px 12px;
      background: #ffedd5;
      color: #9a3412;
      font-size: 13px;
      font-weight: 800;
    }

    .trust-card {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 12px;
      align-items: flex-start;
      text-align: left;
    }

    .trust-icon {
      display: grid;
      place-items: center;
      width: 38px;
      height: 38px;
      border-radius: 14px;
      background: #ffedd5;
      font-size: 20px;
    }

    @media (max-width: 760px) {
      .hero-layout {
        grid-template-columns: 1fr;
      }

      .hero-visual {
        display: none;
      }
    }

    @media (max-width: 640px) {
      .page {
        width: min(100% - 20px, 1080px);
        padding: 14px 0;
      }

      .card {
        border-radius: 26px;
        padding: 20px;
      }

      .hero-card {
        padding: 22px;
      }

      h1 {
        font-size: 32px;
      }

      .big-button {
        min-height: 62px;
      }
    }

    :root {
      --tokyo-red: #d90416;
      --tokyo-red-dark: #b80012;
      --tokyo-black: #0b0b0b;
      --tokyo-white: #ffffff;
      --tokyo-soft: #f8f8f8;
      --tokyo-muted: #6b7280;
      --tokyo-border: rgba(0, 0, 0, 0.08);
      --tokyo-shadow: 0 24px 70px rgba(11, 11, 11, 0.11);
      --tokyo-shadow-soft: 0 14px 34px rgba(11, 11, 11, 0.08);
      --bg: #f8f8f8;
      --card: #ffffff;
      --text: #111827;
      --muted: #6b7280;
      --primary: #d90416;
      --primary-dark: #b80012;
      --border: rgba(0, 0, 0, 0.08);
      --success: #16a34a;
      --warning: #f59e0b;
      --error: #dc2626;
    }

    body {
      background:
        radial-gradient(circle at 12% 0%, rgba(217, 4, 22, 0.10), transparent 28rem),
        radial-gradient(circle at 88% 10%, rgba(11, 11, 11, 0.055), transparent 26rem),
        linear-gradient(135deg, #ffffff 0%, #f8f8f8 46%, #fff5f5 100%);
    }

    .page {
      width: min(1100px, calc(100% - 36px));
      padding: 30px 0;
    }

    .card {
      border: 1px solid var(--tokyo-border);
      border-radius: 28px;
      background: var(--tokyo-white);
      box-shadow: var(--tokyo-shadow);
    }

    .tokyo-mark {
      display: inline-grid;
      place-items: center;
      width: 68px;
      height: 68px;
      flex: 0 0 auto;
      border-radius: 22px;
      background:
        radial-gradient(circle at 50% 42%, var(--tokyo-red) 0 30%, transparent 31%),
        var(--tokyo-black);
      color: var(--tokyo-white);
      box-shadow: 0 16px 34px rgba(217, 4, 22, 0.22);
      font-size: 11px;
      font-weight: 950;
      letter-spacing: 0.12em;
      text-indent: 0.12em;
    }

    .tokyo-mark.large {
      width: 96px;
      height: 96px;
      border-radius: 999px;
      font-size: 13px;
      box-shadow: 0 20px 46px rgba(217, 4, 22, 0.25);
    }

    .brand-row {
      display: flex;
      align-items: center;
      gap: 14px;
    }

    .brand-kicker {
      color: var(--tokyo-red);
      font-size: 13px;
      font-weight: 900;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .brand-title {
      color: var(--tokyo-black);
      font-size: 18px;
      font-weight: 950;
      letter-spacing: -0.03em;
    }

    .hero-card {
      overflow: hidden;
      border-color: rgba(217, 4, 22, 0.14);
      background:
        radial-gradient(circle at 86% 20%, rgba(217, 4, 22, 0.16), transparent 12rem),
        linear-gradient(135deg, #ffffff 0%, #fff7f7 48%, #f8f8f8 100%);
    }

    .hero-card::after {
      inset: 20px 28px auto auto;
      width: 184px;
      height: 184px;
      border-radius: 999px;
      background:
        linear-gradient(90deg, transparent 0 46%, rgba(255, 255, 255, 0.35) 47% 53%, transparent 54%),
        var(--tokyo-red);
      opacity: 0.10;
      box-shadow: none;
    }

    .hero-layout {
      grid-template-columns: minmax(0, 1fr) 250px;
    }

    .hero-content {
      gap: 18px;
    }

    .eyebrow {
      border-color: rgba(217, 4, 22, 0.16);
      background: #fff1f2;
      color: var(--tokyo-red);
    }

    h1 {
      color: var(--tokyo-black);
      letter-spacing: -0.055em;
    }

    .lead {
      color: #374151;
    }

    .hero-visual {
      position: relative;
      overflow: hidden;
      border-color: rgba(0, 0, 0, 0.08);
      border-radius: 28px;
      background: var(--tokyo-black);
      color: var(--tokyo-white);
      box-shadow: var(--tokyo-shadow-soft);
    }

    .hero-visual::before {
      content: "";
      position: absolute;
      width: 130px;
      height: 130px;
      inset: -34px -26px auto auto;
      border-radius: 999px;
      background: var(--tokyo-red);
      opacity: 0.88;
    }

    .hero-icon {
      position: relative;
      width: 90px;
      height: 90px;
      border-radius: 28px;
      background: #ffffff;
      box-shadow: 0 18px 34px rgba(0, 0, 0, 0.18);
      font-size: 42px;
      z-index: 1;
    }

    .hero-route {
      position: relative;
      z-index: 1;
      color: #ffffff;
    }

    .hero-route::before,
    .hero-route::after {
      background: var(--tokyo-red);
    }

    button, .button {
      background: linear-gradient(135deg, var(--tokyo-red), #ef233c);
      box-shadow: 0 14px 30px rgba(217, 4, 22, 0.25);
    }

    button:hover, .button:hover {
      background: linear-gradient(135deg, var(--tokyo-red-dark), var(--tokyo-red));
      box-shadow: 0 18px 38px rgba(217, 4, 22, 0.32);
    }

    button.secondary, .button.secondary {
      background: #ffffff;
      color: var(--tokyo-black);
      border-color: var(--tokyo-border);
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.06);
    }

    button.secondary:hover, .button.secondary:hover {
      background: #f8f8f8;
      border-color: rgba(217, 4, 22, 0.22);
    }

    button:focus-visible,
    .button:focus-visible,
    a:focus-visible {
      outline-color: rgba(217, 4, 22, 0.28);
    }

    .section-pill,
    .client-badge {
      background: #fff1f2;
      color: var(--tokyo-red);
    }

    .panel-card {
      box-shadow: var(--tokyo-shadow-soft);
    }

    .empty-state {
      border-color: rgba(217, 4, 22, 0.16);
      background:
        radial-gradient(circle at 50% 0%, rgba(217, 4, 22, 0.09), transparent 12rem),
        #ffffff;
    }

    .empty-icon {
      background: #fff1f2;
      color: var(--tokyo-red);
    }

    .request {
      border-color: var(--tokyo-border);
      background: #ffffff;
      box-shadow: var(--tokyo-shadow-soft);
    }

    .status {
      border-color: rgba(245, 158, 11, 0.28);
      background: #fffbeb;
      color: #b45309;
    }

    .status.received {
      border-color: rgba(22, 163, 74, 0.22);
      background: #f0fdf4;
      color: #15803d;
    }

    .status.error {
      border-color: rgba(220, 38, 38, 0.22);
      background: #fef2f2;
      color: #b91c1c;
    }

    .link-box,
    .metric,
    .notice {
      border-color: var(--tokyo-border);
      background: #fafafa;
    }

    .notice.success {
      color: #166534;
      background: #f0fdf4;
      border-color: rgba(22, 163, 74, 0.22);
    }

    .notice.error {
      color: #991b1b;
      background: #fef2f2;
      border-color: rgba(220, 38, 38, 0.22);
    }

    .notice.warning {
      color: #7c2d12;
      background: #fff7ed;
      border-color: rgba(249, 115, 22, 0.20);
    }

    code {
      background: #fff1f2;
      color: var(--tokyo-red);
    }

    .client-shell {
      width: min(540px, 100%);
      border-color: rgba(217, 4, 22, 0.14);
      background:
        radial-gradient(circle at 50% -12%, rgba(217, 4, 22, 0.12), transparent 14rem),
        linear-gradient(180deg, #ffffff 0%, #ffffff 68%, #fafafa 100%);
      box-shadow: var(--tokyo-shadow);
    }

    .brand {
      gap: 12px;
    }

    .brand-logo {
      width: 98px;
      height: 98px;
      border-radius: 999px;
      background:
        radial-gradient(circle at 50% 42%, var(--tokyo-red) 0 31%, transparent 32%),
        var(--tokyo-black);
      color: var(--tokyo-white);
      box-shadow: 0 20px 46px rgba(217, 4, 22, 0.25);
      font-size: 13px;
      font-weight: 950;
      letter-spacing: 0.12em;
    }

    .brand-name {
      color: var(--tokyo-black);
      font-size: 19px;
      font-weight: 950;
      letter-spacing: -0.035em;
    }

    .trust-card {
      background: #f8f8f8;
    }

    .trust-icon {
      background: #fff1f2;
      color: var(--tokyo-red);
    }

    @media (max-width: 760px) {
      .hero-layout {
        grid-template-columns: 1fr;
      }

      .hero-visual {
        display: grid;
        grid-template-columns: auto 1fr;
        justify-items: start;
        padding: 16px;
      }

      .hero-icon {
        width: 64px;
        height: 64px;
        border-radius: 20px;
        font-size: 30px;
      }
    }

    @media (max-width: 640px) {
      .page {
        width: min(100% - 20px, 1100px);
      }

      .tokyo-mark {
        width: 56px;
        height: 56px;
        border-radius: 18px;
        font-size: 9px;
      }

      .brand-row {
        gap: 10px;
      }

      .hero-visual {
        display: none;
      }

      .client-shell {
        min-height: calc(100vh - 28px);
      }
    }
  </style>
</head>
<body>
  <div class="page">${body}</div>
</body>
</html>`;
}

function renderCourierPage() {
  return renderPage('Delivery GeoLink', `
<main class="stack app-shell">
  <section class="card hero-card stack">
    <div class="hero-layout">
      <div class="hero-content">
        <div class="brand-row">
          <span class="tokyo-mark" aria-hidden="true">TOKYO</span>
          <div>
            <div class="brand-kicker">Asian Kitchen</div>
            <div class="brand-title">Tokyo Delivery</div>
          </div>
        </div>
        <span class="eyebrow">Внутренний инструмент доставки</span>
        <h1>Tokyo Delivery GeoLink</h1>
        <p class="lead">Создайте ссылку, отправьте клиенту и получите точную точку доставки.</p>
        <div class="actions">
          <button id="createLinkButton">Создать ссылку для клиента</button>
          <button id="refreshButton" class="secondary">Обновить список</button>
        </div>
      </div>
      <div class="hero-visual" aria-hidden="true">
        <div class="hero-icon">📍</div>
        <div class="hero-route">TOKYO маршрут</div>
      </div>
    </div>
    <div id="createdLink"></div>
  </section>

  <section class="card panel-card stack">
    <div class="section-heading">
      <div>
        <h2>Последние заявки</h2>
        <p class="muted">Статусы, координаты и быстрые маршруты для текущих доставок.</p>
      </div>
      <span class="section-pill">Автообновление 5 сек</span>
    </div>
    <div id="requests" class="requests"></div>
  </section>
</main>

<script>
  const createLinkButton = document.getElementById('createLinkButton');
  const refreshButton = document.getElementById('refreshButton');
  const createdLink = document.getElementById('createdLink');
  const requestsEl = document.getElementById('requests');

  function formatDate(value) {
    if (!value) return '—';
    return new Date(value).toLocaleString('ru-RU');
  }

  function statusLabel(status) {
    if (status === 'received') return 'получено';
    if (status === 'error') return 'ошибка';
    return 'ожидает';
  }

  function requestLink(token) {
    return window.location.origin + '/share/' + encodeURIComponent(token);
  }

  async function copyText(text) {
    await navigator.clipboard.writeText(text);
  }

  async function createLink() {
    createLinkButton.disabled = true;
    try {
      const response = await fetch('/api/requests', { method: 'POST' });
      const request = await response.json();
      if (!response.ok) throw new Error(request.error || 'Не удалось создать ссылку');
      const link = requestLink(request.token);
      const smsLink = 'sms:?&body=' + encodeURIComponent('Здравствуйте! Для точной доставки отправьте геолокацию по ссылке: ' + link);
      createdLink.innerHTML = \`
        <div class="link-box">
          <strong>Готовая ссылка для клиента:</strong>
          <a href="\${link}" target="_blank" rel="noopener">\${link}</a>
          <div class="actions">
            <button class="secondary" type="button" id="copyCreatedLink">Скопировать ссылку</button>
            <a class="button secondary" href="\${smsLink}">Отправить SMS</a>
          </div>
          <span id="copyMessage" class="muted"></span>
        </div>
      \`;
      document.getElementById('copyCreatedLink').addEventListener('click', async () => {
        await copyText(link);
        document.getElementById('copyMessage').textContent = 'Ссылка скопирована.';
      });
      await loadRequests();
    } catch (error) {
      createdLink.innerHTML = \`<div class="notice error">\${error.message}</div>\`;
    } finally {
      createLinkButton.disabled = false;
    }
  }

  function renderRequest(request) {
    const link = requestLink(request.token);
    const smsLink = 'sms:?&body=' + encodeURIComponent('Здравствуйте! Для точной доставки отправьте геолокацию по ссылке: ' + link);
    const hasLocation = request.status === 'received' && request.latitude !== null && request.longitude !== null;
    const maps = hasLocation ? \`
      <div class="actions">
        <a class="button" href="yandexnavi://build_route_on_map?lat_to=\${request.latitude}&lon_to=\${request.longitude}">Открыть в Яндекс Навигаторе</a>
        <a class="button secondary" target="_blank" rel="noopener" href="https://yandex.com/maps/?pt=\${request.longitude},\${request.latitude}&z=17&l=map">Открыть в Яндекс Картах</a>
        <a class="button secondary" target="_blank" rel="noopener" href="https://www.google.com/maps?q=\${request.latitude},\${request.longitude}">Google Maps</a>
      </div>
    \` : '';

    const location = hasLocation ? \`
      <div class="location-grid">
        <div class="metric"><span>Latitude</span><code>\${request.latitude}</code></div>
        <div class="metric"><span>Longitude</span><code>\${request.longitude}</code></div>
        <div class="metric"><span>Точность</span><strong>\${Math.round(request.accuracy)} м</strong></div>
        <div class="metric"><span>Получено</span><strong>\${formatDate(request.received_at)}</strong></div>
      </div>
    \` : '<p class="muted">Геолокация пока не получена.</p>';

    return \`
      <article class="request" data-id="\${request.id}" data-status="\${request.status}">
        <div class="request-header">
          <div>
            <h3>Заявка #\${request.id}</h3>
            <div class="muted">Создана: \${formatDate(request.created_at)}</div>
          </div>
          <span class="status \${request.status}">\${statusLabel(request.status)}</span>
        </div>
        <div class="link-box">
          <strong>Ссылка:</strong>
          <a href="\${link}" target="_blank" rel="noopener">\${link}</a>
          <div class="actions">
            <button class="secondary copy-link" type="button" data-link="\${link}">Скопировать ссылку</button>
            <a class="button secondary" href="\${smsLink}">Отправить SMS</a>
          </div>
        </div>
        \${location}
        \${maps}
      </article>
    \`;
  }

  function attachCopyListeners() {
    requestsEl.querySelectorAll('.copy-link').forEach(button => {
      if (button._copyAttached) return;
      button._copyAttached = true;
      button.addEventListener('click', async () => {
        await copyText(button.dataset.link);
        button.textContent = 'Скопировано';
        setTimeout(() => { button.textContent = 'Скопировать ссылку'; }, 1500);
      });
    });
  }

  async function loadRequests(silent = false) {
    if (!silent) {
      requestsEl.innerHTML = '<div class="notice">Загрузка...</div>';
    }
    try {
      const response = await fetch('/api/requests');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось загрузить заявки');

      const requests = data.requests;

      if (requests.length === 0) {
        requestsEl.innerHTML = '<div class="empty-state"><div class="empty-icon">📍</div><strong>Заявок пока нет</strong><span class="muted">Создайте ссылку и отправьте её клиенту.</span></div>';
        return;
      }

      const existingEls = {};
      requestsEl.querySelectorAll('article.request[data-id]').forEach(el => {
        existingEls[el.dataset.id] = el;
      });

      if (!requestsEl.querySelector('article.request')) {
        requestsEl.innerHTML = '';
      }

      const newIdSet = new Set(requests.map(r => String(r.id)));
      Object.keys(existingEls).forEach(id => {
        if (!newIdSet.has(id)) existingEls[id].remove();
      });

      requests.forEach((request, index) => {
        const id = String(request.id);
        const existing = existingEls[id];

        if (existing && existing.dataset.status === request.status) {
          const siblings = [...requestsEl.children];
          if (siblings.indexOf(existing) !== index) {
            requestsEl.insertBefore(existing, requestsEl.children[index] || null);
          }
        } else {
          const tmp = document.createElement('div');
          tmp.innerHTML = renderRequest(request);
          const newEl = tmp.firstElementChild;
          if (existing) {
            existing.replaceWith(newEl);
          } else {
            requestsEl.insertBefore(newEl, requestsEl.children[index] || null);
          }
        }
      });

      attachCopyListeners();
    } catch (error) {
      if (!silent) {
        requestsEl.innerHTML = \`<div class="notice error">\${error.message}</div>\`;
      }
    }
  }

  createLinkButton.addEventListener('click', createLink);
  refreshButton.addEventListener('click', () => loadRequests(false));
  loadRequests(false);
  setInterval(() => loadRequests(true), 5000);
</script>`);
}

function renderSharePage(token) {
  return renderPage('Геолокация для доставки', `
<main class="card stack client-shell">
  <div class="brand">
    <div class="brand-logo" aria-hidden="true">TOKYO</div>
    <div class="brand-name">Tokyo Asian Kitchen</div>
    <div class="client-badge">Геолокация для доставки</div>
  </div>
  <div class="stack">
    <h1>Отправьте вашу геолокацию курьеру</h1>
    <p class="lead">Так курьер быстрее найдёт ваш адрес и доставит заказ без лишних звонков.</p>
  </div>
  <button id="sendLocationButton" class="big-button">Отправить мою геолокацию</button>
  <div id="message" class="notice">Будет запрошено только разрешение на доступ к текущему местоположению.</div>
  <div class="trust-list">
    <div class="notice trust-card">
      <span class="trust-icon" aria-hidden="true">🛡️</span>
      <span>Мы получим только вашу текущую точку на карте. Без доступа к фото, контактам, SMS, паролям и банковским данным.</span>
    </div>
    <div class="notice warning">Если вы не хотите отправлять геолокацию, просто сообщите адрес или ориентир курьеру.</div>
  </div>
</main>

<script>
  const token = ${JSON.stringify(token)};
  const button = document.getElementById('sendLocationButton');
  const message = document.getElementById('message');

  function setMessage(text, type) {
    message.className = 'notice' + (type ? ' ' + type : '');
    message.textContent = text;
  }

  async function markError() {
    try {
      await fetch('/api/requests/' + encodeURIComponent(token) + '/error', { method: 'POST' });
    } catch {}
  }

  async function sendLocation(position) {
    const payload = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: position.coords.accuracy
    };

    const response = await fetch('/api/requests/' + encodeURIComponent(token) + '/location', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Не удалось отправить геолокацию');
    setMessage('Геолокация отправлена. Спасибо! Курьер уже сможет открыть маршрут.', 'success');
    button.disabled = true;
  }

  button.addEventListener('click', () => {
    if (!navigator.geolocation) {
      setMessage('Геолокация не отправлена. Ваш браузер не поддерживает определение местоположения. Сообщите адрес вручную.', 'error');
      markError();
      return;
    }

    button.disabled = true;
    setMessage('Запрашиваем ваше текущее местоположение...', '');

    navigator.geolocation.getCurrentPosition(
      async position => {
        try {
          await sendLocation(position);
        } catch (error) {
          button.disabled = false;
          setMessage(error.message, 'error');
        }
      },
      async () => {
        button.disabled = false;
        setMessage('Геолокация не отправлена. Разрешите доступ к местоположению или сообщите адрес вручную.', 'error');
        await markError();
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
</script>`);
}

async function createRequest(res) {
  const requests = await readRequests();
  const request = {
    id: requests.length ? Math.max(...requests.map(item => item.id)) + 1 : 1,
    token: createToken(),
    created_at: new Date().toISOString(),
    status: 'waiting',
    latitude: null,
    longitude: null,
    accuracy: null,
    received_at: null
  };
  requests.push(request);
  await writeRequests(requests);
  sendJson(res, 201, formatRequest(request));
}

async function listRequests(res) {
  const requests = await readRequests();
  sendJson(res, 200, {
    requests: requests
      .slice()
      .sort((left, right) => new Date(right.created_at) - new Date(left.created_at))
      .slice(0, 30)
      .map(formatRequest)
  });
}

function isValidCoordinate(latitude, longitude, accuracy) {
  return Number.isFinite(latitude)
    && Number.isFinite(longitude)
    && Number.isFinite(accuracy)
    && latitude >= -90
    && latitude <= 90
    && longitude >= -180
    && longitude <= 180
    && accuracy >= 0;
}

async function updateLocation(req, res, token) {
  const body = await readBody(req);
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  const accuracy = Number(body.accuracy);

  if (!isValidCoordinate(latitude, longitude, accuracy)) {
    sendJson(res, 400, { error: 'Некорректные координаты' });
    return;
  }

  const requests = await readRequests();
  const request = requests.find(item => item.token === token);
  if (!request) {
    sendJson(res, 404, { error: 'Заявка не найдена' });
    return;
  }

  request.status = 'received';
  request.latitude = latitude;
  request.longitude = longitude;
  request.accuracy = accuracy;
  request.received_at = new Date().toISOString();
  await writeRequests(requests);
  sendJson(res, 200, formatRequest(request));
}

async function markLocationError(res, token) {
  const requests = await readRequests();
  const request = requests.find(item => item.token === token);
  if (!request) {
    sendJson(res, 404, { error: 'Заявка не найдена' });
    return;
  }
  if (request.status !== 'received') {
    request.status = 'error';
    await writeRequests(requests);
  }
  sendJson(res, 200, formatRequest(request));
}

async function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  if (req.method === 'GET' && pathname === '/') {
    send(res, 200, renderCourierPage());
    return;
  }

  if (req.method === 'GET' && pathname.startsWith('/share/')) {
    const token = pathname.slice('/share/'.length);
    if (!token) {
      notFound(res);
      return;
    }
    send(res, 200, renderSharePage(token));
    return;
  }

  if (req.method === 'GET' && pathname === '/api/requests') {
    await listRequests(res);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/requests') {
    await createRequest(res);
    return;
  }

  const locationMatch = pathname.match(/^\/api\/requests\/([^/]+)\/location$/);
  if (req.method === 'POST' && locationMatch) {
    await updateLocation(req, res, locationMatch[1]);
    return;
  }

  const errorMatch = pathname.match(/^\/api\/requests\/([^/]+)\/error$/);
  if (req.method === 'POST' && errorMatch) {
    await markLocationError(res, errorMatch[1]);
    return;
  }

  notFound(res);
}

const server = http.createServer((req, res) => {
  route(req, res).catch(error => {
    console.error(error);
    sendJson(res, 500, { error: 'Внутренняя ошибка сервера' });
  });
});

server.listen(PORT, () => {
  console.log(`Delivery GeoLink MVP запущен: http://localhost:${PORT}`);
});
