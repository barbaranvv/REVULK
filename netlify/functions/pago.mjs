// REVULK · Cobro con Mercado Pago Checkout Pro
// Recibe el carrito desde la web, recalcula precios y envío en el servidor
// (así nadie puede cambiar los montos) y crea el cobro en Mercado Pago.
// Requiere la variable de entorno MP_ACCESS_TOKEN en Netlify.

const PRECIO_KG = 10304; // precio final por kg, IVA incluido

// Catálogo (debe coincidir con la web)
const P = {
  u5:  { name: 'Disco de 5 kg (unidad)',  price: 5 * PRECIO_KG,  ship: { t: 'c', k: 5 } },
  u10: { name: 'Disco de 10 kg (unidad)', price: 10 * PRECIO_KG, ship: { t: 'c', k: 5 } },
  u15: { name: 'Disco de 15 kg (unidad)', price: 15 * PRECIO_KG, ship: { t: 'c', k: 10 } },
  u20: { name: 'Disco de 20 kg (unidad)', price: 20 * PRECIO_KG, ship: { t: 'c', k: 10 } },
  p5:  { name: 'Par de discos de 5 kg',   price: 103040, ship: { t: 'c', k: 5 } },
  p10: { name: 'Par de discos de 10 kg',  price: 206080, ship: { t: 'c', k: 10 } },
  p15: { name: 'Par de discos de 15 kg',  price: 309120, ship: { t: 'c', k: 15 } },
  p20: { name: 'Par de discos de 20 kg',  price: 412160, ship: { t: 'c', k: 20 } },
  cA:  { name: 'Combo 50 kg: par de 20 + par de 5',  price: 515200,  ship: { t: 'b', k: 50 } },
  cB:  { name: 'Combo 50 kg: par de 15 + par de 10', price: 515200,  ship: { t: 'b', k: 50 } },
  j100:{ name: 'Juego completo 100 kg',   price: 1030400, ship: { t: 'b', k: 100 } },
  g500:{ name: 'Pack gimnasio 500 kg',    price: 5152000, ship: { t: 'b', k: 500 } },
};

// Envíos (deben coincidir con la web)
const SHIP_C = { 5: [10100, 19400, 23500], 10: [12800, 27500, 34700], 15: [16400, 38400, 48000], 20: [20000, 49800, 63500] };
const DOM_EXTRA = 3000;
const SHIP_B = { 50: [24700, 81100], 100: [40500, 90200], 500: [139445, 189539] };
const PROVS = ['Chaco', 'Corrientes', 'Formosa', 'Misiones', 'Santa Fe (norte)', 'Jujuy', 'Salta', 'Santiago del Estero', 'Tucumán',
  'Buenos Aires', 'CABA', 'Catamarca', 'Córdoba', 'Entre Ríos', 'La Pampa', 'La Rioja', 'Mendoza', 'San Juan', 'San Luis', 'Santa Fe (centro y sur)'];
const zoneC = pv => ['Chaco', 'Formosa'].includes(pv) ? 0 : ['Corrientes', 'Santa Fe (norte)', 'Misiones', 'Santiago del Estero'].includes(pv) ? 1 : 2;

function shipping(items, prov, mode) {
  if (mode === 'planta') return 0;
  if (!PROVS.includes(prov)) return null; // Patagonia y Paraguay: a cotizar
  return items.reduce((s, { id, q }) => {
    const p = P[id];
    if (p.ship.t === 'c') { const r = SHIP_C[p.ship.k][zoneC(prov)]; return s + q * (mode === 'dom' ? r + DOM_EXTRA : r) }
    return s + q * SHIP_B[p.ship.k][prov === 'Chaco' ? 0 : 1];
  }, 0);
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const clean = (v, n = 80) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').slice(0, n);

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const token = process.env.MP_ACCESS_TOKEN;
  if (!token) return json({ error: 'Falta configurar MP_ACCESS_TOKEN en Netlify' }, 500);

  let data;
  try { data = await req.json() } catch { return json({ error: 'Pedido inválido' }, 400) }

  const cart = data && typeof data.cart === 'object' ? data.cart : {};
  const items = Object.entries(cart)
    .filter(([id, q]) => P[id] && Number.isInteger(q) && q > 0 && q <= 50)
    .map(([id, q]) => ({ id, q }));
  if (!items.length) return json({ error: 'El carrito está vacío' }, 400);

  const mode = ['suc', 'dom', 'planta'].includes(data.mode) ? data.mode : 'suc';
  const prov = clean(data.prov, 40);
  const sc = shipping(items, prov, mode);
  if (sc === null) return json({ error: 'El envío a tu zona se cotiza por WhatsApp' }, 400);

  const origin = new URL(req.url).origin;
  const ref = 'RVK-' + Date.now().toString(36).toUpperCase();
  const mp = items.map(({ id, q }) => ({ id, title: P[id].name, quantity: q, unit_price: P[id].price, currency_id: 'ARS' }));
  const entrega = mode === 'planta' ? 'Retiro en planta' : mode === 'dom' ? 'Envío a domicilio' : 'Retiro en sucursal';
  if (sc > 0) mp.push({ id: 'envio', title: `Envío (${entrega}, ${prov})`, quantity: 1, unit_price: sc, currency_id: 'ARS' });

  const pref = {
    items: mp,
    external_reference: ref,
    statement_descriptor: 'REVULK',
    back_urls: { success: `${origin}/?pago=ok&ref=${ref}`, pending: `${origin}/?pago=pendiente&ref=${ref}`, failure: `${origin}/?pago=error&ref=${ref}` },
    auto_return: 'approved',
    payment_methods: { installments: 6 },
    metadata: { nombre: clean(data.name), provincia: prov, entrega, codigo_postal: clean(data.cp, 10), localidad: clean(data.city, 60) },
  };

  const r = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'x-idempotency-key': ref },
    body: JSON.stringify(pref),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || !out.init_point) return json({ error: 'Mercado Pago no pudo crear el cobro', detalle: out.message || r.status }, 502);
  const total = items.reduce((s, { id, q }) => s + P[id].price * q, 0) + sc;
  return json({ init_point: out.init_point, ref, total });
};

export const config = { path: '/api/pago' };
