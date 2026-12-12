import { defineConfig } from "vite";

export default defineConfig({
  plugins: [{
    name: "cabeceras-ensayo",
    apply: "build",
    generateBundle(_opciones, recursos) {
      const versionados = Object.keys(recursos).filter(ruta =>
        /^assets\/[\w-]+-[\w-]{8}\.(?:js|css)$/.test(ruta));
      const reglas = ["/auth/callback\n  Cache-Control: no-store"];
      for (const ruta of versionados) {
        reglas.push(`/${ruta}\n  Cache-Control: public, max-age=31536000, immutable`);
      }
      if (reglas.length > 100) throw new Error("El paquete supera el límite de reglas de _headers.");
      this.emitFile({ type: "asset", fileName: "_headers", source: reglas.join("\n\n") + "\n" });
    },
  }],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
});
