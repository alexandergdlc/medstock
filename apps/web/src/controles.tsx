import { useRef, useState, type FormEvent } from "react";

type Ambito = {productoId:string; lote:string};
type Solicitud = {id:string; tipo:string; diferencia:number; saldo_corte:number; contado:number|null; ubicacion_id:string;
  condicion:string; actor_id:string; motivo:string; evidencia:string; decision:string|null; decisor:string|null; motivo_decision:string|null; ejecutada_en:string|null; ejecutor:string|null};
type Detalle = {
  controles:{id:string; accion:string; motivo:string; evidencia:string; actor_id:string}[];
  saldos:{ubicacion_id:string; condicion:string; cantidad:number}[];
  transito:{id:string; sede_origen:string; sede_destino:string; en_transito:number}[];
  despachos:{id:string; linea_id:number; unidades:number}[];
  operaciones:Solicitud[];
};
type Auditoria = {sede:string; cierre:{secuencia:string; huella:string}; referencia:{secuencia:string;huella:string}|null;
  resultado:string; primeraAnomalia:string|null; siguiente:string|null;
  eventos:{secuencia:string; tipo:string; fecha:string; datos:Record<string,unknown>; huella:string; anterior:string}[]};
type Intento = {ruta:string; clave:string; datos:Record<string, unknown>; consulta:Ambito | null};

const errores:Record<string,string> = {
  REQUIERE_OTRO_APROBADOR:"La decisión debe registrarla otro responsable autorizado.",
  APROBACION_NO_VIGENTE:"El aprobador ya no cuenta con acceso vigente. Solicita una nueva revisión.",
  APROBACION_REQUERIDA:"Se necesita una aprobación vigente para ejecutar.",
  SALDO_INSUFICIENTE:"El movimiento excede el saldo libre de compromisos o unidades pendientes.",
  CORTE_DESACTUALIZADO:"El saldo cambió desde el conteo. Registra otro conteo.",
  LOTE_NO_LIBERABLE:"La liberación requiere un bloqueo vigente y un lote activo sin vencer.",
  BAJA_REQUIERE_CUARENTENA:"Selecciona cuarentena para registrar una baja.",
  LOTE_NO_ELEGIBLE:"El lote no es elegible para ingresar como utilizable.",
  REFERENCIA_INVALIDA:"La referencia requiere secuencia y huella SHA-256.",
};

export function Controles({sede,token,actor,operador,responsable,farmaceutico,auditor,ubicaciones,actualizarStock}:{
  sede:string; token:string; actor:string; operador:boolean; responsable:boolean; farmaceutico:boolean; auditor:boolean;
  ubicaciones:{id:string;nombre:string}[]; actualizarStock:()=>void;
}) {
  const llave="medstock.controles/"+actor+"/"+sede;
  const [intento,setIntento]=useState<Intento|null>(() => {
    try { return JSON.parse(sessionStorage.getItem(llave) ?? "null"); } catch { return null; }
  });
  const [vista,setVista]=useState<{ambito:Ambito; detalle:Detalle}|null>(null);
  const [audit,setAudit]=useState<Auditoria|null>(null);
  const [filtros,setFiltros]=useState(new URLSearchParams());
  const [tipo,setTipo]=useState("conteo");
  const [ocupado,setOcupado]=useState(false);
  const [error,setError]=useState("");
  const [aviso,setAviso]=useState("");
  const enCurso=useRef(false);

  async function pedir(ruta:string, op?:Intento) {
    const headers=new Headers({Authorization:"Bearer "+token});
    if(op) {
      headers.set("Idempotency-Key",op.clave);
      headers.set("Content-Type","application/json");
    }
    const r=await fetch("/api/sedes/"+encodeURIComponent(sede)+"/controles/"+ruta,{
      method:op?"POST":"GET",body:op?JSON.stringify(op.datos):undefined,headers,signal:AbortSignal.timeout(15000),
    });
    if(r.ok) return r.json();
    const resultado=await r.json().catch(()=>null);
    throw Object.assign(new Error(errores[resultado?.codigo] ?? (r.status===403?"Tu cuenta no tiene permiso para esta operación.":"No se pudo completar la operación.")),{estado:r.status});
  }

  async function ejecutar(accion:()=>Promise<void>) {
    if(enCurso.current) return;
    enCurso.current=true;
    setOcupado(true);
    setError("");
    setAviso("");
    try { await accion(); } catch(e) { setError(e instanceof Error && "estado" in e ? e.message : "No se recibió una respuesta de MedStock."); }
    finally { enCurso.current=false;setOcupado(false); }
  }

  async function consultar(ambito:Ambito) {
    const detalle:Detalle=await pedir("lotes?"+new URLSearchParams(ambito));
    setVista({ambito,detalle});
  }

  function limpiarIntento() {
    sessionStorage.removeItem(llave);
    setIntento(null);
  }

  async function registrar(op:Intento) {
    sessionStorage.setItem(llave,JSON.stringify(op));
    setIntento(op);
    try { await pedir(op.ruta,op); }
    catch(e) {
      if(e instanceof Error && "estado" in e && [400,409,422].includes(Number(e.estado))) limpiarIntento();
      throw e;
    }
    limpiarIntento();
    setAviso("Operación registrada.");
    actualizarStock();
    if(op.consulta) await consultar(op.consulta);
  }

  function escribir(e:FormEvent<HTMLFormElement>,ruta:string) {
    e.preventDefault();
    const datos:Record<string,unknown>={...vista?.ambito};
    new FormData(e.currentTarget).forEach((v,k) => {datos[k]=k==="unidades"?Number(v):String(v).trim();});
    void ejecutar(()=>registrar({ruta,datos,clave:crypto.randomUUID(),consulta:vista?.ambito??null}));
  }

  function auditar(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q=new URLSearchParams();
    new FormData(e.currentTarget).forEach((v,k)=>{if(String(v).trim()) q.set(k,String(v).trim());});
    setFiltros(q);
    void ejecutar(async()=>{setAudit(null);setAudit(await pedir("auditoria?"+q));});
  }

  return <section className="inventario" aria-labelledby="titulo-controles">
    <h2 id="titulo-controles">Controles de inventario</h2>
    {ocupado && <p role="status">Procesando operación…</p>}
    {error && <p role="alert">{error}</p>}
    {aviso && <p role="status">{aviso}</p>}
    {intento && <p>Operación pendiente de confirmación. <button type="button" disabled={ocupado}
      onClick={()=>void ejecutar(()=>registrar(intento))}>Reintentar la misma operación</button></p>}
    <form className="form-inventario" onSubmit={e=>{
      e.preventDefault();
      const d=new FormData(e.currentTarget);
      void ejecutar(async()=>{setVista(null);await consultar({productoId:String(d.get("productoId")).trim(),lote:String(d.get("lote")).trim()});});
    }}>
      <fieldset disabled={ocupado}><legend>Consultar lote en {sede}</legend>
        <div className="campos-inventario">
          <label>Código de producto<input name="productoId" maxLength={64} required /></label>
          <label>Código de lote<input name="lote" maxLength={80} required /></label>
        </div>
        <button type="submit">Consultar lote</button>
      </fieldset>
    </form>
    {vista && <article key={JSON.stringify(vista.ambito)}>
      <h3>{vista.ambito.productoId} · lote {vista.ambito.lote}</h3>
      {vista.detalle.controles.length>0 && <ul>{vista.detalle.controles.map(c=>
        <li key={c.id}>{c.accion} · {c.actor_id} · {c.motivo} · Evidencia {c.evidencia}</li>)}</ul>}
      <h4>Ubicaciones con saldo</h4>
      {vista.detalle.saldos.length ? <ul>{vista.detalle.saldos.map(s=>
        <li key={s.ubicacion_id+"/"+s.condicion}>{s.ubicacion_id} · {s.condicion} · {s.cantidad}</li>)}</ul> : <p>Sin saldo en esta sede.</p>}
      <details><summary>Traslados en tránsito ({vista.detalle.transito.length})</summary>
        <ul>{vista.detalle.transito.map(t=><li key={t.id}>{t.id} · {t.sede_origen} a {t.sede_destino} · {t.en_transito}</li>)}</ul>
      </details>
      <details><summary>Despachos previos ({vista.detalle.despachos.length})</summary>
        <ul>{vista.detalle.despachos.map(d=><li key={d.id+"/"+d.linea_id}>{d.id} · línea {d.linea_id} · {d.unidades} unidades</li>)}</ul>
      </details>
      {farmaceutico && !intento && <form className="form-inventario" onSubmit={e=>escribir(e,"lotes")}>
        <fieldset disabled={ocupado}><legend>Bloqueo y retiro</legend>
          <label>Acción del lote<select name="accion"><option value="bloquear">Bloquear</option>
            <option value="retirar">Registrar retiro</option><option value="liberar">Liberar</option></select></label>
          <label>Motivo del control<input name="motivo" maxLength={240} required /></label>
          <label>Evidencia del control<input name="evidencia" maxLength={240} required /></label>
          <button type="submit">Registrar control del lote</button>
        </fieldset>
      </form>}
      {operador && !intento && <form className="form-inventario" onSubmit={e=>escribir(e,"operaciones")}>
        <fieldset disabled={ocupado}><legend>Conteo, ajuste y baja</legend>
          <div className="campos-inventario">
            <label>Tipo de operación<select name="tipo" value={tipo} onChange={e=>setTipo(e.target.value)}>
              <option value="conteo">Conteo</option><option value="ajuste">Ajuste</option><option value="baja">Baja</option>
            </select></label>
            <label>Ubicación<select name="ubicacionId" defaultValue="" required><option value="" disabled>Selecciona una ubicación</option>
              {ubicaciones.map(u=><option value={u.id} key={u.id}>{u.nombre}</option>)}</select></label>
            <label>Condición<select key={tipo} name="condicion" defaultValue={tipo==="baja"?"cuarentena":"utilizable"}>
              {tipo!=="baja" && <option value="utilizable">Utilizable</option>}<option value="cuarentena">Cuarentena</option></select></label>
            <label>{tipo==="ajuste"?"Diferencia (positiva o negativa)":tipo==="conteo"?"Unidades contadas":"Unidades de baja"}
              <input type="number" name="unidades" min={tipo==="ajuste"?-1000000:tipo==="conteo"?0:1} max={1000000} required /></label>
            <label>Motivo de la operación<input name="motivo" maxLength={240} required /></label>
            <label>Documento o evidencia<input name="evidencia" maxLength={240} required /></label>
          </div>
          <button type="submit">{tipo==="conteo"?"Registrar conteo":"Solicitar aprobación"}</button>
        </fieldset>
      </form>}
      {vista.detalle.operaciones.length>0 && <h4>Operaciones del lote</h4>}
      {vista.detalle.operaciones.map(o=><section key={o.id} className="despacho-panel" aria-label={"Operación "+o.id}>
        <h5>{o.tipo} · {o.ubicacion_id} · {o.condicion}</h5>
        <p>Diferencia {o.diferencia} · Saldo al proponer {o.saldo_corte} {o.contado!==null && "· Conteo "+o.contado}</p>
        <p>Constancia {o.id} · Propuesta por {o.actor_id} · {o.motivo} · Evidencia {o.evidencia}</p>
        {o.ejecutada_en && <p>Ejecutada{o.ejecutor && " por " + o.ejecutor}</p>}
        <p>{o.decision==="aprobar"?"Aprobada":o.decision==="rechazar"?"Rechazada":o.diferencia===0?"Conteo sin diferencia":"Pendiente de decisión"}
          {o.decisor && " por "+o.decisor+" · "+o.motivo_decision}</p>
        {responsable && !intento && !o.decision && o.actor_id!==actor && o.diferencia!==0 &&
          <form className="form-inventario" onSubmit={e=>escribir(e,"operaciones/"+o.id+"/decision")}>
            <fieldset disabled={ocupado}><legend>Decidir propuesta</legend>
              <label>Decisión<select name="decision"><option value="aprobar">Aprobar</option><option value="rechazar">Rechazar</option></select></label>
              <label>Motivo de decisión<input name="motivo" maxLength={240} required /></label>
              <button type="submit">Registrar decisión</button>
            </fieldset>
          </form>}
        {operador && !intento && o.decision==="aprobar" && !o.ejecutada_en &&
          <button type="button" disabled={ocupado} onClick={()=>void ejecutar(()=>registrar({
            ruta:"operaciones/"+o.id+"/ejecucion",clave:crypto.randomUUID(),datos:{},consulta:vista.ambito,
          }))}>Ejecutar movimiento aprobado</button>}
      </section>)}
    </article>}
    {auditor && <section aria-labelledby="titulo-auditoria-controles">
      <h3 id="titulo-auditoria-controles">Auditoría de controles</h3>
      <form className="form-inventario" onSubmit={auditar}>
        <fieldset disabled={ocupado}><legend>Filtros y referencia independiente</legend>
          <div className="campos-inventario">
            <label>Autor<input name="actor" maxLength={120} /></label>
            <label>Tipo de evento<input name="tipo" maxLength={80} /></label>
            <label>Documento<input name="documento" maxLength={36} /></label>
            <label>Lote auditado<input name="lote" maxLength={80} /></label>
            <label>Desde<input name="desde" type="date" /></label><label>Hasta<input name="hasta" type="date" /></label>
            <label>Secuencia de referencia<input name="secuencia" inputMode="numeric" maxLength={18} /></label>
            <label>Huella de referencia<input name="cierre" maxLength={64} /></label>
          </div>
          <button type="submit">Consultar y verificar</button>
        </fieldset>
      </form>
      {audit && <>
        <p role="status">{audit.resultado==="anomalia"?"Anomalía en la secuencia "+audit.primeraAnomalia:
          audit.referencia?"Cadena verificada hasta la referencia "+audit.referencia.secuencia:"Consistencia interna comprobada. Falta una referencia independiente."}</p>
        <p>Cierre de {audit.sede} · secuencia {audit.cierre.secuencia}</p>
        <input aria-label="Huella de cierre actual" readOnly value={audit.cierre.huella} />
        {!audit.eventos.length && <p>Sin eventos para estos filtros.</p>}
        {audit.eventos.map(e=><details key={e.secuencia}>
          <summary>{e.secuencia} · {e.tipo} · {e.fecha}</summary>
          <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify(e.datos,null,2)}</pre>
          <p>Huella <code style={{overflowWrap:"anywhere"}}>{e.huella}</code></p>
        </details>)}
        {audit.siguiente && <button type="button" disabled={ocupado} onClick={()=>void ejecutar(async()=>{
          const q=new URLSearchParams(filtros);
          q.set("antesDe",audit.siguiente!);
          setAudit(await pedir("auditoria?"+q));
        })}>Ver eventos anteriores</button>}
      </>}
    </section>}
  </section>;
}
