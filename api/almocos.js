// Almoços do check-in (independentes dos convites). Tudo exige x-admin-password.
// GET  /api/almocos            -> [{id,nome,data,total,chegaram}]
// GET  /api/almocos?id=ID      -> {id,nome,data,guests,msg,link}
// POST /api/almocos            -> cria/salva um almoço (body com id ou sem id para criar)
// DELETE /api/almocos?id=ID    -> apaga
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const H = 'almoco-magico:almocos';
async function cmd(args) {
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  if (!r.ok) throw new Error('kv ' + r.status);
  return (await r.json()).result;
}
const s = (v, n) => String(v || '').slice(0, n);
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!URL_ || !TOKEN) return res.status(500).json({ error: 'Banco de dados não configurado.' });
  const pass = process.env.ADMIN_PASSWORD;
  if (!pass || req.headers['x-admin-password'] !== pass) return res.status(401).json({ error: 'Senha incorreta.' });
  try {
    const id = s(req.query.id, 40).replace(/[^a-z0-9]/gi, '');
    if (req.method === 'GET') {
      if (id) { const v = await cmd(['HGET', H, id]); return v ? res.status(200).json(JSON.parse(v)) : res.status(404).json({ error: 'Almoço não encontrado.' }); }
      const arr = await cmd(['HGETALL', H]) || []; const out = [];
      for (let i = 1; i < arr.length; i += 2) { try { const a = JSON.parse(arr[i]); out.push({ id: a.id, nome: a.nome, data: a.data, total: a.guests.length, chegaram: a.guests.filter(g => g.a).length }); } catch (e) {} }
      out.sort((a, b) => (a.data < b.data ? 1 : -1));
      return res.status(200).json(out);
    }
    if (req.method === 'POST') {
      let b = req.body; if (typeof b === 'string') b = JSON.parse(b || '{}');
      const a = {
        id: s(b.id, 40).replace(/[^a-z0-9]/gi, '') || Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        nome: s(b.nome, 100) || 'Almoço Mágico', data: s(b.data, 10),
        guests: (Array.isArray(b.guests) ? b.guests : []).slice(0, 500).map(g => ({ n: s(g.n, 100), d: s(g.d, 150), t: s(g.t, 20).replace(/\D/g, ''), a: g.a ? 1 : 0 })),
        msg: s(b.msg, 1000), link: s(b.link, 300)
      };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(a.data)) return res.status(400).json({ error: 'Data inválida.' });
      await cmd(['HSET', H, a.id, JSON.stringify(a)]);
      return res.status(200).json(a);
    }
    if (req.method === 'DELETE' && id) { await cmd(['HDEL', H, id]); return res.status(200).json({ ok: true }); }
    res.status(405).json({ error: 'Método não permitido.' });
  } catch (e) { res.status(500).json({ error: 'Erro no banco de dados.' }); }
};
