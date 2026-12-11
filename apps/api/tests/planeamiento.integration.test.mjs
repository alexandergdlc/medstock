import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import postgres from "postgres";
import { informe, publicarPolitica, revisarLote } from "../src/planeamiento/repositorio.ts";
import { proponerRedistribucion, revisarRedistribucion } from "../src/planeamiento/redistribucion.ts";
import { registrarControl } from "../src/controles/repositorio.ts";
import { autorizarTraslado, expedirTraslado } from "../src/traslados/repositorio.ts";
import { confirmarRecepcion } from "../src/inventario/repositorio.ts";
import { recepcion } from "../src/inventario/entrada.ts";

function conexionQa(n) {
  const url=new URL(process.env[n]);
  assert.equal(url.hostname,"127.0.0.1");
  assert.equal(url.pathname,"/medstock_qa");
  return url.href;
}
test("PL-014 conserva fechas, compara sedes y revalida el lote antes de expedir",async t=>{
  const admin=postgres(conexionQa("MEDSTOCK_TEST_ADMIN_URL"),{max:1});
  t.after(()=>admin.end());
  const cx=conexionQa("MEDSTOCK_TEST_API_URL");
  const identidad={emisor:"https://pl014-qa.invalid/auth/v1",sujeto:randomUUID()};
  const origen="qa-pl014-a",destino="qa-pl014-b",producto="qa-pl014-producto", lote="QA-PL014";
  await admin.begin(async tx=>{
    await tx`INSERT INTO medstock.sedes(id,nombre,zona_horaria) VALUES
      (${origen},'QA PL-014 A','America/Lima'),(${destino},'QA PL-014 B','America/Lima')`;
    await tx`INSERT INTO medstock.trabajadores(id) VALUES ('qa-pl014-actor')`;
    await tx`INSERT INTO medstock.identidades(emisor,sujeto,trabajador_id) VALUES
      (${identidad.emisor},${identidad.sujeto},'qa-pl014-actor')`;
    for(const sede of [origen,destino]){
      await tx`INSERT INTO medstock.ubicaciones(sede_id,id,nombre) VALUES (${sede},'almacen','Almacén QA')`;
      await tx`INSERT INTO medstock.servicios(sede_id,id,nombre) VALUES (${sede},'servicio','Servicio QA')`;
      await tx`INSERT INTO medstock.asignaciones_sede(trabajador_id,sede_id,rol) VALUES
        ('qa-pl014-actor',${sede},'farmacia'),('qa-pl014-actor',${sede},'responsable_sede'),
        ('qa-pl014-actor',${sede},'responsable_farmaceutico')`;
    }
    await tx`INSERT INTO medstock.productos(id,tipo,descripcion,unidad_base,fabricante)
      VALUES (${producto},'insumo','QA PL-014','unidad','QA')`;
    await tx`INSERT INTO medstock.presentaciones(producto_id,id,factor) VALUES (${producto},'unidad',1)`;
  });
  const cuerpo={ubicacionId:"almacen",procedencia:"QA",documento:"PL-014",lineas:[
    {productoId:producto,presentacionId:"unidad",lote,vence:"2099-03-01",cantidad:100,condicion:"utilizable"},
    {productoId:producto,presentacionId:"unidad",lote:"QA-MES",vence:"02/2099",cantidad:5,condicion:"utilizable"},
  ]};
  assert.throws(()=>recepcion({...cuerpo,lineas:[{...cuerpo.lineas[1],vence:"13/2099"}]}),/VENCIMIENTO_INVALIDO/);
  await confirmarRecepcion(cx,identidad,origen,randomUUID(),recepcion(cuerpo));
  const filtros={sedes:[origen,destino],producto,ubicacion:null};
  const ver=()=>informe(cx,identidad,filtros);
  assert.equal(await informe(cx,identidad,{...filtros,sedes:[origen,"sede-03"]}),null);
  let r=await ver();
  assert.equal(r.lotes.find(l=>l.lote==="QA-MES").rotulo,"02/2099");
  assert.equal(r.lotes.find(l=>l.lote==="QA-MES").libre,"0");
  assert.equal(r.politicas[0].mayor,90);
  assert.ok(r.actividad.every(a=>!a.historial&&a.salidas==="0"));
  const p={producto,mayor:80,media:40,menor:20,ventana:30,baja:7,alta:60,minimo:5,regla:"fin",evidencia:"Criterio de ensayo"};
  const clave=randomUUID();
  assert.deepEqual(await publicarPolitica(cx,identidad,origen,clave,p),{version:1,repetida:false});
  assert.deepEqual(await publicarPolitica(cx,identidad,origen,clave,p),{version:1,repetida:true});
  assert.equal((await revisarLote(cx,identidad,origen,{producto,lote:"QA-MES",version:1,evidencia:"Rótulo QA"})).vence,"2099-02-28");
  r=await ver();
  assert.equal(r.lotes.find(l=>l.lote==="QA-MES").libre,"5");
  await publicarPolitica(cx,identidad,origen,randomUUID(),{...p,regla:"pendiente"});
  assert.equal((await ver()).lotes.find(l=>l.lote==="QA-MES").vence,null);
  await admin.begin(async tx=>{
    for(const sede of [origen,destino]){
      const [s]=await tx`INSERT INTO medstock.solicitudes(sede_id,servicio_id,solicitante_id)
        VALUES (${sede},'servicio','qa-pl014-actor') RETURNING id`;
      await tx`INSERT INTO medstock.lineas_solicitud(solicitud_id,id,producto_id,solicitadas)
        VALUES(${s.id},1,${producto},80)`;
      if(sede===origen){
        const [reserva]=await tx`INSERT INTO medstock.reservas(solicitud_id,sede_id,ubicacion_id,actor_id,clave,contenido,version,vence_en)
          VALUES(${s.id},${origen},'almacen','qa-pl014-actor',${randomUUID()},'{}',2,statement_timestamp()+interval '1 hour') RETURNING id`;
        await tx`INSERT INTO medstock.reservas_lote(reserva_id,solicitud_id,linea_id,producto_id,lote,unidades)
          VALUES(${reserva.id},${s.id},1,${producto},${lote},80)`;
      }
    }
  });
  const plan={producto,lote,origen,ubicacionOrigen:"almacen",ubicacionDestino:"almacen",
    unidades:20,capacidad:25,dias:1,conservacion:"Conservación de ensayo",fundamento:"Demanda sintética"};
  await assert.rejects(proponerRedistribucion(cx,identidad,destino,randomUUID(),{...plan,unidades:21}),/LOTE_NO_CUBRE_FEFO/);
  const propuesta=await proponerRedistribucion(cx,identidad,destino,randomUUID(),plan);
  const decision={decision:"aceptar",motivo:"Prueba de traslado"};
  const aceptada=await revisarRedistribucion(cx,identidad,destino,propuesta.id,decision);
  assert.ok(aceptada.trasladoId);
  assert.equal((await revisarRedistribucion(cx,identidad,destino,propuesta.id,decision)).trasladoId,aceptada.trasladoId);
  assert.equal((await ver()).lotes.find(l=>l.lote===lote).cantidad,"100");
  await autorizarTraslado(cx,identidad,origen,aceptada.trasladoId);
  await registrarControl(cx,identidad,origen,randomUUID(),{producto,lote,accion:"bloquear",motivo:"QA",evidencia:"QA"});
  await assert.rejects(expedirTraslado(cx,identidad,origen,aceptada.trasladoId,randomUUID()),/LOTE_NO_CUBRE_FEFO/);
  await registrarControl(cx,identidad,origen,randomUUID(),{producto,lote,accion:"liberar",motivo:"QA",evidencia:"QA"});
  await expedirTraslado(cx,identidad,origen,aceptada.trasladoId,randomUUID());
  r=await ver();
  assert.equal(r.transito.filter(x=>x.id===aceptada.trasladoId).length,1);
  assert.equal(r.transito.find(x=>x.id===aceptada.trasladoId).unidades,20);
  assert.equal(r.lotes.find(l=>l.lote===lote).cantidad,"80");
  assert.ok(r.actividad.every(a=>a.salidas==="0"));
});
