import assert from "node:assert/strict";
import { test } from "node:test";
import { alertaVencimiento, cobertura, csvSeguro } from "../src/indicadores.ts";

test("PL-014 aplica límites exactos y conserva cobertura no calculable",()=>{
  for(const [d,r] of [[null,"Fecha pendiente"],[0,"Vencido"],[30,"Vence en ≤ 30 días"],[31,"Vence en ≤ 60 días"],
    [60,"Vence en ≤ 60 días"],[61,"Vence en ≤ 90 días"],[90,"Vence en ≤ 90 días"],[91,""]]) {
    assert.equal(alertaVencimiento(d,90,60,30),r);
  }
  assert.equal(cobertura("10","0",30,true,7,60),"No calculable");
  assert.equal(cobertura("7","30",30,false,7,60),"No calculable");
  assert.equal(cobertura("6","30",30,true,7,60),"Baja · 6.0 días");
  assert.equal(cobertura("7","30",30,true,7,60),"En rango · 7.0 días");
  assert.equal(cobertura("60","30",30,true,7,60),"En rango · 60.0 días");
  assert.equal(cobertura("61","30",30,true,7,60),"Alta · 61.0 días");
});
test("PL-014 neutraliza celdas con prefijos de fórmula y escapa comillas",()=>{
  const csv=csvSeguro([["=1+2","   +4","@función","-3",'lote "A", azul',"\ttexto"],["corte"]]);
  assert.ok(csv.startsWith('\uFEFF"\'=1+2","\'   +4","\'@función","\'-3","lote ""A"", azul","\'\ttexto"\r\n'));
  assert.ok(csv.endsWith('"corte"'));
});
