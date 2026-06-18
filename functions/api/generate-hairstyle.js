const DEFAULT_MODEL = "gemini-3.1-flash-image";

export async function onRequestPost(context) {
  try {
    const payload = await context.request.json();
    const apiKey = context.env.GEMINI_API_KEY;
    if (!apiKey) {
      return json({ error: "Missing GEMINI_API_KEY in Cloudflare Pages environment variables." }, 500);
    }

    const image = payload.image || {};
    if (!image.data) {
      return json({ error: "Missing uploaded image data" }, 400);
    }

    const model = context.env.GEMINI_MODEL || DEFAULT_MODEL;
    const apiBase = context.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com/v1";
    const prompt = payload.prompt || buildPrompt(payload);
    const geminiPayload = {
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: image.mimeType || image.mime_type || "image/png",
                data: image.data,
              },
            },
          ],
        },
      ],
    };

    const response = await fetch(`${apiBase}/models/${model}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(geminiPayload),
    });

    const result = await response.json();
    if (!response.ok) {
      return json(
        {
          error: "Gemini API request failed",
          status: response.status,
          detail: JSON.stringify(result, null, 2),
        },
        502,
      );
    }

    const imagePart = findImagePart(result);
    if (!imagePart) {
      return json(
        {
          error: "Gemini did not return an image",
          detail: collectTextParts(result) || "empty response",
        },
        502,
      );
    }

    return json({
      image: imagePart,
      text: collectTextParts(result),
      model,
    });
  } catch (error) {
    return json({ error: "Cloudflare generation function failed", detail: String(error.message || error) }, 500);
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

function buildPrompt(payload) {
  const params = payload.params || {};
  return [
    "Edit the uploaded customer portrait into a realistic barbershop hairstyle preview.",
    `Target hairstyle: ${payload.style || "适合客户的自然男士发型"}.`,
    `Hairstyle traits: ${payload.tags || "自然、真实、适合日常打理"}.`,
    [
      "Customer hair parameters:",
      `density=${params.density || "unknown"};`,
      `texture=${params.texture || "unknown"};`,
      `face shape=${params.face || "unknown"};`,
      `daily styling time=${params.care || "unknown"}.`,
    ].join(" "),
    `Additional customer request: ${params.notes || "无额外要求"}.`,
    "Keep the same person, face, skin tone, expression, head pose, camera angle, lighting, and background.",
    "Only change the hair: length, shape, fringe, texture, volume, sideburns, fade, hairline edge, and styling direction.",
    "The result must look like a natural real photo taken in the same scene.",
    "Do not change facial features, do not add text, logos, watermarks, hats, glasses, or extra people.",
  ].join("\n");
}

function findImagePart(payload) {
  for (const part of iterParts(payload)) {
    const inlineData = part.inlineData || part.inline_data;
    if (!inlineData || !inlineData.data) continue;
    return {
      data: inlineData.data,
      mimeType: inlineData.mimeType || inlineData.mime_type || "image/png",
    };
  }
  return null;
}

function collectTextParts(payload) {
  return iterParts(payload)
    .map((part) => part.text)
    .filter(Boolean)
    .join("\n")
    .trim();
}

function iterParts(payload) {
  const parts = [];
  for (const candidate of payload.candidates || []) {
    for (const part of (candidate.content && candidate.content.parts) || []) {
      parts.push(part);
    }
  }
  for (const part of payload.parts || []) {
    parts.push(part);
  }
  return parts;
}

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders(),
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}
