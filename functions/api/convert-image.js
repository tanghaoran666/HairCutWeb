export async function onRequestPost() {
  return new Response(
    JSON.stringify({
      error: "HEIC conversion is only available in the local macOS demo. For the deployed demo, upload JPG, PNG, or WebP.",
    }),
    {
      status: 400,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
      },
    },
  );
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}
