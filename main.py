import http.server
import socketserver
import sqlite3
import json
import urllib.parse
from datetime import datetime
import os
import sys
import shutil
import glob
import threading
import time
import subprocess
import tempfile
import socket

if getattr(sys, "frozen", False):
    BASE_DIR = os.path.dirname(sys.executable)
    sys.stdout = open(os.path.join(BASE_DIR, "servidor.log"), "a", encoding="utf-8")
    sys.stderr = open(os.path.join(BASE_DIR, "servidor_err.log"), "a", encoding="utf-8")
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))

os.chdir(BASE_DIR)

import pna_engine
import word_engine

PORT = 8000

DATA_DIR = os.path.join(BASE_DIR, "datos")
BACKUP_DIR = os.path.join(DATA_DIR, "backups")
ESTADOS_BBDD_DIR = os.path.join(BASE_DIR, "estados", "bbdd")
PREDET_BBDD_DIR = os.path.join(BASE_DIR, "Estados predeterminados", "bbdd")
BACKUP_CONFIG_FILE = os.path.join(DATA_DIR, "backup_config.json")

for carpeta in (DATA_DIR, BACKUP_DIR, ESTADOS_BBDD_DIR, PREDET_BBDD_DIR):
    os.makedirs(carpeta, exist_ok=True)

DB_FILE = os.path.join(DATA_DIR, "trazabilidad_rf.db")

# Migración automática si tenías la BBDD antigua en la carpeta raíz
OLD_DB_FILE = os.path.join(BASE_DIR, "trazabilidad_rf.db")
if os.path.exists(OLD_DB_FILE) and not os.path.exists(DB_FILE):
    for ext in ("", "-wal", "-shm"):
        origen = OLD_DB_FILE + ext
        if os.path.exists(origen):
            shutil.move(origen, DB_FILE + ext)

# --- GESTIÓN DE COPIAS DE SEGURIDAD ROTATIVAS ---
DB_MODIFICADA = False
BACKUP_LOCK = threading.Lock()

def cargar_config_backup():
    defecto = {"activo": True, "intervalo_min": 15, "max_copias": 20}
    if os.path.exists(BACKUP_CONFIG_FILE):
        try:
            with open(BACKUP_CONFIG_FILE, "r", encoding="utf-8") as f:
                datos = json.load(f)
                defecto.update(datos)
        except Exception:
            pass
    return defecto

def guardar_config_backup(cfg):
    with open(BACKUP_CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2, ensure_ascii=False)

def marcar_db_modificada():
    global DB_MODIFICADA
    DB_MODIFICADA = True

def ejecutar_backup_sqlite(forzar=False):
    global DB_MODIFICADA
    with BACKUP_LOCK:
        if not forzar and not DB_MODIFICADA:
            return None
        if not os.path.exists(DB_FILE):
            return None

        cfg = cargar_config_backup()
        max_copias = max(1, int(cfg.get("max_copias", 20)))
        marca_tiempo = datetime.now().strftime("%Y%m%d_%H%M%S")
        nombre_archivo = f"backup_rf_{marca_tiempo}.db"
        ruta_destino = os.path.join(BACKUP_DIR, nombre_archivo)

        src = get_db()
        dst = sqlite3.connect(ruta_destino)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()

        DB_MODIFICADA = False

        copias = sorted(
            glob.glob(os.path.join(BACKUP_DIR, "backup_rf_*.db")),
            key=os.path.getmtime
        )
        while len(copias) > max_copias:
            antigua = copias.pop(0)
            try:
                os.remove(antigua)
            except OSError:
                pass

        return nombre_archivo

def verificar_backup_al_iniciar():
    cfg = cargar_config_backup()
    if not cfg.get("activo", True) or not os.path.exists(DB_FILE):
        return
    copias = sorted(
        glob.glob(os.path.join(BACKUP_DIR, "backup_rf_*.db")),
        key=os.path.getmtime
    )
    if not copias or os.path.getmtime(DB_FILE) > os.path.getmtime(copias[-1]):
        try:
            ejecutar_backup_sqlite(forzar=True)
        except Exception as e:
            print(f"[Backup Inicio Error] {e}")

def hilo_backups_automaticos():
    ultimo_guardado = time.time()
    while True:
        time.sleep(15)
        cfg = cargar_config_backup()
        if not cfg.get("activo", True):
            continue
        intervalo_seg = max(1, int(cfg.get("intervalo_min", 15))) * 60
        if (time.time() - ultimo_guardado) >= intervalo_seg:
            if DB_MODIFICADA:
                try:
                    ejecutar_backup_sqlite(forzar=False)
                except Exception as e:
                    print(f"[Backup Error] {e}")
            ultimo_guardado = time.time()

# --- SINCRONIZACIÓN DE PLANTILLAS EN estados/bbdd Y Estados predeterminados/bbdd ---
def limpiar_nombre_archivo(nombre):
    invalidos = '<>:"/\\|?*'
    limpio = "".join("_" if c in invalidos else c for c in nombre).strip()
    return limpio or "estado_bbdd"

def asegurar_plantilla_predeterminada():
    ruta = os.path.join(PREDET_BBDD_DIR, "Predeterminado.json")
    if os.path.exists(ruta):
        try:
            with open(ruta, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass

    plantilla = {
        "nombre": "Predeterminado",
        "descripcion": "Modelo estándar RF con vínculos bidireccionales",
        "columnas": [
            {
                "nombre": "PRUEBAS Y CÓDIGO",
                "ancho": 260,
                "es_vertical": 0,
                "esquema": [
                    {
                        "id": "sub_p1",
                        "nombre": "Fase",
                        "tipo": "dropdown",
                        "permitir_notas": False,
                        "opciones": [
                            {"label": "CAV+BAL+HIB", "color": "#2563eb", "es_lobby": False, "vinculo": "Código:90"},
                            {"label": "CAV+BAL", "color": "#0284c7", "es_lobby": False, "vinculo": "Código:70"},
                            {"label": "CAV+RAM", "color": "#16a34a", "es_lobby": False, "vinculo": "Código:50"}
                        ]
                    },
                    {
                        "id": "sub_p2",
                        "nombre": "Código",
                        "tipo": "multistate",
                        "permitir_notas": False,
                        "opciones": [
                            {"label": "90", "color": "#475569", "es_lobby": False, "vinculo": "Fase:CAV+BAL+HIB"},
                            {"label": "70", "color": "#ca8a04", "es_lobby": False, "vinculo": "Fase:CAV+BAL"},
                            {"label": "50", "color": "#15803d", "es_lobby": False, "vinculo": "Fase:CAV+RAM"}
                        ]
                    }
                ]
            },
            {
                "nombre": "RT",
                "ancho": 75,
                "es_vertical": 1,
                "esquema": [
                    {
                        "id": "sub_rt",
                        "nombre": "RT",
                        "tipo": "multistate",
                        "permitir_notas": False,
                        "opciones": [
                            {"label": "PENDIENTE", "color": "#94a3b8", "es_lobby": True, "vinculo": ""},
                            {"label": "HECHO!!", "color": "#16a34a", "es_lobby": False, "vinculo": ""},
                            {"label": "FALLO", "color": "#dc2626", "es_lobby": True, "vinculo": ""}
                        ]
                    }
                ]
            },
            {
                "nombre": "IMRA",
                "ancho": 75,
                "es_vertical": 1,
                "esquema": [
                    {
                        "id": "sub_imra",
                        "nombre": "IMRA",
                        "tipo": "multistate",
                        "permitir_notas": False,
                        "opciones": [
                            {"label": "HECHO!!", "color": "#16a34a", "es_lobby": False, "vinculo": ""},
                            {"label": "PENDIENTE", "color": "#94a3b8", "es_lobby": True, "vinculo": ""}
                        ]
                    }
                ]
            },
            {
                "nombre": "SEGUIM. COMENTARIO",
                "ancho": 320,
                "es_vertical": 0,
                "esquema": [
                    {"id": "sub_nota", "nombre": "Seguimiento", "tipo": "text", "permitir_notas": False, "opciones": []}
                ]
            }
        ],
        "muestras": [
            {"sn": "2411", "valores": [{"sub_p1": "CAV+BAL+HIB", "sub_p2": "90"}, {"sub_rt": "HECHO!!"}, {"sub_imra": "HECHO!!"}, {"sub_nota": "Unidad verificada OK"}]},
            {"sn": "2412", "valores": [{"sub_p1": "CAV+BAL", "sub_p2": "70"}, {"sub_rt": "PENDIENTE"}, {"sub_imra": "PENDIENTE"}, {"sub_nota": "Pendiente medida en cámara"}]},
            {"sn": "2413", "valores": [{"sub_p1": "CAV+RAM", "sub_p2": "50"}, {"sub_rt": "FALLO"}, {"sub_imra": "PENDIENTE"}, {"sub_nota": "Revisar ajuste de balun"}]},
            {"sn": "2414", "valores": [{"sub_p1": "CAV+BAL+HIB", "sub_p2": "90"}, {"sub_rt": "HECHO!!"}, {"sub_imra": "PENDIENTE"}, {"sub_nota": ""}]},
            {"sn": "2415", "valores": [{"sub_p1": "CAV+BAL", "sub_p2": "70"}, {"sub_rt": "PENDIENTE"}, {"sub_imra": "PENDIENTE"}, {"sub_nota": ""}]}
        ]
    }
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(plantilla, f, indent=2, ensure_ascii=False)
    return plantilla

def exportar_equipo_a_json_estado(conn, eq_id):
    eq = conn.execute("SELECT * FROM equipos WHERE id = ?", (eq_id,)).fetchone()
    if not eq:
        return None
    cols = conn.execute(
        "SELECT nombre, ancho, es_vertical, esquema_json FROM columnas_config WHERE equipo_id = ? ORDER BY orden ASC, id ASC",
        (eq_id,)
    ).fetchall()
    columnas_fmt = []
    for c in cols:
        columnas_fmt.append({
            "nombre": c["nombre"],
            "ancho": c["ancho"],
            "es_vertical": int(c["es_vertical"] or 0),
            "esquema": json.loads(c["esquema_json"])
        })
    plantilla = {
        "nombre": eq["nombre"],
        "descripcion": eq["descripcion"] or "",
        "actualizado_en": datetime.now().strftime("%d/%m/%Y %H:%M"),
        "columnas": columnas_fmt,
        "muestras": []
    }
    ruta = os.path.join(ESTADOS_BBDD_DIR, f"{limpiar_nombre_archivo(eq['nombre'])}.json")
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(plantilla, f, indent=2, ensure_ascii=False)
    return ruta

def inyectar_plantilla_en_bbdd(conn, plantilla, incluir_muestras=True):
    now = datetime.now().strftime("%d/%m/%Y")
    base_nombre = plantilla.get("nombre", "Predeterminado").strip() or "Predeterminado"

    nombre_final = base_nombre
    contador = 2
    while conn.execute("SELECT 1 FROM equipos WHERE nombre = ?", (nombre_final,)).fetchone():
        nombre_final = f"{base_nombre} ({contador})"
        contador += 1

    max_ord = conn.execute("SELECT COALESCE(MAX(orden), 0) + 1 AS m FROM equipos").fetchone()["m"]
    eq_id = conn.execute(
        "INSERT INTO equipos (nombre, descripcion, creado_en, orden) VALUES (?, ?, ?, ?)",
        (nombre_final, plantilla.get("descripcion", ""), now, max_ord)
    ).lastrowid

    col_ids = []
    for idx, col in enumerate(plantilla.get("columnas", []), start=1):
        cid = conn.execute(
            "INSERT INTO columnas_config (equipo_id, nombre, ancho, orden, es_vertical, esquema_json) VALUES (?, ?, ?, ?, ?, ?)",
            (eq_id, col["nombre"], int(col.get("ancho", 280)), idx, int(col.get("es_vertical", 0)), json.dumps(col["esquema"], ensure_ascii=False))
        ).lastrowid
        col_ids.append(cid)

    if incluir_muestras:
        for m in plantilla.get("muestras", []):
            rid = conn.execute(
                "INSERT INTO registros (equipo_id, numero_serie, fecha_creacion, bloqueado) VALUES (?, ?, ?, 0)",
                (eq_id, m["sn"], now)
            ).lastrowid
            for cid, val_dict in zip(col_ids, m.get("valores", [])):
                conn.execute(
                    "INSERT INTO valores_dinamicos (registro_id, columna_id, datos_json) VALUES (?, ?, ?)",
                    (rid, cid, json.dumps(val_dict, ensure_ascii=False))
                )
    return eq_id

def inyectar_estado_predeterminado(conn, incluir_muestras=True):
    plantilla = asegurar_plantilla_predeterminada()
    return inyectar_plantilla_en_bbdd(conn, plantilla, incluir_muestras=incluir_muestras)

def get_db():
    conn = sqlite3.connect(DB_FILE, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA temp_store=MEMORY;")
    conn.execute("PRAGMA cache_size=-64000;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn

def init_db():
    conn = get_db()
    with conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS equipos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL UNIQUE,
                descripcion TEXT,
                creado_en TEXT,
                orden INTEGER DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS columnas_config (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                equipo_id INTEGER NOT NULL,
                nombre TEXT NOT NULL,
                ancho INTEGER DEFAULT 280,
                orden INTEGER DEFAULT 0,
                es_vertical INTEGER DEFAULT 0,
                esquema_json TEXT NOT NULL,
                FOREIGN KEY(equipo_id) REFERENCES equipos(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS biblioteca_columnas (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL,
                ancho INTEGER DEFAULT 280,
                es_vertical INTEGER DEFAULT 0,
                esquema_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS biblioteca_packs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL UNIQUE,
                columnas_json TEXT NOT NULL,
                creado_en TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS registros (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                equipo_id INTEGER NOT NULL,
                numero_serie TEXT NOT NULL,
                fecha_creacion TEXT NOT NULL,
                bloqueado INTEGER DEFAULT 0,
                FOREIGN KEY(equipo_id) REFERENCES equipos(id) ON DELETE CASCADE,
                UNIQUE(equipo_id, numero_serie)
            );

            CREATE TABLE IF NOT EXISTS valores_dinamicos (
                registro_id INTEGER NOT NULL,
                columna_id INTEGER NOT NULL,
                datos_json TEXT NOT NULL,
                PRIMARY KEY (registro_id, columna_id),
                FOREIGN KEY(registro_id) REFERENCES registros(id) ON DELETE CASCADE,
                FOREIGN KEY(columna_id) REFERENCES columnas_config(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_registros_equipo ON registros(equipo_id);
            CREATE INDEX IF NOT EXISTS idx_valores_reg ON valores_dinamicos(registro_id);
        """)

        eq_info = [r["name"] for r in conn.execute("PRAGMA table_info(equipos)").fetchall()]
        if "orden" not in eq_info:
            conn.execute("ALTER TABLE equipos ADD COLUMN orden INTEGER DEFAULT 0;")
            conn.execute("UPDATE equipos SET orden = id WHERE orden = 0 OR orden IS NULL;")

        cols_info = [r["name"] for r in conn.execute("PRAGMA table_info(columnas_config)").fetchall()]
        if "es_vertical" not in cols_info:
            conn.execute("ALTER TABLE columnas_config ADD COLUMN es_vertical INTEGER DEFAULT 0;")

        bib_info = [r["name"] for r in conn.execute("PRAGMA table_info(biblioteca_columnas)").fetchall()]
        if "es_vertical" not in bib_info:
            conn.execute("ALTER TABLE biblioteca_columnas ADD COLUMN es_vertical INTEGER DEFAULT 0;")

        asegurar_plantilla_predeterminada()
        flag_init = os.path.join(DATA_DIR, ".inicializado")
        if not os.path.exists(flag_init):
            if conn.execute("SELECT COUNT(*) as c FROM equipos").fetchone()["c"] == 0:
                inyectar_estado_predeterminado(conn, incluir_muestras=True)
            with open(flag_init, "w", encoding="utf-8") as f:
                f.write("ok")

    conn.close()
    pna_engine.init_pna_tables()
    word_engine.init_word_tables()

class RequestHandler(http.server.SimpleHTTPRequestHandler):
    def send_json(self, data, status=200):
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def read_json(self):
        length = int(self.headers.get("Content-Length", 0))
        if length == 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def log_message(self, format, *args):
        pass

    def end_headers(self):
        if any(self.path.split("?")[0].endswith(ext) for ext in (".html", ".js", ".css", "/")):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
        super().end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        query = urllib.parse.parse_qs(parsed.query)

        if path == "/api/bootstrap":
            conn = get_db()
            equipos = [dict(r) for r in conn.execute("SELECT * FROM equipos ORDER BY orden ASC, id ASC")]
            biblio = [dict(r) for r in conn.execute("SELECT * FROM biblioteca_columnas ORDER BY id DESC")]
            for b in biblio:
                b["esquema"] = json.loads(b["esquema_json"])
                del b["esquema_json"]

            packs = [dict(r) for r in conn.execute("SELECT * FROM biblioteca_packs ORDER BY id DESC")]
            for p in packs:
                p["columnas"] = json.loads(p["columnas_json"])
                del p["columnas_json"]

            conn.close()
            return self.send_json({"equipos": equipos, "biblioteca": biblio, "packs": packs})

        elif path == "/api/equipo_data":
            equipo_id = int(query.get("equipo_id", [0])[0])
            conn = get_db()
            cols = [dict(r) for r in conn.execute(
                "SELECT * FROM columnas_config WHERE equipo_id = ? ORDER BY orden ASC, id ASC", (equipo_id,)
            )]
            for c in cols:
                c["esquema"] = json.loads(c["esquema_json"])
                del c["esquema_json"]

            regs = [dict(r) for r in conn.execute(
                "SELECT id, numero_serie, fecha_creacion, bloqueado FROM registros WHERE equipo_id = ? ORDER BY id DESC", (equipo_id,)
            )]

            vals = conn.execute("""
                SELECT v.registro_id, v.columna_id, v.datos_json
                FROM valores_dinamicos v
                JOIN registros r ON r.id = v.registro_id
                WHERE r.equipo_id = ?
            """, (equipo_id,)).fetchall()

            mapa_valores = {}
            for v in vals:
                reg_id = v["registro_id"]
                if reg_id not in mapa_valores:
                    mapa_valores[reg_id] = {}
                mapa_valores[reg_id][str(v["columna_id"])] = json.loads(v["datos_json"])

            for r in regs:
                r["valores"] = mapa_valores.get(r["id"], {})

            conn.close()
            return self.send_json({"columnas": cols, "registros": regs})

        elif path == "/api/pna/config":
            return self.send_json(pna_engine.obtener_estado_pna())

        elif path == "/api/word/config":
            return self.send_json(word_engine.obtener_estado_word())

        elif path == "/api/backups":
            cfg = cargar_config_backup()
            archivos = sorted(
                glob.glob(os.path.join(BACKUP_DIR, "backup_rf_*.db")),
                key=os.path.getmtime,
                reverse=True
            )
            lista = []
            for ruta in archivos:
                st = os.stat(ruta)
                lista.append({
                    "archivo": os.path.basename(ruta),
                    "fecha": datetime.fromtimestamp(st.st_mtime).strftime("%d/%m/%Y %H:%M:%S"),
                    "tamano_kb": round(st.st_size / 1024, 1)
                })
            return self.send_json({"config": cfg, "backups": lista})

        elif path == "/api/estados_bbdd/listar":
            plantillas = []
            for tipo, carpeta in (("predeterminado", PREDET_BBDD_DIR), ("personalizado", ESTADOS_BBDD_DIR)):
                for ruta in sorted(glob.glob(os.path.join(carpeta, "*.json"))):
                    try:
                        with open(ruta, "r", encoding="utf-8") as f:
                            data = json.load(f)
                        plantillas.append({
                            "archivo": os.path.basename(ruta),
                            "tipo": tipo,
                            "nombre": data.get("nombre", os.path.splitext(os.path.basename(ruta))[0]),
                            "columnas_count": len(data.get("columnas", [])),
                            "muestras_count": len(data.get("muestras", []))
                        })
                    except Exception:
                        pass
            return self.send_json({"plantillas": plantillas})

        return super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        body = self.read_json()

        if not path.startswith("/api/backups"):
            marcar_db_modificada()

        # --- ENDPOINTS MÓDULO PNA ---
        if path.startswith("/api/pna/"):
            try:
                if path == "/api/pna/select_folder":
                    ruta = pna_engine.seleccionar_carpeta_nativa(body.get("titulo", "Seleccionar Carpeta"))
                    return self.send_json({"ruta": ruta})
                elif path == "/api/pna/scan_folders":
                    return self.send_json(pna_engine.escanear_subcarpetas_origen(
                        body.get("ruta_origen", ""),
                        body.get("ruta_destino", "")
                    ))
                elif path == "/api/pna/save_config":
                    return self.send_json(pna_engine.guardar_config_pna(body))
                elif path == "/api/pna/preset/save":
                    res = pna_engine.guardar_preset_pna(body.get("nombre", ""), body.get("config", {}))
                    return self.send_json(res, 400 if "error" in res else 200)
                elif path == "/api/pna/preset/delete":
                    res = pna_engine.eliminar_preset_pna(body.get("id"))
                    return self.send_json(res, 400 if "error" in res else 200)
                elif path == "/api/pna/preset/export":
                    res = pna_engine.exportar_preset_pna(body.get("id"))
                    return self.send_json(res, 400 if "error" in res else 200)
                elif path == "/api/pna/preset/import":
                    res = pna_engine.importar_preset_pna()
                    return self.send_json(res, 400 if "error" in res else 200)
                elif path == "/api/pna/preset/open_folder":
                    res = pna_engine.abrir_carpeta_estados_pna()
                    return self.send_json(res, 400 if "error" in res else 200)
                elif path == "/api/pna/simulate":
                    res = pna_engine.simular_ingesta(body)
                    return self.send_json(res, 400 if "error" in res else 200)
                elif path == "/api/pna/execute":
                    return self.send_json(pna_engine.ejecutar_lote(body))
                elif path == "/api/pna/rollback":
                    res = pna_engine.deshacer_ultimo_lote()
                    return self.send_json(res, 400 if "error" in res else 200)
            except Exception as e:
                return self.send_json({"error": str(e)}, 500)

        # --- ENDPOINTS MÓDULO GENERADOR WORD ---
        if path.startswith("/api/word/"):
            try:
                if path == "/api/word/select_file":
                    ruta = word_engine.seleccionar_archivo_nativo(
                        body.get("titulo", "Seleccionar Archivo"),
                        body.get("tipo", "ALL")
                    )
                    return self.send_json({"ruta": ruta})
                elif path == "/api/word/select_folder":
                    ruta = pna_engine.seleccionar_carpeta_nativa(body.get("titulo", "Seleccionar Carpeta Destino"))
                    return self.send_json({"ruta": ruta})
                elif path == "/api/word/inspect":
                    res = word_engine.inspeccionar_archivos(
                        body.get("ruta_txt", ""),
                        body.get("ruta_docx", "")
                    )
                    return self.send_json(res, 400 if "error" in res else 200)
                elif path == "/api/word/save_config":
                    return self.send_json(word_engine.guardar_config_word(body))
                elif path == "/api/word/preset/save":
                    res = word_engine.guardar_preset_word(body.get("nombre", ""), body.get("config", {}))
                    return self.send_json(res, 400 if "error" in res else 200)
                elif path == "/api/word/preset/delete":
                    return self.send_json(word_engine.eliminar_preset_word(body.get("id")))
                elif path == "/api/word/preset/export":
                    res = word_engine.exportar_preset_word(body.get("id"))
                    return self.send_json(res, 400 if "error" in res else 200)
                elif path == "/api/word/preset/import":
                    res = word_engine.importar_preset_word()
                    return self.send_json(res, 400 if "error" in res else 200)
                elif path == "/api/word/preset/open_folder":
                    res = word_engine.abrir_carpeta_estados()
                    return self.send_json(res, 400 if "error" in res else 200)
                elif path == "/api/word/simulate":
                    res = word_engine.simular_generacion(body)
                    return self.send_json(res, 400 if "error" in res else 200)
                elif path == "/api/word/generate":
                    res = word_engine.generar_documento_word(body)
                    return self.send_json(res, 400 if "error" in res else 200)
            except Exception as e:
                return self.send_json({"error": str(e)}, 500)

        # --- ENDPOINTS TRAZABILIDAD ---
        conn = get_db()
        now = datetime.now().strftime("%d/%m/%Y")

        try:
            if path == "/api/equipos":
                nombre = body.get("nombre", "").strip()
                if not nombre:
                    return self.send_json({"error": "Nombre vacío"}, 400)
                with conn:
                    max_ord = conn.execute("SELECT COALESCE(MAX(orden), 0) + 1 AS m FROM equipos").fetchone()["m"]
                    cur = conn.execute(
                        "INSERT INTO equipos (nombre, descripcion, creado_en, orden) VALUES (?, ?, ?, ?)",
                        (nombre, body.get("descripcion", ""), now, max_ord)
                    )
                    eq_id = cur.lastrowid
                    exportar_equipo_a_json_estado(conn, eq_id)
                return self.send_json({"id": eq_id, "nombre": nombre, "creado_en": now})

            elif path == "/api/equipos/renombrar":
                eq_id = int(body.get("equipo_id"))
                nuevo_nombre = body.get("nuevo_nombre", "").strip()
                if not nuevo_nombre:
                    return self.send_json({"error": "El nombre no puede estar vacío"}, 400)
                with conn:
                    viejo = conn.execute("SELECT nombre FROM equipos WHERE id = ?", (eq_id,)).fetchone()
                    if not viejo:
                        return self.send_json({"error": "Estado no encontrado"}, 404)
                    ruta_vieja = os.path.join(ESTADOS_BBDD_DIR, f"{limpiar_nombre_archivo(viejo['nombre'])}.json")
                    conn.execute("UPDATE equipos SET nombre = ? WHERE id = ?", (nuevo_nombre, eq_id))
                    if os.path.exists(ruta_vieja) and viejo["nombre"] != nuevo_nombre:
                        try:
                            os.remove(ruta_vieja)
                        except OSError:
                            pass
                    exportar_equipo_a_json_estado(conn, eq_id)
                return self.send_json({"ok": True})

            elif path == "/api/equipos/delete":
                eq_id = int(body.get("equipo_id"))
                with conn:
                    conn.execute("DELETE FROM equipos WHERE id = ?", (eq_id,))
                return self.send_json({"ok": True})

            elif path == "/api/equipos/reordenar":
                orden_ids = body.get("orden_ids", [])
                with conn:
                    for idx, eid in enumerate(orden_ids, start=1):
                        conn.execute("UPDATE equipos SET orden = ? WHERE id = ?", (idx, int(eid)))
                return self.send_json({"ok": True})

            elif path == "/api/equipos/duplicar":
                origen_id = int(body.get("equipo_id"))
                nuevo_nombre = body.get("nuevo_nombre", "").strip()
                copiar_series = bool(body.get("copiar_series", False))
                if not nuevo_nombre:
                    return self.send_json({"error": "Nombre vacío"}, 400)
                with conn:
                    orig = conn.execute("SELECT * FROM equipos WHERE id = ?", (origen_id,)).fetchone()
                    if not orig:
                        return self.send_json({"error": "Modelo origen no encontrado"}, 404)
                    max_ord = conn.execute("SELECT COALESCE(MAX(orden), 0) + 1 AS m FROM equipos").fetchone()["m"]
                    nuevo_id = conn.execute(
                        "INSERT INTO equipos (nombre, descripcion, creado_en, orden) VALUES (?, ?, ?, ?)",
                        (nuevo_nombre, orig["descripcion"] or "", now, max_ord)
                    ).lastrowid

                    cols = conn.execute(
                        "SELECT * FROM columnas_config WHERE equipo_id = ? ORDER BY orden ASC, id ASC",
                        (origen_id,)
                    ).fetchall()
                    mapa_cols = {}
                    for c in cols:
                        nc_id = conn.execute(
                            "INSERT INTO columnas_config (equipo_id, nombre, ancho, orden, es_vertical, esquema_json) VALUES (?, ?, ?, ?, ?, ?)",
                            (nuevo_id, c["nombre"], c["ancho"], c["orden"], int(c["es_vertical"] or 0), c["esquema_json"])
                        ).lastrowid
                        mapa_cols[c["id"]] = nc_id

                    if copiar_series:
                        regs = conn.execute("SELECT * FROM registros WHERE equipo_id = ? ORDER BY id ASC", (origen_id,)).fetchall()
                        for r in regs:
                            nr_id = conn.execute(
                                "INSERT INTO registros (equipo_id, numero_serie, fecha_creacion, bloqueado) VALUES (?, ?, ?, ?)",
                                (nuevo_id, r["numero_serie"], now, r["bloqueado"])
                            ).lastrowid
                            vals = conn.execute("SELECT columna_id, datos_json FROM valores_dinamicos WHERE registro_id = ?", (r["id"],)).fetchall()
                            for v in vals:
                                if v["columna_id"] in mapa_cols:
                                    conn.execute(
                                        "INSERT INTO valores_dinamicos (registro_id, columna_id, datos_json) VALUES (?, ?, ?)",
                                        (nr_id, mapa_cols[v["columna_id"]], v["datos_json"])
                                    )
                    exportar_equipo_a_json_estado(conn, nuevo_id)
                return self.send_json({"ok": True, "equipo_id": nuevo_id})

            elif path == "/api/estado_predeterminado/cargar":
                incluir_muestras = bool(body.get("incluir_muestras", True))
                with conn:
                    nuevo_id = inyectar_estado_predeterminado(conn, incluir_muestras=incluir_muestras)
                return self.send_json({"ok": True, "equipo_id": nuevo_id})

            elif path == "/api/estados_bbdd/sincronizar":
                eq_id = int(body.get("equipo_id"))
                ruta = exportar_equipo_a_json_estado(conn, eq_id)
                return self.send_json({"ok": True, "ruta": ruta})

            elif path == "/api/estados_bbdd/cargar_archivo":
                tipo = body.get("tipo", "personalizado")
                archivo = os.path.basename(body.get("archivo", ""))
                incluir_muestras = bool(body.get("incluir_muestras", True))
                carpeta = PREDET_BBDD_DIR if tipo == "predeterminado" else ESTADOS_BBDD_DIR
                ruta = os.path.join(carpeta, archivo)
                if not os.path.exists(ruta):
                    return self.send_json({"error": "Archivo de estado no encontrado"}, 404)
                with open(ruta, "r", encoding="utf-8") as f:
                    plantilla = json.load(f)
                with conn:
                    nuevo_id = inyectar_plantilla_en_bbdd(conn, plantilla, incluir_muestras=incluir_muestras)
                return self.send_json({"ok": True, "equipo_id": nuevo_id})

            elif path == "/api/registros/lote":
                eq_id = int(body.get("equipo_id"))
                series_directas = body.get("series")
                series_generadas = []

                if isinstance(series_directas, list):
                    series_generadas = [str(s).strip() for s in series_directas if str(s).strip()]
                else:
                    raw_input = str(body.get("input") or "").strip()
                    if not raw_input:
                        return self.send_json({"error": "Debes indicar al menos un Número de Serie o rango."}, 400)

                    if "-" in raw_input and "," not in raw_input:
                        partes = raw_input.rsplit("-", 1)
                        prefijo_parte = partes[0].strip()
                        fin_str = partes[1].strip()

                        idx = len(prefijo_parte) - 1
                        while idx >= 0 and prefijo_parte[idx].isdigit():
                            idx -= 1
                        prefijo_texto = prefijo_parte[:idx+1]
                        inicio_str = prefijo_parte[idx+1:]

                        if inicio_str.isdigit() and fin_str.isdigit():
                            inicio = int(inicio_str)
                            fin = int(fin_str)
                            padding = len(inicio_str)
                            if fin < inicio:
                                return self.send_json({"error": f"Rango inválido: el inicio ({inicio}) es mayor que el fin ({fin})."}, 400)
                            if (fin - inicio) > 25000:
                                return self.send_json({"error": "El rango supera el máximo permitido de 25.000 series por lote."}, 400)
                            for n in range(inicio, fin + 1):
                                num_fmt = str(n).zfill(padding) if len(inicio_str) > 1 and inicio_str.startswith("0") else str(n)
                                series_generadas.append(f"{prefijo_texto}{num_fmt}")

                    if not series_generadas:
                        series_generadas = [s.strip() for s in raw_input.split(",") if s.strip()]

                with conn:
                    conn.executemany(
                        "INSERT OR IGNORE INTO registros (equipo_id, numero_serie, fecha_creacion, bloqueado) VALUES (?, ?, ?, 0)",
                        [(eq_id, s, now) for s in series_generadas]
                    )
                return self.send_json({"insertados": len(series_generadas)})

            elif path == "/api/registros/lote_accion":
                reg_ids = [int(x) for x in body.get("registro_ids", [])]
                accion = body.get("accion", "")
                if not reg_ids:
                    return self.send_json({"ok": True, "afectados": 0})
                with conn:
                    if accion == "bloquear":
                        conn.executemany("UPDATE registros SET bloqueado = 1 WHERE id = ?", [(rid,) for rid in reg_ids])
                    elif accion == "desbloquear":
                        conn.executemany("UPDATE registros SET bloqueado = 0 WHERE id = ?", [(rid,) for rid in reg_ids])
                    elif accion == "eliminar":
                        conn.executemany("DELETE FROM registros WHERE id = ?", [(rid,) for rid in reg_ids])
                    elif accion == "estado":
                        cambios_por_col = body.get("cambios_por_col", {})
                        for rid in reg_ids:
                            row_lock = conn.execute("SELECT bloqueado FROM registros WHERE id = ?", (rid,)).fetchone()
                            if not row_lock or row_lock["bloqueado"]:
                                continue
                            for col_id_str, sub_updates in cambios_por_col.items():
                                cid = int(col_id_str)
                                prev_row = conn.execute(
                                    "SELECT datos_json FROM valores_dinamicos WHERE registro_id = ? AND columna_id = ?",
                                    (rid, cid)
                                ).fetchone()
                                actual = json.loads(prev_row["datos_json"]) if prev_row else {}
                                if not isinstance(actual, dict):
                                    actual = {}
                                for sub_id, val_obj in sub_updates.items():
                                    prev_sub = actual.get(sub_id)
                                    prev_nota = prev_sub.get("nota", "") if isinstance(prev_sub, dict) else ""
                                    actual[sub_id] = {
                                        "valor": val_obj["valor"],
                                        "fecha": val_obj["fecha"],
                                        "nota": prev_nota
                                    }
                                conn.execute("""
                                    INSERT INTO valores_dinamicos (registro_id, columna_id, datos_json)
                                    VALUES (?, ?, ?)
                                    ON CONFLICT(registro_id, columna_id) DO UPDATE SET datos_json = excluded.datos_json
                                """, (rid, cid, json.dumps(actual, ensure_ascii=False)))
                return self.send_json({"ok": True, "afectados": len(reg_ids)})

            elif path == "/api/valores/guardar":
                reg_id = int(body["registro_id"])
                col_id = int(body["columna_id"])
                datos_str = json.dumps(body["datos"], ensure_ascii=False)
                with conn:
                    conn.execute("""
                        INSERT INTO valores_dinamicos (registro_id, columna_id, datos_json)
                        VALUES (?, ?, ?)
                        ON CONFLICT(registro_id, columna_id) DO UPDATE SET datos_json = excluded.datos_json
                    """, (reg_id, col_id, datos_str))
                return self.send_json({"ok": True})

            elif path == "/api/registros/bloquear":
                reg_id = int(body["registro_id"])
                bloqueado = 1 if body["bloqueado"] else 0
                with conn:
                    conn.execute("UPDATE registros SET bloqueado = ? WHERE id = ?", (bloqueado, reg_id))
                return self.send_json({"ok": True, "bloqueado": bloqueado})

            elif path == "/api/registros/duplicar":
                reg_id = int(body["registro_id"])
                nuevo_ns = body["nuevo_ns"].strip()
                with conn:
                    orig = conn.execute("SELECT * FROM registros WHERE id = ?", (reg_id,)).fetchone()
                    if not orig:
                        return self.send_json({"error": "Original no existe"}, 404)
                    cur = conn.execute(
                        "INSERT INTO registros (equipo_id, numero_serie, fecha_creacion, bloqueado) VALUES (?, ?, ?, 0)",
                        (orig["equipo_id"], nuevo_ns, now)
                    )
                    nuevo_id = cur.lastrowid
                    vals = conn.execute("SELECT columna_id, datos_json FROM valores_dinamicos WHERE registro_id = ?", (reg_id,)).fetchall()
                    for v in vals:
                        conn.execute("INSERT INTO valores_dinamicos (registro_id, columna_id, datos_json) VALUES (?, ?, ?)",
                                     (nuevo_id, v["columna_id"], v["datos_json"]))
                return self.send_json({"ok": True, "nuevo_id": nuevo_id})

            elif path == "/api/registros/eliminar":
                reg_id = int(body["registro_id"])
                with conn:
                    conn.execute("DELETE FROM registros WHERE id = ?", (reg_id,))
                return self.send_json({"ok": True})

            elif path == "/api/columnas/guardar":
                eq_id = int(body["equipo_id"])
                col_id = body.get("id")
                nombre = body["nombre"].strip()
                ancho = int(body.get("ancho", 280))
                es_vertical = int(body.get("es_vertical", 0))
                esquema = json.dumps(body["esquema"], ensure_ascii=False)

                with conn:
                    if col_id:
                        conn.execute("UPDATE columnas_config SET nombre=?, ancho=?, es_vertical=?, esquema_json=? WHERE id=?",
                                     (nombre, ancho, es_vertical, esquema, int(col_id)))
                    else:
                        max_ord = conn.execute("SELECT COALESCE(MAX(orden), 0) + 1 AS m FROM columnas_config WHERE equipo_id=?", (eq_id,)).fetchone()["m"]
                        conn.execute("INSERT INTO columnas_config (equipo_id, nombre, ancho, orden, es_vertical, esquema_json) VALUES (?, ?, ?, ?, ?, ?)",
                                     (eq_id, nombre, ancho, max_ord, es_vertical, esquema))
                    exportar_equipo_a_json_estado(conn, eq_id)
                return self.send_json({"ok": True})

            elif path == "/api/columnas/reordenar":
                orden_ids = body["orden_ids"]
                with conn:
                    for idx, cid in enumerate(orden_ids):
                        conn.execute("UPDATE columnas_config SET orden = ? WHERE id = ?", (idx + 1, int(cid)))
                    if orden_ids:
                        row_eq = conn.execute("SELECT equipo_id FROM columnas_config WHERE id = ?", (int(orden_ids[0]),)).fetchone()
                        if row_eq:
                            exportar_equipo_a_json_estado(conn, row_eq["equipo_id"])
                return self.send_json({"ok": True})

            elif path == "/api/columnas/eliminar":
                col_id = int(body["columna_id"])
                with conn:
                    row_eq = conn.execute("SELECT equipo_id FROM columnas_config WHERE id = ?", (col_id,)).fetchone()
                    conn.execute("DELETE FROM columnas_config WHERE id = ?", (col_id,))
                    if row_eq:
                        exportar_equipo_a_json_estado(conn, row_eq["equipo_id"])
                return self.send_json({"ok": True})

            elif path == "/api/biblioteca/guardar":
                nombre = body["nombre"].strip()
                ancho = int(body.get("ancho", 280))
                es_vertical = int(body.get("es_vertical", 0))
                esquema = json.dumps(body["esquema"], ensure_ascii=False)
                with conn:
                    conn.execute("INSERT INTO biblioteca_columnas (nombre, ancho, es_vertical, esquema_json) VALUES (?, ?, ?, ?)",
                                 (nombre, ancho, es_vertical, esquema))
                return self.send_json({"ok": True})

            elif path == "/api/biblioteca/inyectar":
                eq_id = int(body["equipo_id"])
                bib_id = int(body["biblioteca_id"])
                with conn:
                    plantilla = conn.execute("SELECT * FROM biblioteca_columnas WHERE id = ?", (bib_id,)).fetchone()
                    max_ord = conn.execute("SELECT COALESCE(MAX(orden), 0) + 1 AS m FROM columnas_config WHERE equipo_id=?", (eq_id,)).fetchone()["m"]
                    conn.execute("INSERT INTO columnas_config (equipo_id, nombre, ancho, orden, es_vertical, esquema_json) VALUES (?, ?, ?, ?, ?, ?)",
                                 (eq_id, plantilla["nombre"], plantilla["ancho"], max_ord, int(plantilla["es_vertical"] or 0), plantilla["esquema_json"]))
                    exportar_equipo_a_json_estado(conn, eq_id)
                return self.send_json({"ok": True})

            elif path == "/api/biblioteca/eliminar":
                bib_id = int(body["biblioteca_id"])
                with conn:
                    conn.execute("DELETE FROM biblioteca_columnas WHERE id = ?", (bib_id,))
                return self.send_json({"ok": True})

            elif path == "/api/packs/guardar":
                nombre = body.get("nombre", "").strip()
                columnas = body.get("columnas", [])
                if not nombre:
                    return self.send_json({"error": "Nombre de pack vacío"}, 400)
                with conn:
                    conn.execute("""
                        INSERT INTO biblioteca_packs (nombre, columnas_json, creado_en)
                        VALUES (?, ?, ?)
                        ON CONFLICT(nombre) DO UPDATE SET columnas_json = excluded.columnas_json, creado_en = excluded.creado_en
                    """, (nombre, json.dumps(columnas, ensure_ascii=False), now))
                return self.send_json({"ok": True})

            elif path == "/api/packs/inyectar":
                eq_id = int(body["equipo_id"])
                pack_id = int(body["pack_id"])
                reemplazar = bool(body.get("reemplazar", False))
                with conn:
                    pack_row = conn.execute("SELECT * FROM biblioteca_packs WHERE id = ?", (pack_id,)).fetchone()
                    if not pack_row:
                        return self.send_json({"error": "Pack no encontrado"}, 404)
                    cols_pack = json.loads(pack_row["columnas_json"])
                    if reemplazar:
                        conn.execute("DELETE FROM columnas_config WHERE equipo_id = ?", (eq_id,))
                    max_ord = conn.execute("SELECT COALESCE(MAX(orden), 0) AS m FROM columnas_config WHERE equipo_id=?", (eq_id,)).fetchone()["m"]
                    for idx, c in enumerate(cols_pack):
                        conn.execute(
                            "INSERT INTO columnas_config (equipo_id, nombre, ancho, orden, es_vertical, esquema_json) VALUES (?, ?, ?, ?, ?, ?)",
                            (eq_id, c["nombre"], int(c.get("ancho", 280)), max_ord + idx + 1, int(c.get("es_vertical", 0)), json.dumps(c["esquema"], ensure_ascii=False))
                        )
                    exportar_equipo_a_json_estado(conn, eq_id)
                return self.send_json({"ok": True})

            elif path == "/api/packs/eliminar":
                pack_id = int(body["pack_id"])
                with conn:
                    conn.execute("DELETE FROM biblioteca_packs WHERE id = ?", (pack_id,))
                return self.send_json({"ok": True})

            elif path == "/api/backups/config":
                cfg = cargar_config_backup()
                cfg["activo"] = bool(body.get("activo", True))
                cfg["intervalo_min"] = max(1, min(1440, int(body.get("intervalo_min", 15))))
                cfg["max_copias"] = max(1, min(200, int(body.get("max_copias", 20))))
                guardar_config_backup(cfg)
                return self.send_json({"ok": True, "config": cfg})

            elif path == "/api/backups/ahora":
                nombre = ejecutar_backup_sqlite(forzar=True)
                return self.send_json({"ok": True, "archivo": nombre})

            elif path == "/api/backups/restaurar":
                archivo = os.path.basename(body.get("archivo", ""))
                ruta_backup = os.path.join(BACKUP_DIR, archivo)
                if not archivo.startswith("backup_rf_") or not os.path.exists(ruta_backup):
                    return self.send_json({"error": "Archivo de copia no válido"}, 400)
                conn.close()
                ejecutar_backup_sqlite(forzar=True)
                with BACKUP_LOCK:
                    src = sqlite3.connect(ruta_backup)
                    dst = get_db()
                    try:
                        src.backup(dst)
                    finally:
                        dst.close()
                        src.close()
                return self.send_json({"ok": True})

        except sqlite3.IntegrityError as e:
            return self.send_json({"error": "Registro duplicado: " + str(e)}, 400)
        except Exception as e:
            return self.send_json({"error": str(e)}, 500)
        finally:
            try:
                conn.close()
            except Exception:
                pass

class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True

def lanzar_ventana_individual():
    time.sleep(0.8)
    perfil_app = os.path.join(tempfile.gettempdir(), "RF_TRACE_App_Profile")
    try:
        proceso = subprocess.Popen([
            "cmd", "/c", "start", "/wait", "msedge",
            f"--app=http://localhost:{PORT}",
            f"--user-data-dir={perfil_app}"
        ])
        proceso.wait()
        os._exit(0)
    except Exception:
        import webbrowser
        webbrowser.open(f"http://localhost:{PORT}")

def puerto_en_uso(puerto):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        return s.connect_ex(("127.0.0.1", puerto)) == 0

if __name__ == "__main__":
    os.chdir(BASE_DIR)

    if puerto_en_uso(PORT):
        if getattr(sys, "frozen", False):
            import ctypes
            ctypes.windll.user32.MessageBoxW(
                0,
                f"RF-TRACE ya está abierto en http://localhost:{PORT}.\n\nSi quieres abrir otra versión, ejecuta primero DETENER SERVIDOR.bat.",
                "RF-TRACE ya en ejecución",
                0x30
            )
        sys.exit(0)

    init_db()
    verificar_backup_al_iniciar()
    threading.Thread(target=hilo_backups_automaticos, daemon=True).start()
    server = ThreadedHTTPServer(("127.0.0.1", PORT), RequestHandler)
    print(f"Servidor Industrial RF-TRACE activo en http://localhost:{PORT}")

    if getattr(sys, "frozen", False):
        threading.Thread(target=lanzar_ventana_individual, daemon=True).start()

    server.serve_forever()