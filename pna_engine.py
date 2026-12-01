import os
import sys
import re
import json
import shutil
import sqlite3
import queue
import threading
from pathlib import Path
from datetime import datetime

BASE_DIR = Path(sys.executable).parent if getattr(sys, "frozen", False) else Path(__file__).resolve().parent
DB_FILE = str(BASE_DIR / "datos" / "pna_carpetas.db")

FORMATOS_FECHA = {
    "DDMMYY": "%d%m%y",
    "DDMMYYYY": "%d%m%Y",
    "YYYYMMDD": "%Y%m%d",
    "YYMMDD": "%y%m%d",
    "DD-MM-YY": "%d-%m-%y",
    "DD_MM_YY": "%d_%m_%y"
}


def get_pna_db():
    Path(DB_FILE).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_FILE, timeout=10, check_same_thread=False)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.row_factory = sqlite3.Row
    return conn


_TK_QUEUE = queue.Queue()
_TK_THREAD = None
_TK_INIT_LOCK = threading.Lock()


def _tk_worker_loop():
    while True:
        fn, res_q = _TK_QUEUE.get()
        try:
            res_q.put((True, fn()))
        except Exception as exc:
            res_q.put((False, exc))
        finally:
            _TK_QUEUE.task_done()


def ejecutar_dialogo_tk(fn):
    """Ejecuta cualquier diálogo tkinter siempre en el mismo hilo dedicado para evitar bloqueos en Windows."""
    global _TK_THREAD
    with _TK_INIT_LOCK:
        if _TK_THREAD is None or not _TK_THREAD.is_alive():
            _TK_THREAD = threading.Thread(target=_tk_worker_loop, name="RFTraceTkWorker", daemon=True)
            _TK_THREAD.start()
    res_q = queue.Queue(maxsize=1)
    _TK_QUEUE.put((fn, res_q))
    ok, payload = res_q.get()
    if not ok:
        raise payload
    return payload


def crear_grafo_por_defecto_fusion():
    """Perfil 1: Estándar AD + GAIN (Fusión Clásica)."""
    return {
        "nodes": [
            {
                "id": "n1",
                "type": "SOURCE_STRUCTURED",
                "x": 40,
                "y": 70,
                "data": {
                    "ruta_origen": "",
                    "modo_lectura": "CATEGORIAS_Y_NS",
                    "subcarpetas": "AD, GAIN"
                }
            },
            {
                "id": "n2",
                "type": "FILTER_EXT",
                "x": 340,
                "y": 70,
                "data": {
                    "extensiones": ".png, .jpg, .s1p, .s2p, .s3p, .s4p, .prn"
                }
            },
            {
                "id": "n3",
                "type": "TRANSFORM_EXTRACT",
                "x": 640,
                "y": 70,
                "data": {
                    "origen_ns": "AUTO_VALIDATE",
                    "delimitador": "_",
                    "indice": 0
                }
            },
            {
                "id": "n4",
                "type": "TRANSFORM_NAME",
                "x": 940,
                "y": 70,
                "data": {
                    "plantilla": "{NS}_{FECHA}{EXT}",
                    "reglas_carpeta": [
                        {"carpeta": "AD", "plantilla": "adapt_123456_{NS}_{FECHA}{EXT}"},
                        {"carpeta": "GAIN", "plantilla": "GAIN_123456_{NS}_{FECHA}{EXT}"}
                    ],
                    "unificar_carpeta_par": False,
                    "patron_carpeta_par": "{NS}_{FECHA}",
                    "buscar_str": "",
                    "reemplazar_str": ""
                }
            },
            {
                "id": "n5",
                "type": "OUTPUT_DEST",
                "x": 1270,
                "y": 70,
                "data": {
                    "ruta_destino": "",
                    "subcarpeta_patron": "{NS}\\{TIPO}",
                    "agrupar_por_stem": True,
                    "accion": "COPY",
                    "colision": "RENAME"
                }
            }
        ],
        "edges": [
            {"id": "e1", "from": "n1", "outPort": "out", "to": "n2", "inPort": "in"},
            {"id": "e2", "from": "n2", "outPort": "out", "to": "n3", "inPort": "in"},
            {"id": "e3", "from": "n3", "outPort": "out", "to": "n4", "inPort": "in"},
            {"id": "e4", "from": "n4", "outPort": "out", "to": "n5", "inPort": "in"}
        ]
    }


def crear_grafo_hibrido_ad_gain_lr():
    """Perfil 2: Híbrido AD + GAIN con Polaridad L/R (Carpeta Unificada en GAIN)."""
    return {
        "nodes": [
            {
                "id": "n1",
                "type": "SOURCE_STRUCTURED",
                "x": 25,
                "y": 120,
                "data": {"ruta_origen": "", "modo_lectura": "CATEGORIAS_Y_NS", "subcarpetas": "AD, GAIN"}
            },
            {
                "id": "n2",
                "type": "FILTER_EXT",
                "x": 305,
                "y": 120,
                "data": {"extensiones": ".png, .jpg, .s1p, .s2p, .s3p, .s4p, .prn"}
            },
            {
                "id": "n3",
                "type": "TRANSFORM_EXTRACT",
                "x": 585,
                "y": 120,
                "data": {"origen_ns": "AUTO_VALIDATE", "delimitador": "_", "indice": 0}
            },
            {
                "id": "n4",
                "type": "ROUTER_FOLDER",
                "x": 865,
                "y": 120,
                "data": {
                    "salidas": [
                        {"port": "out_dir_ad", "carpeta": "AD"},
                        {"port": "out_dir_gain", "carpeta": "GAIN"}
                    ]
                }
            },
            {
                "id": "n5",
                "type": "ROUTER_TEXT",
                "x": 1155,
                "y": 40,
                "data": {
                    "unificar_subcarpeta_lr": True,
                    "patron_subcarpeta_comun": "{NS}_{FECHA}",
                    "salidas": [
                        {"port": "out_txt_l", "texto": "_L_"},
                        {"port": "out_txt_r", "texto": "_R_"}
                    ]
                }
            },
            {
                "id": "n6",
                "type": "TRANSFORM_NAME",
                "x": 1455,
                "y": 15,
                "data": {
                    "plantilla": "GAIN_L_111111_{NS}_{FECHA}{EXT}",
                    "reglas_carpeta": [],
                    "unificar_carpeta_par": True,
                    "patron_carpeta_par": "{NS}_{FECHA}",
                    "buscar_str": "",
                    "reemplazar_str": ""
                }
            },
            {
                "id": "n7",
                "type": "TRANSFORM_NAME",
                "x": 1455,
                "y": 235,
                "data": {
                    "plantilla": "GAIN_R_222222_{NS}_{FECHA}{EXT}",
                    "reglas_carpeta": [],
                    "unificar_carpeta_par": True,
                    "patron_carpeta_par": "{NS}_{FECHA}",
                    "buscar_str": "",
                    "reemplazar_str": ""
                }
            },
            {
                "id": "n8",
                "type": "TRANSFORM_NAME",
                "x": 1455,
                "y": 455,
                "data": {
                    "plantilla": "adapt_123456_{NS}_{FECHA}{EXT}",
                    "reglas_carpeta": [],
                    "unificar_carpeta_par": False,
                    "patron_carpeta_par": "{NS}_{FECHA}",
                    "buscar_str": "",
                    "reemplazar_str": ""
                }
            },
            {
                "id": "n9",
                "type": "OUTPUT_DEST",
                "x": 1790,
                "y": 210,
                "data": {
                    "ruta_destino": "",
                    "subcarpeta_patron": "{NS}\\{TIPO}",
                    "agrupar_por_stem": True,
                    "accion": "COPY",
                    "colision": "RENAME"
                }
            },
            {
                "id": "n10",
                "type": "NOTE_NODE",
                "x": 25,
                "y": 370,
                "data": {
                    "titulo": "Guía: Híbrido AD + GAIN (L/R)",
                    "texto": "1. Router Carpeta separa AD y GAIN.\n2. GAIN pasa al Router L/R hacia los bloques 1 y 2.\n3. AD va directo al bloque 3.\n4. L y R se guardan juntos en {NS}\\GAIN\\{NS}_{FECHA}.",
                    "estado_vista": "EXPANDED",
                    "ancho_px": 330,
                    "alto_px": 210,
                    "pdf_nombre": "",
                    "pdf_data_url": ""
                }
            }
        ],
        "edges": [
            {"id": "e1", "from": "n1", "outPort": "out", "to": "n2", "inPort": "in"},
            {"id": "e2", "from": "n2", "outPort": "out", "to": "n3", "inPort": "in"},
            {"id": "e3", "from": "n3", "outPort": "out", "to": "n4", "inPort": "in"},
            {"id": "e4", "from": "n4", "outPort": "out_dir_gain", "to": "n5", "inPort": "in"},
            {"id": "e5", "from": "n5", "outPort": "out_txt_l", "to": "n6", "inPort": "in"},
            {"id": "e6", "from": "n5", "outPort": "out_txt_r", "to": "n7", "inPort": "in"},
            {"id": "e7", "from": "n4", "outPort": "out_dir_ad", "to": "n8", "inPort": "in"},
            {"id": "e8", "from": "n6", "outPort": "out", "to": "n9", "inPort": "in"},
            {"id": "e9", "from": "n7", "outPort": "out", "to": "n9", "inPort": "in"},
            {"id": "e10", "from": "n8", "outPort": "out", "to": "n9", "inPort": "in"}
        ]
    }


def crear_grafo_monocarpeta_lr():
    """Perfil 3: Monocarpeta Polaridad L/R Directa."""
    return {
        "nodes": [
            {"id": "n1", "type": "SOURCE_SIMPLE", "x": 35, "y": 110, "data": {"ruta_origen": "", "incluir_subcarpetas": True}},
            {"id": "n2", "type": "FILTER_EXT", "x": 320, "y": 110, "data": {"extensiones": ".png, .jpg, .s1p, .s2p, .s3p, .s4p, .prn"}},
            {"id": "n3", "type": "TRANSFORM_EXTRACT", "x": 605, "y": 110, "data": {"origen_ns": "FILENAME", "delimitador": "_", "indice": 0}},
            {"id": "n4", "type": "ROUTER_TEXT", "x": 890, "y": 100, "data": {"unificar_subcarpeta_lr": True, "patron_subcarpeta_comun": "{NS}_{FECHA}", "salidas": [{"port": "out_txt_l", "texto": "_L_"}, {"port": "out_txt_r", "texto": "_R_"}]}},
            {"id": "n5", "type": "TRANSFORM_NAME", "x": 1200, "y": 30, "data": {"plantilla": "POL_L_{NS}_{FECHA}{EXT}", "reglas_carpeta": [], "unificar_carpeta_par": True, "patron_carpeta_par": "{NS}_{FECHA}", "buscar_str": "", "reemplazar_str": ""}},
            {"id": "n6", "type": "TRANSFORM_NAME", "x": 1200, "y": 250, "data": {"plantilla": "POL_R_{NS}_{FECHA}{EXT}", "reglas_carpeta": [], "unificar_carpeta_par": True, "patron_carpeta_par": "{NS}_{FECHA}", "buscar_str": "", "reemplazar_str": ""}},
            {"id": "n7", "type": "OUTPUT_DEST", "x": 1530, "y": 115, "data": {"ruta_destino": "", "subcarpeta_patron": "{NS}", "agrupar_por_stem": True, "accion": "COPY", "colision": "RENAME"}}
        ],
        "edges": [
            {"id": "e1", "from": "n1", "outPort": "out", "to": "n2", "inPort": "in"},
            {"id": "e2", "from": "n2", "outPort": "out", "to": "n3", "inPort": "in"},
            {"id": "e3", "from": "n3", "outPort": "out", "to": "n4", "inPort": "in"},
            {"id": "e4", "from": "n4", "outPort": "out_txt_l", "to": "n5", "inPort": "in"},
            {"id": "e5", "from": "n4", "outPort": "out_txt_r", "to": "n6", "inPort": "in"},
            {"id": "e6", "from": "n5", "outPort": "out", "to": "n7", "inPort": "in"},
            {"id": "e7", "from": "n6", "outPort": "out", "to": "n7", "inPort": "in"}
        ]
    }


def crear_grafo_por_defecto_simple():
    """Perfil 4: Carpeta Única Rápida (Archivos Sueltos)."""
    return {
        "nodes": [
            {"id": "n1", "type": "SOURCE_SIMPLE", "x": 50, "y": 110, "data": {"ruta_origen": "", "incluir_subcarpetas": True}},
            {"id": "n2", "type": "FILTER_EXT", "x": 350, "y": 110, "data": {"extensiones": ".png, .jpg, .s1p, .s2p, .s3p, .s4p, .prn, .csv, .txt"}},
            {"id": "n3", "type": "TRANSFORM_EXTRACT", "x": 650, "y": 110, "data": {"origen_ns": "FILENAME", "delimitador": "_", "indice": 0}},
            {"id": "n4", "type": "TRANSFORM_NAME", "x": 950, "y": 110, "data": {"plantilla": "{NS}_{FECHA}{EXT}", "reglas_carpeta": [], "unificar_carpeta_par": False, "patron_carpeta_par": "{NS}_{FECHA}", "buscar_str": "", "reemplazar_str": ""}},
            {"id": "n5", "type": "OUTPUT_DEST", "x": 1270, "y": 110, "data": {"ruta_destino": "", "subcarpeta_patron": "{NS}", "agrupar_por_stem": False, "accion": "COPY", "colision": "RENAME"}}
        ],
        "edges": [
            {"id": "e1", "from": "n1", "outPort": "out", "to": "n2", "inPort": "in"},
            {"id": "e2", "from": "n2", "outPort": "out", "to": "n3", "inPort": "in"},
            {"id": "e3", "from": "n3", "outPort": "out", "to": "n4", "inPort": "in"},
            {"id": "e4", "from": "n4", "outPort": "out", "to": "n5", "inPort": "in"}
        ]
    }


def crear_grafo_separador_multimedia():
    """Perfil 5: Separador Multimedia (Gráficos PNG vs Datos S2P/PRN)."""
    return {
        "nodes": [
            {"id": "n1", "type": "SOURCE_SIMPLE", "x": 40, "y": 120, "data": {"ruta_origen": "", "incluir_subcarpetas": True}},
            {"id": "n2", "type": "TRANSFORM_EXTRACT", "x": 330, "y": 120, "data": {"origen_ns": "FILENAME", "delimitador": "_", "indice": 0}},
            {"id": "n3", "type": "TRANSFORM_NAME", "x": 620, "y": 120, "data": {"plantilla": "{NS}_{FECHA}{EXT}", "reglas_carpeta": [], "unificar_carpeta_par": False, "patron_carpeta_par": "{NS}_{FECHA}", "buscar_str": "", "reemplazar_str": ""}},
            {"id": "n4", "type": "ROUTER_TYPE", "x": 940, "y": 120, "data": {}},
            {"id": "n5", "type": "OUTPUT_DEST", "x": 1240, "y": 35, "data": {"ruta_destino": "", "subcarpeta_patron": "{NS}\\Graficos", "agrupar_por_stem": False, "accion": "COPY", "colision": "RENAME"}},
            {"id": "n6", "type": "OUTPUT_DEST", "x": 1240, "y": 245, "data": {"ruta_destino": "", "subcarpeta_patron": "{NS}\\Mediciones", "agrupar_por_stem": False, "accion": "COPY", "colision": "RENAME"}}
        ],
        "edges": [
            {"id": "e1", "from": "n1", "outPort": "out", "to": "n2", "inPort": "in"},
            {"id": "e2", "from": "n2", "outPort": "out", "to": "n3", "inPort": "in"},
            {"id": "e3", "from": "n3", "outPort": "out", "to": "n4", "inPort": "in"},
            {"id": "e4", "from": "n4", "outPort": "out_img", "to": "n5", "inPort": "in"},
            {"id": "e5", "from": "n4", "outPort": "out_data", "to": "n6", "inPort": "in"}
        ]
    }


PERFILES_POR_DEFECTO = [
    (
        "Perfil 1 — Estándar AD + GAIN (Fusión Clásica)",
        "Lee carpetas estructuradas AD y GAIN, valida el {NS} contra la carpeta, aplica nombres condicionales según sea AD o GAIN y los guarda en {NS}\\{TIPO}.",
        crear_grafo_por_defecto_fusion
    ),
    (
        "Perfil 2 — Híbrido AD + GAIN con Polaridad L/R (Carpeta Unificada)",
        "Separa AD y GAIN con el Enrutador por Carpeta; envía GAIN al Enrutador L/R hacia dos bloques de nombre distintos, envía AD a un 3er bloque, y junta L y R en la misma subcarpeta {NS}_{FECHA}.",
        crear_grafo_hibrido_ad_gain_lr
    ),
    (
        "Perfil 3 — Monocarpeta Polaridad L/R Directa",
        "Lee una carpeta simple sin subcarpetas AD/GAIN, separa archivos por _L_ y _R_, asigna códigos propios a cada polaridad y los agrupa juntos por {NS}_{FECHA}.",
        crear_grafo_monocarpeta_lr
    ),
    (
        "Perfil 4 — Carpeta Única Rápida (Archivos Sueltos)",
        "Ideal para memorias USB con archivos sueltos: extrae el {NS} directamente del nombre del archivo, renombra con fecha y clasifica en carpetas por {NS}.",
        crear_grafo_por_defecto_simple
    ),
    (
        "Perfil 5 — Separador Multimedia (Gráficos PNG vs Datos S2P/PRN)",
        "Divide automáticamente las capturas de imagen (.png, .jpg) y los archivos de datos de RF (.s2p, .prn) guardándolos en subcarpetas separadas (Graficos y Mediciones).",
        crear_grafo_separador_multimedia
    )
]

# ============================================================================
# GESTIÓN DE ESTADOS INDIVIDUALES (.json) PARA CARPETAS PNA
# - Tus estados activos:     <BASE_DIR>/estados/carpetas/
# - Plantillas base fábrica: <BASE_DIR>/Estados predeterminados/carpetas/
# ============================================================================
ESTADOS_ROOT_DIR = BASE_DIR / "estados"
ESTADOS_BBDD_DIR = ESTADOS_ROOT_DIR / "bbdd"
ESTADOS_WORD_DIR = ESTADOS_ROOT_DIR / "informes"
ESTADOS_PNA_DIR  = ESTADOS_ROOT_DIR / "carpetas"

ESTADOS_PRED_ROOT_DIR = BASE_DIR / "Estados predeterminados"
ESTADOS_PRED_BBDD_DIR = ESTADOS_PRED_ROOT_DIR / "bbdd"
ESTADOS_PRED_WORD_DIR = ESTADOS_PRED_ROOT_DIR / "informes"
ESTADOS_PRED_PNA_DIR  = ESTADOS_PRED_ROOT_DIR / "carpetas"


def asegurar_carpetas_estados_pna():
    for d in (
        ESTADOS_BBDD_DIR, ESTADOS_WORD_DIR, ESTADOS_PNA_DIR,
        ESTADOS_PRED_BBDD_DIR, ESTADOS_PRED_WORD_DIR, ESTADOS_PRED_PNA_DIR
    ):
        d.mkdir(parents=True, exist_ok=True)
    return ESTADOS_PNA_DIR


def init_pna_tables():
    conn = get_pna_db()
    with conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS pna_config (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                config_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS pna_presets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL UNIQUE,
                config_json TEXT NOT NULL,
                creado_en TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS pna_historial_lotes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                fecha TEXT NOT NULL,
                modo_accion TEXT NOT NULL,
                operaciones_json TEXT NOT NULL
            );
        """)
        cur = conn.execute("SELECT COUNT(*) as c FROM pna_config")
        if cur.fetchone()["c"] == 0:
            cfg_init = {"graph": crear_grafo_hibrido_ad_gain_lr()}
            conn.execute("INSERT INTO pna_config (id, config_json) VALUES (1, ?)", (json.dumps(cfg_init, ensure_ascii=False),))
    conn.close()
    migrar_y_asegurar_presets_pna()


def obtener_estado_pna():
    conn = get_pna_db()
    row = conn.execute("SELECT config_json FROM pna_config WHERE id = 1").fetchone()
    ultimo = conn.execute("SELECT id, fecha, modo_accion FROM pna_historial_lotes ORDER BY id DESC LIMIT 1").fetchone()
    conn.close()

    presets = listar_presets_pna_archivos()
    cfg = json.loads(row["config_json"]) if row else {}
    if "graph" not in cfg:
        cfg = {"graph": crear_grafo_hibrido_ad_gain_lr()}

    return {
        "config": cfg,
        "presets": presets,
        "ultimo_lote": dict(ultimo) if ultimo else None
    }


def guardar_config_pna(cfg_dict):
    conn = get_pna_db()
    with conn:
        conn.execute("UPDATE pna_config SET config_json = ? WHERE id = 1", (json.dumps(cfg_dict, ensure_ascii=False),))
    conn.close()
    return {"ok": True}


def guardar_preset_pna(nombre, cfg_dict):
    nombre = str(nombre or "").strip()
    if not nombre:
        return {"error": "Debes indicar un nombre para guardar el Perfil de Flujo."}

    cfg_limpia = dict(cfg_dict or {})
    cfg_limpia.pop("_restaurar_predeterminado", None)

    _escribir_preset_pna_archivo(nombre, cfg_limpia, carpeta_destino=ESTADOS_PNA_DIR)
    return obtener_estado_pna()


def eliminar_preset_pna(preset_id):
    for ruta, data in _cargar_presets_pna_con_rutas(ESTADOS_PNA_DIR):
        if data["id"] == int(preset_id):
            try:
                ruta.unlink(missing_ok=True)
            except Exception as e:
                return {"error": f"No se pudo borrar el archivo: {str(e)}"}
            break
    return obtener_estado_pna()


def _nombre_archivo_seguro_pna(nombre, fallback="estado_pna"):
    limpio = re.sub(r'[<>:"/\\|?*]+', "_", str(nombre)).strip(" .")
    return limpio or fallback


def _leer_json_preset_pna(ruta_archivo):
    try:
        with open(ruta_archivo, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict) or data.get("tipo") != "pna_preset":
            return None
        cfg = data.get("config")
        if not isinstance(cfg, dict) or not isinstance(cfg.get("graph"), dict):
            return None
        return data
    except Exception:
        return None


def _cargar_presets_pna_con_rutas(carpeta_objetivo=None):
    asegurar_carpetas_estados_pna()
    carpeta = carpeta_objetivo or ESTADOS_PNA_DIR
    presets = []
    usados = set()
    pendientes_id = []

    for ruta in sorted(carpeta.glob("*.json")):
        data = _leer_json_preset_pna(ruta)
        if not data:
            continue
        pid = data.get("id")
        if isinstance(pid, int) and pid > 0 and pid not in usados:
            usados.add(pid)
            presets.append((ruta, data))
        else:
            pendientes_id.append((ruta, data))

    siguiente_id = (max(usados) + 1) if usados else 1
    for ruta, data in pendientes_id:
        data["id"] = siguiente_id
        siguiente_id += 1
        try:
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
        except Exception:
            pass
        presets.append((ruta, data))

    presets.sort(key=lambda item: item[1]["id"])
    return presets


def listar_presets_pna_archivos():
    return [
        {
            "id": data["id"],
            "nombre": str(data.get("nombre") or ruta.stem),
            "config": data["config"],
            "creado_en": str(data.get("creado_en") or ""),
            "archivo": ruta.name,
            "es_predeterminado": False
        }
        for ruta, data in _cargar_presets_pna_con_rutas(ESTADOS_PNA_DIR)
    ]


def _escribir_preset_pna_archivo(nombre, config, preset_id=None, creado_en=None, carpeta_destino=None):
    asegurar_carpetas_estados_pna()
    carpeta = carpeta_destino or ESTADOS_PNA_DIR
    nombre = str(nombre).strip()
    existentes = _cargar_presets_pna_con_rutas(carpeta)

    ruta_objetivo = None
    id_final = preset_id

    for ruta, data in existentes:
        if str(data.get("nombre", "")).lower() == nombre.lower():
            id_final = data["id"]
            ruta_objetivo = ruta
            creado_en = creado_en or data.get("creado_en")
            break

    if id_final is None:
        id_final = max((data["id"] for _, data in existentes), default=0) + 1

    if ruta_objetivo is None:
        base = _nombre_archivo_seguro_pna(nombre, f"estado_{id_final}")
        ruta_objetivo = carpeta / f"{base}.json"
        if ruta_objetivo.exists():
            ruta_objetivo = carpeta / f"{base}_{id_final}.json"

    paquete = {
        "app": "RF-TRACE",
        "tipo": "pna_preset",
        "version": 1,
        "id": id_final,
        "nombre": nombre,
        "creado_en": creado_en or datetime.now().strftime("%d/%m/%Y"),
        "config": config
    }

    with open(ruta_objetivo, "w", encoding="utf-8") as f:
        json.dump(paquete, f, ensure_ascii=False, indent=2)

    return paquete, ruta_objetivo


def migrar_y_asegurar_presets_pna():
    asegurar_carpetas_estados_pna()

    # 1. Mantener siempre las 5 plantillas intactas en 'Estados predeterminados/carpetas/'
    existentes_pred = {
        str(data.get("nombre", "")).lower()
        for _, data in _cargar_presets_pna_con_rutas(ESTADOS_PRED_PNA_DIR)
    }
    for idx, (nombre_p, desc_p, fn_grafo) in enumerate(PERFILES_POR_DEFECTO, start=1):
        if nombre_p.lower() not in existentes_pred:
            payload = {"descripcion": desc_p, "graph": fn_grafo()}
            _escribir_preset_pna_archivo(
                nombre_p,
                payload,
                preset_id=idx,
                carpeta_destino=ESTADOS_PRED_PNA_DIR
            )

    # 2. Inicializar 'estados/carpetas/' solo una vez (si el usuario los borra después, NO se vuelven a crear solos)
    marker_init = ESTADOS_PNA_DIR / ".inicializado"
    if not marker_init.exists():
        if not list(ESTADOS_PNA_DIR.glob("*.json")):
            for idx, (nombre_p, desc_p, fn_grafo) in enumerate(PERFILES_POR_DEFECTO, start=1):
                payload = {"descripcion": desc_p, "graph": fn_grafo()}
                _escribir_preset_pna_archivo(
                    nombre_p,
                    payload,
                    preset_id=idx,
                    carpeta_destino=ESTADOS_PNA_DIR
                )
        try:
            marker_init.write_text("ok", encoding="utf-8")
        except Exception:
            pass

    # 3. Migrar antiguos registros de SQLite si quedara alguno sin archivo
    nombres_existentes = {p["nombre"].lower() for p in listar_presets_pna_archivos()}
    try:
        conn = get_pna_db()
        rows = conn.execute("SELECT nombre, config_json, creado_en FROM pna_presets ORDER BY id ASC").fetchall()
        conn.close()
        for r in rows:
            if r["nombre"].lower() not in nombres_existentes:
                cfg_p = json.loads(r["config_json"])
                if "graph" not in cfg_p:
                    cfg_p = {"graph": crear_grafo_por_defecto_fusion()}
                _escribir_preset_pna_archivo(
                    r["nombre"],
                    cfg_p,
                    creado_en=r["creado_en"],
                    carpeta_destino=ESTADOS_PNA_DIR
                )
                nombres_existentes.add(r["nombre"].lower())
    except Exception:
        pass


def abrir_carpeta_estados_pna():
    carpeta = asegurar_carpetas_estados_pna().resolve()
    try:
        os.startfile(str(carpeta))
        return {"ok": True, "ruta": str(carpeta)}
    except Exception as e:
        return {"error": f"No se pudo abrir la carpeta '{carpeta}': {str(e)}"}


def exportar_preset_pna(preset_id=None):
    presets = _cargar_presets_pna_con_rutas(ESTADOS_PNA_DIR)
    objetivo = None
    if preset_id is not None:
        objetivo = next((item for item in presets if item[1]["id"] == int(preset_id)), None)
    elif presets:
        objetivo = presets[0]

    if not objetivo:
        return {"error": "No hay ningún estado seleccionado para exportar."}

    ruta_origen, _ = objetivo
    try:
        def _ask_save():
            import tkinter as tk
            from tkinter import filedialog
            root = tk.Tk()
            try:
                root.withdraw()
                root.attributes("-topmost", True)
                root.update()
                return filedialog.asksaveasfilename(
                    title="Exportar copia del Estado de Carpetas PNA",
                    initialfile=ruta_origen.name,
                    defaultextension=".json",
                    filetypes=[("Estados RF-TRACE (*.json)", "*.json")]
                )
            finally:
                root.destroy()

        ruta_destino = ejecutar_dialogo_tk(_ask_save)
    except Exception as e:
        return {"error": f"No se pudo abrir el diálogo de guardado: {str(e)}"}

    if not ruta_destino:
        return {"cancelado": True}

    try:
        if ruta_origen.resolve() != Path(ruta_destino).resolve():
            shutil.copy2(str(ruta_origen), str(ruta_destino))
        return {
            "ok": True,
            "archivo": Path(ruta_destino).name,
            "ruta": str(Path(ruta_destino).resolve())
        }
    except Exception as e:
        return {"error": f"Error al exportar el estado: {str(e)}"}


def importar_preset_pna():
    try:
        def _ask_open():
            import tkinter as tk
            from tkinter import filedialog
            root = tk.Tk()
            try:
                root.withdraw()
                root.attributes("-topmost", True)
                root.update()
                return filedialog.askopenfilename(
                    title="Importar Estado de Carpetas PNA (.json)",
                    filetypes=[("Estados RF-TRACE (*.json)", "*.json"), ("Todos los archivos", "*.*")]
                )
            finally:
                root.destroy()

        ruta_origen = ejecutar_dialogo_tk(_ask_open)
    except Exception as e:
        return {"error": f"No se pudo abrir el selector de archivos: {str(e)}"}

    if not ruta_origen:
        return {"cancelado": True}

    origen_path = Path(ruta_origen)
    paquete = _leer_json_preset_pna(origen_path)
    if not paquete or not isinstance(paquete["config"]["graph"].get("nodes"), list):
        return {"error": "Archivo incompatible: no corresponde a un estado válido de Carpetas / Renombrado PNA."}

    nombre = str(paquete.get("nombre") or origen_path.stem).strip()
    carpeta = asegurar_carpetas_estados_pna()
    destino_path = carpeta / origen_path.name

    try:
        if origen_path.resolve() != destino_path.resolve():
            shutil.copy2(str(origen_path), str(destino_path))
    except Exception as e:
        return {"error": f"No se pudo copiar el archivo a 'estados/carpetas': {str(e)}"}

    estado = obtener_estado_pna()
    estado["ok"] = True
    estado["importado"] = nombre
    estado["ruta_copia"] = str(destino_path.resolve())
    return estado


def seleccionar_carpeta_nativa(titulo="Seleccionar Carpeta"):
    try:
        def _ask_dir():
            import tkinter as tk
            from tkinter import filedialog
            root = tk.Tk()
            try:
                root.withdraw()
                root.attributes("-topmost", True)
                root.update()
                return filedialog.askdirectory(title=str(titulo))
            finally:
                root.destroy()

        carpeta = ejecutar_dialogo_tk(_ask_dir)
        return os.path.normpath(carpeta) if carpeta else ""
    except Exception:
        return ""


def escanear_subcarpetas_origen(ruta_origen, ruta_destino=""):
    ruta_origen = str(ruta_origen or "").strip()
    if not ruta_origen or not os.path.isdir(ruta_origen):
        return {"carpetas": []}
    detectadas = []
    for d in sorted(Path(ruta_origen).iterdir()):
        if d.is_dir() and not d.name.startswith("."):
            detectadas.append({"nombre": d.name, "es_destino": "PASADOS" in d.name.upper()})
    return {"carpetas": detectadas}


def extraer_fecha_real_archivo(archivo_path):
    stat_archivo = archivo_path.stat()
    timestamp_real = stat_archivo.st_mtime
    if hasattr(stat_archivo, "st_ctime") and stat_archivo.st_ctime > 0:
        timestamp_real = min(stat_archivo.st_mtime, stat_archivo.st_ctime)
    return datetime.fromtimestamp(timestamp_real)


def parsear_fecha_en_nombre(stem):
    stem_sin_rep = re.sub(r'(\.\d+)$', '', stem)
    m = re.search(r'_(\d{6}|\d{8})$', stem_sin_rep)
    if not m:
        return "", None, stem_sin_rep
    raw_f = m.group(1)
    stem_limpio = stem_sin_rep[:-(len(raw_f) + 1)]
    for fmt in ("%d%m%y", "%d%m%Y", "%Y%m%d"):
        try:
            dt = datetime.strptime(raw_f, fmt)
            return dt.strftime("%d%m%y"), dt, stem_limpio
        except Exception:
            pass
    return raw_f[:6], None, stem_limpio


def crear_item_inicial_desde_archivo(archivo_path, origen_root, ns_carpeta="", tipo_cat="DIRECTO", tope_limpieza=None):
    dt_real = extraer_fecha_real_archivo(archivo_path)
    fecha_arc_ddmmaa = dt_real.strftime("%d%m%y")
    fecha_nom_ddmmaa, dt_en_nombre, stem_sin_fecha = parsear_fecha_en_nombre(archivo_path.stem)

    m_rep_file = re.search(r'(\.\d+)$', archivo_path.stem)
    m_rep_dir = re.search(r'(\.\d+)$', str(ns_carpeta))
    rep_suffix = m_rep_file.group(1) if m_rep_file else (m_rep_dir.group(1) if m_rep_dir else "")

    ns_inicial = re.split(r'[_.]', str(ns_carpeta))[0].strip() if ns_carpeta else re.split(r'[_.]', archivo_path.stem)[0].strip()
    fecha_discrepa = bool(fecha_nom_ddmmaa and (fecha_nom_ddmmaa != fecha_arc_ddmmaa))

    try:
        rel = str(archivo_path.relative_to(origen_root))
    except Exception:
        rel = archivo_path.name

    return {
        "archivo_path": archivo_path,
        "origen_full": str(archivo_path),
        "origen_rel": rel,
        "raiz_origen_tope": str(tope_limpieza or origen_root),
        "nombre_origen": archivo_path.name,
        "stem_original": archivo_path.stem,
        "stem_limpio": stem_sin_fecha,
        "ext": archivo_path.suffix,
        "ns_carpeta": str(ns_carpeta or ""),
        "ns": ns_inicial or "SIN_NS",
        "tipo": str(tipo_cat or "DIRECTO"),
        "rep": rep_suffix,
        "dt_real": dt_real,
        "dt_en_nombre": dt_en_nombre,
        "fecha_str": dt_en_nombre.strftime("%d%m%y") if dt_en_nombre else fecha_arc_ddmmaa,
        "fecha_nombre": fecha_nom_ddmmaa,
        "fecha_archivo": fecha_arc_ddmmaa,
        "fecha_discrepa": fecha_discrepa,
        "es_error": False,
        "carpeta_par_override": "",
        "nuevo_nombre": archivo_path.name
    }


def recolectar_items_nodo_origen(nodo):
    tipo = nodo.get("type")
    data = nodo.get("data", {})
    ruta_raw = str(data.get("ruta_origen") or "").strip()
    if not ruta_raw or not os.path.isdir(ruta_raw):
        return [], f"La ruta del nodo de Origen no existe o está vacía: '{ruta_raw}'"

    root_p = Path(ruta_raw)
    items = []

    if tipo == "SOURCE_SIMPLE":
        incluir_sub = bool(data.get("incluir_subcarpetas", False))
        iterador = sorted(root_p.rglob("*")) if incluir_sub else sorted(root_p.iterdir())
        for f in iterador:
            if f.is_file():
                ns_padre = f.parent.name if f.parent != root_p else ""
                items.append(crear_item_inicial_desde_archivo(f, root_p, ns_padre, root_p.name, root_p))

    elif tipo == "SOURCE_STRUCTURED":
        modo = data.get("modo_lectura", "CATEGORIAS_Y_NS")
        if modo == "SOLO_NS":
            for dir_ns in sorted(root_p.iterdir()):
                if not dir_ns.is_dir() or dir_ns.name.startswith("."):
                    continue
                for f in sorted(dir_ns.rglob("*")):
                    if f.is_file():
                        items.append(crear_item_inicial_desde_archivo(f, root_p, dir_ns.name, root_p.name, root_p))
        else:
            raw_cats = str(data.get("subcarpetas") or "").strip()
            lista_cats = [c.strip().upper() for c in raw_cats.split(",") if c.strip()]
            for dir_cat in sorted(root_p.iterdir()):
                if not dir_cat.is_dir() or dir_cat.name.startswith("."):
                    continue
                if "PASADOS" in dir_cat.name.upper():
                    continue
                if lista_cats and dir_cat.name.upper() not in lista_cats:
                    continue
                for entry in sorted(dir_cat.iterdir()):
                    if entry.is_dir():
                        for f in sorted(entry.rglob("*")):
                            if f.is_file():
                                items.append(crear_item_inicial_desde_archivo(f, root_p, entry.name, dir_cat.name, dir_cat))
                    elif entry.is_file():
                        items.append(crear_item_inicial_desde_archivo(entry, root_p, "", dir_cat.name, dir_cat))

    return items, None


def resolver_patron_carpeta_comun(patron_raw, item_dict):
    patron = str(patron_raw or "{NS}_{FECHA}").strip() or "{NS}_{FECHA}"
    res = (
        patron
        .replace("{NS}", str(item_dict.get("ns") or ""))
        .replace("{FECHA}", str(item_dict.get("fecha_str") or ""))
        .replace("{TIPO}", str(item_dict.get("tipo") or ""))
        .replace("{REP}", str(item_dict.get("rep") or ""))
    )
    if "{REP}" not in patron and item_dict.get("rep"):
        res += str(item_dict["rep"])
    for ch in ['<', '>', ':', '"', '/', '\\', '|', '?', '*']:
        res = res.replace(ch, "_")
    return res.strip()


def generar_word_desde_coordenadas_txt(ruta_txt, ruta_plantilla_docx, ruta_salida_docx, lista_coordenadas, item_meta):
    import docx

    with open(ruta_txt, "r", encoding="utf-8", errors="ignore") as f:
        lineas = f.readlines()

    reemplazos = {
        "{NS}": str(item_meta.get("ns") or ""),
        "{FECHA}": str(item_meta.get("fecha_archivo") or ""),
        "{TIPO}": str(item_meta.get("tipo") or "")
    }

    for reg in (lista_coordenadas or []):
        etiqueta = str(reg.get("etiqueta") or "").strip()
        if not etiqueta:
            continue
        idx_fila = max(0, int(reg.get("fila") or 1) - 1)
        idx_col = max(0, int(reg.get("col") or 1) - 1)

        try:
            linea_str = lineas[idx_fila].strip()
            columnas = re.split(r'[\s,;]+', linea_str)
            valor = columnas[idx_col]
        except IndexError:
            valor = "N/A"
        reemplazos[etiqueta] = valor

    doc = docx.Document(str(ruta_plantilla_docx))

    for p in doc.paragraphs:
        for k, v in reemplazos.items():
            if k in p.text:
                p.text = p.text.replace(k, str(v))

    for tabla in doc.tables:
        for fila in tabla.rows:
            for celda in fila.cells:
                for p in celda.paragraphs:
                    for k, v in reemplazos.items():
                        if k in p.text:
                            p.text = p.text.replace(k, str(v))

    ruta_salida_docx.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(ruta_salida_docx))


def simular_ingesta(body):
    guardar_config_pna(body)
    grafo = body.get("graph") or crear_grafo_por_defecto_fusion()
    nodos = {n["id"]: n for n in grafo.get("nodes", [])}
    edges = grafo.get("edges", [])

    nodos_origen = [n for n in nodos.values() if n.get("type") in ("SOURCE_SIMPLE", "SOURCE_STRUCTURED")]
    if not nodos_origen:
        return {"error": "Arrastra al menos un bloque azul de ORIGEN al lienzo."}

    nodos_destino = [n for n in nodos.values() if n.get("type") in ("OUTPUT_DEST", "REPORT_DOCX")]
    if not nodos_destino:
        return {"error": "Arrastra al menos un bloque verde de DESTINO o INFORME WORD al lienzo."}

    if any(n.get("type") == "REPORT_DOCX" for n in nodos_destino):
        try:
            import docx  # noqa: F401
        except ImportError:
            return {"error": "Falta instalar 'python-docx' para usar el bloque de Informe Word."}

    propuestas = []
    invalidos = []
    contadores = {}

    def propagar_items(node_id, items_entrada, visitados):
        if node_id in visitados or not items_entrada:
            return
        visitados_nuevos = set(visitados)
        visitados_nuevos.add(node_id)

        nodo = nodos.get(node_id)
        if not nodo:
            return
        ntype = nodo.get("type")
        ndata = nodo.get("data", {})

        salidas_por_puerto = {"out": [], "out_img": [], "out_data": [], "out_default": []}

        if ntype in ("SOURCE_SIMPLE", "SOURCE_STRUCTURED"):
            salidas_por_puerto["out"] = items_entrada

        elif ntype == "BACKUP_RAW":
            ruta_bk = str(ndata.get("ruta_backup") or "").strip()
            if not ruta_bk:
                raise ValueError("El bloque '💾 BACKUP: Copia en Crudo' no tiene una Carpeta Raíz configurada.")
            salidas_por_puerto["out"] = items_entrada

        elif ntype == "FILTER_EXT":
            raw_ext = str(ndata.get("extensiones") or "")
            exts = [e.strip().lower() if e.strip().startswith(".") else "." + e.strip().lower() for e in raw_ext.split(",") if e.strip()]
            for it in items_entrada:
                if not exts or it["ext"].lower() in exts:
                    salidas_por_puerto["out"].append(it)
                else:
                    invalidos.append(it["origen_rel"])

        elif ntype == "FILTER_NAME":
            criterio = str(ndata.get("criterio") or "").strip()
            modo_f = ndata.get("modo", "CONTAINS")
            for it in items_entrada:
                if not criterio:
                    salidas_por_puerto["out"].append(it)
                    continue
                nombre_eval = it["nombre_origen"]
                if modo_f == "REGEX":
                    try:
                        if re.search(criterio, nombre_eval, re.IGNORECASE):
                            salidas_por_puerto["out"].append(it)
                    except Exception:
                        pass
                else:
                    if criterio.lower() in nombre_eval.lower():
                        salidas_por_puerto["out"].append(it)

        elif ntype == "ROUTER_TYPE":
            exts_img = {".png", ".jpg", ".jpeg", ".bmp", ".gif", ".webp", ".tif"}
            for it in items_entrada:
                if it["ext"].lower() in exts_img:
                    salidas_por_puerto["out_img"].append(dict(it))
                else:
                    salidas_por_puerto["out_data"].append(dict(it))

        elif ntype == "ROUTER_FOLDER":
            salidas_cfg = ndata.get("salidas", [])
            salidas_por_puerto["out_default"] = []
            for s in salidas_cfg:
                p_name = s.get("port")
                if p_name:
                    salidas_por_puerto[p_name] = []

            for it in items_entrada:
                copia = dict(it)
                partes_rel = [p.upper() for p in Path(copia.get("origen_rel", "")).parts[:-1]]
                candidatos_carpeta = {
                    str(copia.get("tipo") or "").strip().upper(),
                    str(copia.get("ns_carpeta") or "").strip().upper(),
                    *partes_rel
                }

                enviado = False
                for s in salidas_cfg:
                    carp_buscada = str(s.get("carpeta") or "").strip().upper()
                    p_name = s.get("port")
                    if carp_buscada and p_name and carp_buscada in candidatos_carpeta:
                        salidas_por_puerto[p_name].append(copia)
                        enviado = True
                        break

                if not enviado:
                    salidas_por_puerto["out_default"].append(copia)

        elif ntype == "ROUTER_TEXT":
            salidas_cfg = ndata.get("salidas", [])
            unificar_lr = bool(ndata.get("unificar_subcarpeta_lr", False))
            patron_lr = str(ndata.get("patron_subcarpeta_comun") or "{NS}_{FECHA}")

            salidas_por_puerto["out_default"] = []
            for s in salidas_cfg:
                p_name = s.get("port")
                if p_name:
                    salidas_por_puerto[p_name] = []

            for it in items_entrada:
                copia = dict(it)
                if unificar_lr:
                    copia["carpeta_par_override"] = resolver_patron_carpeta_comun(patron_lr, copia)

                nombre_eval = str(copia.get("nombre_origen") or "").upper()
                stem_eval = str(copia.get("stem_original") or "").upper()

                enviado = False
                for s in salidas_cfg:
                    txt_buscado = str(s.get("texto") or "").strip().upper()
                    p_name = s.get("port")
                    if txt_buscado and p_name and (txt_buscado in nombre_eval or txt_buscado in stem_eval):
                        salidas_por_puerto[p_name].append(copia)
                        enviado = True
                        break

                if not enviado:
                    salidas_por_puerto["out_default"].append(copia)

        elif ntype == "TRANSFORM_EXTRACT":
            origen_ns = ndata.get("origen_ns", "AUTO_VALIDATE")
            delim = str(ndata.get("delimitador") or "_")
            idx_tok = int(ndata.get("indice") or 0)

            for it in items_entrada:
                copia = dict(it)
                partes_file = copia["stem_original"].split(delim) if delim else [copia["stem_original"]]
                tok_file = re.split(r'[.]', partes_file[idx_tok])[0].strip() if idx_tok < len(partes_file) else re.split(r'[_.]', copia["stem_original"])[0].strip()
                ns_dir = re.split(r'[_.]', copia["ns_carpeta"])[0].strip()

                if origen_ns == "FOLDER" and ns_dir:
                    copia["ns"] = ns_dir
                elif origen_ns == "FILENAME" and tok_file:
                    copia["ns"] = tok_file
                else:
                    if ns_dir and tok_file and ns_dir.isdigit() and tok_file.isdigit() and ns_dir != tok_file:
                        copia["es_error"] = True
                        copia["ns"] = ns_dir
                    else:
                        copia["ns"] = ns_dir or tok_file or "SIN_NS"
                salidas_por_puerto["out"].append(copia)

        elif ntype == "TRANSFORM_DATE":
            orig_f = ndata.get("origen_fecha", "MTIME")
            fmt_f = ndata.get("formato_fecha", "DDMMYY")
            patron = FORMATOS_FECHA.get(fmt_f, "%d%m%y")
            for it in items_entrada:
                copia = dict(it)
                if orig_f == "TODAY":
                    dt_usar = datetime.now()
                elif copia.get("dt_en_nombre") is not None:
                    dt_usar = copia["dt_en_nombre"]
                else:
                    dt_usar = copia["dt_real"]
                copia["fecha_str"] = dt_usar.strftime(patron)
                salidas_por_puerto["out"].append(copia)

        elif ntype == "TRANSFORM_NAME":
            plantilla_default = str(ndata.get("plantilla") or "{NS}_{FECHA}{EXT}").strip() or "{NS}_{FECHA}{EXT}"
            reglas_carpeta = ndata.get("reglas_carpeta", [])
            unificar_par = bool(ndata.get("unificar_carpeta_par", False))
            patron_par = str(ndata.get("patron_carpeta_par") or "{NS}_{FECHA}")
            buscar_s = str(ndata.get("buscar_str") or "")
            reempl_s = str(ndata.get("reemplazar_str") or "")

            for it in items_entrada:
                copia = dict(it)
                if unificar_par:
                    copia["carpeta_par_override"] = resolver_patron_carpeta_comun(patron_par, copia)

                clave_c = f"{copia['ns']}_{copia['tipo']}"
                contadores[clave_c] = contadores.get(clave_c, 0) + 1
                seq = contadores[clave_c]

                if copia.get("es_error"):
                    st = copia["stem_original"]
                    copia["nuevo_nombre"] = f"{st}{copia['ext']}" if st.upper().endswith("_ERROR") else f"{st}_ERROR{copia['ext']}"
                else:
                    partes_rel = [p.upper() for p in Path(copia.get("origen_rel", "")).parts[:-1]]
                    candidatos_carpeta = {
                        str(copia.get("tipo") or "").strip().upper(),
                        str(copia.get("ns_carpeta") or "").strip().upper(),
                        *partes_rel
                    }

                    pl_elegida = None
                    pl_comodin = None
                    if isinstance(reglas_carpeta, list):
                        for reg in reglas_carpeta:
                            c_reg = str(reg.get("carpeta") or "").strip().upper()
                            p_reg = str(reg.get("plantilla") or "").strip()
                            if not c_reg or not p_reg:
                                continue
                            if c_reg == "*":
                                pl_comodin = p_reg
                            elif c_reg in candidatos_carpeta:
                                pl_elegida = p_reg
                                break

                    pl_uso = pl_elegida or pl_comodin or plantilla_default

                    base_orig = copia["stem_limpio"]
                    if buscar_s:
                        base_orig = base_orig.replace(buscar_s, reempl_s)
                    if "{REP}" not in pl_uso and copia["rep"]:
                        pl_uso = pl_uso.replace("{EXT}", "{REP}{EXT}") if "{EXT}" in pl_uso else pl_uso + "{REP}"

                    reemplazos = {
                        "{NS}": copia["ns"],
                        "{TIPO}": copia["tipo"],
                        "{ORIGINAL}": base_orig,
                        "{FECHA}": copia["fecha_str"],
                        "{REP}": copia["rep"],
                        "{EXT}": copia["ext"],
                        "{CONTADOR}": f"{seq:02d}"
                    }
                    nom = pl_uso
                    for tk, vl in reemplazos.items():
                        nom = nom.replace(tk, str(vl))
                    for ch in ['<', '>', ':', '"', '/', '\\', '|', '?', '*']:
                        nom = nom.replace(ch, "_")
                    if not nom.lower().endswith(copia["ext"].lower()):
                        nom += copia["ext"]
                    copia["nuevo_nombre"] = nom

                salidas_por_puerto["out"].append(copia)

        elif ntype == "OUTPUT_DEST":
            ruta_dest = str(ndata.get("ruta_destino") or "").strip()
            if not ruta_dest:
                raise ValueError("El bloque verde de DESTINO no tiene una Carpeta de Destino configurada.")
            sub_patron = str(ndata.get("subcarpeta_patron") or "").strip()
            agrupar_stem = bool(ndata.get("agrupar_por_stem", False))
            accion = ndata.get("accion", "COPY")
            colision_pol = ndata.get("colision", "RENAME")

            dest_root = Path(ruta_dest)
            for it in items_entrada:
                sub_rel = (
                    sub_patron
                    .replace("{NS}", it["ns_carpeta"] or it["ns"])
                    .replace("{TIPO}", it["tipo"])
                    .replace("{FECHA}", it["fecha_str"])
                    .strip("\\/")
                )
                carpeta_final = dest_root / sub_rel if sub_rel else dest_root
                if agrupar_stem and not it.get("es_error"):
                    sub_par = it.get("carpeta_par_override") or Path(it["nuevo_nombre"]).stem
                    carpeta_final = carpeta_final / sub_par

                ruta_final = carpeta_final / it["nuevo_nombre"]
                propuestas.append({
                    "ns": it["ns_carpeta"] or it["ns"],
                    "tipo": it["tipo"],
                    "es_error": bool(it.get("es_error")),
                    "fecha_nombre": it["fecha_nombre"],
                    "fecha_archivo": it["fecha_archivo"],
                    "fecha_discrepa": it["fecha_discrepa"],
                    "origen_full": it["origen_full"],
                    "origen_rel": it["origen_rel"],
                    "raiz_origen_tope": it.get("raiz_origen_tope", ""),
                    "destino_dir": str(carpeta_final),
                    "raiz_destino": str(dest_root),
                    "nuevo_nombre": it["nuevo_nombre"],
                    "destino_full": str(ruta_final),
                    "colision": ruta_final.exists(),
                    "modo_transferencia": accion,
                    "politica_colision": colision_pol
                })
            return

        elif ntype == "REPORT_DOCX":
            ruta_pl = str(ndata.get("ruta_plantilla_docx") or "").strip().strip('"')
            ruta_dest = str(ndata.get("ruta_destino") or "").strip().strip('"')
            if not ruta_pl or not os.path.isfile(ruta_pl):
                raise ValueError(f"La plantilla Word (.docx) no existe en la ruta indicada: '{ruta_pl}'")
            if not ruta_dest:
                raise ValueError("El bloque de INFORME WORD no tiene Carpeta Raíz de Destino configurada.")

            sub_patron = str(ndata.get("subcarpeta_patron") or "").strip()
            pl_nom_word = str(ndata.get("plantilla_nombre_word") or "Informe_{NS}_{FECHA}.docx").strip()
            raw_exts = str(ndata.get("extensiones_datos") or ".txt, .prn, .s2p")
            exts_ok = [e.strip().lower() if e.strip().startswith(".") else "." + e.strip().lower() for e in raw_exts.split(",") if e.strip()]
            coordenadas = ndata.get("coordenadas", [])

            dest_root = Path(ruta_dest)
            for it in items_entrada:
                if exts_ok and it["ext"].lower() not in exts_ok:
                    continue

                sub_rel = (
                    sub_patron
                    .replace("{NS}", it["ns_carpeta"] or it["ns"])
                    .replace("{TIPO}", it["tipo"])
                    .replace("{FECHA}", it["fecha_str"])
                    .strip("\\/")
                )
                carpeta_final = dest_root / sub_rel if sub_rel else dest_root

                nom_doc = (
                    pl_nom_word
                    .replace("{NS}", it["ns"])
                    .replace("{TIPO}", it["tipo"])
                    .replace("{FECHA}", it["fecha_str"])
                    .replace("{ORIGINAL}", it["stem_limpio"])
                )
                if not nom_doc.lower().endswith(".docx"):
                    nom_doc += ".docx"

                ruta_final = carpeta_final / nom_doc
                propuestas.append({
                    "ns": it["ns_carpeta"] or it["ns"],
                    "tipo": "WORD (" + it["tipo"] + ")",
                    "es_error": bool(it.get("es_error")),
                    "fecha_nombre": it["fecha_nombre"],
                    "fecha_archivo": it["fecha_archivo"],
                    "fecha_discrepa": it["fecha_discrepa"],
                    "origen_full": it["origen_full"],
                    "origen_rel": it["origen_rel"],
                    "destino_dir": str(carpeta_final),
                    "raiz_destino": str(dest_root),
                    "nuevo_nombre": nom_doc,
                    "destino_full": str(ruta_final),
                    "colision": ruta_final.exists(),
                    "modo_transferencia": "REPORT_DOCX",
                    "politica_colision": "RENAME",
                    "ruta_plantilla_docx": ruta_pl,
                    "coordenadas_word": coordenadas
                })
            return

        for edge in edges:
            if edge.get("from") == node_id:
                puerto = edge.get("outPort", "out")
                lote_hijos = salidas_por_puerto.get(puerto, [])
                if lote_hijos:
                    propagar_items(edge.get("to"), lote_hijos, visitados_nuevos)

    try:
        for n_orig in nodos_origen:
            items_ini, err_msg = recolectar_items_nodo_origen(n_orig)
            if err_msg:
                return {"error": err_msg}
            propagar_items(n_orig["id"], items_ini, set())
    except ValueError as ve:
        return {"error": str(ve)}
    except Exception as ex:
        return {"error": f"Error al evaluar el flujo de bloques: {str(ex)}"}

    # Advertir si un mismo archivo origen tiene múltiples salidas con MOVE
    conteo_moves = {}
    for p in propuestas:
        if p.get("modo_transferencia") == "MOVE":
            k = os.path.normcase(os.path.abspath(p["origen_full"]))
            conteo_moves[k] = conteo_moves.get(k, 0) + 1
    for p in propuestas:
        k = os.path.normcase(os.path.abspath(p["origen_full"]))
        if p.get("modo_transferencia") == "MOVE" and conteo_moves.get(k, 0) > 1:
            p["es_error"] = True
            p["nuevo_nombre"] = f"{p['nuevo_nombre']} [ERROR: Múltiples MOVE]"

    return {"archivos": propuestas, "total": len(propuestas), "invalidos": invalidos}


def resolver_colision(ruta_obj):
    padre = ruta_obj.parent
    stem = ruta_obj.stem
    ext = ruta_obj.suffix
    contador = 1
    while True:
        candidato = padre / f"{stem}.{contador}{ext}"
        if not candidato.exists():
            return candidato
        contador += 1


def limpiar_directorios_vacios(directorio_inicial, directorio_tope):
    eliminadas = 0
    try:
        actual = Path(directorio_inicial).resolve()
        tope = Path(directorio_tope).resolve() if directorio_tope else None
        while actual.exists() and actual.is_dir():
            if tope and (actual == tope or tope not in actual.parents):
                break
            if any(actual.iterdir()):
                break
            actual.rmdir()
            eliminadas += 1
            actual = actual.parent
    except Exception:
        pass
    return eliminadas


def encontrar_nodo_origen_para_backup(backup_node_id, nodos_dict, edges_list):
    visitados = set()
    cola = [backup_node_id]
    while cola:
        curr_id = cola.pop(0)
        if curr_id in visitados:
            continue
        visitados.add(curr_id)
        nodo_curr = nodos_dict.get(curr_id)
        if nodo_curr and nodo_curr.get("type") in ("SOURCE_STRUCTURED", "SOURCE_SIMPLE"):
            return nodo_curr
        for ed in edges_list:
            if ed.get("to") == curr_id and ed.get("from"):
                cola.append(ed.get("from"))
    return None


def ejecutar_backups_en_crudo_previos(grafo):
    nodos = {n["id"]: n for n in grafo.get("nodes", [])}
    edges = grafo.get("edges", [])
    nodos_backup = [n for n in nodos.values() if n.get("type") == "BACKUP_RAW"]
    if not nodos_backup:
        return []

    rutas_creadas = []
    sello_tiempo = datetime.now().strftime("%Y%m%d_%H%M%S")

    for nb in nodos_backup:
        nodo_orig = encontrar_nodo_origen_para_backup(nb["id"], nodos, edges)
        if not nodo_orig:
            continue

        b_data = nb.get("data", {})
        o_data = nodo_orig.get("data", {})

        ruta_bk_raiz = str(b_data.get("ruta_backup") or "").strip()
        if not ruta_bk_raiz:
            raise ValueError("El bloque '💾 BACKUP: Copia en Crudo' está conectado pero no tiene Carpeta de Backup configurada.")

        ruta_origen_raw = str(o_data.get("ruta_origen") or "").strip()
        if not ruta_origen_raw or not os.path.isdir(ruta_origen_raw):
            raise ValueError(f"La ruta del Origen conectado al Backup no existe: '{ruta_origen_raw}'")

        crear_sub_fecha = b_data.get("crear_subcarpeta_fecha", True)
        prefijo = str(b_data.get("prefijo_carpeta") or "Backup").strip() or "Backup"
        for ch in ['<', '>', ':', '"', '/', '\\', '|', '?', '*']:
            prefijo = prefijo.replace(ch, "_")

        bk_root_path = Path(ruta_bk_raiz)
        carpeta_lote_bk = bk_root_path / f"{prefijo}_{sello_tiempo}" if crear_sub_fecha else bk_root_path
        src_root_path = Path(ruta_origen_raw)

        raw_subs_bk = str(b_data.get("subcarpetas") or "").strip()
        if not raw_subs_bk and nodo_orig.get("type") == "SOURCE_STRUCTURED" and o_data.get("modo_lectura") != "SOLO_NS":
            raw_subs_bk = str(o_data.get("subcarpetas") or "").strip()

        lista_subs = [s.strip().upper() for s in raw_subs_bk.split(",") if s.strip()]
        archivos_copiados = 0

        if lista_subs:
            for d in sorted(src_root_path.iterdir()):
                if d.is_dir() and d.name.upper() in lista_subs:
                    if not any(d.rglob("*")):
                        continue
                    dst_sub = carpeta_lote_bk / d.name
                    shutil.copytree(str(d), str(dst_sub), dirs_exist_ok=True)
                    archivos_copiados += 1
        else:
            for entry in sorted(src_root_path.iterdir()):
                if entry.name.startswith(".") or "PASADOS" in entry.name.upper():
                    continue
                if carpeta_lote_bk.resolve() == entry.resolve() or entry.resolve() in carpeta_lote_bk.resolve().parents:
                    continue
                dst_entry = carpeta_lote_bk / entry.name
                if entry.is_dir():
                    if any(entry.rglob("*")):
                        shutil.copytree(str(entry), str(dst_entry), dirs_exist_ok=True)
                        archivos_copiados += 1
                elif entry.is_file():
                    carpeta_lote_bk.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(str(entry), str(dst_entry))
                    archivos_copiados += 1

        if archivos_copiados > 0:
            rutas_creadas.append(str(carpeta_lote_bk))

    return rutas_creadas


def ejecutar_lote(body):
    items = body.get("items", [])
    modo_global = body.get("modo_transferencia", "COPY")
    colision_global = body.get("politica_colision", "RENAME")

    grafo = body.get("graph")
    if not grafo:
        estado_db = obtener_estado_pna()
        grafo = estado_db.get("config", {}).get("graph", {})

    try:
        backups_creados = ejecutar_backups_en_crudo_previos(grafo)
    except Exception as ex_bk:
        return {"error": f"🛑 Backup abortado por seguridad (NO se ha movido ningún archivo): {str(ex_bk)}"}

    operaciones_realizadas = []
    omitidos = 0
    errores = []
    dirs_origen_para_limpiar = []

    # Procesar primero copias/informes y al final los MOVE para permitir ramas paralelas COPY + MOVE sin perder el origen
    items_ordenados = sorted(
        items,
        key=lambda it: 1 if (it.get("modo_transferencia") or modo_global) == "MOVE" else 0
    )

    for item in items_ordenados:
        src = Path(item["origen_full"])
        dst_dir = Path(item["destino_dir"])
        raiz_destino = item.get("raiz_destino", "")
        raiz_origen_tope = item.get("raiz_origen_tope", "")
        nuevo_nombre = str(item["nuevo_nombre"]).strip()
        dst = dst_dir / nuevo_nombre

        modo_item = item.get("modo_transferencia") or modo_global
        politica_item = item.get("politica_colision") or colision_global

        if not src.exists():
            errores.append(f"No encontrado (o ya movido por otra rama): {src}")
            continue

        try:
            if src.resolve() == dst.resolve():
                omitidos += 1
                continue
        except Exception:
            pass

        if dst.exists():
            if politica_item == "SKIP":
                omitidos += 1
                continue
            elif politica_item == "RENAME":
                dst = resolver_colision(dst)

        try:
            padre_src = src.parent
            dst.parent.mkdir(parents=True, exist_ok=True)
            if modo_item == "REPORT_DOCX":
                generar_word_desde_coordenadas_txt(
                    src,
                    item.get("ruta_plantilla_docx", ""),
                    dst,
                    item.get("coordenadas_word", []),
                    item
                )
            elif modo_item == "MOVE":
                shutil.move(str(src), str(dst))
                if raiz_origen_tope:
                    dirs_origen_para_limpiar.append((padre_src, raiz_origen_tope))
            else:
                shutil.copy2(str(src), str(dst))

            operaciones_realizadas.append({
                "origen": str(src),
                "destino": str(dst),
                "raiz_destino": str(raiz_destino),
                "accion": modo_item
            })
        except Exception as ex:
            errores.append(f"{src.name}: {str(ex)}")

    carpetas_origen_limpiadas = 0
    for dir_src_p, tope_orig_p in dirs_origen_para_limpiar:
        carpetas_origen_limpiadas += limpiar_directorios_vacios(dir_src_p, tope_orig_p)

    lote_info = None
    if operaciones_realizadas:
        fecha_lote = datetime.now().strftime("%d/%m/%Y %H:%M:%S")
        accion_resumen = operaciones_realizadas[0]["accion"]
        conn = get_pna_db()
        with conn:
            cur = conn.execute(
                "INSERT INTO pna_historial_lotes (fecha, modo_accion, operaciones_json) VALUES (?, ?, ?)",
                (fecha_lote, accion_resumen, json.dumps(operaciones_realizadas, ensure_ascii=False))
            )
            lote_info = {"id": cur.lastrowid, "fecha": fecha_lote, "modo_accion": accion_resumen}
        conn.close()

    return {
        "procesados": len(operaciones_realizadas),
        "omitidos": omitidos,
        "errores": errores,
        "backups_creados": backups_creados,
        "carpetas_origen_limpiadas": carpetas_origen_limpiadas,
        "ultimo_lote": lote_info
    }


def deshacer_ultimo_lote():
    conn = get_pna_db()
    row = conn.execute("SELECT * FROM pna_historial_lotes ORDER BY id DESC LIMIT 1").fetchone()
    if not row:
        conn.close()
        return {"error": "No hay ningún lote reciente para deshacer."}

    ops = json.loads(row["operaciones_json"])
    revertidos = 0
    carpetas_borradas = 0
    errores = []
    dirs_a_revisar = []

    for op in reversed(ops):
        src_orig = Path(op["origen"])
        dst_actual = Path(op["destino"])
        raiz_tope = op.get("raiz_destino", "")
        accion = op["accion"]

        if not dst_actual.exists():
            continue
        try:
            padre_dst = dst_actual.parent
            if accion == "MOVE":
                src_orig.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(dst_actual), str(src_orig))
            else:
                dst_actual.unlink()
            revertidos += 1
            dirs_a_revisar.append((padre_dst, raiz_tope))
        except Exception as ex:
            errores.append(str(ex))

    for dir_p, tope_p in dirs_a_revisar:
        carpetas_borradas += limpiar_directorios_vacios(dir_p, tope_p)

    with conn:
        conn.execute("DELETE FROM pna_historial_lotes WHERE id = ?", (row["id"],))
        nuevo_ultimo = conn.execute("SELECT id, fecha, modo_accion FROM pna_historial_lotes ORDER BY id DESC LIMIT 1").fetchone()
    conn.close()

    return {
        "revertidos": revertidos,
        "carpetas_borradas": carpetas_borradas,
        "errores": errores,
        "ultimo_lote": dict(nuevo_ultimo) if nuevo_ultimo else None
    }