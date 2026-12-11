export function alertaVencimiento(dias:number|null, mayor:number, media:number, menor:number) {
  if (dias===null) return "Fecha pendiente";
  if (dias<=0) return "Vencido";
  if (dias<=menor) return "Vence en ≤ "+menor+" días";
  if (dias<=media) return "Vence en ≤ "+media+" días";
  if (dias<=mayor) return "Vence en ≤ "+mayor+" días";
  return "";
}

export function cobertura(libre:string,salidas:string,dias:number,historial:boolean,baja:number,alta:number) {
  if (!historial || salidas==="0") return "No calculable";
  const numerador=BigInt(libre)*BigInt(dias), demanda=BigInt(salidas);
  const estado=numerador<demanda*BigInt(baja) ? "Baja" : numerador>demanda*BigInt(alta) ? "Alta" : "En rango";
  return estado+" · "+(Number(numerador)/Number(demanda)).toFixed(1)+" días";
}

export function csvSeguro(filas: unknown[][]) {
  return "\uFEFF"+filas.map(f=>f.map(v=>{
    const campo=String(v??"");
    const seguro=/^[\s\p{Cf}]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(campo) ? "'"+campo : campo;
    return '"'+seguro.replaceAll('"','""')+'"';
  }).join(",")).join("\r\n");
}
