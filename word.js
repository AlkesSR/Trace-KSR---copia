const WORD_STATE = {
    presets: [],
    reglas: [],
    ultimaRutaGenerada: "",
    ultimaCarpetaGenerada: "",
    txtLineasVisuales: [],
    seleccionTxtActual: null
};

function escAttr(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

async function apiWord(url, method = "GET", body = null) {
    const opts = { method, headers: { "Content-Type": "application/json" } };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    const data = await res.json();
    if (!res.ok) {
        throw new Error(data.error || `Error HTTP ${res.status}`);
    }
    return data;
}

window.addEventListener("DOMContentLoaded", async () => {
    const temaGuardado = localStorage.getItem("rf_trace_theme") || "dark";
    document.documentElement.dataset.theme = temaGuardado;

    configurarEventosWord();
    await cargarEstadoInicialWord();
});

async function cargarEstadoInicialWord() {
    try {
        const data = await apiWord("/api/word/config");
        WORD_STATE.presets = data.presets || [];
        const badge = document.getElementById("badgeEstadoDocxLib");
        if (badge) {
            badge.innerHTML = data.has_docx
                ? `<span style="color:#16a34a;font-weight:700;">● Motor python-docx activo</span>`
                : `<span style="color:#ef4444;font-weight:700;">⚠️ Falta ejecutar: pip install python-docx</span>`;
        }
        const cfgGuardada = (data.config && typeof data.config === "object") ? data.config : null;
        const tieneConfigValida = Boolean(
            cfgGuardada && (
                (Array.isArray(cfgGuardada.reglas) && cfgGuardada.reglas.length > 0) ||
                cfgGuardada.ruta_txt ||
                cfgGuardada.ruta_docx ||
                cfgGuardada.carpeta_salida
            )
        );

        if (tieneConfigValida) {
            const normalizarCfg = (c) => {
                const copia = { ...(c || {}) };
                delete copia.abrir_al_generar;
                return JSON.stringify(copia);
            };
            const cfgStr = normalizarCfg(cfgGuardada);
            const presetCoincidente = WORD_STATE.presets.find(p => normalizarCfg(p.config) === cfgStr);
            renderSelectorPresetsWord(presetCoincidente ? presetCoincidente.id : null);
            aplicarConfigWordEnUI(cfgGuardada);
        } else {
            const presetEjemplo = WORD_STATE.presets.find(p => p.nombre.includes("Ejemplo Completo"));
            if (presetEjemplo) {
                renderSelectorPresetsWord(presetEjemplo.id);
                aplicarConfigWordEnUI(presetEjemplo.config);
            } else {
                renderSelectorPresetsWord();
                aplicarConfigWordEnUI({});
            }
        }
    } catch (e) {
        console.error("Error cargando módulo Word:", e);
    }
}

function renderSelectorPresetsWord(idSeleccionar = null) {
    const sel = document.getElementById("selectPresetWord");
    if (!sel) return;
    if (typeof aplicarOrdenGuardadoPresetsWord === "function") aplicarOrdenGuardadoPresetsWord();
    const prev = idSeleccionar !== null ? String(idSeleccionar) : sel.value;
    sel.innerHTML = "";
    if (!WORD_STATE.presets.length) {
        sel.innerHTML = `<option value="">-- Sin perfiles guardados --</option>`;
        return;
    }
    WORD_STATE.presets.forEach(p => {
        const opt = document.createElement("option");
        opt.value = String(p.id);
        opt.textContent = `⭐ ${p.nombre}`;
        sel.appendChild(opt);
    });
    if (prev && WORD_STATE.presets.some(p => String(p.id) === prev)) {
        sel.value = prev;
    }
}

function resetearVistaPreviaWord() {
    const btnGen = document.getElementById("btnGenerarWord");
    if (btnGen) btnGen.disabled = true;
    const tbody = document.getElementById("tbodySimuladorWord");
    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align:center;padding:30px;color:var(--text-muted);">
                    Selecciona tu archivo <strong>.txt</strong> y tu plantilla <strong>.docx</strong> y pulsa <strong>"🔍 1. Validar y Simular"</strong>.
                </td>
            </tr>
        `;
    }
}

function aplicarConfigWordEnUI(cfg) {
    document.getElementById("wordRutaTxt").value = cfg.ruta_txt || "";
    document.getElementById("wordRutaDocx").value = cfg.ruta_docx || "";
    document.getElementById("wordCarpetaSalida").value = cfg.carpeta_salida || "";
    document.getElementById("wordNombreSalida").value = cfg.nombre_salida || "INFORME_{NS}_{FECHA}.docx";
    WORD_STATE.reglas = Array.isArray(cfg.reglas) ? JSON.parse(JSON.stringify(cfg.reglas)) : [];
    WORD_STATE.txtLineasVisuales = [];
    WORD_STATE.seleccionTxtActual = null;

    const barraSel = document.getElementById("barraSeleccionTxt");
    if (barraSel) barraSel.style.display = "none";

    renderListaReglasWord();
    resetearVistaPreviaWord();

    const cardVisor = document.getElementById("cardVisorTxtWord");
    if (cardVisor && cardVisor.style.display === "block" && cfg.ruta_txt) {
        ejecutarInspeccionArchivos(true);
    }
}

function leerConfigWordDesdeUI() {
    const chkAbrir = document.getElementById("chkAbrirWordAlGenerar");
    return {
        ruta_txt: document.getElementById("wordRutaTxt").value.trim(),
        ruta_docx: document.getElementById("wordRutaDocx").value.trim(),
        carpeta_salida: document.getElementById("wordCarpetaSalida").value.trim(),
        nombre_salida: document.getElementById("wordNombreSalida").value.trim() || "INFORME_{NS}_{FECHA}.docx",
        abrir_al_generar: chkAbrir ? chkAbrir.checked : true,
        reglas: WORD_STATE.reglas
    };
}

function obtenerPlaceholderCriterioWord(metodo) {
    if (metodo === "LINE") return "Línea (ej: 5 o 3-8)";
    if (metodo === "FIXED") return "Texto o {FECHA}, {HORA}, {TXT}";
    if (metodo === "REGEX") return "Patrón Regex (ej: SN\\s*(\\d+))";
    return "Etiqueta / Inicio";
}

function renderListaReglasWord() {
    const cont = document.getElementById("contenedorReglasWord");
    if (!cont) return;
    cont.innerHTML = "";

    if (!WORD_STATE.reglas.length) {
        cont.innerHTML = `<div style="padding:12px;color:var(--text-muted);font-size:12px;">No hay reglas. Pulsa "➕ Añadir Regla" para crear una.</div>`;
        return;
    }

    WORD_STATE.reglas.forEach((r, idx) => {
        const card = document.createElement("div");
        card.className = "subtest-card";
        card.style.padding = "8px 10px";

        const esCoord = (r.metodo === "COORD" || r.metodo === "COORD_WORD");
        const esFixed = (r.metodo === "FIXED");
        const mostrarMarcadorFin = (r.metodo === "BETWEEN" || r.metodo === "TABLE_BLOCK");
        const ocultarSep = (r.metodo === "COORD" || esFixed);

        card.innerHTML = `
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                <input type="checkbox" ${r.activa !== false ? "checked" : ""} title="Activar/Desactivar regla"
                       onchange="WORD_STATE.reglas[${idx}].activa = this.checked">

                <input type="text" class="input-modern" style="width:135px;font-weight:700;" value="${escAttr(r.nombre || "")}"
                       placeholder="Nombre Campo" oninput="WORD_STATE.reglas[${idx}].nombre = this.value">

                <select class="input-modern" onchange="cambiarMetodoReglaWord(${idx}, this.value)">
                    <option value="COORD" ${r.metodo === "COORD" ? "selected" : ""}>📍 Coordenadas TXT (Ln / Col Bloc Notas)</option>
                    <option value="COORD_WORD" ${r.metodo === "COORD_WORD" ? "selected" : ""}>🔢 Por Fila y Nº Palabra</option>
                    <option value="LABEL" ${r.metodo === "LABEL" ? "selected" : ""}>🏷️ Por Etiqueta</option>
                    <option value="LINE" ${r.metodo === "LINE" ? "selected" : ""}>📏 Nº Línea completa (ej: 5 o 3-8)</option>
                    <option value="BETWEEN" ${r.metodo === "BETWEEN" ? "selected" : ""}>📐 Entre Marcadores</option>
                    <option value="REGEX" ${r.metodo === "REGEX" ? "selected" : ""}>🧩 Expresión Regular</option>
                    <option value="TABLE_BLOCK" ${r.metodo === "TABLE_BLOCK" ? "selected" : ""}>📊 Bloque de Filas</option>
                    <option value="FIXED" ${r.metodo === "FIXED" ? "selected" : ""}>📌 Valor Fijo / Fecha Automática</option>
                </select>

                <input type="text" class="input-modern" style="width:${esFixed ? '205px' : '145px'}; ${esCoord ? 'display:none;' : ''}" value="${escAttr(r.criterio || "")}"
                       placeholder="${escAttr(obtenerPlaceholderCriterioWord(r.metodo))}"
                       title="${esFixed ? 'Puedes escribir texto fijo o variables: {FECHA}, {FECHA_ISO}, {FECHA_CORTA}, {HORA}, {TXT}' : ''}"
                       oninput="WORD_STATE.reglas[${idx}].criterio = this.value">

                <input type="number" class="input-modern" style="width:68px; ${esCoord ? '' : 'display:none;'}" value="${r.fila ?? 1}" min="1"
                       title="Línea (Ln) tal cual sale en el Bloc de Notas" placeholder="Ln"
                       oninput="WORD_STATE.reglas[${idx}].fila = Number(this.value)">
                       
                <input type="number" class="input-modern" style="width:68px; ${esCoord ? '' : 'display:none;'}" value="${r.columna ?? 1}" min="1"
                       title="${r.metodo === 'COORD' ? 'Columna de carácter (Col) del Bloc de Notas' : 'Nº de palabra dentro de la fila'}"
                       placeholder="${r.metodo === 'COORD' ? 'Col' : 'Palabra'}"
                       oninput="WORD_STATE.reglas[${idx}].columna = Number(this.value)">

                <input type="number" class="input-modern" style="width:72px; ${r.metodo === 'COORD' ? '' : 'display:none;'}" value="${r.longitud || ''}" min="0"
                       title="Nº de letras a coger (Vacío = coge la palabra/número entero automáticamente)" placeholder="Letras(Auto)"
                       oninput="WORD_STATE.reglas[${idx}].longitud = this.value ? Number(this.value) : 0">

                <input type="text" class="input-modern" style="width:52px; ${ocultarSep ? 'display:none;' : ''}" value="${escAttr(r.separador !== undefined ? r.separador : ':')}"
                       title="Separador clave/valor o de columnas (vacío = espacios)" placeholder="Sep"
                       oninput="WORD_STATE.reglas[${idx}].separador = this.value">

                <input type="text" class="input-modern ${mostrarMarcadorFin ? '' : 'hidden'}" style="width:115px;"
                       value="${escAttr(r.marcador_fin || "")}" placeholder="Marcador Fin"
                       oninput="WORD_STATE.reglas[${idx}].marcador_fin = this.value">

                <select class="input-modern" title="Limpieza del dato" onchange="WORD_STATE.reglas[${idx}].transformacion = this.value">
                    <option value="TRIM" ${r.transformacion === "TRIM" ? "selected" : ""}>Limpiar espacios</option>
                    <option value="COMMA_TO_DOT" ${r.transformacion === "COMMA_TO_DOT" ? "selected" : ""}>Coma ➔ Punto</option>
                    <option value="DOT_TO_COMMA" ${r.transformacion === "DOT_TO_COMMA" ? "selected" : ""}>Punto ➔ Coma</option>
                    <option value="UPPER" ${r.transformacion === "UPPER" ? "selected" : ""}>MAYÚSCULAS</option>
                    <option value="LOWER" ${r.transformacion === "LOWER" ? "selected" : ""}>minúsculas</option>
                </select>

                <span style="font-weight:800;color:var(--accent);">➔</span>

                <select class="input-modern" onchange="WORD_STATE.reglas[${idx}].operacion_word = this.value">
                    <option value="REPLACE_MARKER" ${r.operacion_word === "REPLACE_MARKER" ? "selected" : ""}>Sustituir {{Marcador}}</option>
                    <option value="TABLE_CELL" ${r.operacion_word === "TABLE_CELL" ? "selected" : ""}>Celda Tabla (T1:F2:C2)</option>
                    <option value="APPEND_CELL" ${r.operacion_word === "APPEND_CELL" ? "selected" : ""}>Añadir a Celda (T1:F2:C2)</option>
                    <option value="TABLE_APPEND_ROWS" ${r.operacion_word === "TABLE_APPEND_ROWS" ? "selected" : ""}>Volcar Filas en Tabla (T1)</option>
                    <option value="REPLACE_PARAGRAPH" ${r.operacion_word === "REPLACE_PARAGRAPH" ? "selected" : ""}>Sustituir Párrafo</option>
                    <option value="AFTER_PARAGRAPH" ${r.operacion_word === "AFTER_PARAGRAPH" ? "selected" : ""}>Insertar Tras Párrafo</option>
                </select>

                <input type="text" class="input-modern" style="width:145px;font-family:Consolas,monospace;"
                       value="${escAttr(r.destino_word || "")}" placeholder="Ej: {{01}} o CMB01"
                       oninput="WORD_STATE.reglas[${idx}].destino_word = this.value">

                <button type="button" class="btn btn-sm" title="Duplicar regla" onclick="duplicarReglaWord(${idx})">📄</button>
                <button type="button" class="btn btn-sm" title="Eliminar regla" onclick="eliminarReglaWord(${idx})">🗑️</button>
            </div>
        `;
        cont.appendChild(card);
    });
}

window.cambiarMetodoReglaWord = (idx, nuevoMetodo) => {
    WORD_STATE.reglas[idx].metodo = nuevoMetodo;
    if (nuevoMetodo === "COORD" || nuevoMetodo === "COORD_WORD") {
        WORD_STATE.reglas[idx].valor_defecto = "";
        if (!WORD_STATE.reglas[idx].fila) WORD_STATE.reglas[idx].fila = 1;
        if (!WORD_STATE.reglas[idx].columna) WORD_STATE.reglas[idx].columna = 1;
    }
    if (nuevoMetodo === "FIXED" && !WORD_STATE.reglas[idx].criterio) {
        WORD_STATE.reglas[idx].criterio = "{FECHA}";
    }
    if (nuevoMetodo === "TABLE_BLOCK") {
        WORD_STATE.reglas[idx].operacion_word = "TABLE_APPEND_ROWS";
        if (!WORD_STATE.reglas[idx].destino_word) WORD_STATE.reglas[idx].destino_word = "T1";
    }
    renderListaReglasWord();
};

window.duplicarReglaWord = idx => {
    const copia = JSON.parse(JSON.stringify(WORD_STATE.reglas[idx]));
    copia.id = "regla_" + Date.now();
    copia.nombre = copia.nombre + " (Copia)";
    WORD_STATE.reglas.splice(idx + 1, 0, copia);
    renderListaReglasWord();
};

window.eliminarReglaWord = idx => {
    WORD_STATE.reglas.splice(idx, 1);
    renderListaReglasWord();
};

// ============================================================================
// VISOR INTERACTIVO TXT (CAPTURA AUTOMÁTICA DE LN Y COL)
// ============================================================================
function renderVisorTxtInteractivo(txtInfo) {
    const cont = document.getElementById("visorTxtContenido");
    const badge = document.getElementById("badgeInfoVisorTxt");
    const barraSel = document.getElementById("barraSeleccionTxt");
    if (!cont) return;

    WORD_STATE.seleccionTxtActual = null;
    if (barraSel) barraSel.style.display = "none";

    if (!txtInfo || !txtInfo.existe) {
        WORD_STATE.txtLineasVisuales = [];
        if (badge) badge.textContent = "";
        cont.innerHTML = `<div style="padding:14px;color:#94a3b8;">Archivo TXT no encontrado. Selecciónalo arriba para visualizarlo aquí.</div>`;
        return;
    }

    const lineasVis = Array.isArray(txtInfo.muestra_visual) && txtInfo.muestra_visual.length
        ? txtInfo.muestra_visual
        : (txtInfo.muestra || []);
    WORD_STATE.txtLineasVisuales = lineasVis;

    if (badge) {
        badge.textContent = `(${lineasVis.length} de ${txtInfo.lineas} líneas mostradas · Tab = 8 espacios igual que Bloc de Notas)`;
    }

    cont.innerHTML = "";
    lineasVis.forEach((lineaTexto, idx) => {
        const row = document.createElement("div");
        row.className = "txt-viewer-row";

        const lnCell = document.createElement("span");
        lnCell.className = "txt-viewer-ln";
        lnCell.textContent = `Ln ${idx + 1}`;

        const codeCell = document.createElement("span");
        codeCell.className = "txt-viewer-code";
        codeCell.dataset.lineIdx = String(idx);
        codeCell.textContent = lineaTexto || " ";

        codeCell.addEventListener("mouseup", () => capturarSeleccionEnLineaTxt(idx, codeCell));

        row.appendChild(lnCell);
        row.appendChild(codeCell);
        cont.appendChild(row);
    });
}

function capturarSeleccionEnLineaTxt(lineIdx, codeCell) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!codeCell.contains(range.startContainer) || !codeCell.contains(range.endContainer)) return;

    const lineaCompleta = WORD_STATE.txtLineasVisuales[lineIdx] || "";
    const startOffset = Math.min(range.startOffset, range.endOffset);
    const endOffset = Math.max(range.startOffset, range.endOffset);

    let fila = lineIdx + 1;
    let columna = startOffset + 1;
    let longitud = endOffset - startOffset;
    let textoCapturado = "";

    if (longitud > 0) {
        textoCapturado = lineaCompleta.slice(startOffset, endOffset);
    } else {
        // Si hizo solo clic sin arrastrar, localiza automáticamente la palabra/número bajo el cursor
        let ini = startOffset;
        while (ini > 0 && !/\s/.test(lineaCompleta[ini - 1])) ini--;
        let fin = startOffset;
        while (fin < lineaCompleta.length && !/\s/.test(lineaCompleta[fin])) fin++;
        if (fin > ini) {
            columna = ini + 1;
            longitud = 0; // 0 = modo automático hasta el siguiente espacio
            textoCapturado = lineaCompleta.slice(ini, fin);
        } else {
            textoCapturado = "";
        }
    }

    WORD_STATE.seleccionTxtActual = {
        fila,
        columna,
        longitud,
        texto: textoCapturado
    };

    const barra = document.getElementById("barraSeleccionTxt");
    const info = document.getElementById("infoSeleccionTxt");
    if (barra && info) {
        const descLen = longitud > 0 ? `${longitud} letras` : "Auto (palabra completa)";
        info.textContent = `📍 Ln ${fila}, Col ${columna} · ${descLen} → "${textoCapturado || "(vacío)"}"`;
        barra.style.display = "flex";
    }
}

async function ejecutarInspeccionArchivos(abrirVisorAutomatico = true) {
    const ruta_txt = document.getElementById("wordRutaTxt").value.trim();
    const ruta_docx = document.getElementById("wordRutaDocx").value.trim();
    const panel = document.getElementById("panelInspectorResumen");

    try {
        const res = await apiWord("/api/word/inspect", "POST", { ruta_txt, ruta_docx });
        let html = "";

        if (res.txt_info && res.txt_info.existe) {
            renderVisorTxtInteractivo(res.txt_info);
            if (abrirVisorAutomatico) {
                const cardVisor = document.getElementById("cardVisorTxtWord");
                if (cardVisor) cardVisor.style.display = "block";
            }

            const chipsEtiq = (res.txt_info.etiquetas_sugeridas || []).map(et =>
                `<button type="button" class="token-chip" onclick="crearReglaRapidaDesdeEtiqueta('${et.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}')">+ ${escAttr(et)}</button>`
            ).join(" ");
            html += `
                <div>
                    <strong style="color:var(--text-main);">📄 TXT (${res.txt_info.lineas} líneas):</strong>
                    <div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap;">${chipsEtiq || "Sin etiquetas clave:valor automáticas"}</div>
                </div>
            `;
        } else {
            renderVisorTxtInteractivo(null);
        }

        if (res.docx_info && res.docx_info.existe) {
            const chipsMarcadores = (res.docx_info.marcadores || []).map(m =>
                `<button type="button" class="token-chip" onclick="asignarDestinoAUltimaRegla('${m.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}', 'REPLACE_MARKER')">${escAttr(m)}</button>`
            ).join(" ");

            const infoTablas = (res.docx_info.tablas || []).map(t =>
                `<button type="button" class="token-chip" title="Encabezados: ${escAttr(t.encabezados.join(' | '))}"
                         onclick="asignarDestinoAUltimaRegla('T${t.indice}:F2:C2', 'TABLE_CELL')">
                    📊 Tabla T${t.indice} (${t.filas}x${t.columnas})
                </button>`
            ).join(" ");

            html += `
                <div style="margin-top:6px;">
                    <strong style="color:var(--text-main);">📘 Marcadores en Word:</strong>
                    <div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap;">${chipsMarcadores || "No se detectaron marcadores {{...}}"}</div>
                </div>
                <div style="margin-top:6px;">
                    <strong style="color:var(--text-main);">📊 Tablas detectadas en Word:</strong>
                    <div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap;">${infoTablas || "Sin tablas en el documento"}</div>
                </div>
            `;
        }

        if (res.error) {
            html += `<div style="color:#ef4444;font-weight:700;">⚠️ ${escAttr(res.error)}</div>`;
        }

        panel.innerHTML = html || "Archivos aún no encontrados en las rutas indicadas.";
    } catch (err) {
        panel.innerHTML = `<div style="color:#ef4444;">⚠️ ${escAttr(err.message)}</div>`;
    }
}

window.crearReglaRapidaDesdeEtiqueta = etiqueta => {
    const marcadorSugerido = `{{${etiqueta.toUpperCase().replace(/\s+/g, "_")}}}`;
    WORD_STATE.reglas.push({
        id: "regla_" + Date.now(),
        activa: true,
        nombre: etiqueta,
        metodo: "LABEL",
        criterio: etiqueta,
        separador: ":",
        marcador_fin: "",
        fila: 1,
        columna: 1,
        longitud: 0,
        transformacion: "TRIM",
        valor_defecto: "",
        operacion_word: "REPLACE_MARKER",
        destino_word: marcadorSugerido
    });
    renderListaReglasWord();
};

window.asignarDestinoAUltimaRegla = (destino, operacion) => {
    if (!WORD_STATE.reglas.length) {
        crearReglaRapidaDesdeEtiqueta(destino.replace(/[{}]/g, ""));
    }
    const ultima = WORD_STATE.reglas[WORD_STATE.reglas.length - 1];
    ultima.operacion_word = operacion;
    ultima.destino_word = destino;
    renderListaReglasWord();
};

function mostrarBarraResultadoGeneracion(texto, rutaDocx, carpetaSalida) {
    WORD_STATE.ultimaRutaGenerada = rutaDocx || "";
    WORD_STATE.ultimaCarpetaGenerada = carpetaSalida || "";

    const barra = document.getElementById("barraResultadoWord");
    const lbl = document.getElementById("textoResultadoWord");
    const btnDocx = document.getElementById("btnAbrirUltimoDocx");
    if (!barra || !lbl) return;

    lbl.textContent = texto;
    if (btnDocx) {
        btnDocx.style.display = rutaDocx ? "inline-flex" : "none";
    }
    barra.style.display = "flex";
}

function configurarEventosWord() {
    document.getElementById("btnToggleThemeWord").onclick = () => {
        const html = document.documentElement;
        const nuevo = html.dataset.theme === "dark" ? "light" : "dark";
        html.dataset.theme = nuevo;
        localStorage.setItem("rf_trace_theme", nuevo);
    };

    document.getElementById("btnBrowseTxt").onclick = async () => {
        const res = await apiWord("/api/word/select_file", "POST", { titulo: "Seleccionar Archivo TXT / PRN", tipo: "TXT" });
        if (res.ruta) {
            document.getElementById("wordRutaTxt").value = res.ruta;
            await ejecutarInspeccionArchivos(true);
        }
    };

    document.getElementById("btnBrowseDocx").onclick = async () => {
        const res = await apiWord("/api/word/select_file", "POST", { titulo: "Seleccionar Plantilla Word (.docx)", tipo: "DOCX" });
        if (res.ruta) {
            document.getElementById("wordRutaDocx").value = res.ruta;
            await ejecutarInspeccionArchivos(false);
        }
    };

    document.getElementById("btnBrowseSalidaWord").onclick = async () => {
        const res = await apiWord("/api/word/select_folder", "POST", { titulo: "Seleccionar Carpeta de Salida" });
        if (res.ruta) {
            document.getElementById("wordCarpetaSalida").value = res.ruta;
        }
    };

    document.getElementById("btnInspeccionarArchivos").onclick = () => ejecutarInspeccionArchivos(true);

    document.getElementById("btnToggleVisorTxt").onclick = async () => {
        const card = document.getElementById("cardVisorTxtWord");
        if (!card) return;
        const estabaOculto = (card.style.display === "none" || !card.style.display);
        card.style.display = estabaOculto ? "block" : "none";
        if (estabaOculto && !WORD_STATE.txtLineasVisuales.length && document.getElementById("wordRutaTxt").value.trim()) {
            await ejecutarInspeccionArchivos(true);
        }
    };

    document.getElementById("btnCrearReglaDesdeSeleccionTxt").onclick = () => {
        const sel = WORD_STATE.seleccionTxtActual;
        if (!sel) return;
        const sigNum = String(WORD_STATE.reglas.length + 1).padStart(2, "0");
        WORD_STATE.reglas.push({
            id: "regla_" + Date.now(),
            activa: true,
            nombre: sel.texto ? `Campo (${sel.texto.slice(0, 14)})` : `Coord Ln${sel.fila}:Col${sel.columna}`,
            metodo: "COORD",
            criterio: "",
            separador: "",
            marcador_fin: "",
            fila: sel.fila,
            columna: sel.columna,
            longitud: sel.longitud,
            transformacion: "TRIM",
            valor_defecto: "",
            operacion_word: "REPLACE_MARKER",
            destino_word: `{{${sigNum}}}`
        });
        renderListaReglasWord();
    };

    document.getElementById("btnAplicarSeleccionAUltimaRegla").onclick = () => {
        const sel = WORD_STATE.seleccionTxtActual;
        if (!sel) return;
        if (!WORD_STATE.reglas.length) {
            document.getElementById("btnCrearReglaDesdeSeleccionTxt").click();
            return;
        }
        const ultima = WORD_STATE.reglas[WORD_STATE.reglas.length - 1];
        ultima.metodo = "COORD";
        ultima.fila = sel.fila;
        ultima.columna = sel.columna;
        ultima.longitud = sel.longitud;
        renderListaReglasWord();
    };

    document.getElementById("btnAddReglaWord").onclick = () => {
        WORD_STATE.reglas.push({
            id: "regla_" + Date.now(),
            activa: true,
            nombre: "Nuevo Dato",
            metodo: "COORD",
            criterio: "",
            separador: "",
            marcador_fin: "",
            fila: 1,
            columna: 1,
            longitud: 0,
            transformacion: "TRIM",
            valor_defecto: "",
            operacion_word: "REPLACE_MARKER",
            destino_word: "{{01}}"
        });
        renderListaReglasWord();
    };

    const cargarPerfilSeleccionadoWord = () => {
        const selId = Number(document.getElementById("selectPresetWord").value);
        const preset = WORD_STATE.presets.find(p => Number(p.id) === selId);
        if (preset) {
            aplicarConfigWordEnUI(preset.config);
            apiWord("/api/word/save_config", "POST", leerConfigWordDesdeUI()).catch(() => {});
        }
    };

    document.getElementById("selectPresetWord").addEventListener("change", () => {
        cargarPerfilSeleccionadoWord();
        const selId = Number(document.getElementById("selectPresetWord").value);
        const preset = WORD_STATE.presets.find(p => Number(p.id) === selId);
        if (preset && preset.nombre.includes("Ejemplo Completo")) {
            mostrarAvisoInicioWord();
        }
    });

    // BOTÓN DINÁMICO: "💾 Guardar y sobreescribir" (vacío) <-> "➕ Crear" (con texto)
    const actualizarTextoBotonGuardarWord = () => {
        const inp = document.getElementById("inputNombrePresetWord");
        const btn = document.getElementById("btnGuardarPresetWord");
        if (!inp || !btn) return;
        if (inp.value.trim().length > 0) {
            btn.textContent = "➕ Crear";
            btn.title = "Crear un nuevo perfil con este nombre y las reglas actuales";
        } else {
            btn.textContent = "💾 Guardar y sobreescribir";
            btn.title = "Guardar los cambios actuales dentro del perfil seleccionado";
        }
    };

    document.getElementById("inputNombrePresetWord").addEventListener("input", actualizarTextoBotonGuardarWord);
    actualizarTextoBotonGuardarWord();

    document.getElementById("btnGuardarPresetWord").onclick = async () => {
        const inp = document.getElementById("inputNombrePresetWord");
        const nombreNuevo = (inp?.value || "").trim();

        if (nombreNuevo) {
            try {
                const cfg = leerConfigWordDesdeUI();
                const res = await apiWord("/api/word/preset/save", "POST", { nombre: nombreNuevo, config: cfg });
                WORD_STATE.presets = res.presets || [];
                const guardado = WORD_STATE.presets.find(p => p.nombre.toLowerCase() === nombreNuevo.toLowerCase());
                renderSelectorPresetsWord(guardado ? guardado.id : null);
                inp.value = "";
                actualizarTextoBotonGuardarWord();
                alert(`✅ Nuevo perfil "${nombreNuevo}" creado con éxito.`);
            } catch (err) {
                alert(err.message);
            }
            return;
        }

        const selId = Number(document.getElementById("selectPresetWord").value);
        const actual = WORD_STATE.presets.find(p => Number(p.id) === selId);
        if (!actual) {
            return alert("No hay ningún perfil seleccionado. Escribe un nombre para crear el primero.");
        }
        if (!confirm(`¿Sobreescribir "${actual.nombre}" con la configuración y reglas actuales?`)) return;

        try {
            const cfg = leerConfigWordDesdeUI();
            const res = await apiWord("/api/word/preset/save", "POST", { nombre: actual.nombre, config: cfg });
            WORD_STATE.presets = res.presets || [];
            renderSelectorPresetsWord(actual.id);
            alert(`💾 Perfil "${actual.nombre}" sobreescrito correctamente.`);
        } catch (err) {
            alert(err.message);
        }
    };

    // POP-UP DEL LÁPIZ (RENOMBRAR Y ELIMINAR CON DOBLE CONFIRMACIÓN)
    window.cerrarModalEditarPresetWord = () => {
        const bd = document.getElementById("presetEditBackdropWord");
        if (bd) bd.style.display = "none";
    };

    document.getElementById("btnEditarPresetWord").onclick = () => {
        const selId = Number(document.getElementById("selectPresetWord").value);
        const actual = WORD_STATE.presets.find(p => Number(p.id) === selId);
        if (!actual) return alert("No hay ningún perfil seleccionado para editar.");
        document.getElementById("inputModalRenombrarPresetWord").value = actual.nombre;
        document.getElementById("presetEditBackdropWord").style.display = "flex";
    };

    document.getElementById("presetEditBackdropWord").addEventListener("click", e => {
        if (e.target.id === "presetEditBackdropWord") cerrarModalEditarPresetWord();
    });

    document.getElementById("btnConfirmarRenombrarPresetWord").onclick = async () => {
        const selId = Number(document.getElementById("selectPresetWord").value);
        const actual = WORD_STATE.presets.find(p => Number(p.id) === selId);
        if (!actual) return;
        if (actual.es_predeterminado) {
            return alert("Los perfiles predeterminados no se pueden renombrar. Usa '➕ Crear' para guardar una copia con otro nombre.");
        }

        const nuevoNombre = document.getElementById("inputModalRenombrarPresetWord").value.trim();
        if (!nuevoNombre) return alert("El nombre no puede estar vacío.");
        if (nuevoNombre === actual.nombre) return cerrarModalEditarPresetWord();
        const duplicado = WORD_STATE.presets.some(x =>
            x.nombre.toLowerCase() === nuevoNombre.toLowerCase() && Number(x.id) !== selId
        );
        if (duplicado) {
            return alert(`Ya existe otro perfil llamado "${nuevoNombre}". Elige un nombre diferente.`);
        }

        try {
            const ordenViejo = WORD_STATE.presets.map(x => Number(x.id));
            await apiWord("/api/word/preset/save", "POST", { nombre: nuevoNombre, config: actual.config });
            const res = await apiWord("/api/word/preset/delete", "POST", { id: selId });
            WORD_STATE.presets = res.presets || [];
            const renombrado = WORD_STATE.presets.find(p => p.nombre.toLowerCase() === nuevoNombre.toLowerCase());
            if (renombrado) {
                const pos = ordenViejo.indexOf(selId);
                if (pos !== -1) {
                    ordenViejo[pos] = Number(renombrado.id);
                    localStorage.setItem(PRESET_ORDER_KEY_WORD, JSON.stringify(ordenViejo));
                }
            }
            renderSelectorPresetsWord(renombrado ? renombrado.id : null);
            cerrarModalEditarPresetWord();
            alert(`✏️ Perfil renombrado a "${nuevoNombre}".`);
        } catch (err) {
            alert(err.message);
        }
    };

    document.getElementById("btnConfirmarEliminarPresetWord").onclick = async () => {
        const selId = Number(document.getElementById("selectPresetWord").value);
        const actual = WORD_STATE.presets.find(p => Number(p.id) === selId);
        if (!actual) return;

        if (!confirm(`¿Seguro que quieres eliminar el perfil "${actual.nombre}"?`)) return;
        if (!confirm(`⚠️ SEGUNDA CONFIRMACIÓN:\nEsta acción no se puede deshacer.\n¿Confirmas definitivamente que deseas BORRAR "${actual.nombre}"?`)) return;

        try {
            const res = await apiWord("/api/word/preset/delete", "POST", { id: selId });
            WORD_STATE.presets = res.presets || [];
            guardarOrdenActualPresetsWord();
            cerrarModalEditarPresetWord();
            renderSelectorPresetsWord();
            cargarPerfilSeleccionadoWord();
        } catch (err) {
            alert(err.message);
        }
    };

    document.getElementById("btnSimularWord").onclick = async () => {
        try {
            const cfg = leerConfigWordDesdeUI();
            const res = await apiWord("/api/word/simulate", "POST", cfg);
            const tbody = document.getElementById("tbodySimuladorWord");
            tbody.innerHTML = "";

            const lista = res.resultados || [];
            if (!lista.length) {
                tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:30px;">No hay reglas activas configuradas.</td></tr>`;
                document.getElementById("btnGenerarWord").disabled = true;
                return;
            }

            lista.forEach(item => {
                const badge = item.ok
                    ? `<span class="lobby-chip" style="background:#16a34a;color:#fff;">✅ ${escAttr(item.detalle_estado)}</span>`
                    : `<span class="lobby-chip" style="background:#ca8a04;color:#fff;">⚠️ ${escAttr(item.detalle_estado)}</span>`;

                const tr = document.createElement("tr");
                tr.innerHTML = `
                    <td style="font-weight:700;">${escAttr(item.nombre)}</td>
                    <td><span class="lobby-chip" style="background:#475569;color:#fff;">${escAttr(item.metodo)}: ${escAttr(item.criterio || "*")}</span></td>
                    <td style="font-family:Consolas,monospace;font-weight:700;color:var(--accent);">${escAttr(item.valor_extraido || "—")}</td>
                    <td>${escAttr(item.operacion_word)}</td>
                    <td style="font-family:Consolas,monospace;font-weight:700;">${escAttr(item.destino_word)}</td>
                    <td>${badge}</td>
                `;
                tbody.appendChild(tr);
            });

            document.getElementById("btnGenerarWord").disabled = false;
        } catch (err) {
            alert("⚠️ " + err.message);
        }
    };

    document.getElementById("btnGenerarWord").onclick = async () => {
        try {
            const cfg = leerConfigWordDesdeUI();
            const res = await apiWord("/api/word/generate", "POST", cfg);
            mostrarBarraResultadoGeneracion(
                `✅ Último informe generado: ${res.ruta_generada}`,
                res.ruta_generada,
                res.carpeta_salida
            );
            let msg = `✅ Documento Word generado con éxito:\n\n📄 Ruta: ${res.ruta_generada}\n⚡ Reglas aplicadas: ${res.aplicadas}`;
            if (res.advertencias && res.advertencias.length) {
                msg += `\n\n⚠️ Advertencias:\n- ` + res.advertencias.join("\n- ");
            }
            alert(msg);
        } catch (err) {
            alert("❌ Error al generar Word: " + err.message);
        }
    };

    document.getElementById("btnGenerarLoteWord").onclick = async () => {
        const cfg = leerConfigWordDesdeUI();
        if (!cfg.ruta_docx) {
            return alert("⚠️ Selecciona primero la Plantilla Word (.docx) en el panel izquierdo.");
        }
        if (!cfg.reglas || !cfg.reglas.some(r => r.activa !== false)) {
            return alert("⚠️ Añade o activa al menos una regla antes de generar por lotes.");
        }

        try {
            const selFolder = await apiWord("/api/word/select_folder", "POST", {
                titulo: "Seleccionar Carpeta con Archivos TXT/PRN para Generar Lote"
            });
            if (!selFolder.ruta) return;

            if (!confirm(`📦 GENERACIÓN POR LOTES\n\nSe procesarán todos los archivos .txt / .prn / .csv de:\n📂 ${selFolder.ruta}\n\nUsando la plantilla:\n📘 ${cfg.ruta_docx}\n\n¿Continuar?`)) {
                return;
            }

            const res = await apiWord("/api/word/generate", "POST", {
                ...cfg,
                modo_lote: true,
                carpeta_lote: selFolder.ruta
            });

            mostrarBarraResultadoGeneracion(
                `📦 Lote completado: ${res.generados.length} de ${res.total} informes generados en ${res.carpeta_salida}`,
                res.generados[0] || "",
                res.carpeta_salida
            );

            let msg = `📦 Lote generado con éxito:\n\n✅ Informes creados: ${res.generados.length} de ${res.total}\n📂 Carpeta de salida: ${res.carpeta_salida}`;
            if (res.errores && res.errores.length) {
                msg += `\n\n⚠️ Archivos con incidencia:\n- ` + res.errores.join("\n- ");
            }
            alert(msg);
        } catch (err) {
            alert("❌ Error en generación por lotes: " + err.message);
        }
    };

    document.getElementById("btnAbrirUltimoDocx").onclick = async () => {
        if (!WORD_STATE.ultimaRutaGenerada) return;
        try {
            await apiWord("/api/word/generate", "POST", { solo_abrir: WORD_STATE.ultimaRutaGenerada });
        } catch (err) {
            alert("❌ " + err.message);
        }
    };

    document.getElementById("btnAbrirCarpetaUltimoDocx").onclick = async () => {
        if (!WORD_STATE.ultimaCarpetaGenerada) return;
        try {
            await apiWord("/api/word/generate", "POST", { solo_abrir: WORD_STATE.ultimaCarpetaGenerada });
        } catch (err) {
            alert("❌ " + err.message);
        }
    };
}

// ============================================================================
// GESTOR RÁPIDO Y ORDENACIÓN POR ARRASTRE DE PERFILES WORD
// ============================================================================
const PRESET_ORDER_KEY_WORD = "rf_word_preset_order";
let _draggedPresetIdWord = null;

function aplicarOrdenGuardadoPresetsWord() {
    if (!Array.isArray(WORD_STATE.presets) || WORD_STATE.presets.length <= 1) return;
    try {
        const guardado = JSON.parse(localStorage.getItem(PRESET_ORDER_KEY_WORD) || "[]");
        if (!Array.isArray(guardado) || !guardado.length) return;
        const posMap = new Map(guardado.map((id, idx) => [Number(id), idx]));
        WORD_STATE.presets.sort((a, b) => {
            const pa = posMap.has(Number(a.id)) ? posMap.get(Number(a.id)) : 999999;
            const pb = posMap.has(Number(b.id)) ? posMap.get(Number(b.id)) : 999999;
            return pa - pb;
        });
    } catch (e) {
        console.warn("No se pudo leer el orden de perfiles Word:", e);
    }
}

function guardarOrdenActualPresetsWord() {
    const ids = WORD_STATE.presets.map(p => Number(p.id));
    localStorage.setItem(PRESET_ORDER_KEY_WORD, JSON.stringify(ids));
}

window.abrirGestorPresetsWord = () => {
    aplicarOrdenGuardadoPresetsWord();
    renderListaGestorPresetsWord();
    const bd = document.getElementById("presetManagerBackdropWord");
    if (bd) bd.style.display = "flex";
};

window.cerrarGestorPresetsWord = () => {
    const bd = document.getElementById("presetManagerBackdropWord");
    if (bd) bd.style.display = "none";
};

function renderListaGestorPresetsWord() {
    const cont = document.getElementById("presetManagerListWord");
    if (!cont) return;
    cont.innerHTML = "";

    const sel = document.getElementById("selectPresetWord");
    const activoId = sel ? Number(sel.value) : null;

    if (!WORD_STATE.presets.length) {
        cont.innerHTML = `<div style="text-align:center;padding:20px;color:var(--text-muted);">No hay perfiles guardados todavía.</div>`;
        return;
    }

    WORD_STATE.presets.forEach(p => {
        const item = document.createElement("div");
        const esActivo = Number(p.id) === activoId;
        item.className = `preset-mgr-item${esActivo ? " is-active" : ""}`;
        item.draggable = true;
        item.dataset.presetId = String(p.id);

        const numReglas = p.config?.reglas?.length || 0;
        item.innerHTML = `
            <span class="preset-mgr-handle" title="Arrastra para reordenar">☰</span>
            <span class="preset-mgr-name" title="Clic para cargar: ${escAttr(p.nombre)}">
                ${esActivo ? "⭐ " : ""}${escAttr(p.nombre)}
                <small style="opacity:0.6;font-weight:400;">(${numReglas} reglas)</small>
            </span>
            <button type="button" class="btn btn-primary btn-sm" data-act="load" title="Cargar este perfil">⚡</button>
            <button type="button" class="btn btn-secondary btn-sm" data-act="rename" title="Renombrar">✏️</button>
            <button type="button" class="btn btn-secondary btn-sm" data-act="delete" style="color:#ef4444;" title="Eliminar">🗑️</button>
        `;

        item.addEventListener("dragstart", e => {
            _draggedPresetIdWord = Number(p.id);
            item.classList.add("dragging");
            e.dataTransfer.effectAllowed = "move";
        });

        item.addEventListener("dragend", () => {
            _draggedPresetIdWord = null;
            cont.querySelectorAll(".preset-mgr-item").forEach(el => {
                el.classList.remove("dragging", "drop-above", "drop-below");
            });
        });

        item.addEventListener("dragover", e => {
            e.preventDefault();
            if (_draggedPresetIdWord === null || _draggedPresetIdWord === Number(p.id)) return;
            const rect = item.getBoundingClientRect();
            const mitad = rect.top + rect.height / 2;
            item.classList.toggle("drop-above", e.clientY < mitad);
            item.classList.toggle("drop-below", e.clientY >= mitad);
        });

        item.addEventListener("dragleave", () => {
            item.classList.remove("drop-above", "drop-below");
        });

        item.addEventListener("drop", e => {
            e.preventDefault();
            const targetId = Number(p.id);
            if (_draggedPresetIdWord === null || _draggedPresetIdWord === targetId) return;

            const idxFrom = WORD_STATE.presets.findIndex(x => Number(x.id) === _draggedPresetIdWord);
            if (idxFrom === -1) return;

            const rect = item.getBoundingClientRect();
            const insertarDespues = e.clientY >= (rect.top + rect.height / 2);

            const [movido] = WORD_STATE.presets.splice(idxFrom, 1);
            let idxTo = WORD_STATE.presets.findIndex(x => Number(x.id) === targetId);
            if (insertarDespues) idxTo += 1;
            WORD_STATE.presets.splice(idxTo, 0, movido);

            guardarOrdenActualPresetsWord();
            renderSelectorPresetsWord(activoId);
            renderListaGestorPresetsWord();
        });

        const cargarEste = () => {
            if (sel) {
                sel.value = String(p.id);
                sel.dispatchEvent(new Event("change"));
            }
            cerrarGestorPresetsWord();
        };

        item.querySelector(".preset-mgr-name").addEventListener("click", cargarEste);
        item.querySelector('[data-act="load"]').addEventListener("click", cargarEste);

        item.querySelector('[data-act="rename"]').addEventListener("click", async () => {
            if (p.es_predeterminado) {
                return alert("Los perfiles predeterminados no se pueden renombrar. Usa '➕ Crear' para guardar una copia con otro nombre.");
            }
            const nuevoNombre = prompt("Nuevo nombre para este perfil:", p.nombre);
            if (!nuevoNombre || !nuevoNombre.trim() || nuevoNombre.trim() === p.nombre) return;
            const limpio = nuevoNombre.trim();
            const duplicado = WORD_STATE.presets.some(x =>
                x.nombre.toLowerCase() === limpio.toLowerCase() && Number(x.id) !== Number(p.id)
            );
            if (duplicado) {
                return alert(`Ya existe otro perfil llamado "${limpio}". Elige un nombre diferente.`);
            }
            try {
                const ordenViejo = WORD_STATE.presets.map(x => Number(x.id));
                await apiWord("/api/word/preset/save", "POST", { nombre: limpio, config: p.config });
                const res = await apiWord("/api/word/preset/delete", "POST", { id: Number(p.id) });
                WORD_STATE.presets = res.presets || [];
                const nuevoObj = WORD_STATE.presets.find(x => x.nombre.toLowerCase() === limpio.toLowerCase());
                if (nuevoObj) {
                    const pos = ordenViejo.indexOf(Number(p.id));
                    if (pos !== -1) {
                        ordenViejo[pos] = Number(nuevoObj.id);
                        localStorage.setItem(PRESET_ORDER_KEY_WORD, JSON.stringify(ordenViejo));
                    }
                }
                renderSelectorPresetsWord(esActivo && nuevoObj ? nuevoObj.id : activoId);
                renderListaGestorPresetsWord();
            } catch (err) {
                alert(err.message);
            }
        });

        item.querySelector('[data-act="delete"]').addEventListener("click", async () => {
            if (!confirm(`¿Seguro que quieres eliminar el perfil "${p.nombre}"?`)) return;
            if (!confirm(`⚠️ SEGUNDA CONFIRMACIÓN:\nEsta acción no se puede deshacer.\n¿Confirmas definitivamente que deseas BORRAR "${p.nombre}"?`)) return;
            try {
                const res = await apiWord("/api/word/preset/delete", "POST", { id: Number(p.id) });
                WORD_STATE.presets = res.presets || [];
                guardarOrdenActualPresetsWord();
                renderSelectorPresetsWord();
                renderListaGestorPresetsWord();
            } catch (err) {
                alert(err.message);
            }
        });

        cont.appendChild(item);
    });
}

// ============================================================================
// POP-UP DE AVISO INICIAL Y BOTONES IMPORTAR / EXPORTAR / CARPETA "estados"
// ============================================================================
window.mostrarAvisoInicioWord = () => {
    const bd = document.getElementById("wordWelcomeNoticeBackdrop");
    if (bd) bd.style.display = "flex";
};

window.cerrarAvisoInicioWord = () => {
    const bd = document.getElementById("wordWelcomeNoticeBackdrop");
    if (bd) bd.style.display = "none";
};

window.addEventListener("DOMContentLoaded", () => {
    const btnGestor = document.getElementById("btnAbrirGestorPresetsWord");
    if (btnGestor) btnGestor.addEventListener("click", abrirGestorPresetsWord);

    const bdGestor = document.getElementById("presetManagerBackdropWord");
    if (bdGestor) {
        bdGestor.addEventListener("click", e => {
            if (e.target === bdGestor) cerrarGestorPresetsWord();
        });
    }

    const bdAviso = document.getElementById("wordWelcomeNoticeBackdrop");
    if (bdAviso) {
        bdAviso.addEventListener("click", e => {
            if (e.target === bdAviso) cerrarAvisoInicioWord();
        });
    }

    window.addEventListener("keydown", e => {
        if (e.key === "Escape") {
            cerrarGestorPresetsWord();
            cerrarAvisoInicioWord();
            if (typeof cerrarModalEditarPresetWord === "function") cerrarModalEditarPresetWord();
        }
    });

    const btnExp = document.getElementById("btnExportarPresetWord");
    if (btnExp) {
        btnExp.addEventListener("click", async () => {
            const selId = Number(document.getElementById("selectPresetWord").value);
            if (!selId) return alert("No hay ningún perfil seleccionado para exportar.");
            try {
                const res = await apiWord("/api/word/preset/export", "POST", { id: selId });
                if (res.cancelado) return;
                alert(`✅ Estado exportado correctamente:\n\n📄 Archivo: ${res.archivo}\n📂 Carpeta: ${res.ruta}`);
            } catch (err) {
                alert("❌ " + err.message);
            }
        });
    }

    const btnImp = document.getElementById("btnImportarPresetWord");
    if (btnImp) {
        btnImp.addEventListener("click", async () => {
            try {
                const res = await apiWord("/api/word/preset/import", "POST", {});
                if (res.cancelado) return;
                WORD_STATE.presets = res.presets || [];
                const nuevo = WORD_STATE.presets.find(p => p.nombre.toLowerCase() === String(res.importado).toLowerCase());
                renderSelectorPresetsWord(nuevo ? nuevo.id : null);
                if (nuevo) aplicarConfigWordEnUI(nuevo.config);
                renderListaGestorPresetsWord();
                alert(`✅ Estado "${res.importado}" importado y copiado a la carpeta 'estados':\n\n📂 ${res.ruta_copia}`);
            } catch (err) {
                alert("❌ " + err.message);
            }
        });
    }

    const btnDir = document.getElementById("btnAbrirCarpetaEstadosWord");
    if (btnDir) {
        btnDir.addEventListener("click", async () => {
            try {
                await apiWord("/api/word/preset/open_folder", "POST", {});
            } catch (err) {
                alert("❌ " + err.message);
            }
        });
    }
});