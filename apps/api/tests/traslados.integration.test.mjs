import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import postgres from "postgres";
import { crearApi } from "../src/api.ts";
import { autorizarTraslado, crearTraslado, leerTraslado } from "../src/traslados/repositorio.ts";

function conexionQa(nombre) {
  const url = new URL(process.env[nombre]);
  assert.equal(url.hostname,"127.0.0.1");
  assert.equal(url.pathname,"/medstock_qa");
  return url.href;
}

test("PL-011 solicita en destino, autoriza en origen y conserva las existencias", async t => {
  const admin = postgres(conexionQa("MEDSTOCK_TEST_ADMIN_URL"), {max:1});
  t.after(() => admin.end());
  const conexion = conexionQa("MEDSTOCK_TEST_API_URL");
  const emisor = "https://traslados-qa.invalid/auth/v1";
  const sujetos = {origen:randomUUID(),destino:randomUUID(),otra:randomUUID()};
  const producto = "zz-qa-pl011-traslado";
  await admin.begin(async sql => {
    await sql`INSERT INTO medstock.trabajadores(id) VALUES ('qa-traslado-origen'),('qa-traslado-destino'),('qa-traslado-otra')`;
    await sql`INSERT INTO medstock.identidades(emisor,sujeto,trabajador_id) VALUES
      (${emisor},${sujetos.origen},'qa-traslado-origen'),(${emisor},${sujetos.destino},'qa-traslado-destino'),
      (${emisor},${sujetos.otra},'qa-traslado-otra')`;
    await sql`INSERT INTO medstock.asignaciones_sede(trabajador_id,sede_id,rol) VALUES
      ('qa-traslado-origen','sede-01','responsable_sede'),('qa-traslado-destino','sede-02','responsable_sede'),
      ('qa-traslado-otra','sede-03','responsable_sede')`;
    await sql`INSERT INTO medstock.productos(id,tipo,descripcion,unidad_base,fabricante) VALUES
      (${producto},'insumo','Producto traslado','unidad','QA')`;
    await sql`INSERT INTO medstock.presentaciones(producto_id,id,factor) VALUES (${producto},'unidad',1)`;
    await sql`INSERT INTO medstock.lotes(producto_id,codigo,vence) VALUES (${producto},'QA-PL011','2099-01-01')`;
    const [r]=await sql`INSERT INTO medstock.recepciones(sede_id,ubicacion_id,trabajador_id,clave,contenido,procedencia,documento)
      VALUES ('sede-01','farmacia-principal','qa-traslado-origen',${randomUUID()},'{}','QA','QA-PL011') RETURNING id`;
    await sql`INSERT INTO medstock.lineas_recepcion(recepcion_id,numero,producto_id,lote,presentacion_id,cantidad_presentaciones,factor_aplicado,condicion)
      VALUES (${r.id},1,${producto},'QA-PL011','unidad',30,1,'utilizable')`;
  });
  const api=crearApi({
    verificar: async token => Object.hasOwn(sujetos,token)?{emisor,sujeto:sujetos[token]}:null,
    leerAcceso:async()=>null,leerUbicaciones:async()=>null,
    traslados:{
      crear:(...args)=>crearTraslado(conexion,...args),
      leer:(...args)=>leerTraslado(conexion,...args),
      autorizar:(...args)=>autorizarTraslado(conexion,...args),
    },
  });
  async function pedir(sede, ruta, token, metodo="GET", cuerpo, clave) {
    const headers={Authorization:"Bearer "+token};
    if(clave) headers["Idempotency-Key"]=clave;
    const respuesta=await api(new Request(`https://medstock.invalid/api/sedes/${sede}/traslados${ruta}`,{
      method:metodo,headers,body:cuerpo?JSON.stringify(cuerpo):undefined,
    }));
    return [respuesta.status,await respuesta.json()];
  }
  const stock=()=>admin`SELECT sede_id,cantidad::int FROM medstock.saldo_lotes WHERE producto_id=${producto} ORDER BY sede_id`;
  const cuerpo={sedeOrigenId:"sede-01",ubicacionOrigenId:"farmacia-principal",ubicacionDestinoId:"farmacia-principal",
    lineas:[{productoId:producto,unidades:20}]};
  assert.deepEqual([...await stock()],[{sede_id:"sede-01",cantidad:30}]);
  assert.equal((await pedir("sede-01","","origen","POST",cuerpo,randomUUID()))[0],400);
  assert.equal((await pedir("sede-02","","otra","POST",cuerpo,randomUUID()))[0],403);
  const clave=randomUUID();
  const reenvios=await Promise.all([
    pedir("sede-02","","destino","POST",cuerpo,clave),pedir("sede-02","","destino","POST",cuerpo,clave),
  ]);
  assert.deepEqual(reenvios.map(r=>r[0]).sort(),[200,201]);
  assert.equal(reenvios[0][1].id,reenvios[1][1].id);
  const ruta="/"+reenvios[0][1].id;
  assert.equal((await pedir("sede-02",ruta,"destino"))[1].estado,"solicitado");
  assert.equal((await pedir("sede-03",ruta,"otra"))[0],403);
  assert.equal((await pedir("sede-02",ruta+"/autorizacion","destino","POST"))[0],403);
  for(let i=0;i<2;i++) assert.deepEqual(await pedir("sede-01",ruta+"/autorizacion","origen","POST"),
    [200,{id:reenvios[0][1].id,estado:"autorizado"}]);
  const [,detalle]=await pedir("sede-02",ruta,"destino");
  assert.equal(detalle.autorizadorId,"qa-traslado-origen");
  assert.deepEqual(detalle.lineas,[{productoId:producto,unidades:20}]);
  assert.deepEqual([...await stock()],[{sede_id:"sede-01",cantidad:30}]);
});
