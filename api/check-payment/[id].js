const SYNC_API = 'https://api.syncpayments.com.br';

let token = null;
let tokenExpiry = 0;
const statusCache = new Map();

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
  if (req.method !== 'GET') return res.status(405).json({ error: 'method not allowed' });

  const { id } = req.query;
  if (!id) return res.status(400).json({ error: 'missing id' });

  const cached = statusCache.get(id);
  if (cached && cached.status === 'completed') {
    return res.status(200).json({ status: 'completed' });
  }
  if (cached && Date.now() - cached.ts < 8000) {
    return res.status(200).json({ status: cached.status });
  }

  try {
    const t = await getToken();
    const r = await fetch(`${SYNC_API}/api/partner/v2/transactions/${id}`, {
      headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' }
    });

    if (!r.ok) {
      if (r.status === 429) {
        return res.status(200).json({ status: cached?.status || 'pending' });
      }
      return res.status(200).json({ status: 'pending' });
    }

    const data = await r.json();
    const status = data?.data?.transaction?.status || 'pending';
    statusCache.set(id, { status, ts: Date.now() });

    return res.status(200).json({ status });
  } catch (e) {
    console.error('[check-payment]', e.message);
    return res.status(200).json({ status: 'pending' });
  }
}
