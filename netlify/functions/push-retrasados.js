const https = require("https");

// Configuración
const ONESIGNAL_APP_ID = "d2917159-fdc9-41ad-ab22-f6e172d1677d";
const ONESIGNAL_API_KEY = "os_v2_app_2kixcwp5zfa23kzc63qxfulhpxtl24pegwse3buglgtg4snvj2wj5sja5pa64hdpt4dwhnzvbrb775vta7y33ljwibznvz42zjobn5a";
const FIREBASE_PROJECT = "eunoia-shop-hn";
const FIREBASE_API_KEY = "AIzaSyCK6G6h0UzSLO2e57PZHbxUEOS2hAfnwbU";

exports.handler = async function(event) {
  // Permite llamada manual o automática
  try {
    // 1. Obtener pedidos en camino desde Firestore REST API
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT}/databases/(default)/documents:runQuery?key=${FIREBASE_API_KEY}`;
    
    const query = {
      structuredQuery: {
        from: [{ collectionId: "pedidos" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "estado" },
            op: "EQUAL",
            value: { stringValue: "En Camino" }
          }
        }
      }
    };

    const firestoreRes = await postJson(firestoreUrl, query);
    const docs = JSON.parse(firestoreRes);

    // 2. Filtrar retrasados (más de 1 día desde despacho)
    const ahora = Date.now();
    const UN_DIA = 24 * 60 * 60 * 1000;
    
    const retrasados = docs.filter(d => {
      if (!d.document) return false;
      const fields = d.document.fields || {};
      const fecha = fields.fecha?.integerValue || fields.fecha?.doubleValue;
      if (!fecha) return false;
      return (ahora - Number(fecha)) > UN_DIA;
    });

    if (retrasados.length === 0) {
      return { statusCode: 200, body: JSON.stringify({ message: "No hay pedidos retrasados" }) };
    }

    // 3. Construir lista de nombres
    const nombres = retrasados.slice(0, 3).map(d => {
      const fields = d.document.fields || {};
      return fields.nombre?.stringValue?.split(' ')[0] || '—';
    });
    const extra = retrasados.length > 3 ? ` y ${retrasados.length - 3} más` : '';
    const lista = nombres.join(', ') + extra;

    // 4. Enviar push con OneSignal
    const pushBody = {
      app_id: ONESIGNAL_APP_ID,
      included_segments: ["All"],
      headings: { es: `⚠️ ARK — ${retrasados.length} pedido${retrasados.length !== 1 ? 's' : ''} retrasado${retrasados.length !== 1 ? 's' : ''}` },
      contents: { es: `📦 ${lista} llevan más de 1 día sin entrega` },
      url: "https://warm-cassata-d3f037.netlify.app"
    };

    const pushRes = await postJson(
      "https://onesignal.com/api/v1/notifications",
      pushBody,
      { "Authorization": `Key ${ONESIGNAL_API_KEY}` }
    );

    return {
      statusCode: 200,
      body: JSON.stringify({ 
        enviado: true, 
        retrasados: retrasados.length,
        onesignal: JSON.parse(pushRes)
      })
    };

  } catch(err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};

function postJson(url, body, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const u = new URL(url);
    const options = {
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(data),
        ...extraHeaders
      }
    };
    const req = https.request(options, res => {
      let out = '';
      res.on('data', c => out += c);
      res.on('end', () => resolve(out));
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}
