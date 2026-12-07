# REVULK · Tienda online

Discos olímpicos bumper de caucho reciclado, fabricados en Presidencia Roque Sáenz Peña, Chaco.

- `public/`: la página web (index.html e imágenes).
- `netlify/functions/pago.mjs`: crea el cobro en Mercado Pago (Checkout Pro) con el total exacto del carrito.
- `netlify.toml`: le indica a Netlify qué publicar.

## Variable de entorno necesaria (Netlify)

`MP_ACCESS_TOKEN`: Access Token de producción de Mercado Pago (empieza con `APP_USR-`).
Se carga en Netlify → Site configuration → Environment variables. No se escribe en ningún archivo.

## Si cambian precios o envíos

Hay que actualizarlos en dos lugares: en `public/index.html` (lo que ve el cliente) y en
`netlify/functions/pago.mjs` (lo que cobra Mercado Pago).
Token configurado
