import { Router, Request, Response } from 'express';
import { WhatsAppService } from '../services/whatsappService';

const router = Router();

function isAdminAuthorized(req: Request): boolean {
  const configuredKey = process.env.WHATSAPP_ADMIN_KEY?.trim();
  if (!configuredKey) return true;
  const queryKey = typeof req.query.key === 'string' ? req.query.key.trim() : '';
  const headerKey = typeof req.headers['x-admin-key'] === 'string' ? req.headers['x-admin-key'].trim() : '';
  return queryKey === configuredKey || headerKey === configuredKey;
}

// GET /api/whatsapp/status
router.get('/status', (req: Request, res: Response) => {
  if (!isAdminAuthorized(req)) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid WHATSAPP_ADMIN_KEY.' });
  }
  const st = WhatsAppService.getStatus();
  const includeQr = req.query.includeQr === '1';
  return res.json({
    success: true,
    ...st,
    qrDataUrl: includeQr ? st.qrDataUrl : undefined,
  });
});

// POST /api/whatsapp/reconnect
router.post('/reconnect', async (req: Request, res: Response) => {
  if (!isAdminAuthorized(req)) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid WHATSAPP_ADMIN_KEY.' });
  }
  await WhatsAppService.init(true);
  return res.json({ success: true, message: 'WhatsApp reconnection initiated.' });
});

// POST /api/whatsapp/logout
router.post('/logout', async (req: Request, res: Response) => {
  if (!isAdminAuthorized(req)) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid WHATSAPP_ADMIN_KEY.' });
  }
  await WhatsAppService.logoutAndRelink();
  return res.json({ success: true, message: 'Logged out. Generating a fresh QR code.' });
});

// GET /api/whatsapp/qr — Clean browser UI to link WhatsApp Web via QR (zero cost)
router.get('/qr', async (req: Request, res: Response) => {
  if (!isAdminAuthorized(req)) {
    return res.status(401).send(
      '<html><body style="font-family:sans-serif;background:#181A18;color:#F3F4F1;padding:32px;"><h2>Unauthorized</h2><p>Append <code>?key=YOUR_WHATSAPP_ADMIN_KEY</code> to view the QR linking portal.</p></body></html>'
    );
  }

  const st = WhatsAppService.getStatus();
  if (st.status === 'idle') {
    WhatsAppService.init().catch(() => {});
  }

  const keyParam = typeof req.query.key === 'string' ? encodeURIComponent(req.query.key) : '';
  const keyQuery = keyParam ? `?key=${keyParam}` : '';
  const adminWarn =
    process.env.NODE_ENV === 'production' && !process.env.WHATSAPP_ADMIN_KEY?.trim()
      ? '<p style="color:#D4A373;font-size:12px;margin-top:8px;">Tip: Set <code>WHATSAPP_ADMIN_KEY</code> in Render Environment to lock this page with a secret key.</p>'
      : '';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>CartPool • WhatsApp OTP Link</title>
  <style>
    body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:#181A18; color:#F3F4F1; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:20px; }
    .card { width:100%; max-width:440px; background:#222521; border:1px solid #383D36; border-radius:20px; padding:24px; text-align:center; }
    .badge { display:inline-block; padding:4px 12px; border-radius:999px; font-size:12px; font-weight:700; background:rgba(132,169,140,0.16); color:#84A98C; margin-bottom:12px; }
    h1 { margin:0 0 6px; font-size:22px; }
    p { color:#A2ABA0; font-size:14px; line-height:1.5; }
    .qr-box { margin:20px auto; background:#FFFFFF; border-radius:16px; padding:16px; width:260px; height:260px; display:flex; align-items:center; justify-content:center; }
    .qr-box img { width:100%; height:100%; object-fit:contain; }
    .btn-row { display:flex; gap:10px; justify-content:center; margin-top:16px; }
    button { border:0; border-radius:12px; padding:10px 16px; font-size:13px; font-weight:700; cursor:pointer; }
    .primary { background:#84A98C; color:#181A18; }
    .secondary { background:#2C302B; color:#F3F4F1; border:1px solid #383D36; }
    code { background:#2C302B; padding:2px 6px; border-radius:6px; color:#84A98C; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge" id="statusBadge">Loading...</div>
    <h1>WhatsApp OTP Link</h1>
    <p id="statusDesc">Checking WhatsApp Web session...</p>
    <div class="qr-box" id="qrBox" style="display:none;"><img id="qrImg" alt="WhatsApp QR Code" /></div>
    <div class="btn-row">
      <button class="primary" onclick="callAction('reconnect')">Refresh / Reconnect</button>
      <button class="secondary" onclick="callAction('logout')">Unlink &amp; New QR</button>
    </div>
    ${adminWarn}
  </div>
  <script>
    const keyQuery = ${JSON.stringify(keyQuery)};
    async function refreshStatus() {
      try {
        const res = await fetch('/api/whatsapp/status' + (keyQuery ? keyQuery + '&includeQr=1' : '?includeQr=1'));
        const data = await res.json();
        const badge = document.getElementById('statusBadge');
        const desc = document.getElementById('statusDesc');
        const qrBox = document.getElementById('qrBox');
        const qrImg = document.getElementById('qrImg');

        badge.textContent = 'Status: ' + data.status + ' (' + data.storage + ')';
        if (data.connected) {
          qrBox.style.display = 'none';
          desc.innerHTML = 'Linked to <strong>+' + (data.connectedPhone || 'WhatsApp') + '</strong>.<br/>Users will receive OTPs directly from this WhatsApp account.';
        } else if (data.qrDataUrl) {
          qrBox.style.display = 'flex';
          qrImg.src = data.qrDataUrl;
          desc.innerHTML = 'Open <strong>WhatsApp &rarr; Linked Devices &rarr; Link a Device</strong> on your sender phone and scan this QR code.';
        } else {
          qrBox.style.display = 'none';
          desc.textContent = data.lastError ? ('Waiting to generate QR (' + data.lastError + ')...') : 'Generating WhatsApp QR code...';
        }
      } catch (e) {
        document.getElementById('statusDesc').textContent = 'Could not fetch WhatsApp status.';
      }
    }
    async function callAction(action) {
      await fetch('/api/whatsapp/' + action + keyQuery, { method: 'POST' });
      setTimeout(refreshStatus, 1000);
    }
    refreshStatus();
    setInterval(refreshStatus, 4000);
  </script>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(html);
});

export default router;
