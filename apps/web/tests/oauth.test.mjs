import assert from "node:assert/strict";
import { test } from "node:test";
import { almacenamientoOAuth, completarOAuth } from "../src/oauth.ts";

test("el verificador cruza la redirección y la sesión se queda en memoria", () => {
  const disco = new Map();
  const pestana = {
    getItem: (clave) => disco.get(clave) ?? null,
    setItem: (clave, valor) => disco.set(clave, valor),
    removeItem: (clave) => disco.delete(clave),
  };
  const origen = almacenamientoOAuth(pestana);
  const verificador = "medstock-auth-flow-qa-code-verifier";
  origen.setItem(verificador, "prueba");
  origen.setItem("medstock-auth", "sesion-temporal");
  origen.setItem("otro-code-verifier", "otra-aplicacion");
  const retorno = almacenamientoOAuth(pestana);
  assert.equal(retorno.getItem(verificador), "prueba");
  assert.equal(retorno.getItem("medstock-auth"), null);
  assert.equal(retorno.getItem("otro-code-verifier"), null);
  retorno.removeItem(verificador);
  assert.equal(disco.size, 0);
});

test("un callback cancelado o incompleto no intercambia códigos", async () => {
  const auth = {
    exchangeCodeForSession: async () => { throw new Error("No debe llamar al proveedor"); },
  };
  const url = "http://127.0.0.1:5173/auth/callback";
  assert.match(await completarOAuth(auth, new URL(url + "#error=access_denied&error_description=privado")), /se canceló/);
  assert.match(await completarOAuth(auth, new URL(url)), /No se pudo/);
});

test("el callback intercambia el código y oculta los errores del proveedor", async () => {
  const url = new URL("http://127.0.0.1:5173/auth/callback?code=prueba");
  assert.equal(await completarOAuth({
    async exchangeCodeForSession(codigo) {
      assert.equal(codigo, "prueba");
      return { data: { session: {} }, error: null };
    },
  }, url), "");
  const mensaje = await completarOAuth({
    async exchangeCodeForSession() {
      return { data: { session: null }, error: new Error("mensaje interno") };
    },
  }, url);
  assert.match(mensaje, /No se pudo/);
  assert.doesNotMatch(mensaje, /mensaje interno/);
});
