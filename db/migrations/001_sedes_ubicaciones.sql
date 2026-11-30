CREATE TABLE medstock.sedes (
    id text PRIMARY KEY CHECK (btrim(id) <> ''),
    nombre text NOT NULL CHECK (btrim(nombre) <> ''),
    zona_horaria text NOT NULL CHECK (btrim(zona_horaria) <> ''),
    activa boolean NOT NULL DEFAULT true
);

CREATE TABLE medstock.ubicaciones (
    sede_id text NOT NULL REFERENCES medstock.sedes (id),
    id text NOT NULL CHECK (btrim(id) <> ''),
    nombre text NOT NULL CHECK (btrim(nombre) <> ''),
    activa boolean NOT NULL DEFAULT true,
    PRIMARY KEY (sede_id, id)
);
