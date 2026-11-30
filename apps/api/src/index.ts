export default {
  fetch(request: Request): Response {
    const headers = { "Cache-Control": "no-store" };

    if (new URL(request.url).pathname !== "/api/health") {
      return Response.json({ codigo: "RUTA_NO_ENCONTRADA" }, { status: 404, headers });
    }

    if (request.method !== "GET") {
      return Response.json(
        { codigo: "METODO_NO_PERMITIDO" },
        { status: 405, headers: { ...headers, Allow: "GET" } },
      );
    }

    return Response.json({ servicio: "medstock-api", estado: "ok" }, { headers });
  },
};
