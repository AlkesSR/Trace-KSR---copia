import os
import sys
import re
import json
import sqlite3
from pathlib import Path
from datetime import datetime

try:
    import docx
    HAS_DOCX = True
except ImportError:
    HAS_DOCX = False

try:
    from pna_engine import ejecutar_dialogo_tk
except Exception:
    ejecutar_dialogo_tk = None

BASE_DIR = Path(sys.executable).parent if getattr(sys, "frozen", False) else Path(__file__).resolve().parent
DB_FILE = str(BASE_DIR / "datos" / "trazabilidad_rf.db")


def resolver_ruta_rf(ruta_str):
    ruta = str(ruta_str or "").strip()
    if not ruta:
        return ""
    p = Path(ruta)
    if p.is_absolute():
        return str(p)
    return str((BASE_DIR / p).resolve())


def get_word_db():
    os.makedirs(os.path.dirname(DB_FILE), exist_ok=True)
    conn = sqlite3.connect(DB_FILE, timeout=10.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    return conn


NOMBRE_PRESET_EJEMPLO_WORD = "Ejemplo Completo — 7 Métodos (2 por opción)"


def obtener_config_ejemplo_word():
    reglas_ejemplo = [
        # 1. COORDENADAS TXT (2 ejemplos)
        {
            "id": "ej_coord_1", "activa": True, "nombre": "1A. NS (Coord Auto)",
            "metodo": "COORD", "criterio": "", "separador": "", "marcador_fin": "",
            "fila": 4, "columna": 31, "longitud": 0, "transformacion": "TRIM",
            "valor_defecto": "", "operacion_word": "REPLACE_MARKER", "destino_word": "{{NS_COORD}}"
        },
        {
            "id": "ej_coord_2", "activa": True, "nombre": "1B. Lote (Coord 6 letras)",
            "metodo": "COORD", "criterio": "", "separador": "", "marcador_fin": "",
            "fila": 5, "columna": 31, "longitud": 6, "transformacion": "TRIM",
            "valor_defecto": "", "operacion_word": "REPLACE_MARKER", "destino_word": "{{LOTE_COORD}}"
        },
        # 2. POR FILA Y Nº PALABRA (2 ejemplos)
        {
            "id": "ej_word_1", "activa": True, "nombre": "2A. Ganancia (Espacios)",
            "metodo": "COORD_WORD", "criterio": "", "separador": "", "marcador_fin": "",
            "fila": 8, "columna": 3, "longitud": 0, "transformacion": "TRIM",
            "valor_defecto": "", "operacion_word": "REPLACE_MARKER", "destino_word": "{{GAIN_WORD}}"
        },
        {
            "id": "ej_word_2", "activa": True, "nombre": "2B. Estado CSV (Sep ';')",
            "metodo": "COORD_WORD", "criterio": "", "separador": ";", "marcador_fin": "",
            "fila": 9, "columna": 2, "longitud": 0, "transformacion": "UPPER",
            "valor_defecto": "", "operacion_word": "REPLACE_MARKER", "destino_word": "{{ESTADO_CSV}}"
        },
        # 3. POR ETIQUETA (2 ejemplos)
        {
            "id": "ej_label_1", "activa": True, "nombre": "3A. Modelo (Sep ':')",
            "metodo": "LABEL", "criterio": "MODELO", "separador": ":", "marcador_fin": "",
            "fila": 1, "columna": 1, "longitud": 0, "transformacion": "TRIM",
            "valor_defecto": "", "operacion_word": "REPLACE_MARKER", "destino_word": "{{MODELO}}"
        },
        {
            "id": "ej_label_2", "activa": True, "nombre": "3B. Operador (Sep '=')",
            "metodo": "LABEL", "criterio": "OPERADOR", "separador": "=", "marcador_fin": "",
            "fila": 1, "columna": 1, "longitud": 0, "transformacion": "TRIM",
            "valor_defecto": "", "operacion_word": "REPLACE_MARKER", "destino_word": "{{OPERADOR}}"
        },
        # 4. Nº LÍNEA COMPLETA (2 ejemplos)
        {
            "id": "ej_line_1", "activa": True, "nombre": "4A. Cabecera (Línea 1)",
            "metodo": "LINE", "criterio": "1", "separador": "", "marcador_fin": "",
            "fila": 1, "columna": 1, "longitud": 0, "transformacion": "TRIM",
            "valor_defecto": "", "operacion_word": "REPLACE_MARKER", "destino_word": "{{TITULO_TXT}}"
        },
        {
            "id": "ej_line_2", "activa": True, "nombre": "4B. Observaciones (12-13)",
            "metodo": "LINE", "criterio": "12-13", "separador": "", "marcador_fin": "",
            "fila": 1, "columna": 1, "longitud": 0, "transformacion": "TRIM",
            "valor_defecto": "", "operacion_word": "REPLACE_MARKER", "destino_word": "{{OBSERVACIONES}}"
        },
        # 5. ENTRE MARCADORES (2 ejemplos)
        {
            "id": "ej_between_1", "activa": True, "nombre": "5A. Pico S21 (1 Línea)",
            "metodo": "BETWEEN", "criterio": "S21=[", "separador": "", "marcador_fin": "] dB",
            "fila": 1, "columna": 1, "longitud": 0, "transformacion": "TRIM",
            "valor_defecto": "", "operacion_word": "REPLACE_MARKER", "destino_word": "{{S21_PICO}}"
        },
        {
            "id": "ej_between_2", "activa": True, "nombre": "5B. Notas (Multilínea)",
            "metodo": "BETWEEN", "criterio": "<NOTAS>", "separador": "", "marcador_fin": "</NOTAS>",
            "fila": 1, "columna": 1, "longitud": 0, "transformacion": "TRIM",
            "valor_defecto": "", "operacion_word": "REPLACE_MARKER", "destino_word": "{{NOTAS_BLOQUE}}"
        },
        # 6. EXPRESIÓN REGULAR (2 ejemplos)
        {
            "id": "ej_regex_1", "activa": True, "nombre": "6A. SN Validado (Regex)",
            "metodo": "REGEX", "criterio": r"SN\s*(\d{4})", "separador": "", "marcador_fin": "",
            "fila": 1, "columna": 1, "longitud": 0, "transformacion": "TRIM",
            "valor_defecto": "", "operacion_word": "REPLACE_MARKER", "destino_word": "{{SN_REGEX}}"
        },
        {
            "id": "ej_regex_2", "activa": True, "nombre": "6B. Temperatura (Regex)",
            "metodo": "REGEX", "criterio": r"TEMP:\s*([+-]?\d+\.\d+)", "separador": "", "marcador_fin": "",
            "fila": 1, "columna": 1, "longitud": 0, "transformacion": "TRIM",
            "valor_defecto": "", "operacion_word": "REPLACE_MARKER", "destino_word": "{{TEMP_REGEX}}"
        },
        # 7. BLOQUE DE FILAS EN TABLAS (2 ejemplos)
        {
            "id": "ej_table_1", "activa": True, "nombre": "7A. Barrido (Tabla T1)",
            "metodo": "TABLE_BLOCK", "criterio": "BEGIN_DATA", "separador": "", "marcador_fin": "END_DATA",
            "fila": 1, "columna": 1, "longitud": 0, "transformacion": "TRIM",
            "valor_defecto": "", "operacion_word": "TABLE_APPEND_ROWS", "destino_word": "T1"
        },
        {
            "id": "ej_table_2", "activa": True, "nombre": "7B. Bandas CSV (Tabla T2)",
            "metodo": "TABLE_BLOCK", "criterio": "BEGIN_CSV", "separador": ";", "marcador_fin": "END_CSV",
            "fila": 1, "columna": 1, "longitud": 0, "transformacion": "TRIM",
            "valor_defecto": "", "operacion_word": "TABLE_APPEND_ROWS", "destino_word": "T2"
        }
    ]
    return {
        "ruta_txt": r"ejemplos\ejemplo_rf_trace.txt",
        "ruta_docx": r"ejemplos\plantilla_ejemplo_rf_trace.docx",
        "carpeta_salida": "ejemplos",
        "nombre_salida": "INFORME_EJEMPLO_{NS}_{FECHA}.docx",
        "reglas": reglas_ejemplo
    }


def init_word_tables():
    conn = get_word_db()
    with conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS word_config (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                config_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS word_presets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL UNIQUE,
                config_json TEXT NOT NULL,
                creado_en TEXT NOT NULL
            );
        """)
        default_cfg = json.dumps(obtener_config_ejemplo_word(), ensure_ascii=False)
        now = datetime.now().strftime("%d/%m/%Y")

        cur = conn.execute("SELECT COUNT(*) as c FROM word_config")
        if cur.fetchone()["c"] == 0:
            conn.execute("INSERT INTO word_config (id, config_json) VALUES (1, ?)", (default_cfg,))

        conn.execute("DELETE FROM word_presets WHERE nombre = ?", ("Informe Estándar RF (NS + Modelo + Fecha)",))
        conn.execute("""
            INSERT INTO word_presets (nombre, config_json, creado_en)
            VALUES (?, ?, ?)
            ON CONFLICT(nombre) DO UPDATE SET config_json = excluded.config_json
        """, (NOMBRE_PRESET_EJEMPLO_WORD, default_cfg, now))
        migrar_y_asegurar_presets_word()
    conn.close()


def obtener_estado_word():
    conn = get_word_db()
    row = conn.execute("SELECT config_json FROM word_config WHERE id = 1").fetchone()
    conn.close()

    presets = listar_presets_word_archivos()
    cfg = json.loads(row["config_json"]) if row else {}
    return {
        "config": cfg,
        "presets": presets,
        "has_docx": HAS_DOCX
    }


def guardar_config_word(cfg_dict):
    conn = get_word_db()
    with conn:
        conn.execute("UPDATE word_config SET config_json = ? WHERE id = 1", (json.dumps(cfg_dict, ensure_ascii=False),))
    conn.close()
    return {"ok": True}


def guardar_preset_word(nombre, config):
    nombre = str(nombre).strip()
    if not nombre:
        return {"error": "El nombre del perfil no puede estar vacío."}
    for _, data, es_pred in _cargar_presets_word_con_rutas():
        if es_pred and str(data.get("nombre", "")).lower() == nombre.lower():
            return {"error": "Ese nombre pertenece a un estado predeterminado. Guárdalo con otro nombre."}
    _escribir_preset_word_archivo(nombre, config, carpeta_destino=ESTADOS_WORD_DIR)
    return obtener_estado_word()


def eliminar_preset_word(preset_id):
    for ruta, data, es_pred in _cargar_presets_word_con_rutas():
        if data["id"] == int(preset_id):
            if es_pred:
                return {"error": "Los estados predeterminados no se pueden eliminar."}
            try:
                ruta.unlink(missing_ok=True)
            except Exception as e:
                return {"error": f"No se pudo borrar el archivo: {str(e)}"}
            break
    return obtener_estado_word()


def _ejecutar_tk(fn):
    if ejecutar_dialogo_tk is not None:
        return ejecutar_dialogo_tk(fn)
    return fn()


def seleccionar_archivo_nativo(titulo="Seleccionar Archivo", tipo="ALL"):
    try:
        def _ask_open():
            import tkinter as tk
            from tkinter import filedialog
            root = tk.Tk()
            try:
                root.withdraw()
                root.attributes("-topmost", True)
                root.update()
                if tipo == "TXT":
                    ftypes = [("Archivos de Datos / Texto", "*.txt *.prn *.csv *.s1p *.s2p *.log"), ("Todos los archivos", "*.*")]
                elif tipo == "DOCX":
                    ftypes = [("Documento Word", "*.docx"), ("Todos los archivos", "*.*")]
                else:
                    ftypes = [("Todos los archivos", "*.*")]
                return filedialog.askopenfilename(title=str(titulo), filetypes=ftypes)
            finally:
                root.destroy()

        ruta = _ejecutar_tk(_ask_open)
        return os.path.normpath(ruta) if ruta else ""
    except Exception:
        return ""


def leer_texto_con_codificacion(ruta_txt):
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            with open(ruta_txt, "r", encoding=enc) as f:
                return f.read()
        except Exception:
            continue
    with open(ruta_txt, "r", encoding="utf-8", errors="replace") as f:
        return f.read()


def aplicar_transformacion(valor, tipo_transf):
    if valor is None:
        return ""
    val = str(valor)
    if tipo_transf == "TRIM":
        return val.strip()
    elif tipo_transf == "UPPER":
        return val.strip().upper()
    elif tipo_transf == "LOWER":
        return val.strip().lower()
    elif tipo_transf == "COMMA_TO_DOT":
        return val.strip().replace(",", ".")
    elif tipo_transf == "DOT_TO_COMMA":
        return val.strip().replace(".", ",")
    return val.strip()


def expandir_tabs_bloc_notas(linea_str, tabsize=8):
    return linea_str.expandtabs(tabsize)


def obtener_todos_los_parrafos_bloque(bloque):
    from docx.text.paragraph import Paragraph
    from docx.oxml.ns import qn
    return [Paragraph(p_elem, bloque) for p_elem in bloque._element.iter(qn("w:p"))]


def obtener_cabeceras_y_pies(doc):
    bloques = []
    for s in doc.sections:
        for b in (s.header, s.first_page_header, s.even_page_header, s.footer, s.first_page_footer, s.even_page_footer):
            if b is not None:
                bloques.append(b)
    return bloques


def resolver_variables_fijas(texto, nombre_txt=""):
    ahora = datetime.now()
    res = str(texto or "")
    res = res.replace("{FECHA_ISO}", ahora.strftime("%Y-%m-%d"))
    res = res.replace("{FECHA_CORTA}", ahora.strftime("%d%m%y"))
    res = res.replace("{FECHA}", ahora.strftime("%d/%m/%Y"))
    res = res.replace("{HORA}", ahora.strftime("%H:%M"))
    res = res.replace("{TXT}", str(nombre_txt or ""))
    return res


def extraer_valor_txt(contenido_txt, regla, nombre_txt=""):
    lineas = contenido_txt.splitlines()
    metodo = regla.get("metodo", "LABEL")
    criterio = str(regla.get("criterio") or "").strip()
    raw_sep = regla.get("separador")
    separador = str(raw_sep) if raw_sep is not None else ":"
    marcador_fin = str(regla.get("marcador_fin") or "").strip()
    transf = regla.get("transformacion", "TRIM")
    val_defecto = str(regla.get("valor_defecto") or "")

    extraido = None

    try:
        if metodo == "FIXED":
            if not criterio:
                return "", False, "Texto/variable fija vacía"
            extraido = resolver_variables_fijas(criterio, nombre_txt=nombre_txt)

        elif metodo == "LABEL":
            sep_efectivo = separador if separador != "" else ":"
            if not criterio:
                return val_defecto, False, "Etiqueta vacía"
            patron = re.compile(r"^\s*" + re.escape(criterio) + r"\s*" + re.escape(sep_efectivo) + r"\s*(.*)$", re.IGNORECASE)
            for ln in lineas:
                m = patron.match(ln)
                if m:
                    extraido = m.group(1)
                    break
            if extraido is None:
                for ln in lineas:
                    if criterio.lower() in ln.lower():
                        partes = ln.split(sep_efectivo, 1) if sep_efectivo and sep_efectivo in ln else [ln, ""]
                        extraido = partes[1] if len(partes) > 1 else ln.replace(criterio, "", 1)
                        break

        elif metodo == "LINE":
            if "-" in criterio:
                p1, p2 = criterio.split("-", 1)
                ini = max(1, int(p1.strip()))
                fin = min(len(lineas), int(p2.strip()))
                if ini <= fin:
                    extraido = "\n".join(lineas[ini - 1:fin])
            else:
                num_linea = int(criterio)
                if 1 <= num_linea <= len(lineas):
                    extraido = lineas[num_linea - 1]

        elif metodo == "BETWEEN":
            if criterio and marcador_fin:
                patron = re.compile(re.escape(criterio) + r"(.*?)" + re.escape(marcador_fin), re.DOTALL | re.IGNORECASE)
                m = patron.search(contenido_txt)
                if m:
                    extraido = m.group(1).strip("\r\n")

        elif metodo == "REGEX":
            if criterio:
                m = re.search(criterio, contenido_txt, re.MULTILINE)
                if m:
                    extraido = m.group(1) if m.lastindex and m.lastindex >= 1 else m.group(0)

        elif metodo == "TABLE_BLOCK":
            filas = []
            capturando = False if criterio else True
            sep_col = separador if separador != "" else None
            for ln in lineas:
                ln_strip = ln.strip()
                if not ln_strip:
                    continue
                if criterio and not capturando:
                    if criterio.lower() in ln_strip.lower():
                        capturando = True
                    continue
                if marcador_fin and capturando and marcador_fin.lower() in ln_strip.lower():
                    break
                if capturando:
                    cols = [c.strip() for c in (ln_strip.split(sep_col) if sep_col else ln_strip.split())]
                    if cols:
                        filas.append(cols)
            if filas:
                return filas, True, f"{len(filas)} filas detectadas"
            return [], False, "No se encontraron filas tabulares"

        elif metodo == "COORD":
            fila_num = int(regla.get("fila") or 1)
            col_num = int(regla.get("columna") or 1)
            longitud = int(regla.get("longitud") or 0)
            fila_idx = max(0, fila_num - 1)
            col_idx = max(0, col_num - 1)

            if 0 <= fila_idx < len(lineas):
                linea_raw = lineas[fila_idx]
                linea_visual = expandir_tabs_bloc_notas(linea_raw, 8)
                linea_usar = linea_visual if col_idx < len(linea_visual) else linea_raw
                if col_idx < len(linea_usar):
                    sub = linea_usar[col_idx:]
                    if longitud > 0:
                        extraido = sub[:longitud]
                    else:
                        sub_lstrip = sub.lstrip()
                        if sub_lstrip:
                            extraido = sub_lstrip.split()[0]
                        else:
                            return "", False, f"En Ln {fila_num}, Col {col_num} solo hay espacios"
                else:
                    return "", False, f"La línea {fila_num} solo tiene {len(linea_usar)} caracteres"
            else:
                return "", False, f"La fila {fila_num} no existe"

        elif metodo == "COORD_WORD":
            fila_num = int(regla.get("fila") or 1)
            col_num = int(regla.get("columna") or 1)
            fila_idx = max(0, fila_num - 1)
            col_idx = max(0, col_num - 1)

            if 0 <= fila_idx < len(lineas):
                ln_strip = lineas[fila_idx].strip()
                sep_col = separador if separador != "" else None
                cols = [c.strip() for c in (ln_strip.split(sep_col) if sep_col else ln_strip.split())]
                if 0 <= col_idx < len(cols):
                    extraido = cols[col_idx]
                else:
                    return "", False, f"La palabra {col_num} no existe en la Fila {fila_num}"
            else:
                return "", False, f"La fila {fila_num} no existe"

    except Exception as ex:
        return val_defecto, False, f"Error: {str(ex)}"

    if extraido is not None and str(extraido).strip() != "":
        return aplicar_transformacion(extraido, transf), True, "OK"

    if val_defecto != "" and metodo not in ("COORD", "COORD_WORD", "FIXED"):
        return val_defecto, True, "Usando valor por defecto"

    return "", False, "No encontrado en el TXT"


def inspeccionar_archivos(ruta_txt, ruta_docx):
    resultado = {
        "txt_info": {"existe": False, "lineas": 0, "muestra": [], "muestra_visual": [], "etiquetas_sugeridas": []},
        "docx_info": {"existe": False, "marcadores": [], "parrafos": [], "tablas": []},
        "has_docx": HAS_DOCX
    }

    ruta_txt_res = resolver_ruta_rf(ruta_txt)
    ruta_docx_res = resolver_ruta_rf(ruta_docx)

    if ruta_txt_res and os.path.isfile(ruta_txt_res):
        txt_raw = leer_texto_con_codificacion(ruta_txt_res)
        lineas = txt_raw.splitlines()
        etiquetas = []
        for ln in lineas[:60]:
            if ":" in ln:
                posible_etiq = ln.split(":", 1)[0].strip()
                if 1 < len(posible_etiq) <= 35 and posible_etiq not in etiquetas:
                    etiquetas.append(posible_etiq)
        muestra = lineas[:250]
        resultado["txt_info"] = {
            "existe": True,
            "lineas": len(lineas),
            "muestra": muestra,
            "muestra_visual": [expandir_tabs_bloc_notas(ln, 8) for ln in muestra],
            "etiquetas_sugeridas": etiquetas[:15]
        }

    if ruta_docx_res and os.path.isfile(ruta_docx_res):
        if not HAS_DOCX:
            resultado["error"] = "Falta instalar la librería python-docx. Ejecuta en la terminal: pip install python-docx"
            return resultado

        try:
            doc = docx.Document(ruta_docx_res)
            marcadores_set = set()
            parrafos_lista = []
            patron_marcador = re.compile(r"\{\{[^{}]+\}\}")

            for idx, p in enumerate(obtener_todos_los_parrafos_bloque(doc)):
                txt_p = p.text.strip()
                if txt_p:
                    for m in patron_marcador.findall(txt_p):
                        marcadores_set.add(m)
                    if len(parrafos_lista) < 40:
                        parrafos_lista.append({"indice": idx + 1, "texto": txt_p[:80]})

            for bloque in obtener_cabeceras_y_pies(doc):
                for p in obtener_todos_los_parrafos_bloque(bloque):
                    for m in patron_marcador.findall(p.text):
                        marcadores_set.add(m)

            tablas_lista = []
            for t_idx, table in enumerate(doc.tables):
                filas_num = len(table.rows)
                cols_num = len(table.columns) if filas_num > 0 else 0
                encabezados = [c.text.strip().replace("\n", " ")[:25] for c in table.rows[0].cells] if filas_num > 0 else []
                tablas_lista.append({
                    "indice": t_idx + 1,
                    "filas": filas_num,
                    "columnas": cols_num,
                    "encabezados": encabezados
                })

            resultado["docx_info"] = {
                "existe": True,
                "marcadores": sorted(list(marcadores_set)),
                "parrafos": parrafos_lista,
                "tablas": tablas_lista
            }
        except Exception as e:
            resultado["error"] = f"No se pudo abrir la plantilla DOCX: {str(e)}"

    return resultado


def verificar_destino_en_docx(doc, operacion, destino):
    destino = str(destino or "").strip()
    if not destino:
        return False, "Destino vacío"

    if operacion == "REPLACE_MARKER":
        for p in obtener_todos_los_parrafos_bloque(doc):
            if destino in p.text:
                return True, "Marcador en cuerpo/tabla/cuadro"
        for bloque in obtener_cabeceras_y_pies(doc):
            for p in obtener_todos_los_parrafos_bloque(bloque):
                if destino in p.text:
                    return True, "Marcador en encabezado/pie"
        return False, f"Marcador {destino} no hallado en el DOCX"

    elif operacion in ("TABLE_CELL", "APPEND_CELL"):
        partes = [int(x) for x in re.findall(r"\d+", destino)]
        if len(partes) < 3:
            return False, "Usa formato T1:F2:C2 (Tabla:Fila:Columna)"
        t_idx, r_idx, c_idx = partes[0] - 1, partes[1] - 1, partes[2] - 1
        if 0 <= t_idx < len(doc.tables):
            tbl = doc.tables[t_idx]
            if 0 <= r_idx < len(tbl.rows) and 0 <= c_idx < len(tbl.rows[r_idx].cells):
                actual = tbl.rows[r_idx].cells[c_idx].text.strip().replace("\n", " ")[:30]
                return True, f"Celda válida (Actual: '{actual or 'vacía'}')"
        return False, f"La coordenada {destino} no existe en las tablas del Word"

    elif operacion == "TABLE_APPEND_ROWS":
        nums = [int(x) for x in re.findall(r"\d+", destino)]
        t_idx = (nums[0] - 1) if nums else 0
        if 0 <= t_idx < len(doc.tables):
            return True, f"Tabla {t_idx + 1} lista ({len(doc.tables[t_idx].columns)} cols)"
        return False, f"No existe la Tabla {t_idx + 1}"

    elif operacion in ("AFTER_PARAGRAPH", "REPLACE_PARAGRAPH"):
        for p in obtener_todos_los_parrafos_bloque(doc):
            if destino.lower() in p.text.lower():
                return True, "Párrafo de referencia localizado"
        return False, f"No se encontró párrafo con texto '{destino}'"

    return False, "Operación desconocida"


def _requiere_archivo_txt(reglas):
    for r in reglas:
        if r.get("activa", True) and r.get("metodo", "LABEL") != "FIXED":
            return True
    return False


def simular_generacion(cfg):
    guardar_config_word(cfg)

    if not HAS_DOCX:
        return {"error": "La librería 'python-docx' no está instalada. Abre la terminal y ejecuta: pip install python-docx"}

    ruta_txt = resolver_ruta_rf(cfg.get("ruta_txt"))
    ruta_docx = resolver_ruta_rf(cfg.get("ruta_docx"))
    reglas = cfg.get("reglas", [])

    if _requiere_archivo_txt(reglas) and (not ruta_txt or not os.path.isfile(ruta_txt)):
        return {"error": f"El archivo TXT de origen no existe: '{cfg.get('ruta_txt') or ''}'"}
    if not ruta_docx or not os.path.isfile(ruta_docx):
        return {"error": f"La plantilla Word (.docx) no existe: '{cfg.get('ruta_docx') or ''}'"}

    contenido_txt = leer_texto_con_codificacion(ruta_txt) if (ruta_txt and os.path.isfile(ruta_txt)) else ""
    nombre_txt = Path(ruta_txt).stem if ruta_txt else "SIN_TXT"

    try:
        doc = docx.Document(ruta_docx)
    except Exception as e:
        return {"error": f"No se pudo leer el archivo DOCX: {str(e)}"}

    resultados = []
    for r in reglas:
        if not r.get("activa", True):
            continue
        val, ok_txt, msg_txt = extraer_valor_txt(contenido_txt, r, nombre_txt=nombre_txt)
        ok_docx, msg_docx = verificar_destino_en_docx(doc, r.get("operacion_word", "REPLACE_MARKER"), r.get("destino_word", ""))

        if isinstance(val, list):
            muestra_val = f"[{len(val)} filas] Ej: " + (" | ".join(val[0][:4]) if val else "")
        else:
            muestra_val = str(val)

        metodo_r = r.get("metodo")
        if metodo_r == "COORD":
            desc_criterio = f"Ln {r.get('fila', 1)}, Col {r.get('columna', 1)}"
        elif metodo_r == "COORD_WORD":
            desc_criterio = f"Fila {r.get('fila', 1)}, Pal {r.get('columna', 1)}"
        else:
            desc_criterio = r.get("criterio") or "*"

        estado_ok = ok_txt and ok_docx
        resultados.append({
            "id": r.get("id"),
            "nombre": r.get("nombre", "Regla"),
            "metodo": metodo_r,
            "criterio": desc_criterio,
            "valor_extraido": muestra_val,
            "operacion_word": r.get("operacion_word"),
            "destino_word": r.get("destino_word"),
            "ok": estado_ok,
            "detalle_estado": f"{msg_txt} · {msg_docx}"
        })

    return {"resultados": resultados}


def reemplazar_marcador_en_parrafo_conservando_formato(parrafo, marcador, nuevo_texto):
    if marcador not in parrafo.text:
        return False
    reemplazado = False
    for run in parrafo.runs:
        if marcador in run.text:
            run.text = run.text.replace(marcador, str(nuevo_texto))
            reemplazado = True
    if reemplazado:
        return True

    texto_completo = parrafo.text.replace(marcador, str(nuevo_texto))
    if parrafo.runs:
        parrafo.runs[0].text = texto_completo
        for r in parrafo.runs[1:]:
            r.text = ""
    else:
        parrafo.text = texto_completo
    return True


def escribir_en_celda_conservando_estilo(celda, nuevo_texto, modo_append=False):
    if not celda.paragraphs:
        celda.text = str(nuevo_texto)
        return
    p = celda.paragraphs[0]
    texto_final = (p.text + " " + str(nuevo_texto)).strip() if modo_append and p.text.strip() else str(nuevo_texto)
    if p.runs:
        p.runs[0].text = texto_final
        for r in p.runs[1:]:
            r.text = ""
    else:
        p.text = texto_final


def _generar_un_documento_word(cfg, ruta_txt_override=None):
    ruta_txt = resolver_ruta_rf(ruta_txt_override if ruta_txt_override is not None else cfg.get("ruta_txt"))
    ruta_docx = resolver_ruta_rf(cfg.get("ruta_docx"))
    carpeta_salida_raw = str(cfg.get("carpeta_salida") or "").strip()
    plantilla_nombre = str(cfg.get("nombre_salida") or "INFORME_GENERADO.docx").strip()
    reglas = cfg.get("reglas", [])

    if _requiere_archivo_txt(reglas) and (not ruta_txt or not os.path.isfile(ruta_txt)):
        return {"error": f"El archivo TXT no existe: '{ruta_txt or ''}'"}
    if not ruta_docx or not os.path.isfile(ruta_docx):
        return {"error": "Verifica que la plantilla DOCX exista."}

    if not carpeta_salida_raw:
        carpeta_salida = str(Path(ruta_docx).parent)
    else:
        carpeta_salida = resolver_ruta_rf(carpeta_salida_raw)

    contenido_txt = leer_texto_con_codificacion(ruta_txt) if (ruta_txt and os.path.isfile(ruta_txt)) else ""
    nombre_txt_stem = Path(ruta_txt).stem if ruta_txt else "INFORME"
    doc = docx.Document(ruta_docx)

    aplicadas = 0
    advertencias = []
    ns_detectado = nombre_txt_stem

    for r in reglas:
        if not r.get("activa", True):
            continue
        val, ok_txt, _ = extraer_valor_txt(contenido_txt, r, nombre_txt=nombre_txt_stem)
        if not ok_txt:
            advertencias.append(f"'{r.get('nombre')}': dato no encontrado en TXT")
            continue

        texto_regla = f"{r.get('nombre', '')} {r.get('criterio', '')} {r.get('destino_word', '')}".lower()
        if re.search(r"(?<![a-z])(serie|serial|ns|sn|s/n)(?![a-z])", texto_regla):
            if isinstance(val, str) and val.strip():
                ns_detectado = val.strip()

        op = r.get("operacion_word", "REPLACE_MARKER")
        dest = str(r.get("destino_word") or "").strip()

        if op == "REPLACE_MARKER":
            hubo_cambio = False
            for p in obtener_todos_los_parrafos_bloque(doc):
                if reemplazar_marcador_en_parrafo_conservando_formato(p, dest, val):
                    hubo_cambio = True
            for bloque in obtener_cabeceras_y_pies(doc):
                for p in obtener_todos_los_parrafos_bloque(bloque):
                    if reemplazar_marcador_en_parrafo_conservando_formato(p, dest, val):
                        hubo_cambio = True
            if hubo_cambio:
                aplicadas += 1
            else:
                advertencias.append(f"Marcador '{dest}' no hallado")

        elif op in ("TABLE_CELL", "APPEND_CELL"):
            partes = [int(x) for x in re.findall(r"\d+", dest)]
            if len(partes) >= 3:
                t_i, r_i, c_i = partes[0] - 1, partes[1] - 1, partes[2] - 1
                if 0 <= t_i < len(doc.tables):
                    tbl = doc.tables[t_i]
                    if 0 <= r_i < len(tbl.rows) and 0 <= c_i < len(tbl.rows[r_i].cells):
                        escribir_en_celda_conservando_estilo(tbl.rows[r_i].cells[c_i], val, op == "APPEND_CELL")
                        aplicadas += 1
                    else:
                        advertencias.append(f"Celda '{dest}' fuera de rango en Tabla {t_i + 1}")
                else:
                    advertencias.append(f"Tabla '{dest}' no encontrada en el Word")
            else:
                advertencias.append(f"Coordenada '{dest}' inválida (usa T1:F2:C2)")

        elif op == "TABLE_APPEND_ROWS" and isinstance(val, list):
            nums = [int(x) for x in re.findall(r"\d+", dest)]
            t_i = (nums[0] - 1) if nums else 0
            if 0 <= t_i < len(doc.tables):
                tbl = doc.tables[t_i]
                for fila_datos in val:
                    nueva_fila = tbl.add_row()
                    for idx_c, texto_col in enumerate(fila_datos):
                        if idx_c < len(nueva_fila.cells):
                            escribir_en_celda_conservando_estilo(nueva_fila.cells[idx_c], texto_col, False)
                aplicadas += 1
            else:
                advertencias.append(f"Tabla '{dest}' no encontrada para volcar filas")

        elif op == "REPLACE_PARAGRAPH":
            for p in obtener_todos_los_parrafos_bloque(doc):
                if dest.lower() in p.text.lower():
                    if p.runs:
                        p.runs[0].text = str(val)
                        for run_extra in p.runs[1:]:
                            run_extra.text = ""
                    else:
                        p.text = str(val)
                    aplicadas += 1
                    break

        elif op == "AFTER_PARAGRAPH":
            for p in obtener_todos_los_parrafos_bloque(doc):
                if dest.lower() in p.text.lower():
                    nuevo_p = doc.add_paragraph(str(val), style=p.style)
                    p._p.addnext(nuevo_p._p)
                    aplicadas += 1
                    break

    ahora = datetime.now()
    nombre_final = (
        plantilla_nombre
        .replace("{NS}", str(ns_detectado))
        .replace("{FECHA_ISO}", ahora.strftime("%Y-%m-%d"))
        .replace("{FECHA}", ahora.strftime("%d%m%y"))
        .replace("{HORA}", ahora.strftime("%H%M"))
        .replace("{TXT}", nombre_txt_stem)
    )
    for ch in ['<', '>', ':', '"', '/', '\\', '|', '?', '*']:
        nombre_final = nombre_final.replace(ch, "_")
    if not nombre_final.lower().endswith(".docx"):
        nombre_final += ".docx"

    Path(carpeta_salida).mkdir(parents=True, exist_ok=True)
    ruta_salida_full = Path(carpeta_salida) / nombre_final

    if ruta_salida_full.resolve() == Path(ruta_docx).resolve() or ruta_salida_full.exists():
        stem = ruta_salida_full.stem
        contador = 1
        while True:
            candidato = Path(carpeta_salida) / f"{stem}.{contador}.docx"
            if not candidato.exists() and candidato.resolve() != Path(ruta_docx).resolve():
                ruta_salida_full = candidato
                break
            contador += 1

    try:
        doc.save(str(ruta_salida_full))
    except PermissionError:
        return {"error": f"Permiso denegado al guardar '{ruta_salida_full}'. Cierra el archivo en Word si lo tienes abierto."}
    except Exception as e:
        return {"error": f"Error al guardar el DOCX: {str(e)}"}

    return {
        "ok": True,
        "ruta_generada": str(ruta_salida_full),
        "carpeta_salida": str(Path(ruta_salida_full).parent),
        "aplicadas": aplicadas,
        "advertencias": advertencias
    }


def generar_documento_word(cfg):
    solo_abrir = str(cfg.get("solo_abrir") or "").strip()
    if solo_abrir:
        ruta_obj = Path(resolver_ruta_rf(solo_abrir))
        if not ruta_obj.exists():
            return {"error": f"No existe la ruta: '{solo_abrir}'"}
        try:
            os.startfile(str(ruta_obj))
            return {"ok": True, "abierto": str(ruta_obj)}
        except Exception as e:
            return {"error": f"No se pudo abrir '{ruta_obj}': {str(e)}"}

    guardar_config_word(cfg)

    if not HAS_DOCX:
        return {"error": "Ejecuta 'pip install python-docx' en la terminal antes de generar."}

    # MODO GENERACIÓN POR LOTES (CARPETA COMPLETA DE TXT/PRN/CSV)
    if cfg.get("modo_lote"):
        carpeta_lote = resolver_ruta_rf(cfg.get("carpeta_lote"))
        if not carpeta_lote or not os.path.isdir(carpeta_lote):
            return {"error": "Selecciona una carpeta válida con archivos TXT/PRN para el lote."}

        exts = {".txt", ".prn", ".csv", ".log"}
        archivos_txt = sorted(
            [p for p in Path(carpeta_lote).iterdir() if p.is_file() and p.suffix.lower() in exts],
            key=lambda p: p.name.lower()
        )
        if not archivos_txt:
            return {"error": f"No se encontraron archivos .txt, .prn, .csv o .log en '{carpeta_lote}'."}

        generados = []
        errores = []
        carpeta_out_final = ""
        for f_txt in archivos_txt:
            res_uno = _generar_un_documento_word(cfg, ruta_txt_override=str(f_txt))
            if res_uno.get("ok"):
                generados.append(res_uno["ruta_generada"])
                carpeta_out_final = res_uno["carpeta_salida"]
            else:
                errores.append(f"{f_txt.name}: {res_uno.get('error', 'Error desconocido')}")

        if not generados:
            return {"error": "No se pudo generar ningún documento del lote:\n" + "\n".join(errores[:10])}

        if cfg.get("abrir_al_generar") and carpeta_out_final:
            try:
                os.startfile(carpeta_out_final)
            except Exception:
                pass

        return {
            "ok": True,
            "modo_lote": True,
            "total": len(archivos_txt),
            "generados": generados,
            "errores": errores,
            "carpeta_salida": carpeta_out_final
        }

    # MODO DOCUMENTO INDIVIDUAL
    res = _generar_un_documento_word(cfg)
    if res.get("ok") and cfg.get("abrir_al_generar"):
        try:
            os.startfile(res["ruta_generada"])
        except Exception:
            pass
    return res


# ============================================================================
# GESTIÓN DE ESTADOS INDIVIDUALES (.json)
# - Tus estados:             <BASE_DIR>/estados/informes/
# - Estados predeterminados: <BASE_DIR>/Estados predeterminados/informes/
# ============================================================================
ESTADOS_ROOT_DIR = BASE_DIR / "estados"
ESTADOS_BBDD_DIR = ESTADOS_ROOT_DIR / "bbdd"
ESTADOS_WORD_DIR = ESTADOS_ROOT_DIR / "informes"
ESTADOS_PNA_DIR  = ESTADOS_ROOT_DIR / "carpetas"

ESTADOS_PRED_ROOT_DIR = BASE_DIR / "Estados predeterminados"
ESTADOS_PRED_BBDD_DIR = ESTADOS_PRED_ROOT_DIR / "bbdd"
ESTADOS_PRED_WORD_DIR = ESTADOS_PRED_ROOT_DIR / "informes"
ESTADOS_PRED_PNA_DIR  = ESTADOS_PRED_ROOT_DIR / "carpetas"


def asegurar_carpetas_estados():
    for d in (
        ESTADOS_BBDD_DIR, ESTADOS_WORD_DIR, ESTADOS_PNA_DIR,
        ESTADOS_PRED_BBDD_DIR, ESTADOS_PRED_WORD_DIR, ESTADOS_PRED_PNA_DIR
    ):
        d.mkdir(parents=True, exist_ok=True)
    return ESTADOS_WORD_DIR


def _nombre_archivo_seguro(nombre, fallback="estado"):
    limpio = re.sub(r'[<>:"/\\|?*]+', "_", str(nombre)).strip(" .")
    return limpio or fallback


def _leer_json_preset_word(ruta_archivo):
    try:
        with open(ruta_archivo, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict) or data.get("tipo") != "word_preset":
            return None
        if not isinstance(data.get("config"), dict):
            return None
        return data
    except Exception:
        return None


def _cargar_presets_word_con_rutas():
    asegurar_carpetas_estados()
    presets = []
    usados = set()
    pendientes_id = []

    fuentes = [
        (ESTADOS_PRED_WORD_DIR, True),
        (ESTADOS_WORD_DIR, False),
    ]

    for carpeta, es_pred in fuentes:
        for ruta in sorted(carpeta.glob("*.json")):
            data = _leer_json_preset_word(ruta)
            if not data:
                continue
            pid = data.get("id")
            if isinstance(pid, int) and pid > 0 and pid not in usados:
                usados.add(pid)
                presets.append((ruta, data, es_pred))
            else:
                pendientes_id.append((ruta, data, es_pred))

    siguiente_id = (max(usados) + 1) if usados else 1
    for ruta, data, es_pred in pendientes_id:
        data["id"] = siguiente_id
        siguiente_id += 1
        try:
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
        except Exception:
            pass
        presets.append((ruta, data, es_pred))

    presets.sort(key=lambda item: (0 if item[2] else 1, item[1]["id"]))
    return presets


def listar_presets_word_archivos():
    return [
        {
            "id": data["id"],
            "nombre": str(data.get("nombre") or ruta.stem),
            "config": data["config"],
            "creado_en": str(data.get("creado_en") or ""),
            "archivo": ruta.name,
            "es_predeterminado": es_pred
        }
        for ruta, data, es_pred in _cargar_presets_word_con_rutas()
    ]


def _escribir_preset_word_archivo(nombre, config, preset_id=None, creado_en=None, carpeta_destino=None):
    asegurar_carpetas_estados()
    carpeta = carpeta_destino or ESTADOS_WORD_DIR
    nombre = str(nombre).strip()
    existentes = _cargar_presets_word_con_rutas()

    ruta_objetivo = None
    id_final = preset_id

    for ruta, data, es_pred in existentes:
        if str(data.get("nombre", "")).lower() == nombre.lower() and ruta.parent == carpeta:
            id_final = data["id"]
            ruta_objetivo = ruta
            creado_en = creado_en or data.get("creado_en")
            break

    if id_final is None:
        id_final = max((data["id"] for _, data, _ in existentes), default=0) + 1

    if ruta_objetivo is None:
        base = _nombre_archivo_seguro(nombre, f"estado_{id_final}")
        ruta_objetivo = carpeta / f"{base}.json"
        if ruta_objetivo.exists():
            ruta_objetivo = carpeta / f"{base}_{id_final}.json"

    paquete = {
        "app": "RF-TRACE",
        "tipo": "word_preset",
        "version": 1,
        "id": id_final,
        "nombre": nombre,
        "creado_en": creado_en or datetime.now().strftime("%d/%m/%Y"),
        "config": config
    }

    with open(ruta_objetivo, "w", encoding="utf-8") as f:
        json.dump(paquete, f, ensure_ascii=False, indent=2)

    return paquete, ruta_objetivo


def migrar_y_asegurar_presets_word():
    asegurar_carpetas_estados()

    for ruta in list(ESTADOS_WORD_DIR.glob("*.json")):
        data = _leer_json_preset_word(ruta)
        if data and str(data.get("nombre", "")).lower() == NOMBRE_PRESET_EJEMPLO_WORD.lower():
            try:
                ruta.unlink(missing_ok=True)
            except Exception:
                pass

    nombres_pred = {
        str(data.get("nombre", "")).lower()
        for _, data, es_pred in _cargar_presets_word_con_rutas() if es_pred
    }
    if NOMBRE_PRESET_EJEMPLO_WORD.lower() not in nombres_pred:
        _escribir_preset_word_archivo(
            NOMBRE_PRESET_EJEMPLO_WORD,
            obtener_config_ejemplo_word(),
            preset_id=1,
            carpeta_destino=ESTADOS_PRED_WORD_DIR
        )

    nombres_existentes = {p["nombre"].lower() for p in listar_presets_word_archivos()}
    try:
        conn = get_word_db()
        rows = conn.execute("SELECT nombre, config_json, creado_en FROM word_presets ORDER BY id ASC").fetchall()
        conn.close()
        for r in rows:
            if r["nombre"].lower() not in nombres_existentes:
                _escribir_preset_word_archivo(
                    r["nombre"],
                    json.loads(r["config_json"]),
                    creado_en=r["creado_en"],
                    carpeta_destino=ESTADOS_WORD_DIR
                )
                nombres_existentes.add(r["nombre"].lower())
    except Exception:
        pass


def abrir_carpeta_estados():
    carpeta = asegurar_carpetas_estados().resolve()
    try:
        os.startfile(str(carpeta))
        return {"ok": True, "ruta": str(carpeta)}
    except Exception as e:
        return {"error": f"No se pudo abrir la carpeta '{carpeta}': {str(e)}"}


def exportar_preset_word(preset_id=None):
    import shutil
    presets = _cargar_presets_word_con_rutas()
    objetivo = None
    if preset_id is not None:
        objetivo = next((item for item in presets if item[1]["id"] == int(preset_id)), None)
    elif presets:
        objetivo = presets[0]

    if not objetivo:
        return {"error": "No hay ningún perfil seleccionado para exportar."}

    ruta_origen, _, _ = objetivo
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
                    title="Exportar copia del Estado de Informes Word",
                    initialfile=ruta_origen.name,
                    defaultextension=".json",
                    filetypes=[("Estados RF-TRACE (*.json)", "*.json")]
                )
            finally:
                root.destroy()

        ruta_destino = _ejecutar_tk(_ask_save)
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


def importar_preset_word():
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
                    title="Importar Estado de Informes Word (.json)",
                    filetypes=[("Estados RF-TRACE (*.json)", "*.json"), ("Todos los archivos", "*.*")]
                )
            finally:
                root.destroy()

        ruta_origen = _ejecutar_tk(_ask_open)
    except Exception as e:
        return {"error": f"No se pudo abrir el selector de archivos: {str(e)}"}

    if not ruta_origen:
        return {"cancelado": True}

    origen_path = Path(ruta_origen)
    paquete = _leer_json_preset_word(origen_path)
    if not paquete or not isinstance(paquete["config"].get("reglas"), list):
        return {"error": "Archivo incompatible: no corresponde a un estado válido del Generador de Informes Word."}

    nombre = str(paquete.get("nombre") or origen_path.stem).strip()
    _, destino_path = _escribir_preset_word_archivo(
        nombre=nombre,
        config=paquete["config"],
        creado_en=paquete.get("creado_en"),
        carpeta_destino=ESTADOS_WORD_DIR
    )

    estado = obtener_estado_word()
    estado["ok"] = True
    estado["importado"] = nombre
    estado["ruta_copia"] = str(destino_path.resolve())
    return estado