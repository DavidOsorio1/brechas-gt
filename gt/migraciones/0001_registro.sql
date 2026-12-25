CREATE TABLE IF NOT EXISTS registro (
  id TEXT PRIMARY KEY NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('jurisdiccion','entidad','sector','categoria','brecha','fuente','guia','respuesta','rectificacion','tema','instrumento','hito','componente','evaluacion')),
  clave_origen TEXT,
  CHECK ((tipo = 'brecha') = (clave_origen IS NOT NULL)),
  UNIQUE (tipo, clave_origen)
) STRICT;

CREATE TABLE IF NOT EXISTS revision (
  id TEXT NOT NULL REFERENCES registro(id),
  numero INTEGER NOT NULL CHECK (numero > 0),
  estado TEXT NOT NULL CHECK (estado IN ('borrador','revision','aprobado','publicado','rectificado','retirado','restaurado')),
  nota TEXT,
  datos TEXT NOT NULL CHECK (json_valid(datos) AND json_type(datos) = 'object'),
  PRIMARY KEY (id, numero)
) STRICT;

CREATE TABLE IF NOT EXISTS relacion (
  origen TEXT NOT NULL,
  numero INTEGER NOT NULL,
  destino TEXT NOT NULL REFERENCES registro(id),
  campo TEXT NOT NULL,
  PRIMARY KEY (origen, numero, destino, campo),
  FOREIGN KEY (origen, numero) REFERENCES revision(id, numero)
) STRICT;

CREATE TABLE IF NOT EXISTS lote (
  id TEXT PRIMARY KEY NOT NULL,
  modo TEXT NOT NULL CHECK (modo IN ('gt-prueba','gt-publicable')),
  fecha_corte TEXT NOT NULL,
  huella TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS seleccion (
  lote TEXT NOT NULL REFERENCES lote(id),
  id TEXT NOT NULL,
  numero INTEGER NOT NULL,
  PRIMARY KEY (lote, id),
  FOREIGN KEY (id, numero) REFERENCES revision(id, numero)
) STRICT;
