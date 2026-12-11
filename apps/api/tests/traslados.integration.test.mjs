import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import postgres from "postgres";
import { crearApi } from "../src/api.ts";
import { aprobarFaltante, registrarFaltante, autorizarTraslado, crearTraslado, expedirTraslado, leerTraslado, recibirTraslado } from "../src/traslados/repositorio.ts";

function conexionQa(nombre) {
  const url = new URL(process.env[nombre]);
  assert.equal(url.hostname,"127.0.0.1");
  assert.equal(url.pathname,"/medstock_qa");
  return url.href;
}

test("PL-011 expide 20, acredita 12 una vez, segrega 2 y conserva 8 en tránsito", async t => {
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
      ('qa-traslado-otra','sede-03','responsable_sede'),('qa-traslado-origen','sede-02','responsable_farmaceutico'),
      ('qa-traslado-origen','sede-01','almacenero'),('qa-traslado-destino','sede-02','farmacia')`;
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
      registrarFaltante:(...args)=>registrarFaltante(conexion,...args),
      aprobarFaltante:(...args)=>aprobarFaltante(conexion,...args),
      expedir:(...args)=>expedirTraslado(conexion,...args),
      recibir:(...args)=>recibirTraslado(conexion,...args),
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
  const stock=()=>admin`SELECT sede_id,cantidad::int FROM medstock.saldo_lotes WHERE producto_id=${producto} ORDER BY sede_id, condicion`;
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
  const claveExpedir=randomUUID();
  assert.equal((await pedir("sede-02",ruta+"/expedicion","destino","POST",null,claveExpedir))[0],403);
  const salidas=await Promise.all([1,2].map(()=>pedir("sede-01",ruta+"/expedicion","origen","POST",null,claveExpedir)));
  assert.deepEqual(salidas.map(r=>r[0]).sort(),[200,201]);
  assert.deepEqual([...await stock()],[{sede_id:"sede-01",cantidad:10}]);
  const [,enCamino]=await pedir("sede-02",ruta,"destino");
  assert.equal(enCamino.estado,"en_transito");
  assert.equal(enCamino.transito[0].enTransito,20);
  const recibidas={lineas:[{productoId:producto,lote:"QA-PL011",aceptadas:10,danadas:2,observacion:"Embalaje sintético dañado"}]};
  const claveRecibir=randomUUID();
  assert.equal((await pedir("sede-01",ruta+"/recepciones","origen","POST",recibidas,claveRecibir))[0],403);
  const entradas=await Promise.all([1,2].map(()=>pedir("sede-02",ruta+"/recepciones","destino","POST",recibidas,claveRecibir)));
  assert.deepEqual(entradas.map(r=>r[0]).sort(),[200,201]);
  assert.equal(entradas[0][1].id,entradas[1][1].id);
  const [,parcial]=await pedir("sede-02",ruta,"destino");
  assert.deepEqual(parcial.transito,[{productoId:producto,lote:"QA-PL011",expedidas:20,aceptadas:10,danadas:2,ajustadas:0,enTransito:8}]);
  const excesiva={lineas:[{productoId:producto,lote:"QA-PL011",aceptadas:9,danadas:0}]};
  assert.equal((await pedir("sede-02",ruta+"/recepciones","destino","POST",excesiva,randomUUID()))[1].codigo,"TRANSITO_INSUFICIENTE");
  assert.equal((await pedir("sede-02",ruta+"/recepciones","destino","POST",excesiva,claveRecibir))[1].codigo,"CLAVE_REUTILIZADA");
  const finales=await admin`SELECT sede_id,condicion,cantidad::int FROM medstock.saldo_lotes
    WHERE producto_id=${producto} ORDER BY sede_id,condicion`;
  assert.deepEqual([...finales],[
    {sede_id:"sede-01",condicion:"utilizable",cantidad:10},
    {sede_id:"sede-02",condicion:"cuarentena",cantidad:2},
    {sede_id:"sede-02",condicion:"utilizable",cantidad:10},
  ]);
  assert.equal(finales.reduce((n,l)=>n+l.cantidad,0)+parcial.transito[0].enTransito,30);
  const antesDelAjuste=[...await stock()];
  const reporte={productoId:producto,lote:"QA-PL011",unidades:8,motivo:"Diferencia de conteo",evidencia:"Acta QA-PL011"};
  const rutaFaltantes=ruta+"/faltantes";
  const claveFaltante=randomUUID();
  assert.equal((await pedir("sede-02",rutaFaltantes,"destino","POST",{...reporte,evidencia:" "},randomUUID()))[0],400);
  const propuestas=await Promise.all([1,2].map(()=>pedir("sede-02",rutaFaltantes,"destino","POST",reporte,claveFaltante)));
  assert.deepEqual(propuestas.map(r=>r[0]).sort(),[200,201]);
  assert.equal(propuestas[0][1].id,propuestas[1][1].id);
  const aprobacion=rutaFaltantes+"/"+propuestas[0][1].id+"/aprobacion";
  assert.equal((await pedir("sede-02",ruta,"destino"))[1].transito[0].enTransito,8);
  assert.equal((await pedir("sede-02",aprobacion,"destino","POST"))[1].codigo,"FALTANTE_REQUIERE_OTRO_APROBADOR");
  assert.equal((await pedir("sede-03",aprobacion,"otra","POST"))[0],403);
  const ajustes=await Promise.all([1,2].map(()=>pedir("sede-02",aprobacion,"origen","POST")));
  assert.deepEqual(ajustes.map(r=>r[0]).sort(),[200,201]);
  const [,conciliado]=await pedir("sede-02",ruta,"destino");
  assert.equal(conciliado.estado,"conciliado");
  assert.deepEqual(conciliado.transito,[{productoId:producto,lote:"QA-PL011",expedidas:20,aceptadas:10,danadas:2,ajustadas:8,enTransito:0}]);
  assert.equal(conciliado.faltantes[0].aprobadorId,"qa-traslado-origen");
  assert.equal(conciliado.faltantes[0].evidencia,reporte.evidencia);
  const tardia={lineas:[{productoId:producto,lote:"QA-PL011",aceptadas:1,danadas:0}]};
  assert.equal((await pedir("sede-02",ruta+"/recepciones","destino","POST",tardia,randomUUID()))[1].codigo,"TRANSITO_INSUFICIENTE");
  assert.deepEqual([...await stock()],antesDelAjuste);

});
