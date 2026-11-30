"""Verifica referencias documentales y estructura de los modelos, no la aplicación."""
from pathlib import Path
import re
import json
from datetime import date
import xml.etree.ElementTree as ET
from urllib.parse import unquote
root = Path(__file__).resolve().parents[1]
a = root / 'specs/analisis'
files = list(a.rglob('*.md')) + list((root/'docs').rglob('*.md')) + [root/'README.md', root/'specs/001-trazabilidad-inventario/spec.md']
errors=[]; links=0
for p in files:
    s=p.read_text()
    assert 'tokens truncated' not in s, p
    for target in re.findall(r'\[[^\]]*\]\(([^)]+)\)',s):
        target=target.split('#')[0]
        if not target or re.match(r'[a-zA-Z]+:',target): continue
        links+=1
        if not (p.parent/unquote(target)).exists():errors.append(f'Enlace roto: {p.name}: {target}')
    rows=[]
    for line in s.splitlines()+['']:
        if line.startswith('|'):
            width=len(line.split('|'))
            if rows and width!=rows[-1]: errors.append(f'Tabla incoherente: {p.name}: {line[:70]}')
            rows.append(width)
        else: rows=[]
rftext=(a/'03-requisitos/08-requisitos-funcionales.md').read_text()
rf=re.findall(r'^## (RF-\d+) —',rftext,re.M)
rn=re.findall(r'^\| (RN-\d+) \|',(a/'02-negocio/07-reglas-del-negocio.md').read_text(),re.M)
cu=re.findall(r'^## (CU-\d+) —',(a/'04-casos-de-uso/10-casos-de-uso-e-historias.md').read_text(),re.M)
ca=re.findall(r'^\*\*(CA-\d+) —',rftext,re.M)+re.findall(r'^\| (CA-\d+) \|',(a/'06-calidad-y-validacion/15-trazabilidad-y-validacion.md').read_text(),re.M)
for label,ids,count in [('RF',rf,69),('RN',rn,46),('CU',cu,21),('CA',ca,95)]:
    if len(ids)!=count or len(set(ids))!=count:errors.append(f'{label}: conteo/duplicación {len(ids)}/{count}')
    known=set(ids)
    for p in files:
        for ref in set(re.findall(rf'\b{label}-\d{{3}}\b',p.read_text()))-known:errors.append(f'{p.name}: {ref} no definido')
trace=(a/'06-calidad-y-validacion/15-trazabilidad-y-validacion.md').read_text()
for block in re.split(r'\n## RF-',rftext)[1:]:
    id='RF-'+block[:3]; n=block[:3]
    for pattern in [r'\*\*Objetivo:\*\* OBJ-\d+',r'\*\*Caso:\*\* CU-\d+',r'\*\*Reglas:\*\* RN-\d+',rf'\*\*CA-{n} —']:
        if not re.search(pattern,block):errors.append(f'{id}: falta {pattern}')
    if len(re.findall(rf'^\| OBJ-\d+ \| {id} \|',trace,re.M))!=1:errors.append(f'{id}: matriz funcional incompleta')
for id in rn:
    if not re.search(rf'^\| {id} \| RF-',trace,re.M):errors.append(f'{id}: sin cobertura')
atlas=(a/'04-casos-de-uso/21-diagramas-de-casos-de-uso.md').read_text()
for id in cu:
    if len(re.findall(rf'^## {id} —',atlas,re.M))!=1:errors.append(f'{id}: gráfico ausente/duplicado')
uml_ids = set()
for source in sorted((a/'diagramas/puml').glob('CU-modulo-*.puml')):
    expected_ids = set(re.findall(r'\bCU-\d{3}\b', source.read_text()))
    rendered = a/'diagramas/svg'/f'{source.stem}.svg'
    if not rendered.exists() or set(re.findall(r'\bCU-\d{3}\b', rendered.read_text())) != expected_ids:
        errors.append(f'{source.name}: la vista SVG no refleja los casos de la fuente')
    uml_ids.update(expected_ids)
if uml_ids != set(cu):
    errors.append('CU: cobertura UML incompleta o referencias sin definición')
ns={'b':'http://www.omg.org/spec/BPMN/20100524/MODEL','d':'http://www.omg.org/spec/BPMN/20100524/DI'}
bpmns=list((a/'diagramas/bpmn').glob('*.bpmn'))
for p in bpmns:
    doc=ET.parse(p); ids=[n.get('id') for n in doc.iter() if n.get('id')];known=set(ids)
    if len(ids)!=len(known):errors.append(f'{p.name}: IDs BPMN duplicados')
    nodes={n.get('id') for n in doc.iter() if n.tag.split('}')[-1] in ('task','startEvent','endEvent','exclusiveGateway')}
    lane_nodes=[n.text for n in doc.findall('.//b:flowNodeRef',ns)]
    if sorted(nodes)!=sorted(lane_nodes):errors.append(f'{p.name}: carriles incompletos')
    for n in doc.iter():
        for attr in ('sourceRef','targetRef','processRef','bpmnElement'):
            if n.get(attr) and n.get(attr) not in known:errors.append(f'{p.name}: referencia {attr} inválida')
    for node in nodes:
        if not any(n.get('bpmnElement')==node for n in doc.findall('.//d:BPMNShape',ns)):errors.append(f'{p.name}: nodo sin posición')
if len(bpmns)!=14:errors.append('Faltan procesos BPMN')
# Cobertura documental de la rúbrica: evita omitir criterios/evidencias/tareas.
academic = [
    ('EV', a/'06-calidad-y-validacion/24-matriz-criterios-evaluacion.md', 17, 2),
    ('E', a/'06-calidad-y-validacion/28-plan-evidencias-sustentacion.md', 17, 2),
    ('K', root/'docs/tablero-analisis.md', 17, 2),
    ('AM', a/'03-requisitos/25-ampliaciones-y-aceptacion.md', 10, 2),
    ('RNF', a/'03-requisitos/09-requisitos-de-calidad-y-restricciones.md', 27, 3),
]
for prefix, path, total, digits in academic:
    declared = re.findall(rf'^\| ({prefix}-\d{{{digits}}}) \|', path.read_text(), re.M)
    expected = {f'{prefix}-{i:0{digits}d}' for i in range(1, total+1)}
    if len(declared) != total or set(declared) != expected:
        errors.append(f'{prefix}: cobertura incompleta o duplicada')
    for doc in files:
        for ref in set(re.findall(rf'\b{prefix}-\d{{{digits}}}\b', doc.read_text())) - expected:
            errors.append(f'{doc.name}: {ref} sin definición')
for i in range(1,18):
    matrix=(a/'06-calidad-y-validacion/24-matriz-criterios-evaluacion.md').read_text()
    row=next((l for l in matrix.splitlines() if l.startswith(f'| EV-{i:02} |')), '')
    if f'E-{i:02} / K-{i:02}' not in row: errors.append(f'EV-{i:02}: sin evidencia/tarea')
# El plan de entrega debe conservar cobertura y dependencias realizables.
plan_path = root/'docs/plan-entrega-tareas.json'
if plan_path.exists():
    plan = json.loads(plan_path.read_text())
    tasks = plan['tareas']; by_id = {t['id']: t for t in tasks}
    if len(tasks) != len(by_id): errors.append('PL: identificadores duplicados')
    rf_assignments = [ref for t in tasks for ref in t['requisitos']]
    if set(rf_assignments) != set(rf) or len(rf_assignments) != len(set(rf_assignments)):
        errors.append('PL: cada RF debe tener exactamente un paquete de entrega')
    if {ref for t in tasks for ref in t['criterios']} != {f'EV-{i:02}' for i in range(1,18)}:
        errors.append('PL: cobertura de criterios incompleta')
    daily = {}
    for t in tasks:
        if not t['responsable'] or not t['cierre'] or not t['evidencia']:
            errors.append(f"{t['id']}: faltan responsable, cierre o evidencia")
        start, end = date.fromisoformat(t['inicio']), date.fromisoformat(t['fin'])
        if start > end or end > date.fromisoformat(plan['fecha_entrega']):
            errors.append(f"{t['id']}: fechas inválidas")
        if sum(t['distribucion_horas'].values()) != t['horas_estimadas']:
            errors.append(f"{t['id']}: distribución no coincide con esfuerzo")
        for day,hours in t['distribucion_horas'].items():
            if not start <= date.fromisoformat(day) <= end or hours <= 0:
                errors.append(f"{t['id']}: asignación fuera de intervalo")
            daily[day] = daily.get(day,0)+hours
        for dep in t['dependencias']:
            if dep not in by_id or dep >= t['id']:
                errors.append(f"{t['id']}: dependencia inválida o ciclo")
            elif by_id[dep]['fin'] > t['inicio']:
                errors.append(f"{t['id']}: inicia antes de completar dependencia")
    if any(h>8 for h in daily.values()): errors.append('PL: sobrecarga base mayor de 8h/día')
if errors:raise SystemExit('\n'.join(errors))
print(f'OK: {len(files)} MD revisados; {links} enlaces locales; 69 RF, 46 RN, 21 CU con actividad y UML, 95 CA; 14 BPMN con referencias y carriles coherentes.')
print('No valida esquema BPMN XSD ni certifica semántica de negocio o pruebas de aplicación.')

print('OK: 17 EV, 17 evidencias, 17 tareas, 10 AM y 27 RNF definidos y referenciados.')

if plan_path.exists(): print(f'OK: {len(tasks)} PL; cobertura 69 RF/17 EV, dependencias, fechas y distribución <=8h/día.')
