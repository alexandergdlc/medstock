import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import postgres from "postgres";
import { crearApi } from "../src/api.ts";
import { consultarAuditoriaControl, consultarControl, decidirOperacion, ejecutarOperacion,
  proponerControl, registrarControl } from "../src/controles/repositorio.ts";
import { asignar } from "../src/despachos/repositorio.ts";

function conexionQa(nombre) {
  const url = new URL(process.env[nombre]);
  assert.equal(url.hostname,"127.0.0.1");
  assert.equal(url.pathname,"/medstock_qa");
  return url.href;
}

test("PL-013 bloquea salida, separa decisión y ejecución y detecta divergencias", async t=>{
  const admin=postgres(conexionQa("MEDSTOCK_TEST_ADMIN_URL"),{max:1});
  t.after(()=>admin.end());
  const conexion=conexionQa("MEDSTOCK_TEST_API_URL");
  const apiSql=postgres(conexion,{max:1});
  t.after(()=>apiSql.end());
  const emisor="https://controles-qa.invalid/auth/v1";
  const sujetos={operador:randomUUID(),responsable:randomUUID(),auditor:randomUUID()};
  const sede="qa-pl013", productoId="qa-pl013-producto", lote="QA-PL013", ubicacionId="almacen";
  await admin.begin(async tx=>{
    await tx`INSERT INTO medstock.sedes (id,nombre,zona_horaria) VALUES (${sede},'Ensayo PL-013','America/Lima')`;
    await tx`INSERT INTO medstock.ubicaciones (sede_id,id,nombre) VALUES (${sede},${ubicacionId},'Almacén QA')`;
    for (const [rol,sujeto] of Object.entries(sujetos)) {
      await tx`INSERT INTO medstock.trabajadores(id) VALUES (${"qa-pl013-"+rol})`;
      await tx`INSERT INTO medstock.identidades(emisor,sujeto,trabajador_id) VALUES(${emisor},${sujeto},${"qa-pl013-"+rol})`;
    }
    await tx`INSERT INTO medstock.asignaciones_sede (trabajador_id,sede_id,rol) VALUES
      ('qa-pl013-operador',${sede},'almacenero'),('qa-pl013-operador',${sede},'responsable_sede'),
      ('qa-pl013-responsable',${sede},'responsable_farmaceutico'),('qa-pl013-auditor',${sede},'auditor')`;
    await tx`INSERT INTO medstock.productos(id,tipo,descripcion,unidad_base,fabricante)
      VALUES(${productoId},'insumo','Producto QA','unidad','QA')`;
    await tx`INSERT INTO medstock.presentaciones(producto_id,id,factor) VALUES(${productoId},'unidad',1)`;
    await tx`INSERT INTO medstock.lotes(producto_id,codigo,vence) VALUES(${productoId},${lote},'2099-01-01')`;
    const [r]=await tx`INSERT INTO medstock.recepciones(sede_id,ubicacion_id,trabajador_id,clave,contenido,procedencia,documento)
      VALUES(${sede},${ubicacionId},'qa-pl013-operador',${randomUUID()},'{}','QA','Acta PL-013') RETURNING id`;
    await tx`INSERT INTO medstock.lineas_recepcion
      (recepcion_id,numero,producto_id,lote,presentacion_id,cantidad_presentaciones,factor_aplicado,condicion)
      VALUES(${r.id},1,${productoId},${lote},'unidad',10,1,'utilizable'),
            (${r.id},2,${productoId},${lote},'unidad',4,1,'cuarentena')`;
  });
  const api=crearApi({verificar:async t=>Object.hasOwn(sujetos,t)?{emisor,sujeto:sujetos[t]}:null,
    leerAcceso:async()=>null,leerUbicaciones:async()=>null,controles:{
      consultar:(...a)=>consultarControl(conexion,...a),lote:(...a)=>registrarControl(conexion,...a),
      proponer:(...a)=>proponerControl(conexion,...a),decidir:(...a)=>decidirOperacion(conexion,...a),
      confirmar:(...a)=>ejecutarOperacion(conexion,...a),auditar:(...a)=>consultarAuditoriaControl(conexion,...a),
    }});
  async function pedir(ruta, actor, datos, clave=randomUUID()) {
    const r=await api(new Request("https://medstock.invalid/api/sedes/"+sede+"/controles/"+ruta,{
      method:datos?"POST":"GET",headers:{Authorization:"Bearer "+actor,"Idempotency-Key":clave},
      body:datos?JSON.stringify(datos):undefined,
    }));
    return [r.status,await r.json()];
  }
  const disponible=()=>asignar(apiSql,sede,ubicacionId,{productoId,lineaId:1,pendiente:10,origen:ubicacionId},10);
  const base={productoId,lote,motivo:"Prueba de controles",evidencia:"Acta QA"};
  assert.equal((await disponible()).disponible,10);
  assert.equal((await pedir("lotes","operador",{...base,accion:"bloquear"}))[0],403);
  assert.equal((await pedir("lotes","responsable",{...base,accion:"retirar"}))[0],201);
  assert.equal((await disponible()).disponible,0);
  assert.equal((await pedir("lotes","responsable",{...base,accion:"liberar"}))[0],201);
  assert.equal((await disponible()).disponible,10);

  const [creado,operacion]=await pedir("operaciones","operador",{...base,ubicacionId,tipo:"conteo",condicion:"utilizable",unidades:7});
  assert.equal(creado,201);
  const op="operaciones/"+operacion.id;
  const aprueba={decision:"aprobar",motivo:"Conteo corroborado"};
  assert.equal((await pedir(op+"/decision","operador",aprueba))[1].codigo,"REQUIERE_OTRO_APROBADOR");
  assert.equal((await pedir(op+"/decision","responsable",aprueba))[0],201);
  assert.equal((await disponible()).disponible,10);
  await admin`UPDATE medstock.asignaciones_sede SET activa=false
    WHERE sede_id=${sede} AND trabajador_id='qa-pl013-responsable' AND rol='responsable_farmaceutico'`;
  assert.equal((await pedir(op+"/ejecucion","operador",{}))[1].codigo,"APROBACION_NO_VIGENTE");
  await admin`UPDATE medstock.asignaciones_sede SET activa=true
    WHERE sede_id=${sede} AND trabajador_id='qa-pl013-responsable' AND rol='responsable_farmaceutico'`;
  assert.equal((await pedir(op+"/ejecucion","operador",{}))[1].codigo,"APROBACION_NO_VIGENTE");
  const [,nuevo]=await pedir("operaciones","operador",{...base,ubicacionId,tipo:"conteo",condicion:"utilizable",unidades:7});
  const otra="operaciones/"+nuevo.id;
  assert.equal((await pedir(otra+"/decision","responsable",aprueba))[0],201);
  const ejecuciones=await Promise.all([1,2].map(()=>pedir(otra+"/ejecucion","operador",{})));
  assert.deepEqual(ejecuciones.map(r=>r[0]).sort(),[200,201]);
  assert.equal((await disponible()).disponible,7);

  const [bajaEstado,baja]=await pedir("operaciones","operador",{...base,ubicacionId,tipo:"baja",condicion:"cuarentena",unidades:2});
  assert.equal(bajaEstado,201);
  assert.equal((await pedir("operaciones/"+baja.id+"/decision","responsable",aprueba))[0],201);
  assert.equal((await pedir("operaciones/"+baja.id+"/ejecucion","operador",{}))[0],201);
  const [original]=await admin`SELECT cantidad::int FROM medstock.saldo_lotes
    WHERE sede_id=${sede} AND producto_id=${productoId} AND lote=${lote} AND condicion='cuarentena'`;
  assert.equal(original.cantidad,2);
  const [consulta,detalle]=await pedir("lotes?productoId="+productoId+"&lote="+lote,"operador");
  assert.equal(consulta,200);
  for (const id of [nuevo.id,baja.id]) {
    const registrada=detalle.operaciones.find(o=>o.id===id);
    assert.equal(registrada.decisor,"qa-pl013-responsable");
    assert.equal(registrada.ejecutor,"qa-pl013-operador");
    assert.ok(registrada.ejecutada_en);
  }

  assert.equal((await pedir("auditoria","operador"))[0],403);
  const [ok,registro]=await pedir("auditoria?lote="+lote,"auditor");
  assert.equal(ok,200);
  assert.equal(registro.resultado,"sin_referencia_independiente");
  assert.ok(registro.eventos.some(e=>e.tipo==="ejecuciones_control/INSERT"));
  const referencia="auditoria?secuencia="+registro.cierre.secuencia+"&cierre="+registro.cierre.huella;
  assert.equal((await pedir(referencia,"auditor"))[1].resultado,"verificada_hasta_referencia");
  await admin`UPDATE medstock.eventos_control SET datos='{}' WHERE sede_id=${sede} AND secuencia=1`;
  assert.equal((await pedir(referencia,"auditor"))[1].primeraAnomalia,"1");
  await admin`DELETE FROM medstock.eventos_control WHERE sede_id=${sede} AND secuencia=1`;
  assert.equal((await pedir(referencia,"auditor"))[1].primeraAnomalia,"1");
  // Aísla el caso de truncado de una cadena internamente válida.
  await admin`DELETE FROM medstock.eventos_control WHERE sede_id=${sede}`;
  assert.equal((await pedir("auditoria","auditor"))[1].resultado,"sin_referencia_independiente");
  assert.equal((await pedir(referencia,"auditor"))[1].primeraAnomalia,"1");
});
