import { useRef, useState, type FormEvent } from "react";
import { alertaVencimiento, cobertura, csvSeguro } from "./indicadores";

type Politica = { sede:string; dia:string; version:number; minimo:number|null; mayor:number; media:number;
  menor:number; ventana:number; baja:number; alta:number; regla:string; evidencia:string|null };
type Lote = { sede:string; ubicacion:string; lote:string; condicion:string; cantidad:string; rotulo:string; precision:string;
  vence:string|null; dias:number|null; bloqueo:string|null; primer_ingreso:string|null; comprometido:string; libre:string };
type Actividad = { sede:string; ubicacion:string; salidas:string; autorizadas:string; historial:boolean };
type Informe = { corte:string; filtros:{sedes:string[];producto:string;ubicacion:string|null}; politicas:Politica[]; lotes:Lote[];
  transito:{id:string;origen:string|null;destino:string|null;lote:string;unidades:number}[];
  demanda:{sede:string;solicitadas:string;pendientes:string}[]; actividad:Actividad[];
  movimientos:{tipo:string;documento:string;sede:string;ubicacion:string|null;lote:string;condicion:string;unidades:string;fecha:string;motivo:string|null}[];
  movimientosLimitados:boolean; bajas:{sede:string;ubicacion:string;motivo:string;unidades:string}[] };
type Propuesta = {id:string;sede_origen:string;ubicacion_origen:string;ubicacion_destino:string;lote:string;
  unidades:number;capacidad:number;dias_transporte:number;conservacion:string;fundamento:string;
  corte:{pendientes:string;libre:string;venceOrigen:string;venceDestino:string;instante:string};
  decision:string|null;decisor:string|null;traslado_id:string|null};
type Escritura = {ruta:string;datos:Record<string,unknown>;clave:string};

const mensajes:Record<string,string> = {
  ACCESO_DENEGADO:"Tu cuenta no tiene permiso para todas las sedes de la operación.",
  LOTE_NO_CUBRE_FEFO:"El lote indicado no cubre la cantidad libre en el orden FEFO.",
  DEMANDA_INSUFICIENTE:"La demanda pendiente del destino es inferior a la cantidad propuesta.",
  DESTINO_O_VENCIMIENTO_NO_ELEGIBLE:"Revisa la ubicación, el bloqueo y la fecha operativa en destino.",
  ORIGEN_O_VENCIMIENTO_NO_ELEGIBLE:"El lote o el plazo de transporte no son elegibles en origen.",
  INTERPRETACION_NO_APLICABLE:"Revisa el rótulo, la versión vigente y la regla de interpretación.",
  POLITICA_INVALIDA:"Revisa el orden de los umbrales y la ventana de días.",
};
const fechaLima=new Intl.DateTimeFormat("es-PE",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Lima"});

function Tabla({nombre,encabezados,filas}: {nombre:string;encabezados:string[];filas:unknown[][]}) {
  const [pagina,setPagina]=useState(0);
  if(!filas.length) return <p>Sin resultados para estos filtros.</p>;
  const inicio=pagina*20;
  return <>
    <div className="tabla-inventario" role="region" aria-label={nombre} tabIndex={0}>
      <table><thead><tr>{encabezados.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{filas.slice(inicio,inicio+20).map((r,i)=><tr key={inicio+i}>{r.map((v,j)=><td key={j}>{String(v??"")}</td>)}</tr>)}</tbody></table>
    </div>
    {filas.length>20 && <div className="acciones-inventario">
      <button type="button" disabled={!pagina} onClick={()=>setPagina(n=>n-1)}>Anterior</button>
      <span>{inicio+1}–{Math.min(inicio+20,filas.length)} de {filas.length}</span>
      <button type="button" disabled={inicio+20>=filas.length} onClick={()=>setPagina(n=>n+1)}>Siguiente</button>
    </div>}
  </>;
}

function tablas(informe:Informe) {
  function suma(valores:string[]) { return valores.reduce((total,x)=>total+BigInt(x),0n).toString(); }
  const ambitos = informe.politicas.map(p=>{
    const lotes=informe.lotes.filter(l=>l.sede===p.sede);
    const libre=suma(lotes.map(l=>l.libre));
    const demanda=informe.demanda.find(d=>d.sede===p.sede);
    return [p.sede, p.dia, p.version, suma(lotes.map(l=>l.cantidad)), libre, demanda?.solicitadas??"0", demanda?.pendientes??"0",
      p.minimo??"Sin configurar", informe.filtros.ubicacion || p.minimo===null ? "" : BigInt(libre)<BigInt(p.minimo) ? "Stock bajo" : ""];
  });
  const ubicaciones=informe.actividad.map(a=>{
    const p=informe.politicas.find(p=>p.sede===a.sede)!;
    const lotes=informe.lotes.filter(l=>l.sede===a.sede&&l.ubicacion===a.ubicacion);
    const libre=suma(lotes.map(l=>l.libre));
    return [a.sede,a.ubicacion,p.ventana,libre,suma(lotes.map(l=>l.comprometido)),a.autorizadas,a.salidas,
      cobertura(libre,a.salidas,p.ventana,a.historial,p.baja,p.alta)];
  });
  const lotes=informe.lotes.map(l=>{
    const p=informe.politicas.find(p=>p.sede===l.sede)!;
    return [l.sede,l.ubicacion,l.lote,l.condicion,l.cantidad,l.libre,l.rotulo,l.precision,l.vence??"Pendiente",l.primer_ingreso?.slice(0,10),
      l.bloqueo??"",alertaVencimiento(l.dias,p.mayor,p.media,p.menor)];
  });
  const fisico=suma(informe.lotes.map(l=>l.cantidad)), transito=suma(informe.transito.map(t=>String(t.unidades)));
  return [
    {nombre:"Conciliación",encabezados:["Físico","En tránsito","Total del ámbito"],filas:[[fisico,transito,suma([fisico,transito])]]},
    {nombre:"Resumen por sede",encabezados:["Sede","Día local","Versión","Físico","Libre","Solicitadas en sede","Pendientes en sede","Mínimo en sede","Alerta"],filas:ambitos},
    {nombre:"Cobertura por ubicación",encabezados:["Sede","Ubicación","Días completos","Libre","Comprometido","Autorizadas","Salidas finales","Cobertura"],filas:ubicaciones},
    {nombre:"Lotes y vencimientos",encabezados:["Sede","Ubicación","Lote","Condición","Físico","Libre","Rótulo","Precisión","Fecha operativa","Primer ingreso","Control","Alerta"],filas:lotes},
    {nombre:"Tránsito",encabezados:["Traslado","Origen","Destino","Lote","En tránsito"],filas:informe.transito.map(x=>[x.id,x.origen??"Fuera del filtro",x.destino??"Fuera del filtro",x.lote,x.unidades])},
    {nombre:"Bajas por causa",encabezados:["Sede","Ubicación","Causa","Unidades"],filas:informe.bajas.map(x=>[x.sede,x.ubicacion,x.motivo,x.unidades])},
    {nombre:"Movimientos",encabezados:["Tipo","Documento","Sede","Ubicación","Lote","Condición","Unidades","Fecha","Motivo"],filas:informe.movimientos.map(x=>[x.tipo,x.documento,x.sede,x.ubicacion,x.lote,x.condicion,x.unidades,x.fecha,x.motivo])},
  ];
}

export function Planeamiento({sede,token,actor,sedes,politica,redistribuir,exportar}:{
  sede:string;token:string;actor:string;sedes:string[];politica:boolean;redistribuir:boolean;exportar:boolean;
}) {
  const llave="medstock.planeamiento/"+actor+"/"+sede;
  const [reporte,setReporte]=useState<Informe|null>(null);
  const [propuestas,setPropuestas]=useState<Propuesta[]>([]);
  const [producto,setProducto]=useState("");
  const [ocupado,setOcupado]=useState(false);
  const [error,setError]=useState("");
  const [estado,setEstado]=useState("");
  const [intento,setIntento]=useState<Escritura|null>(()=>{try{return JSON.parse(sessionStorage.getItem(llave)??"null");}catch{return null;}});
  const enCurso=useRef(false);
  const pertinencia=reporte?.politicas.find(p=>p.sede===sede);

  async function pedir(ruta:string,op?:Escritura) {
    const headers=new Headers({Authorization:"Bearer "+token});
    if(op){headers.set("Content-Type","application/json");headers.set("Idempotency-Key",op.clave);}
    const r=await fetch(ruta,{headers,method:op?"POST":"GET",body:op?JSON.stringify(op.datos):undefined,signal:AbortSignal.timeout(20000)});
    const datos=await r.json().catch(()=>null);
    if(!r.ok || !datos) throw Object.assign(new Error(mensajes[datos?.codigo]??"No se pudo completar la operación."),{estado:r.status});
    return datos;
  }

  async function ejecutar(f:()=>Promise<void>) {
    if(enCurso.current)return;
    enCurso.current=true;
    setOcupado(true);setError("");setEstado("");
    try {await f();} catch(e){setError(e instanceof Error && "estado" in e?e.message:"No se recibió respuesta de MedStock.");}
    finally {enCurso.current=false;setOcupado(false);}
  }

  const base="/api/sedes/"+encodeURIComponent(sede)+"/planeamiento/";
  async function cargarPropuestas(p:string) {
    if(redistribuir) setPropuestas((await pedir(base+"redistribuciones?"+new URLSearchParams({productoId:p}))).items);
  }

  async function guardar(op:Escritura) {
    sessionStorage.setItem(llave,JSON.stringify(op));setIntento(op);
    const limpiar=()=>{sessionStorage.removeItem(llave);setIntento(null);};
    let r;
    try{r=await pedir(op.ruta,op);}catch(e){
      if(e instanceof Error && "estado" in e && [400,409,422].includes(Number(e.estado)))limpiar();
      throw e;
    }
    limpiar();
    setEstado(r.trasladoId?"Propuesta aceptada. Traslado pendiente de autorización: "+r.trasladoId:"Operación registrada.");
    if(reporte) {
      const q=new URLSearchParams({productoId:reporte.filtros.producto});
      reporte.filtros.sedes.forEach(s=>q.append("sede",s));
      if(reporte.filtros.ubicacion)q.set("ubicacionId",reporte.filtros.ubicacion);
      setReporte(await pedir("/api/planeamiento?"+q));
      await cargarPropuestas(reporte.filtros.producto);
    }
  }

  function enviar(e:FormEvent<HTMLFormElement>,ruta:string) {
    e.preventDefault();
    const datos:Record<string,unknown>={productoId:reporte?.filtros.producto};
    const numericos=["alertaMayor","alertaMedia","alertaMenor","ventana","coberturaBaja","coberturaAlta","minimo","version","unidades","capacidad","diasTransporte"];
    new FormData(e.currentTarget).forEach((v,k)=>{datos[k]=numericos.includes(k)?String(v)===""?null:Number(v):String(v).trim();});
    void ejecutar(()=>guardar({ruta:base+ruta,datos,clave:crypto.randomUUID()}));
  }
  function descargar(r:Informe) {
    const filas:unknown[][]=[["Producto",r.filtros.producto],["Sedes",r.filtros.sedes.join(", ")],
      ["Ubicación",r.filtros.ubicacion??"Todas"],["Corte",r.corte],["Movimientos limitados",r.movimientosLimitados?"Sí":"No"]];
    for(const tabla of tablas(r)) filas.push([], [tabla.nombre],tabla.encabezados,...tabla.filas);
    const enlace=document.createElement("a");
    const url=URL.createObjectURL(new Blob([csvSeguro(filas)],{type:"text/csv;charset=utf-8"}));
    enlace.href=url;enlace.download="medstock-"+r.filtros.producto+".csv";
    enlace.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  return <section className="inventario" aria-labelledby="titulo-planeamiento">
    <h2 id="titulo-planeamiento">Alertas y planeamiento</h2>
    <form className="form-inventario" onSubmit={e=>{
      e.preventDefault();
      const d=new FormData(e.currentTarget);
      const p=String(d.get("productoId")).trim();
      const q=new URLSearchParams({productoId:p});
      d.getAll("sede").forEach(v=>q.append("sede",String(v)));
      if(d.get("ubicacion"))q.set("ubicacionId",String(d.get("ubicacion")).trim());
      void ejecutar(async()=>{setReporte(null);setPropuestas([]);setReporte(await pedir("/api/planeamiento?"+q));await cargarPropuestas(p);});
    }}>
      <fieldset disabled={ocupado}><legend>Consulta consolidada</legend>
        <div className="campos-inventario">
          <label>Producto del reporte<input name="productoId" required maxLength={64} value={producto} onChange={e=>setProducto(e.target.value)} /></label>
          <label>Ubicación del reporte (opcional)<input name="ubicacion" maxLength={64} /></label>
        </div>
        <fieldset><legend>Sedes del reporte</legend>{sedes.map(id=><label key={id}>
          <input type="checkbox" name="sede" value={id} defaultChecked={id===sede} /> {id}
        </label>)}</fieldset>
        <button type="submit">Consultar reporte</button>
      </fieldset>
    </form>
    {estado && <p role="status">{estado}</p>}
    {ocupado && <p role="status">Consultando MedStock…</p>}
    {error && <p role="alert">{error}</p>}
    {intento && <button type="button" disabled={ocupado} onClick={()=>void ejecutar(()=>guardar(intento))}>Reintentar la operación pendiente</button>}
    {reporte && <>
      <p><strong>{reporte.filtros.producto}</strong> · {reporte.filtros.sedes.join(", ")} · {reporte.filtros.ubicacion??"Todas las ubicaciones"}</p>
      <p>Corte <time dateTime={reporte.corte}>{fechaLima.format(new Date(reporte.corte))} (Lima)</time></p>
      {exportar && <button type="button" onClick={()=>descargar(reporte)}>Exportar mismo corte a CSV</button>}
      {tablas(reporte).map((t,i)=><details key={reporte.corte+"/"+t.nombre} open={i===0||i===3?true:undefined}>
        <summary>{t.nombre}</summary><Tabla {...t}/>
        {t.nombre==="Movimientos" && reporte.movimientosLimitados && <p>Se muestran los 500 movimientos más recientes del periodo.</p>}
      </details>)}
      {politica && pertinencia && !intento && <details><summary>Política y revisión de fechas en {sede}</summary>
        <form className="form-inventario" key={pertinencia.version} onSubmit={e=>enviar(e,"politicas")}>
          <fieldset disabled={ocupado}><legend>Publicar nueva versión de política</legend>
            <div className="campos-inventario">
              <label>Stock mínimo en sede<input type="number" name="minimo" min={0} defaultValue={pertinencia.minimo??""} /></label>
              <label>Umbral lejano<input type="number" name="alertaMayor" min={1} required defaultValue={pertinencia.mayor} /></label>
              <label>Umbral intermedio<input type="number" name="alertaMedia" min={1} required defaultValue={pertinencia.media} /></label>
              <label>Umbral próximo<input type="number" name="alertaMenor" min={1} required defaultValue={pertinencia.menor} /></label>
              <label>Días de ventana<input type="number" name="ventana" min={7} required defaultValue={pertinencia.ventana} /></label>
              <label>Cobertura baja<input type="number" name="coberturaBaja" min={1} required defaultValue={pertinencia.baja} /></label>
              <label>Cobertura alta<input type="number" name="coberturaAlta" min={1} required defaultValue={pertinencia.alta} /></label>
              <label>Interpretación de mes/año<select name="reglaMes" defaultValue={pertinencia.regla}>
                <option value="pendiente">Mantener pendiente</option><option value="inicio">Primer día del mes</option>
                <option value="fin">Último día del mes</option>
              </select></label>
              <label>Evidencia de política<input name="evidencia" maxLength={240} required /></label>
            </div>
            <button type="submit">Publicar política</button>
          </fieldset>
        </form>
        {pertinencia.version>0 && pertinencia.regla!=="pendiente" && <form className="form-inventario" onSubmit={e=>enviar(e,"interpretaciones")}>
          <fieldset disabled={ocupado}><legend>Revisar rótulo mes/año con versión {pertinencia.version}</legend>
            <input type="hidden" name="version" value={pertinencia.version} />
            <label>Lote a interpretar<input name="lote" maxLength={80} required /></label>
            <label>Evidencia de revisión<input name="evidencia" maxLength={240} required /></label>
            <button type="submit">Confirmar interpretación del lote</button>
          </fieldset>
        </form>}
      </details>}
      {redistribuir && sedes.length>1 && <details><summary>Redistribución hacia {sede}</summary>
        {!intento && <form className="form-inventario" onSubmit={e=>enviar(e,"redistribuciones")}>
          <fieldset disabled={ocupado}><legend>Proponer traslado preventivo</legend>
            <div className="campos-inventario">
              <label>Sede de origen<select name="sedeOrigenId" defaultValue="" required><option value="" disabled>Selecciona una sede</option>
                {sedes.filter(s=>s!==sede).map(s=><option key={s}>{s}</option>)}</select></label>
              <label>Ubicación de origen<input name="ubicacionOrigenId" maxLength={64} required /></label>
              <label>Ubicación de destino<input name="ubicacionDestinoId" maxLength={64} required /></label>
              <label>Lote propuesto<input name="lote" maxLength={80} required /></label>
              <label>Unidades propuestas<input type="number" name="unidades" min={1} required /></label>
              <label>Capacidad de recepción (unidades)<input type="number" name="capacidad" min={1} required /></label>
              <label>Plazo de transporte (días)<input type="number" name="diasTransporte" min={0} max={365} required /></label>
              <label>Condiciones de conservación<input name="conservacion" maxLength={240} required /></label>
              <label>Fundamento y evidencia de necesidad<input name="fundamento" maxLength={240} required /></label>
            </div>
            <button type="submit">Registrar propuesta</button>
          </fieldset>
        </form>}
        {!propuestas.length && <p>Sin propuestas en esta sede para el producto consultado.</p>}
        {propuestas.map(p=><article key={p.id} className="despacho-panel">
          <h4>{p.lote} · {p.unidades} unidades</h4>
          <p>{p.sede_origen} / {p.ubicacion_origen} → {sede} / {p.ubicacion_destino}</p>
          <p>Libre al proponer {p.corte.libre} · Demanda pendiente {p.corte.pendientes} · Capacidad {p.capacidad} · Plazo {p.dias_transporte} días</p>
          <p>Vence en origen {p.corte.venceOrigen} · Vence en destino {p.corte.venceDestino} · Corte {p.corte.instante}</p>
          <p>{p.fundamento} · {p.conservacion}</p>
          {p.decisor ? <p>{p.traslado_id?"Traslado solicitado "+p.traslado_id:"Propuesta descartada"} · {p.decisor} · {p.decision}</p> :
            !intento && <form className="form-inventario" onSubmit={e=>enviar(e,"redistribuciones/"+p.id+"/decision")}>
              <fieldset disabled={ocupado}><legend>Decidir propuesta</legend>
                <label>Resultado<select name="decision"><option value="aceptar">Aceptar e iniciar traslado</option><option value="descartar">Descartar</option></select></label>
                <label>Motivo de redistribución<input name="motivo" maxLength={240} required /></label>
                <button type="submit">Registrar decisión</button>
              </fieldset>
            </form>}
        </article>)}
      </details>}
    </>}
  </section>;
}
