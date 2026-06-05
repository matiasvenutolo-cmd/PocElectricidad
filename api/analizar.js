// api/analizar.js
// Función serverless (Vercel) que lee la factura PDF con la API de Claude.
// La API key NUNCA va en el código: se lee de la variable de entorno del servidor.
// Configurar en Vercel: Settings → Environment Variables → ANTHROPIC_API_KEY

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Falta configurar ANTHROPIC_API_KEY en el servidor.' });
  }

  try {
    const { pdf } = req.body || {};
    if (!pdf) return res.status(400).json({ error: 'No se recibió el PDF.' });

    const prompt = `Sos un experto en facturas eléctricas industriales de Argentina (EDENOR/EDESUR).
Analizá esta factura y devolvé EXCLUSIVAMENTE un objeto JSON (sin texto previo, sin markdown, sin backticks) con estos campos. Usá null si un dato no figura. Números sin separadores de miles ni símbolos.
{
 "distribuidora": string,
 "periodo": string,
 "categoria_tarifaria": string,
 "nivel_tension": string,
 "potencia_contratada_kw": number|null,
 "potencia_registrada_kw": number|null,
 "energia_activa_total_kwh": number|null,
 "energia_pico_kwh": number|null,
 "energia_resto_kwh": number|null,
 "energia_valle_kwh": number|null,
 "energia_reactiva_kvarh": number|null,
 "factor_potencia": number|null,
 "recargo_reactiva_monto": number|null,
 "subtotal_cargos_netos": number|null,
 "importe_total": number|null,
 "moneda": "ARS"
}`;

    const aResp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6', // buen balance para leer documentos; podés bajar a 'claude-haiku-4-5' para abaratar
        max_tokens: 2000,
        messages: [{
          role: 'user',
          content: [
            { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf } },
            { type: 'text', text: prompt },
          ],
        }],
      }),
    });

    if (!aResp.ok) {
      const detail = await aResp.text();
      return res.status(502).json({ error: 'La API de Anthropic devolvió un error.', detail });
    }

    const out = await aResp.json();
    const txt = (out.content || [])
      .filter(c => c.type === 'text')
      .map(c => c.text)
      .join('')
      .replace(/```json|```/g, '')
      .trim();

    let parsed;
    try {
      parsed = JSON.parse(txt);
    } catch {
      return res.status(422).json({ error: 'No pude interpretar la factura. ¿Es una factura eléctrica en PDF?' });
    }

    return res.status(200).json(parsed);
  } catch (e) {
    return res.status(500).json({ error: e.message || 'Error inesperado en el servidor.' });
  }
}
