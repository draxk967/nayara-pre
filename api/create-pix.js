const SYNC_API = 'https://api.syncpayments.com.br';

let token = null;
let tokenExpiry = 0;

async function getToken() {
  if (token && Date.now() < tokenExpiry) return token;
  const res = await fetch(`${SYNC_API}/api/partner/v1/auth-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_id: process.env.SYNC_CLIENT_ID,
      client_secret: process.env.SYNC_CLIENT_SECRET
    })
  });
  if (!res.ok) throw new Error(`auth ${res.status}`);
  const data = await res.json();
  token = data.access_token;
  tokenExpiry = Date.now() + (data.expires_in - 120) * 1000;
  return token;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });

  try {
    const { amount, description } = req.body;
    if (!amount || amount < 1) return res.status(400).json({ error: 'amount >= 1 required' });

    const t = await getToken();
    const r = await fetch(`${SYNC_API}/api/partner/v1/cash-in`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ amount: Number(amount), description: description || null })
    });

    if (!r.ok) {
      const body = await r.text();
      console.error('[create-pix] SyncPay error:', r.status, body);
      return res.status(502).json({ error: 'payment gateway error' });
    }

    const data = await r.json();
    return res.status(200).json({
      pix_code: data.pix_code,
      identifier: data.identifier
    });
  } catch (e) {
    console.error('[create-pix]', e.message);
    return res.status(500).json({ error: 'internal error' });
  }
}
