CREATE TABLE medstock.trabajadores (
    id text PRIMARY KEY CHECK (btrim(id) <> ''),
    activo boolean NOT NULL DEFAULT true
);

CREATE TABLE medstock.identidades (
    emisor text NOT NULL CHECK (btrim(emisor) <> ''),
    sujeto uuid NOT NULL,
    trabajador_id text NOT NULL REFERENCES medstock.trabajadores (id),
    activa boolean NOT NULL DEFAULT true,
    PRIMARY KEY (emisor, sujeto)
);

CREATE INDEX identidades_trabajador_idx ON medstock.identidades (trabajador_id);

CREATE TABLE medstock.asignaciones_sede (
    trabajador_id text NOT NULL REFERENCES medstock.trabajadores (id),
    sede_id text NOT NULL REFERENCES medstock.sedes (id),
    rol text NOT NULL CHECK (rol IN (
        'administrador', 'gestor_catalogo', 'responsable_sede', 'almacenero',
        'solicitante', 'farmacia', 'responsable_farmaceutico', 'auditor'
    )),
    activa boolean NOT NULL DEFAULT true,
    PRIMARY KEY (trabajador_id, sede_id, rol)
);

CREATE INDEX asignaciones_sede_idx ON medstock.asignaciones_sede (sede_id);

REVOKE ALL ON SCHEMA medstock FROM PUBLIC;
REVOKE ALL ON medstock.trabajadores, medstock.identidades, medstock.asignaciones_sede FROM PUBLIC;
