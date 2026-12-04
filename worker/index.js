// Cloudflare Worker: recibe fotos de cartas (base64 JPEG), las envía a la API de Claude
// y devuelve una estimación en JSON. La clave vive en el secreto ANTHROPIC_API_KEY, nunca en la página.
// Las fotos no se guardan: se reenvían y se descartan.

import Anthropic from "@anthropic-ai/sdk";

const MODEL = "claude-opus-5-5";
const MAX_BODY_BYTES = 8 * 1024 * 1024; // límite de tamaño de la petición

const PROMPT = `Eres un evaluador de cartas Pokémon para pre-gradeo orientativo.
Recibes foto(s) de una carta: frente y, si existe, dorso. Estima subnotas de 1 a 10 con decimales
(centrado, esquinas, bordes, superficie) y una nota global. Sé conservador: si la foto no permite
ver un detalle, baja la confianza y dilo en "aviso_calidad". No inventes defectos que no se vean.
Responde solo con el JSON pedido. Esto NO es una nota oficial de PSA, BGS ni CGC.`;

const SCHEMA = {
  type: "object",
  properties: {
    nota_estimada: { type: "number" },
    rango: { type: "array", items: { type: "number" } },
    confianza: { type: "number" },
    factor_limitante: { type: "string" },
    subnotas: {
      type: "object",
      properties: {
        centrado: { type: "number" },
        esquinas: { type: "number" },
        bordes: { type: "number" },
        superficie: { type: "number" },
      },
      required: ["centrado", "esquinas", "bordes", "superficie"],
      additionalProperties: false,
    },
    defectos: { type: "array", items: { type: "string" } },
    aviso_calidad: { type: "string" },
  },
  required: ["nota_estimada", "rango", "confianza", "factor_limitante", "subnotas", "defectos", "aviso_calidad"],
  additionalProperties: false,
};

function cors(allowed) {
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Max-Age": "86400",
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function isJpegBase64(s) {
  return typeof s === "string" && s.length > 100 && s.length < MAX_BODY_BYTES && /^[A-Za-z0-9+/=\r\n]+$/.test(s);
}

export default {
  async fetch(request, env) {
    const allowed = env.ALLOWED_ORIGIN; // p. ej. https://nadiemasquediego123-commits.github.io
    const origin = request.headers.get("origin") || "";
    const headers = cors(allowed);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return json({ error: "Método no permitido" }, 405, headers);
    if (origin !== allowed) return json({ error: "Origen no autorizado" }, 403, headers);

    const len = Number(request.headers.get("content-length") || 0);
    if (len > MAX_BODY_BYTES) return json({ error: "Foto demasiado grande" }, 413, headers);

    let data;
    try {
      data = await request.json();
    } catch {
      return json({ error: "JSON inválido" }, 400, headers);
    }

    const { frente, dorso, nombre } = data || {};
    if (!isJpegBase64(frente)) return json({ error: "Falta la foto del frente (JPEG en base64)" }, 400, headers);
    if (dorso !== undefined && dorso !== null && !isJpegBase64(dorso)) {
      return json({ error: "La foto del dorso no es válida" }, 400, headers);
    }

    const imagen = (data64) => ({
      type: "image",
      source: { type: "base64", media_type: "image/jpeg", data: data64 },
    });

    const contenido = [{ type: "text", text: `Carta: ${String(nombre || "sin nombre").slice(0, 120)}` }];
    contenido.push({ type: "text", text: "Frente:" }, imagen(frente));
    if (dorso) contenido.push({ type: "text", text: "Dorso:" }, imagen(dorso));
    contenido.push({ type: "text", text: "Devuelve el JSON solicitado." });

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

    try {
      const respuesta = await client.messages.create({
        model: MODEL,
        max_tokens: 2000,
        system: PROMPT,
        messages: [{ role: "user", content: contenido }],
        output_config: { format: { type: "json_schema", schema: SCHEMA } },
      });

      if (respuesta.stop_reason === "refusal") {
        return json({ error: "La IA no pudo evaluar esta foto" }, 422, headers);
      }
      if (respuesta.stop_reason === "max_tokens") {
        return json({ error: "Respuesta incompleta, intenta de nuevo" }, 502, headers);
      }

      const texto = respuesta.content.find((b) => b.type === "text")?.text;
      const resultado = JSON.parse(texto);
      return json({ modelo: MODEL, ...resultado }, 200, headers);
    } catch (err) {
      // No se registra la foto ni la clave: solo el tipo de error.
      console.log("error API:", err?.status ?? "", err?.name ?? "");
      return json({ error: "No se pudo analizar ahora, intenta más tarde" }, 502, headers);
    }
  },
};
