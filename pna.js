const PNA_STATE = {
    graph: { nodes: [], edges: [] },
    presets: [],
    archivosSimulados: [],
    ultimoLote: null,
    zoom: 1.0,
    selectedNodes: new Set(),
    draggingNode: null,
    dragStartMouseX: 0,
    dragStartMouseY: 0,
    dragInitialPositions: {},
    marqueeActive: false,
    marqueeStartX: 0,
    marqueeStartY: 0,
    wiringFrom: null,
    contextNodeId: null,
    activePopupNoteId: null,
    uploadingPdfForNodeId: null,
    arrastrandoSeleccion: false,
    valorArrastre: true
};

const NODE_CATALOG = {
    SOURCE_SIMPLE: { title: "📂 ORIGEN: Carpeta Simple", cat: "cat-source", hasIn: false, outs: ["out"] },
    SOURCE_STRUCTURED: { title: "🗂️ ORIGEN: Carpeta Estructurada", cat: "cat-source", hasIn: false, outs: ["out"] },
    BACKUP_RAW: { title: "💾 BACKUP: Copia en Crudo", cat: "cat-backup", hasIn: true, outs: ["out"] },
    FILTER_EXT: { title: "🔍 FILTRO: Por Extensión", cat: "cat-filter", hasIn: true, outs: ["out"] },
    FILTER_NAME: { title: "🔤 FILTRO: Por Nombre / Regex", cat: "cat-filter", hasIn: true, outs: ["out"] },
    ROUTER_TYPE: { title: "🖼️ ROUTER: Imagen vs Datos", cat: "cat-filter", hasIn: true, outs: ["out_img", "out_data"] },
    ROUTER_FOLDER: { title: "🗂️ ROUTER: Por Carpeta (AD / GAIN)", cat: "cat-filter", hasIn: true, outs: [] },
    ROUTER_TEXT: { title: "🔀 ROUTER: Por Texto (_L_ / _R_)", cat: "cat-filter", hasIn: true, outs: [] },
    TRANSFORM_EXTRACT: { title: "🏷️ EXTRAER: Variable {NS}", cat: "cat-transform", hasIn: true, outs: ["out"] },
    TRANSFORM_DATE: { title: "📅 FECHA: Formato {FECHA}", cat: "cat-transform", hasIn: true, outs: ["out"] },
    TRANSFORM_NAME: { title: "✏️ PLANTILLA: Nombre Final", cat: "cat-transform", hasIn: true, outs: ["out"] },
    OUTPUT_DEST: { title: "🎯 DESTINO: Guardar / Mover", cat: "cat-output", hasIn: true, outs: [] },
    REPORT_DOCX: { title: "📄 INFORME: Plantilla Word", cat: "cat-output", hasIn: true, outs: [] },
    NOTE_NODE: { title: "📝 NOTA / DOCUMENTACIÓN", cat: "cat-note", hasIn: false, outs: [] }
};

function escAttr(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

async function apiPna(url, method = "GET", body = null) {
    const opts = { method, headers: { "Content-Type": "application/json" } };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Error HTTP ${res.status}`);
    return data;
}

window.addEventListener("DOMContentLoaded", async () => {
    try {
        const temaGuardado = localStorage.getItem("rf_trace_theme") || "dark";
        document.documentElement.dataset.theme = temaGuardado;

        configurarInteraccionLienzo();
        configurarEventosGlobalesPna();
        await cargarEstadoInicialPna();
    } catch (e) {
        alert("⚠️ Error iniciando el lienzo: " + e.message);
        console.error(e);
    }
});

async function cargarEstadoInicialPna() {
    try {
        const data = await apiPna("/api/pna/config");
        PNA_STATE.presets = data.presets || [];
        renderSelectorPresets();

        if (data.config && data.config.graph && Array.isArray(data.config.graph.nodes)) {
            PNA_STATE.graph = data.config.graph;
        } else {
            PNA_STATE.graph = { nodes: [], edges: [] };
        }

        renderGraph();
        actualizarEstadoRollbackUI(data.ultimo_lote);
    } catch (err) {
        console.error("Error cargando Pipeline PNA:", err);
    }
}

async function autoguardarGrafoActual() {
    try {
        await apiPna("/api/pna/save_config", "POST", { graph: PNA_STATE.graph });
    } catch (e) {
        console.warn("No se pudo autoguardar el grafo:", e);
    }
}

// ============================================================================
// CONTROLES DE ZOOM (LUPA) Y COORDENADAS ESCALADAS
// ============================================================================
function obtenerCoordsStage(clientX, clientY) {
    const stage = document.getElementById("canvasStage");
    if (!stage) return { x: 0, y: 0 };
    const rect = stage.getBoundingClientRect();
    return {
        x: (clientX - rect.left) / PNA_STATE.zoom,
        y: (clientY - rect.top) / PNA_STATE.zoom
    };
}

window.aplicarZoomLienzo = (nuevoZoom) => {
    const z = Math.max(0.4, Math.min(1.8, Math.round(nuevoZoom * 100) / 100));
    PNA_STATE.zoom = z;
    const stage = document.getElementById("canvasStage");
    if (stage) stage.style.transform = `scale(${z})`;
    const lbl = document.getElementById("lblZoomCanvas");
    if (lbl) lbl.textContent = `${Math.round(z * 100)}%`;
    renderEdges();
};

window.cambiarZoomLienzo = (delta) => {
    aplicarZoomLienzo(PNA_STATE.zoom + delta);
};

window.resetearZoomLienzo = () => {
    aplicarZoomLienzo(1.0);
};

// ============================================================================
// CREACIÓN Y EDICIÓN DE NODOS
// ============================================================================
function crearDatosPorDefectoNodo(type) {
    switch (type) {
        case "SOURCE_SIMPLE": return { ruta_origen: "", incluir_subcarpetas: true };
        case "SOURCE_STRUCTURED": return { ruta_origen: "", modo_lectura: "CATEGORIAS_Y_NS", subcarpetas: "AD, GAIN" };
        case "BACKUP_RAW": return {
            ruta_backup: "",
            crear_subcarpeta_fecha: true,
            prefijo_carpeta: "Backup",
            subcarpetas: ""
        };
        case "FILTER_EXT": return { extensiones: ".png, .jpg, .s1p, .s2p, .s3p, .s4p, .prn" };
        case "FILTER_NAME": return { modo: "CONTAINS", criterio: "" };
        case "ROUTER_TYPE": return {};
        case "ROUTER_FOLDER": return {
            salidas: [
                { port: "out_dir_ad", carpeta: "AD" },
                { port: "out_dir_gain", carpeta: "GAIN" }
            ]
        };
        case "ROUTER_TEXT": return {
            unificar_subcarpeta_lr: true,
            patron_subcarpeta_comun: "{NS}_{FECHA}",
            salidas: [
                { port: "out_txt_l", texto: "_L_" },
                { port: "out_txt_r", texto: "_R_" }
            ]
        };
        case "TRANSFORM_EXTRACT": return { origen_ns: "AUTO_VALIDATE", delimitador: "_", indice: 0 };
        case "TRANSFORM_DATE": return { origen_fecha: "MTIME", formato_fecha: "DDMMYY" };
        case "TRANSFORM_NAME": return {
            plantilla: "{NS}_{FECHA}{EXT}",
            reglas_carpeta: [],
            unificar_carpeta_par: false,
            patron_carpeta_par: "{NS}_{FECHA}",
            buscar_str: "",
            reemplazar_str: ""
        };
        case "OUTPUT_DEST": return { ruta_destino: "", subcarpeta_patron: "{NS}\\{TIPO}", agrupar_por_stem: true, accion: "COPY", colision: "RENAME" };
        case "REPORT_DOCX": return {
            ruta_plantilla_docx: "",
            ruta_destino: "",
            subcarpeta_patron: "{NS}",
            plantilla_nombre_word: "Informe_{NS}_{FECHA}.docx",
            extensiones_datos: ".txt, .prn, .s2p, .s1p, .csv",
            coordenadas: [
                { etiqueta: "CMB01", fila: 1, col: 1 },
                { etiqueta: "CMB02", fila: 2, col: 1 }
            ]
        };
        case "NOTE_NODE": return {
            titulo: "Instrucciones del Flujo",
            texto: "Escribe aquí las máscaras o notas de este equipo...",
            estado_vista: "EXPANDED",
            ancho_px: 310,
            alto_px: 230,
            pdf_nombre: "",
            pdf_data_url: ""
        };
        default: return {};
    }
}

window.agregarNodoDesdePaleta = (type) => {
    const wrapper = document.getElementById("canvasWrapper");
    if (!PNA_STATE.graph.nodes) PNA_STATE.graph.nodes = [];

    const scrollX = wrapper ? wrapper.scrollLeft / PNA_STATE.zoom : 0;
    const scrollY = wrapper ? wrapper.scrollTop / PNA_STATE.zoom : 0;
    const baseX = Math.round(scrollX + 90 + (PNA_STATE.graph.nodes.length * 35) % 420);
    const baseY = Math.round(scrollY + 75 + (PNA_STATE.graph.nodes.length * 35) % 280);

    const nuevoId = "node_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
    PNA_STATE.graph.nodes.push({
        id: nuevoId,
        type: type,
        x: baseX,
        y: baseY,
        data: crearDatosPorDefectoNodo(type)
    });
    PNA_STATE.selectedNodes.clear();
    PNA_STATE.selectedNodes.add(nuevoId);
    renderGraph();
    autoguardarGrafoActual();
};

window.duplicarNodoPorId = (nodeId, offsetX = 35, offsetY = 35) => {
    const orig = PNA_STATE.graph.nodes.find(n => n.id === nodeId);
    if (!orig) return null;
    const nuevoId = "node_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
    const clon = {
        id: nuevoId,
        type: orig.type,
        x: orig.x + offsetX,
        y: orig.y + offsetY,
        data: JSON.parse(JSON.stringify(orig.data || {}))
    };
    PNA_STATE.graph.nodes.push(clon);
    return nuevoId;
};

window.duplicarSeleccionados = () => {
    const ids = Array.from(PNA_STATE.selectedNodes);
    if (!ids.length) return alert("Selecciona primero uno o varios bloques (o usa clic derecho sobre un bloque).");
    const nuevos = [];
    ids.forEach(id => {
        const nid = duplicarNodoPorId(id, 40, 40);
        if (nid) nuevos.push(nid);
    });
    PNA_STATE.selectedNodes = new Set(nuevos);
    renderGraph();
    autoguardarGrafoActual();
};

window.eliminarNodo = (nodeId) => {
    PNA_STATE.graph.nodes = PNA_STATE.graph.nodes.filter(n => n.id !== nodeId);
    PNA_STATE.graph.edges = PNA_STATE.graph.edges.filter(e => e.from !== nodeId && e.to !== nodeId);
    PNA_STATE.selectedNodes.delete(nodeId);
    renderGraph();
    autoguardarGrafoActual();
};

window.actualizarCampoNodo = (nodeId, key, val) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n) return;
    n.data[key] = val;
    autoguardarGrafoActual();
};

// --- FUNCIONES PARA REGLAS CONDICIONALES EN TRANSFORM_NAME ---
window.agregarReglaCarpetaNombre = (nodeId) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n) return;
    if (!Array.isArray(n.data.reglas_carpeta)) n.data.reglas_carpeta = [];
    n.data.reglas_carpeta.push({ carpeta: "", plantilla: "{NS}_{FECHA}{EXT}" });
    renderGraph();
    autoguardarGrafoActual();
};

window.actualizarReglaCarpetaNombre = (nodeId, idx, campo, valor) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n || !Array.isArray(n.data.reglas_carpeta) || !n.data.reglas_carpeta[idx]) return;
    n.data.reglas_carpeta[idx][campo] = valor;
    autoguardarGrafoActual();
};

window.eliminarReglaCarpetaNombre = (nodeId, idx) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n || !Array.isArray(n.data.reglas_carpeta)) return;
    n.data.reglas_carpeta.splice(idx, 1);
    renderGraph();
    autoguardarGrafoActual();
};

// --- FUNCIONES PARA SALIDAS DINÁMICAS EN ROUTER_FOLDER ---
window.agregarSalidaRouterCarpeta = (nodeId) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n) return;
    if (!Array.isArray(n.data.salidas)) n.data.salidas = [];
    n.data.salidas.push({ port: "out_dir_" + Date.now(), carpeta: "NUEVA" });
    renderGraph();
    autoguardarGrafoActual();
};

window.actualizarSalidaRouterCarpeta = (nodeId, idx, valor) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n || !Array.isArray(n.data.salidas) || !n.data.salidas[idx]) return;
    n.data.salidas[idx].carpeta = valor;
    autoguardarGrafoActual();
};

window.eliminarSalidaRouterCarpeta = (nodeId, idx) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n || !Array.isArray(n.data.salidas)) return;
    const portBorrado = n.data.salidas[idx]?.port;
    n.data.salidas.splice(idx, 1);
    if (portBorrado && Array.isArray(PNA_STATE.graph.edges)) {
        PNA_STATE.graph.edges = PNA_STATE.graph.edges.filter(e => !(e.from === nodeId && e.outPort === portBorrado));
    }
    renderGraph();
    autoguardarGrafoActual();
};

// --- FUNCIONES PARA SALIDAS DINÁMICAS EN ROUTER_TEXT (_L_ / _R_) ---
window.agregarSalidaRouterTexto = (nodeId) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n) return;
    if (!Array.isArray(n.data.salidas)) n.data.salidas = [];
    n.data.salidas.push({ port: "out_txt_" + Date.now(), texto: "_L_" });
    renderGraph();
    autoguardarGrafoActual();
};

window.actualizarSalidaRouterTexto = (nodeId, idx, valor) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n || !Array.isArray(n.data.salidas) || !n.data.salidas[idx]) return;
    n.data.salidas[idx].texto = valor;
    autoguardarGrafoActual();
};

window.eliminarSalidaRouterTexto = (nodeId, idx) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n || !Array.isArray(n.data.salidas)) return;
    const portBorrado = n.data.salidas[idx]?.port;
    n.data.salidas.splice(idx, 1);
    if (portBorrado && Array.isArray(PNA_STATE.graph.edges)) {
        PNA_STATE.graph.edges = PNA_STATE.graph.edges.filter(e => !(e.from === nodeId && e.outPort === portBorrado));
    }
    renderGraph();
    autoguardarGrafoActual();
};

// --- FUNCIONES PARA MAPEO DE COORDENADAS EN REPORT_DOCX ---
window.agregarCoordenadaWord = (nodeId) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n) return;
    if (!Array.isArray(n.data.coordenadas)) n.data.coordenadas = [];
    const sigNum = String(n.data.coordenadas.length + 1).padStart(2, "0");
    n.data.coordenadas.push({ etiqueta: `CMB${sigNum}`, fila: 1, col: 1 });
    renderGraph();
    autoguardarGrafoActual();
};

window.actualizarCoordenadaWord = (nodeId, idx, campo, valor) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n || !Array.isArray(n.data.coordenadas) || !n.data.coordenadas[idx]) return;
    n.data.coordenadas[idx][campo] = (campo === "fila" || campo === "col") ? Number(valor) : valor;
    autoguardarGrafoActual();
};

window.eliminarCoordenadaWord = (nodeId, idx) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n || !Array.isArray(n.data.coordenadas)) return;
    n.data.coordenadas.splice(idx, 1);
    renderGraph();
    autoguardarGrafoActual();
};

// ============================================================================
// FUNCIONES DEL BLOQUE NOTA (3 ESTADOS + GESTOR DE PDF)
// ============================================================================
window.cambiarEstadoVistaNota = (nodeId, nuevoEstado) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n) return;
    if (nuevoEstado === "POPUP") {
        n.data.estado_vista = "EXPANDED";
        abrirPopupNota(nodeId);
    } else {
        n.data.estado_vista = nuevoEstado;
        renderGraph();
        autoguardarGrafoActual();
    }
};

window.cambiarDimensionesNota = (nodeId, campo, valorPx) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n) return;
    const v = Math.max(180, Math.min(900, Number(valorPx) || 260));
    n.data[campo] = v;
    renderGraph();
    autoguardarGrafoActual();
};

window.importarPdfEnNota = (nodeId) => {
    PNA_STATE.uploadingPdfForNodeId = nodeId;
    const inp = document.getElementById("hiddenPdfInputNote");
    if (inp) {
        inp.value = "";
        inp.click();
    }
};

function convertirDataUrlABlobUrl(dataUrl) {
    const partes = dataUrl.split(",");
    const mime = partes[0].match(/:(.*?);/)[1];
    const bstr = atob(partes[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) u8arr[n] = bstr.charCodeAt(n);
    const blob = new Blob([u8arr], { type: mime });
    return URL.createObjectURL(blob);
}

window.verPdfNotaNuevaVentana = (nodeId) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n || !n.data.pdf_data_url) return alert("No hay ningún PDF cargado en esta nota.");
    const blobUrl = convertirDataUrlABlobUrl(n.data.pdf_data_url);
    window.open(blobUrl, "_blank");
};

window.descargarPdfNota = (nodeId) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n || !n.data.pdf_data_url) return;
    const a = document.createElement("a");
    a.href = n.data.pdf_data_url;
    a.download = n.data.pdf_nombre || "documento_nota.pdf";
    document.body.appendChild(a);
    a.click();
    a.remove();
};

window.eliminarPdfNota = (nodeId) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n || !confirm("¿Eliminar el PDF adjunto de esta nota?")) return;
    n.data.pdf_nombre = "";
    n.data.pdf_data_url = "";
    renderGraph();
    if (PNA_STATE.activePopupNoteId === nodeId) abrirPopupNota(nodeId);
    autoguardarGrafoActual();
};

window.abrirPopupNota = (nodeId) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n) return;
    PNA_STATE.activePopupNoteId = nodeId;
    document.getElementById("notePopupTitle").textContent = `📝 ${n.data.titulo || "NOTA DE DOCUMENTACIÓN"}`;
    document.getElementById("notePopupInputTitle").value = n.data.titulo || "";
    document.getElementById("notePopupTextarea").value = n.data.texto || "";

    const actions = document.getElementById("notePopupPdfActions");
    const frame = document.getElementById("notePopupPdfFrame");

    if (n.data.pdf_data_url) {
        const blobUrl = convertirDataUrlABlobUrl(n.data.pdf_data_url);
        frame.src = blobUrl;
        actions.innerHTML = `
            <span style="font-size:11px;color:#38bdf8;font-weight:700;align-self:center;">📄 ${n.data.pdf_nombre}</span>
            <button class="btn btn-primary btn-sm" onclick="verPdfNotaNuevaVentana('${n.id}')">👁️ Ventana Nueva</button>
            <button class="btn btn-secondary btn-sm" onclick="descargarPdfNota('${n.id}')">⬇️ Descargar</button>
            <button class="btn btn-secondary btn-sm" onclick="importarPdfEnNota('${n.id}')">🔄 Cambiar PDF</button>
            <button class="btn btn-secondary btn-sm" onclick="eliminarPdfNota('${n.id}')">🗑️ Eliminar</button>
        `;
    } else {
        frame.src = "about:blank";
        actions.innerHTML = `
            <button class="btn btn-accent btn-sm" onclick="importarPdfEnNota('${n.id}')">📄 Importar archivo PDF</button>
        `;
    }

    document.getElementById("notePopupBackdrop").style.display = "flex";
};

window.actualizarNotaDesdePopup = () => {
    const nodeId = PNA_STATE.activePopupNoteId;
    if (!nodeId) return;
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n) return;
    n.data.titulo = document.getElementById("notePopupInputTitle").value;
    n.data.texto = document.getElementById("notePopupTextarea").value;
    document.getElementById("notePopupTitle").textContent = `📝 ${n.data.titulo || "NOTA"}`;
    renderGraph();
    autoguardarGrafoActual();
};

window.minimizarNotaDesdePopup = () => {
    const nodeId = PNA_STATE.activePopupNoteId;
    cerrarPopupNota();
    if (nodeId) cambiarEstadoVistaNota(nodeId, "MINIMIZED");
};

window.cerrarPopupNota = () => {
    PNA_STATE.activePopupNoteId = null;
    document.getElementById("notePopupBackdrop").style.display = "none";
};

window.seleccionarCarpetaParaNodo = async (nodeId, campo) => {
    try {
        const res = await apiPna("/api/pna/select_folder", "POST", { titulo: "Seleccionar Carpeta" });
        if (res.ruta) {
            actualizarCampoNodo(nodeId, campo, res.ruta);
            renderGraph();
        }
    } catch (e) {
        alert("Error abriendo explorador: " + e.message);
    }
};

window.detectarSubcarpetasEnNodo = async (nodeId) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n || !n.data.ruta_origen) return alert("Primero indica o selecciona la Ruta Origen en este nodo.");
    try {
        const res = await apiPna("/api/pna/scan_folders", "POST", { ruta_origen: n.data.ruta_origen });
        const nombres = (res.carpetas || []).filter(c => !c.es_destino).map(c => c.nombre);
        if (nombres.length) {
            n.data.subcarpetas = nombres.join(", ");
            renderGraph();
            autoguardarGrafoActual();
        } else {
            alert("No se encontraron subcarpetas en esa ruta.");
        }
    } catch (e) {
        alert("Error detectando: " + e.message);
    }
};

window.insertarTokenEnNodo = (nodeId, token) => {
    const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
    if (!n) return;
    n.data.plantilla = (n.data.plantilla || "") + token;
    renderGraph();
    autoguardarGrafoActual();
};

// ============================================================================
// GENERACIÓN HTML INTERNA DE CADA NODO
// ============================================================================
function generarHTMLInteriorNodo(n) {
    const d = n.data || {};
    switch (n.type) {
        case "SOURCE_SIMPLE":
            return `
                <div>
                    <label>Carpeta a leer (archivos directos):</label>
                    <div style="display:flex;gap:4px;">
                        <input type="text" class="input-modern" value="${escAttr(d.ruta_origen || '')}" placeholder="Ej: E:\\Mediciones"
                               oninput="actualizarCampoNodo('${n.id}', 'ruta_origen', this.value)">
                        <button class="btn btn-secondary btn-sm" onclick="seleccionarCarpetaParaNodo('${n.id}', 'ruta_origen')">📂</button>
                    </div>
                </div>
                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin-top:4px;">
                    <input type="checkbox" ${d.incluir_subcarpetas ? 'checked' : ''}
                           onchange="actualizarCampoNodo('${n.id}', 'incluir_subcarpetas', this.checked)">
                    <span>Buscar también en subcarpetas</span>
                </label>
            `;

        case "SOURCE_STRUCTURED":
            return `
                <div>
                    <label>Carpeta Raíz del Equipo (USB):</label>
                    <div style="display:flex;gap:4px;">
                        <input type="text" class="input-modern" value="${escAttr(d.ruta_origen || '')}" placeholder="Ej: E:\\00---EJ---"
                               oninput="actualizarCampoNodo('${n.id}', 'ruta_origen', this.value)">
                        <button class="btn btn-secondary btn-sm" onclick="seleccionarCarpetaParaNodo('${n.id}', 'ruta_origen')">📂</button>
                    </div>
                </div>
                <div>
                    <label>Estructura de subcarpetas:</label>
                    <select class="input-modern" onchange="actualizarCampoNodo('${n.id}', 'modo_lectura', this.value); renderGraph();">
                        <option value="CATEGORIAS_Y_NS" ${d.modo_lectura !== 'SOLO_NS' ? 'selected' : ''}>Carpetas Prueba (AD...) ➔ NS</option>
                        <option value="SOLO_NS" ${d.modo_lectura === 'SOLO_NS' ? 'selected' : ''}>Directo Carpetas Nº Serie</option>
                    </select>
                </div>
                ${d.modo_lectura !== 'SOLO_NS' ? `
                <div>
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                        <label>Carpetas a entrar (vacío = todas):</label>
                        <button class="btn btn-secondary btn-sm" style="padding:1px 5px;font-size:10px;" onclick="detectarSubcarpetasEnNodo('${n.id}')">🔄 Detectar</button>
                    </div>
                    <input type="text" class="input-modern" value="${escAttr(d.subcarpetas ?? 'AD, GAIN')}" placeholder="Ej: AD, GAIN"
                           oninput="actualizarCampoNodo('${n.id}', 'subcarpetas', this.value)">
                </div>` : ''}
            `;

        case "BACKUP_RAW":
            return `
                <div>
                    <label>Carpeta Raíz donde guardar Backups:</label>
                    <div style="display:flex;gap:4px;">
                        <input type="text" class="input-modern" value="${escAttr(d.ruta_backup || '')}" placeholder="Ej: C:\\Backups_Crudo_PNA"
                               oninput="actualizarCampoNodo('${n.id}', 'ruta_backup', this.value)">
                        <button class="btn btn-secondary btn-sm" onclick="seleccionarCarpetaParaNodo('${n.id}', 'ruta_backup')">📂</button>
                    </div>
                </div>
                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin-top:2px;color:#22d3ee;">
                    <input type="checkbox" ${d.crear_subcarpeta_fecha !== false ? 'checked' : ''}
                           onchange="actualizarCampoNodo('${n.id}', 'crear_subcarpeta_fecha', this.checked); renderGraph();">
                    <span>Crear carpeta Fecha_Hora (Backup_YYYYMMDD_HHMMSS)</span>
                </label>
                ${d.crear_subcarpeta_fecha !== false ? `
                <div>
                    <label>Prefijo de la carpeta con fecha:</label>
                    <input type="text" class="input-modern" style="font-family:Consolas,monospace;"
                           value="${escAttr(d.prefijo_carpeta ?? 'Backup')}" placeholder="Backup"
                           oninput="actualizarCampoNodo('${n.id}', 'prefijo_carpeta', this.value)">
                </div>` : ''}
                <div>
                    <label>Carpetas a copiar en crudo (vacío = heredar AD, GAIN del Origen):</label>
                    <input type="text" class="input-modern" style="font-family:Consolas,monospace;"
                           value="${escAttr(d.subcarpetas || '')}" placeholder="Heredar del Origen (ej: AD, GAIN)"
                           oninput="actualizarCampoNodo('${n.id}', 'subcarpetas', this.value)">
                </div>
                <div style="font-size:10px;color:var(--text-muted);background:rgba(6,182,212,0.1);padding:5px 7px;border-radius:5px;border-left:2px solid #06b6d4;">
                    🔒 <b>Prioridad 1:</b> Se copia intacto antes de que el bloque Destino mueva o renombre nada. Puedes conectarlo en serie o en paralelo.
                </div>
            `;

        case "FILTER_EXT":
            return `
                <div>
                    <label>Extensiones admitidas (separadas por coma):</label>
                    <input type="text" class="input-modern" value="${escAttr(d.extensiones || '')}" placeholder=".png, .s2p"
                           oninput="actualizarCampoNodo('${n.id}', 'extensiones', this.value)">
                </div>
            `;

        case "FILTER_NAME":
            return `
                <div>
                    <label>Modo de coincidencia:</label>
                    <select class="input-modern" onchange="actualizarCampoNodo('${n.id}', 'modo', this.value)">
                        <option value="CONTAINS" ${d.modo !== 'REGEX' ? 'selected' : ''}>Contiene el texto</option>
                        <option value="REGEX" ${d.modo === 'REGEX' ? 'selected' : ''}>Expresión Regular (Regex)</option>
                    </select>
                </div>
                <div>
                    <label>Texto o patrón:</label>
                    <input type="text" class="input-modern" value="${escAttr(d.criterio || '')}" placeholder="Ej: S11 o ^\\d{4}_"
                           oninput="actualizarCampoNodo('${n.id}', 'criterio', this.value)">
                </div>
            `;

        case "ROUTER_TYPE":
            return `
                <div style="font-size:11px;color:var(--text-muted);">
                    Divide el flujo automáticamente en 2 salidas:
                    <div style="margin-top:4px;color:#38bdf8;font-weight:700;">● Cable A: Imágenes (.png, .jpg...)</div>
                    <div style="color:#a855f7;font-weight:700;">● Cable B: Datos (.s1p, .s2p, .prn...)</div>
                </div>
            `;

        case "ROUTER_FOLDER": {
            const salidas = Array.isArray(d.salidas) ? d.salidas : [];
            const filasSalidas = salidas.map((s, idx) => `
                <div class="node-ports-row" style="gap:4px;padding:3px 0;">
                    <button type="button" class="btn btn-secondary btn-sm" style="padding:1px 5px;font-size:10px;"
                            onclick="eliminarSalidaRouterCarpeta('${n.id}', ${idx})" title="Quitar salida">✕</button>
                    <input type="text" class="input-modern" style="font-family:Consolas,monospace;font-weight:700;"
                           value="${escAttr(s.carpeta || '')}" placeholder="Carpeta (Ej: AD)"
                           oninput="actualizarSalidaRouterCarpeta('${n.id}', ${idx}, this.value)">
                    <span class="node-port-label">➔</span>
                    <div class="node-port port-out" data-node="${n.id}" data-port="${escAttr(s.port)}" title="Salida para carpeta ${escAttr(s.carpeta || '')}"></div>
                </div>
            `).join("");

            return `
                <div style="display:flex;justify-content:space-between;align-items:center;">
                    <label style="margin:0;">Separar por Carpeta (AD / GAIN):</label>
                    <button type="button" class="btn btn-secondary btn-sm" style="padding:2px 6px;font-size:10px;"
                            onclick="agregarSalidaRouterCarpeta('${n.id}')">+ Salida</button>
                </div>
                <div style="display:flex;flex-direction:column;gap:2px;margin-top:2px;">
                    ${filasSalidas}
                    <div class="node-ports-row" style="padding-top:4px;border-top:1px dashed var(--border-color);">
                        <span></span>
                        <span class="node-port-label">Resto (Default) ➔</span>
                        <div class="node-port port-out" data-node="${n.id}" data-port="out_default" title="Archivos de otras carpetas"></div>
                    </div>
                </div>
            `;
        }

        case "ROUTER_TEXT": {
            const salidas = Array.isArray(d.salidas) ? d.salidas : [];
            const filasSalidas = salidas.map((s, idx) => `
                <div class="node-ports-row" style="gap:4px;padding:3px 0;">
                    <button type="button" class="btn btn-secondary btn-sm" style="padding:1px 5px;font-size:10px;"
                            onclick="eliminarSalidaRouterTexto('${n.id}', ${idx})" title="Quitar salida">✕</button>
                    <input type="text" class="input-modern" style="font-family:Consolas,monospace;font-weight:700;"
                           value="${escAttr(s.texto || '')}" placeholder="Texto (Ej: _L_)"
                           oninput="actualizarSalidaRouterTexto('${n.id}', ${idx}, this.value)">
                    <span class="node-port-label">➔</span>
                    <div class="node-port port-out" data-node="${n.id}" data-port="${escAttr(s.port)}" title="Salida si contiene ${escAttr(s.texto || '')}"></div>
                </div>
            `).join("");

            return `
                <div style="display:flex;justify-content:space-between;align-items:center;">
                    <label style="margin:0;">Si el nombre contiene:</label>
                    <button type="button" class="btn btn-secondary btn-sm" style="padding:2px 6px;font-size:10px;"
                            onclick="agregarSalidaRouterTexto('${n.id}')">+ Salida</button>
                </div>
                <div style="display:flex;flex-direction:column;gap:2px;margin-top:2px;">
                    ${filasSalidas}
                    <div class="node-ports-row" style="padding-top:4px;border-top:1px dashed var(--border-color);">
                        <span></span>
                        <span class="node-port-label">Resto (Default) ➔</span>
                        <div class="node-port port-out" data-node="${n.id}" data-port="out_default" title="Archivos que no contienen ninguno"></div>
                    </div>
                </div>
                <div style="border-top:1px solid var(--border-color);padding-top:5px;margin-top:3px;">
                    <label style="display:flex;align-items:center;gap:6px;cursor:pointer;color:#facc15;">
                        <input type="checkbox" ${d.unificar_subcarpeta_lr ? 'checked' : ''}
                               onchange="actualizarCampoNodo('${n.id}', 'unificar_subcarpeta_lr', this.checked); renderGraph();">
                        <span>Juntar L y R en misma carpeta ({NS}_{FECHA})</span>
                    </label>
                    ${d.unificar_subcarpeta_lr ? `
                    <input type="text" class="input-modern" style="margin-top:4px;font-family:Consolas,monospace;"
                           value="${escAttr(d.patron_subcarpeta_comun || '{NS}_{FECHA}')}" placeholder="{NS}_{FECHA}"
                           oninput="actualizarCampoNodo('${n.id}', 'patron_subcarpeta_comun', this.value)">
                    ` : ''}
                </div>
            `;
        }

        case "TRANSFORM_EXTRACT":
            return `
                <div>
                    <label>¿De dónde obtener {NS}?:</label>
                    <select class="input-modern" onchange="actualizarCampoNodo('${n.id}', 'origen_ns', this.value)">
                        <option value="AUTO_VALIDATE" ${d.origen_ns === 'AUTO_VALIDATE' ? 'selected' : ''}>Carpeta + Validar (_ERROR)</option>
                        <option value="FOLDER" ${d.origen_ns === 'FOLDER' ? 'selected' : ''}>Solo nombre Carpeta Padre</option>
                        <option value="FILENAME" ${d.origen_ns === 'FILENAME' ? 'selected' : ''}>Solo Nombre del Archivo</option>
                    </select>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                    <div>
                        <label>Delimitador:</label>
                        <input type="text" class="input-modern" value="${escAttr(d.delimitador ?? '_')}"
                               oninput="actualizarCampoNodo('${n.id}', 'delimitador', this.value)">
                    </div>
                    <div>
                        <label>Posición (0=1º):</label>
                        <input type="number" class="input-modern" value="${d.indice ?? 0}" min="0" max="9"
                               oninput="actualizarCampoNodo('${n.id}', 'indice', Number(this.value))">
                    </div>
                </div>
            `;

        case "TRANSFORM_DATE":
            return `
                <div>
                    <label>Origen de {FECHA}:</label>
                    <select class="input-modern" onchange="actualizarCampoNodo('${n.id}', 'origen_fecha', this.value)">
                        <option value="MTIME" ${d.origen_fecha !== 'TODAY' ? 'selected' : ''}>🕒 Fecha real Archivo</option>
                        <option value="TODAY" ${d.origen_fecha === 'TODAY' ? 'selected' : ''}>📅 Fecha de Hoy</option>
                    </select>
                </div>
                <div>
                    <label>Formato de Fecha:</label>
                    <select class="input-modern" onchange="actualizarCampoNodo('${n.id}', 'formato_fecha', this.value)">
                        <option value="DDMMYY" ${d.formato_fecha === 'DDMMYY' ? 'selected' : ''}>ddmmaa (251026)</option>
                        <option value="DDMMYYYY" ${d.formato_fecha === 'DDMMYYYY' ? 'selected' : ''}>ddmmaaaa (25102026)</option>
                        <option value="YYYYMMDD" ${d.formato_fecha === 'YYYYMMDD' ? 'selected' : ''}>aaaammdd (20261025)</option>
                        <option value="DD-MM-YY" ${d.formato_fecha === 'DD-MM-YY' ? 'selected' : ''}>dd-mm-aa (25-10-26)</option>
                    </select>
                </div>
            `;

        case "TRANSFORM_NAME": {
            const reglas = Array.isArray(d.reglas_carpeta) ? d.reglas_carpeta : [];
            const htmlReglas = reglas.map((reg, idx) => `
                <div style="display:grid;grid-template-columns:62px 1fr 22px;gap:4px;align-items:center;margin-bottom:4px;">
                    <input type="text" class="input-modern" style="font-family:Consolas,monospace;font-weight:700;"
                           value="${escAttr(reg.carpeta || '')}" placeholder="AD / *"
                           oninput="actualizarReglaCarpetaNombre('${n.id}', ${idx}, 'carpeta', this.value)">
                    <input type="text" class="input-modern" style="font-family:Consolas,monospace;"
                           value="${escAttr(reg.plantilla || '')}" placeholder="adapt_123456_{NS}_{FECHA}{EXT}"
                           oninput="actualizarReglaCarpetaNombre('${n.id}', ${idx}, 'plantilla', this.value)">
                    <button type="button" class="btn btn-secondary btn-sm" style="padding:2px 4px;font-size:10px;"
                            onclick="eliminarReglaCarpetaNombre('${n.id}', ${idx})">✕</button>
                </div>
            `).join("");

            return `
                <div>
                    <label>Variables rápidas:</label>
                    <div style="display:flex;gap:3px;flex-wrap:wrap;margin-bottom:4px;">
                        ${["{NS}", "{FECHA}", "{TIPO}", "{REP}", "{ORIGINAL}", "{EXT}"].map(t =>
                            `<button type="button" class="token-chip" style="padding:2px 5px;font-size:10px;" onclick="insertarTokenEnNodo('${n.id}', '${t}')">${t}</button>`
                        ).join("")}
                    </div>
                    <label>Máscara de Nombre Final:</label>
                    <input type="text" class="input-modern" style="font-family:Consolas,monospace;font-weight:700;"
                           value="${escAttr(d.plantilla || '{NS}_{FECHA}{EXT}')}"
                           oninput="actualizarCampoNodo('${n.id}', 'plantilla', this.value)">
                </div>

                <div style="border-top:1px solid var(--border-color);padding-top:5px;">
                    <label style="display:flex;align-items:center;gap:6px;cursor:pointer;color:#38bdf8;">
                        <input type="checkbox" ${d.unificar_carpeta_par ? 'checked' : ''}
                               onchange="actualizarCampoNodo('${n.id}', 'unificar_carpeta_par', this.checked); renderGraph();">
                        <span>Unificar en carpeta común (No separar L/R)</span>
                    </label>
                    ${d.unificar_carpeta_par ? `
                    <input type="text" class="input-modern" style="margin-top:4px;font-family:Consolas,monospace;"
                           value="${escAttr(d.patron_carpeta_par || '{NS}_{FECHA}')}" placeholder="Carpeta común: {NS}_{FECHA}"
                           oninput="actualizarCampoNodo('${n.id}', 'patron_carpeta_par', this.value)">
                    ` : ''}
                </div>

                <div style="border-top:1px solid var(--border-color);padding-top:5px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                        <label style="margin:0;color:#c084fc;">Reglas opcionales por Carpeta:</label>
                        <button type="button" class="btn btn-secondary btn-sm" style="padding:1px 6px;font-size:10px;"
                                onclick="agregarReglaCarpetaNombre('${n.id}')">+ Regla</button>
                    </div>
                    ${htmlReglas}
                </div>
            `;
        }

        case "OUTPUT_DEST":
            return `
                <div>
                    <label>Carpeta Raíz de Destino:</label>
                    <div style="display:flex;gap:4px;">
                        <input type="text" class="input-modern" value="${escAttr(d.ruta_destino || '')}" placeholder="Ej: E:\\EJ_NS_PASADOS"
                               oninput="actualizarCampoNodo('${n.id}', 'ruta_destino', this.value)">
                        <button class="btn btn-secondary btn-sm" onclick="seleccionarCarpetaParaNodo('${n.id}', 'ruta_destino')">📂</button>
                    </div>
                </div>
                <div>
                    <label>Subcarpetas dinámicas (vacío = raíz directa):</label>
                    <input type="text" class="input-modern" style="font-family:Consolas,monospace;"
                           value="${escAttr(d.subcarpeta_patron ?? '{NS}\\{TIPO}')}" placeholder="Ej: {NS}\\{TIPO}"
                           oninput="actualizarCampoNodo('${n.id}', 'subcarpeta_patron', this.value)">
                </div>
                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                    <input type="checkbox" ${d.agrupar_por_stem ? 'checked' : ''}
                           onchange="actualizarCampoNodo('${n.id}', 'agrupar_por_stem', this.checked)">
                    <span>Subcarpeta por cada par (.png + .s2p)</span>
                </label>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                    <div>
                        <label>Acción:</label>
                        <select class="input-modern" onchange="actualizarCampoNodo('${n.id}', 'accion', this.value)">
                            <option value="COPY" ${d.accion !== 'MOVE' ? 'selected' : ''}>📄 Copiar</option>
                            <option value="MOVE" ${d.accion === 'MOVE' ? 'selected' : ''}>✂️ Mover</option>
                        </select>
                    </div>
                    <div>
                        <label>Si ya existe:</label>
                        <select class="input-modern" onchange="actualizarCampoNodo('${n.id}', 'colision', this.value)">
                            <option value="RENAME" ${d.colision === 'RENAME' ? 'selected' : ''}>🔢 .1, .2</option>
                            <option value="OVERWRITE" ${d.colision === 'OVERWRITE' ? 'selected' : ''}>⚠️ Sobrescribir</option>
                            <option value="SKIP" ${d.colision === 'SKIP' ? 'selected' : ''}>⏭️ Omitir</option>
                        </select>
                    </div>
                </div>
            `;

        case "REPORT_DOCX": {
            const coords = Array.isArray(d.coordenadas) ? d.coordenadas : [];
            const filasCoords = coords.map((c, idx) => `
                <div style="display:grid;grid-template-columns:1fr 52px 52px 22px;gap:4px;align-items:center;margin-bottom:4px;">
                    <input type="text" class="input-modern" style="font-family:Consolas,monospace;font-weight:700;color:#4ade80;"
                           value="${escAttr(c.etiqueta || '')}" placeholder="CMB01" title="Palabra clave escrita en el Word"
                           oninput="actualizarCoordenadaWord('${n.id}', ${idx}, 'etiqueta', this.value)">
                    <input type="number" class="input-modern" min="1" value="${c.fila ?? 1}" title="Nº de Línea/Fila en el TXT (empieza en 1)"
                           oninput="actualizarCoordenadaWord('${n.id}', ${idx}, 'fila', this.value)">
                    <input type="number" class="input-modern" min="1" value="${c.col ?? 1}" title="Nº de Columna en el TXT (empieza en 1)"
                           oninput="actualizarCoordenadaWord('${n.id}', ${idx}, 'col', this.value)">
                    <button type="button" class="btn btn-secondary btn-sm" style="padding:2px 4px;font-size:10px;"
                            onclick="eliminarCoordenadaWord('${n.id}', ${idx})" title="Borrar fila">✕</button>
                </div>
            `).join("");

            return `
                <div>
                    <label>Ruta completa Plantilla Word (.docx):</label>
                    <input type="text" class="input-modern" value="${escAttr(d.ruta_plantilla_docx || '')}"
                           placeholder="Ej: C:\\Plantillas\\modelo_rf.docx"
                           oninput="actualizarCampoNodo('${n.id}', 'ruta_plantilla_docx', this.value)">
                </div>
                <div>
                    <label>Carpeta Raíz donde guardar Informes:</label>
                    <div style="display:flex;gap:4px;">
                        <input type="text" class="input-modern" value="${escAttr(d.ruta_destino || '')}" placeholder="Ej: C:\\Informes_Generados"
                               oninput="actualizarCampoNodo('${n.id}', 'ruta_destino', this.value)">
                        <button class="btn btn-secondary btn-sm" onclick="seleccionarCarpetaParaNodo('${n.id}', 'ruta_destino')">📂</button>
                    </div>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1.3fr;gap:6px;">
                    <div>
                        <label>Subcarpeta:</label>
                        <input type="text" class="input-modern" style="font-family:Consolas,monospace;"
                               value="${escAttr(d.subcarpeta_patron ?? '{NS}')}" placeholder="{NS}"
                               oninput="actualizarCampoNodo('${n.id}', 'subcarpeta_patron', this.value)">
                    </div>
                    <div>
                        <label>Nombre del Word final:</label>
                        <input type="text" class="input-modern" style="font-family:Consolas,monospace;"
                               value="${escAttr(d.plantilla_nombre_word || 'Informe_{NS}_{FECHA}.docx')}"
                               oninput="actualizarCampoNodo('${n.id}', 'plantilla_nombre_word', this.value)">
                    </div>
                </div>
                <div>
                    <label>Leer datos solo de extensiones:</label>
                    <input type="text" class="input-modern" value="${escAttr(d.extensiones_datos || '.txt, .prn, .s2p')}"
                           oninput="actualizarCampoNodo('${n.id}', 'extensiones_datos', this.value)">
                </div>
                <div style="border-top:1px solid var(--border-color);padding-top:6px;margin-top:2px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                        <label style="margin:0;color:#4ade80;">Etiqueta Word ➔ Fila / Col (TXT):</label>
                        <button type="button" class="btn btn-secondary btn-sm" style="padding:1px 6px;font-size:10px;"
                                onclick="agregarCoordenadaWord('${n.id}')">+ Añadir Dato</button>
                    </div>
                    <div style="display:grid;grid-template-columns:1fr 52px 52px 22px;gap:4px;font-size:9px;color:var(--text-muted);font-weight:700;margin-bottom:2px;">
                        <span>ETIQUETA</span><span>FILA</span><span>COL</span><span></span>
                    </div>
                    ${filasCoords}
                </div>
            `;
        }

        case "NOTE_NODE": {
            if (d.estado_vista === "MINIMIZED") {
                return `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                        <span style="font-weight:800;color:#fbbf24;font-size:12px;">📝 ${escAttr(d.titulo || 'Nota')}</span>
                        ${d.pdf_data_url ? `<span title="Contiene PDF adjunto">📄</span>` : ''}
                    </div>
                `;
            }

            const altoTexto = Math.max(70, (Number(d.alto_px) || 230) - 135);
            return `
                <div>
                    <input type="text" class="input-modern" style="font-weight:800;color:#fbbf24;"
                           value="${escAttr(d.titulo || '')}" placeholder="Título de la nota..."
                           oninput="actualizarCampoNodo('${n.id}', 'titulo', this.value)">
                </div>
                <textarea class="input-modern" style="height:${altoTexto}px;resize:none;font-family:Consolas,monospace;font-size:11px;"
                          placeholder="Escribe notas, códigos L/R o instrucciones..."
                          oninput="actualizarCampoNodo('${n.id}', 'texto', this.value)">${escAttr(d.texto || '')}</textarea>

                <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                    <div>
                        <label>Ancho (px):</label>
                        <input type="number" class="input-modern" value="${d.ancho_px || 310}" min="200" max="800" step="10"
                               onchange="cambiarDimensionesNota('${n.id}', 'ancho_px', this.value)">
                    </div>
                    <div>
                        <label>Alto (px):</label>
                        <input type="number" class="input-modern" value="${d.alto_px || 230}" min="180" max="700" step="10"
                               onchange="cambiarDimensionesNota('${n.id}', 'alto_px', this.value)">
                    </div>
                </div>

                <div style="border-top:1px solid rgba(245,158,11,0.35);padding-top:6px;display:flex;flex-wrap:wrap;gap:4px;align-items:center;">
                    ${d.pdf_data_url ? `
                        <span style="font-size:10px;color:#fbbf24;font-weight:700;width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">📄 ${escAttr(d.pdf_nombre)}</span>
                        <button type="button" class="btn btn-primary btn-sm" style="padding:2px 6px;font-size:10px;" onclick="verPdfNotaNuevaVentana('${n.id}')">👁️ Abrir PDF</button>
                        <button type="button" class="btn btn-secondary btn-sm" style="padding:2px 6px;font-size:10px;" onclick="descargarPdfNota('${n.id}')">⬇️</button>
                        <button type="button" class="btn btn-secondary btn-sm" style="padding:2px 6px;font-size:10px;" onclick="importarPdfEnNota('${n.id}')">🔄</button>
                        <button type="button" class="btn btn-secondary btn-sm" style="padding:2px 6px;font-size:10px;" onclick="eliminarPdfNota('${n.id}')">🗑️</button>
                    ` : `
                        <button type="button" class="btn btn-secondary btn-sm" style="width:100%;font-size:10px;" onclick="importarPdfEnNota('${n.id}')">📄 Importar PDF a esta Nota</button>
                    `}
                </div>
            `;
        }

        default:
            return "";
    }
}

function renderGraph() {
    const layer = document.getElementById("nodesLayer");
    if (!layer) return;
    layer.innerHTML = "";

    if (!Array.isArray(PNA_STATE.graph.nodes)) return;

    PNA_STATE.graph.nodes.forEach(n => {
        const meta = NODE_CATALOG[n.type] || { title: n.type, cat: "cat-source", hasIn: true, outs: ["out"] };
        const el = document.createElement("div");
        const isSelected = PNA_STATE.selectedNodes.has(n.id);
        el.className = `flow-node ${meta.cat}${isSelected ? " node-selected" : ""}`;
        el.id = n.id;
        el.style.left = `${n.x}px`;
        el.style.top = `${n.y}px`;

        if (n.type === "TRANSFORM_NAME" || n.type === "REPORT_DOCX") el.style.width = "300px";
        if (n.type === "NOTE_NODE") {
            if (n.data?.estado_vista === "MINIMIZED") {
                el.style.width = "195px";
            } else {
                el.style.width = `${Number(n.data?.ancho_px) || 310}px`;
            }
        }

        let portsHtml = "";
        if (n.type === "NOTE_NODE") {
            portsHtml = "";
        } else if (n.type === "ROUTER_FOLDER" || n.type === "ROUTER_TEXT") {
            portsHtml = `
                <div class="node-ports-row">
                    <div class="node-port port-in" data-node="${n.id}" data-port="in" title="Entrada"></div>
                    <span class="node-port-label">⬅ Entrada</span>
                    <span></span>
                </div>
            `;
        } else if (meta.hasIn || meta.outs.length <= 1) {
            portsHtml = `
                <div class="node-ports-row">
                    ${meta.hasIn ? `<div class="node-port port-in" data-node="${n.id}" data-port="in" title="Entrada"></div><span class="node-port-label">⬅ Entrada</span>` : `<span></span>`}
                    ${meta.outs.length === 1 ? `<span class="node-port-label">Salida ➔</span><div class="node-port port-out" data-node="${n.id}" data-port="out" title="Arrastra desde aquí"></div>` : `<span></span>`}
                </div>
            `;
        } else if (meta.outs.length === 2) {
            portsHtml = `
                <div class="node-ports-row">
                    <div class="node-port port-in" data-node="${n.id}" data-port="in"></div>
                    <span class="node-port-label">⬅ Entrada</span>
                    <span class="node-port-label">Imágenes ➔</span>
                    <div class="node-port port-out" data-node="${n.id}" data-port="out_img"></div>
                </div>
                <div class="node-ports-row">
                    <span></span>
                    <span class="node-port-label">Datos (.s2p/.prn) ➔</span>
                    <div class="node-port port-out" data-node="${n.id}" data-port="out_data"></div>
                </div>
            `;
        }

        let headerButtons = `<button class="flow-node-close" onclick="eliminarNodo('${n.id}')" title="Eliminar bloque">✕</button>`;
        if (n.type === "NOTE_NODE") {
            const isMin = n.data?.estado_vista === "MINIMIZED";
            headerButtons = `
                <div style="display:flex;gap:3px;">
                    <button class="flow-node-close" onclick="cambiarEstadoVistaNota('${n.id}', '${isMin ? 'EXPANDED' : 'MINIMIZED'}')" title="${isMin ? 'Ampliar nota en el panel' : 'Minimizar nota'}">${isMin ? '🗖' : '🗕'}</button>
                    <button class="flow-node-close" onclick="cambiarEstadoVistaNota('${n.id}', 'POPUP')" title="Abrir en Pop-Up grande">🔍</button>
                    <button class="flow-node-close" onclick="eliminarNodo('${n.id}')" title="Eliminar nota">✕</button>
                </div>
            `;
        }

        el.innerHTML = `
            <div class="flow-node-header" data-drag-node="${n.id}">
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${meta.title}</span>
                ${headerButtons}
            </div>
            <div class="flow-node-body">
                ${portsHtml}
                ${generarHTMLInteriorNodo(n)}
            </div>
        `;
        layer.appendChild(el);
    });

    renderEdges();
}

function obtenerCoordenadasPuerto(nodeId, portName, isOutput) {
    const selector = `.node-port.${isOutput ? 'port-out' : 'port-in'}[data-node="${nodeId}"][data-port="${portName}"]`;
    const portEl = document.querySelector(selector);
    const stage = document.getElementById("canvasStage");
    if (!portEl || !stage) return null;

    const rPort = portEl.getBoundingClientRect();
    const rStage = stage.getBoundingClientRect();
    return {
        x: (rPort.left - rStage.left + rPort.width / 2) / PNA_STATE.zoom,
        y: (rPort.top - rStage.top + rPort.height / 2) / PNA_STATE.zoom
    };
}

function crearCurvaBezier(x1, y1, x2, y2) {
    const dx = Math.max(Math.abs(x2 - x1) * 0.5, 55);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function renderEdges(tempLine = null) {
    const svg = document.getElementById("connectionsSvg");
    if (!svg) return;
    svg.innerHTML = "";

    if (Array.isArray(PNA_STATE.graph.edges)) {
        PNA_STATE.graph.edges.forEach(edge => {
            const p1 = obtenerCoordenadasPuerto(edge.from, edge.outPort || "out", true);
            const p2 = obtenerCoordenadasPuerto(edge.to, edge.inPort || "in", false);
            if (!p1 || !p2) return;

            const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
            path.setAttribute("d", crearCurvaBezier(p1.x, p1.y, p2.x, p2.y));
            path.setAttribute("class", "connection-path");
            path.innerHTML = `<title>Haz clic para desconectar este cable</title>`;
            path.addEventListener("click", () => {
                PNA_STATE.graph.edges = PNA_STATE.graph.edges.filter(e => e.id !== edge.id);
                renderEdges();
                autoguardarGrafoActual();
            });
            svg.appendChild(path);
        });
    }

    if (tempLine) {
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", crearCurvaBezier(tempLine.x1, tempLine.y1, tempLine.x2, tempLine.y2));
        path.setAttribute("class", "connection-path-temp");
        svg.appendChild(path);
    }
}

// ============================================================================
// INTERACCIÓN DEL LIENZO: ARRASTRE EN GRUPO, CABLES, ZOOM Y CLIC DERECHO
// ============================================================================
function ocultarMenuContextual() {
    const menu = document.getElementById("nodeContextMenu");
    if (menu) menu.style.display = "none";
}

function configurarInteraccionLienzo() {
    const wrapper = document.getElementById("canvasWrapper");
    const stage = document.getElementById("canvasStage");
    const marquee = document.getElementById("marqueeBox");
    if (!stage || !wrapper) return;

    wrapper.addEventListener("wheel", e => {
        if (e.ctrlKey) {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.1 : -0.1;
            cambiarZoomLienzo(delta);
        }
    }, { passive: false });

    stage.addEventListener("contextmenu", e => {
        const nodeEl = e.target.closest(".flow-node");
        if (nodeEl) {
            e.preventDefault();
            PNA_STATE.contextNodeId = nodeEl.id;
            if (!PNA_STATE.selectedNodes.has(nodeEl.id)) {
                PNA_STATE.selectedNodes.clear();
                PNA_STATE.selectedNodes.add(nodeEl.id);
                renderGraph();
            }
            const menu = document.getElementById("nodeContextMenu");
            if (menu) {
                menu.style.display = "flex";
                menu.style.left = `${e.clientX}px`;
                menu.style.top = `${e.clientY}px`;
            }
        } else {
            ocultarMenuContextual();
        }
    });

    window.addEventListener("click", () => ocultarMenuContextual());

    stage.addEventListener("mousedown", e => {
        if (e.button !== 0) return;
        ocultarMenuContextual();

        const portOut = e.target.closest(".node-port.port-out");
        if (portOut) {
            e.stopPropagation();
            const nodeId = portOut.dataset.node;
            const portName = portOut.dataset.port;
            const coords = obtenerCoordenadasPuerto(nodeId, portName, true);
            if (coords) {
                PNA_STATE.wiringFrom = { nodeId, portName, x1: coords.x, y1: coords.y };
            }
            return;
        }

        const header = e.target.closest("[data-drag-node]");
        if (header && !e.target.closest(".flow-node-close")) {
            const nodeId = header.dataset.dragNode;
            const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
            if (!n) return;

            if (e.shiftKey) {
                if (PNA_STATE.selectedNodes.has(nodeId)) PNA_STATE.selectedNodes.delete(nodeId);
                else PNA_STATE.selectedNodes.add(nodeId);
            } else if (!PNA_STATE.selectedNodes.has(nodeId)) {
                PNA_STATE.selectedNodes.clear();
                PNA_STATE.selectedNodes.add(nodeId);
            }

            document.querySelectorAll(".flow-node").forEach(el => {
                el.classList.toggle("node-selected", PNA_STATE.selectedNodes.has(el.id));
            });

            const pt = obtenerCoordsStage(e.clientX, e.clientY);
            PNA_STATE.draggingNode = n;
            PNA_STATE.dragStartMouseX = pt.x;
            PNA_STATE.dragStartMouseY = pt.y;
            PNA_STATE.dragInitialPositions = {};

            PNA_STATE.selectedNodes.forEach(selId => {
                const nod = PNA_STATE.graph.nodes.find(x => x.id === selId);
                if (nod) PNA_STATE.dragInitialPositions[selId] = { x: nod.x, y: nod.y };
            });
            return;
        }

        const nodeCard = e.target.closest(".flow-node");
        if (nodeCard) {
            if (e.shiftKey) {
                PNA_STATE.selectedNodes.add(nodeCard.id);
            } else if (!PNA_STATE.selectedNodes.has(nodeCard.id)) {
                PNA_STATE.selectedNodes.clear();
                PNA_STATE.selectedNodes.add(nodeCard.id);
            }
            document.querySelectorAll(".flow-node").forEach(el => {
                el.classList.toggle("node-selected", PNA_STATE.selectedNodes.has(el.id));
            });
            return;
        }

        if (!e.shiftKey) {
            PNA_STATE.selectedNodes.clear();
            document.querySelectorAll(".flow-node").forEach(el => el.classList.remove("node-selected"));
        }
        const pt = obtenerCoordsStage(e.clientX, e.clientY);
        PNA_STATE.marqueeActive = true;
        PNA_STATE.marqueeStartX = pt.x;
        PNA_STATE.marqueeStartY = pt.y;
        if (marquee) {
            marquee.style.display = "block";
            marquee.style.left = `${pt.x}px`;
            marquee.style.top = `${pt.y}px`;
            marquee.style.width = "0px";
            marquee.style.height = "0px";
        }
    });

    window.addEventListener("mousemove", e => {
        if (PNA_STATE.draggingNode) {
            const pt = obtenerCoordsStage(e.clientX, e.clientY);
            const dx = pt.x - PNA_STATE.dragStartMouseX;
            const dy = pt.y - PNA_STATE.dragStartMouseY;

            Object.keys(PNA_STATE.dragInitialPositions).forEach(selId => {
                const nod = PNA_STATE.graph.nodes.find(x => x.id === selId);
                const posIni = PNA_STATE.dragInitialPositions[selId];
                if (nod && posIni) {
                    nod.x = Math.max(10, Math.round(posIni.x + dx));
                    nod.y = Math.max(10, Math.round(posIni.y + dy));
                    const nodeEl = document.getElementById(selId);
                    if (nodeEl) {
                        nodeEl.style.left = `${nod.x}px`;
                        nodeEl.style.top = `${nod.y}px`;
                    }
                }
            });
            renderEdges();
        } else if (PNA_STATE.wiringFrom) {
            const pt = obtenerCoordsStage(e.clientX, e.clientY);
            renderEdges({ x1: PNA_STATE.wiringFrom.x1, y1: PNA_STATE.wiringFrom.y1, x2: pt.x, y2: pt.y });
        } else if (PNA_STATE.marqueeActive && marquee) {
            const pt = obtenerCoordsStage(e.clientX, e.clientY);
            const x1 = Math.min(PNA_STATE.marqueeStartX, pt.x);
            const y1 = Math.min(PNA_STATE.marqueeStartY, pt.y);
            const w = Math.abs(pt.x - PNA_STATE.marqueeStartX);
            const h = Math.abs(pt.y - PNA_STATE.marqueeStartY);
            marquee.style.left = `${x1}px`;
            marquee.style.top = `${y1}px`;
            marquee.style.width = `${w}px`;
            marquee.style.height = `${h}px`;

            PNA_STATE.graph.nodes.forEach(n => {
                const nw = 260;
                const nh = 160;
                const dentro = (n.x + nw > x1) && (n.x < x1 + w) && (n.y + nh > y1) && (n.y < y1 + h);
                if (dentro) PNA_STATE.selectedNodes.add(n.id);
                else if (!e.shiftKey) PNA_STATE.selectedNodes.delete(n.id);
            });
            document.querySelectorAll(".flow-node").forEach(el => {
                el.classList.toggle("node-selected", PNA_STATE.selectedNodes.has(el.id));
            });
        }
    });

    window.addEventListener("mouseup", e => {
        if (PNA_STATE.draggingNode) {
            PNA_STATE.draggingNode = null;
            PNA_STATE.dragInitialPositions = {};
            autoguardarGrafoActual();
        }
        if (PNA_STATE.marqueeActive) {
            PNA_STATE.marqueeActive = false;
            if (marquee) marquee.style.display = "none";
        }
        if (PNA_STATE.wiringFrom) {
            const portIn = e.target.closest(".node-port.port-in");
            if (portIn) {
                const toNode = portIn.dataset.node;
                const inPort = portIn.dataset.port;
                if (toNode !== PNA_STATE.wiringFrom.nodeId) {
                    if (!PNA_STATE.graph.edges) PNA_STATE.graph.edges = [];
                    const existe = PNA_STATE.graph.edges.some(ed =>
                        ed.from === PNA_STATE.wiringFrom.nodeId &&
                        ed.outPort === PNA_STATE.wiringFrom.portName &&
                        ed.to === toNode
                    );
                    if (!existe) {
                        PNA_STATE.graph.edges.push({
                            id: "e_" + Date.now(),
                            from: PNA_STATE.wiringFrom.nodeId,
                            outPort: PNA_STATE.wiringFrom.portName,
                            to: toNode,
                            inPort
                        });
                        autoguardarGrafoActual();
                    }
                }
            }
            PNA_STATE.wiringFrom = null;
            renderEdges();
        }
        if (PNA_STATE.arrastrandoSeleccion) {
            PNA_STATE.arrastrandoSeleccion = false;
        }
    });
}

// ============================================================================
// PLANTILLAS RÁPIDAS Y BIBLIOTECA DE 5 PERFILES
// ============================================================================
window.cargarPlantillaRapida = (modo) => {
    if (modo === "HYBRID_LR") {
        PNA_STATE.graph = {
            nodes: [
                { id: "n1", type: "SOURCE_STRUCTURED", x: 25, y: 120, data: { ruta_origen: "", modo_lectura: "CATEGORIAS_Y_NS", subcarpetas: "AD, GAIN" } },
                { id: "n2", type: "FILTER_EXT", x: 305, y: 120, data: { extensiones: ".png, .jpg, .s1p, .s2p, .s3p, .s4p, .prn" } },
                { id: "n3", type: "TRANSFORM_EXTRACT", x: 585, y: 120, data: { origen_ns: "AUTO_VALIDATE", delimitador: "_", indice: 0 } },
                { id: "n4", type: "ROUTER_FOLDER", x: 865, y: 120, data: { salidas: [{ port: "out_dir_ad", carpeta: "AD" }, { port: "out_dir_gain", carpeta: "GAIN" }] } },
                { id: "n5", type: "ROUTER_TEXT", x: 1155, y: 40, data: { unificar_subcarpeta_lr: true, patron_subcarpeta_comun: "{NS}_{FECHA}", salidas: [{ port: "out_txt_l", texto: "_L_" }, { port: "out_txt_r", texto: "_R_" }] } },
                { id: "n6", type: "TRANSFORM_NAME", x: 1455, y: 15, data: { plantilla: "GAIN_L_111111_{NS}_{FECHA}{EXT}", reglas_carpeta: [], unificar_carpeta_par: true, patron_carpeta_par: "{NS}_{FECHA}", buscar_str: "", reemplazar_str: "" } },
                { id: "n7", type: "TRANSFORM_NAME", x: 1455, y: 235, data: { plantilla: "GAIN_R_222222_{NS}_{FECHA}{EXT}", reglas_carpeta: [], unificar_carpeta_par: true, patron_carpeta_par: "{NS}_{FECHA}", buscar_str: "", reemplazar_str: "" } },
                { id: "n8", type: "TRANSFORM_NAME", x: 1455, y: 455, data: { plantilla: "adapt_123456_{NS}_{FECHA}{EXT}", reglas_carpeta: [], unificar_carpeta_par: false, patron_carpeta_par: "{NS}_{FECHA}", buscar_str: "", reemplazar_str: "" } },
                { id: "n9", type: "OUTPUT_DEST", x: 1790, y: 210, data: { ruta_destino: "", subcarpeta_patron: "{NS}\\{TIPO}", agrupar_por_stem: true, accion: "COPY", colision: "RENAME" } },
                { id: "n10", type: "NOTE_NODE", x: 25, y: 370, data: { titulo: "Guía: Flujo Híbrido AD + GAIN (L/R)", texto: "• AD sale directo al Bloque 3 (abajo).\n• GAIN entra al Router L/R y se divide en Bloque 1 (L) y Bloque 2 (R).\n• La casilla 'Unificar en carpeta común' mete L y R juntos en {NS}_{FECHA}.", estado_vista: "EXPANDED", ancho_px: 330, alto_px: 210, pdf_nombre: "", pdf_data_url: "" } }
            ],
            edges: [
                { id: "e1", from: "n1", outPort: "out", to: "n2", inPort: "in" },
                { id: "e2", from: "n2", outPort: "out", to: "n3", inPort: "in" },
                { id: "e3", from: "n3", outPort: "out", to: "n4", inPort: "in" },
                { id: "e4", from: "n4", outPort: "out_dir_gain", to: "n5", inPort: "in" },
                { id: "e5", from: "n5", outPort: "out_txt_l", to: "n6", inPort: "in" },
                { id: "e6", from: "n5", outPort: "out_txt_r", to: "n7", inPort: "in" },
                { id: "e7", from: "n4", outPort: "out_dir_ad", to: "n8", inPort: "in" },
                { id: "e8", from: "n6", outPort: "out", to: "n9", inPort: "in" },
                { id: "e9", from: "n7", outPort: "out", to: "n9", inPort: "in" },
                { id: "e10", from: "n8", outPort: "out", to: "n9", inPort: "in" }
            ]
        };
    } else if (modo === "SIMPLE") {
        PNA_STATE.graph = {
            nodes: [
                { id: "n1", type: "SOURCE_SIMPLE", x: 30, y: 70, data: { ruta_origen: "", incluir_subcarpetas: true } },
                { id: "n2", type: "FILTER_EXT", x: 320, y: 70, data: { extensiones: ".png, .jpg, .s1p, .s2p, .s3p, .s4p, .prn, .csv, .txt" } },
                { id: "n3", type: "TRANSFORM_EXTRACT", x: 610, y: 70, data: { origen_ns: "FILENAME", delimitador: "_", indice: 0 } },
                { id: "n4", type: "TRANSFORM_NAME", x: 900, y: 70, data: { plantilla: "{NS}_{FECHA}{EXT}", reglas_carpeta: [], unificar_carpeta_par: false, patron_carpeta_par: "{NS}_{FECHA}", buscar_str: "", reemplazar_str: "" } },
                { id: "n5", type: "OUTPUT_DEST", x: 1220, y: 70, data: { ruta_destino: "", subcarpeta_patron: "{NS}", agrupar_por_stem: false, accion: "COPY", colision: "RENAME" } }
            ],
            edges: [
                { id: "e1", from: "n1", outPort: "out", to: "n2", inPort: "in" },
                { id: "e2", from: "n2", outPort: "out", to: "n3", inPort: "in" },
                { id: "e3", from: "n3", outPort: "out", to: "n4", inPort: "in" },
                { id: "e4", from: "n4", outPort: "out", to: "n5", inPort: "in" }
            ]
        };
    } else {
        PNA_STATE.graph = {
            nodes: [
                { id: "n1", type: "SOURCE_STRUCTURED", x: 30, y: 65, data: { ruta_origen: "", modo_lectura: "CATEGORIAS_Y_NS", subcarpetas: "AD, GAIN" } },
                { id: "n2", type: "FILTER_EXT", x: 320, y: 65, data: { extensiones: ".png, .jpg, .s1p, .s2p, .s3p, .s4p, .prn" } },
                { id: "n3", type: "TRANSFORM_EXTRACT", x: 610, y: 65, data: { origen_ns: "AUTO_VALIDATE", delimitador: "_", indice: 0 } },
                { id: "n4", type: "TRANSFORM_NAME", x: 900, y: 65, data: {
                    plantilla: "{NS}_{FECHA}{EXT}",
                    reglas_carpeta: [
                        { carpeta: "AD", plantilla: "adapt_123456_{NS}_{FECHA}{EXT}" },
                        { carpeta: "GAIN", plantilla: "GAIN_123456_{NS}_{FECHA}{EXT}" }
                    ],
                    unificar_carpeta_par: false,
                    patron_carpeta_par: "{NS}_{FECHA}",
                    buscar_str: "", reemplazar_str: ""
                } },
                { id: "n5", type: "OUTPUT_DEST", x: 1240, y: 65, data: { ruta_destino: "", subcarpeta_patron: "{NS}\\{TIPO}", agrupar_por_stem: true, accion: "COPY", colision: "RENAME" } }
            ],
            edges: [
                { id: "e1", from: "n1", outPort: "out", to: "n2", inPort: "in" },
                { id: "e2", from: "n2", outPort: "out", to: "n3", inPort: "in" },
                { id: "e3", from: "n3", outPort: "out", to: "n4", inPort: "in" },
                { id: "e4", from: "n4", outPort: "out", to: "n5", inPort: "in" }
            ]
        };
    }
    PNA_STATE.selectedNodes.clear();
    renderGraph();
    autoguardarGrafoActual();
};

window.limpiarLienzoNodos = () => {
    if (!confirm("¿Vaciar todos los bloques del lienzo actual?")) return;
    PNA_STATE.graph = { nodes: [], edges: [] };
    PNA_STATE.selectedNodes.clear();
    renderGraph();
    autoguardarGrafoActual();
};

function actualizarDescripcionPresetUI() {
    const sel = document.getElementById("selectPresetPna");
    const box = document.getElementById("presetDescBox");
    if (!sel || !box) return;
    const preset = PNA_STATE.presets.find(p => String(p.id) === String(sel.value));
    if (preset && preset.config && preset.config.descripcion) {
        box.textContent = preset.config.descripcion;
    } else if (preset) {
        box.textContent = `Perfil "${preset.nombre}" (${preset.config?.graph?.nodes?.length || 0} bloques).`;
    } else if (sel.value === "__PLANTILLA_TEMP__") {
        // La descripción de la plantilla temporal ya se asignó al cargarla
    } else {
        box.textContent = "No hay estados guardados en la lista. Usa ☰ ➔ 📦 para cargar una plantilla base y guardarla con tu nombre.";
    }
}

function renderSelectorPresets(idSel = null) {
    const sel = document.getElementById("selectPresetPna");
    if (!sel) return;
    if (typeof aplicarOrdenGuardadoPresets === "function") aplicarOrdenGuardadoPresets();
    const prev = idSel !== null ? String(idSel) : sel.value;
    sel.innerHTML = "";
    if (!PNA_STATE.presets.length) {
        sel.innerHTML = `<option value="">-- Sin estados guardados --</option>`;
        actualizarDescripcionPresetUI();
        return;
    }
    PNA_STATE.presets.forEach(p => {
        const opt = document.createElement("option");
        opt.value = String(p.id);
        opt.textContent = `⭐ ${p.nombre}`;
        sel.appendChild(opt);
    });
    if (prev && PNA_STATE.presets.some(p => String(p.id) === prev)) sel.value = prev;
    actualizarDescripcionPresetUI();
}

function mostrarPlantillaTemporalEnSelector(def) {
    const sel = document.getElementById("selectPresetPna");
    const box = document.getElementById("presetDescBox");
    if (sel) {
        const prevTemp = sel.querySelector('option[value="__PLANTILLA_TEMP__"]');
        if (prevTemp) prevTemp.remove();
        const opt = document.createElement("option");
        opt.value = "__PLANTILLA_TEMP__";
        opt.textContent = `📋 Plantilla: ${def.nombre} (sin guardar)`;
        opt.selected = true;
        sel.insertBefore(opt, sel.firstChild);
        sel.value = "__PLANTILLA_TEMP__";
    }
    if (box) {
        box.textContent = `📋 Plantilla base cargada: ${def.descripcion} — Escribe un nombre arriba y pulsa "➕ Crear" para guardarla como tu estado personalizado.`;
    }
}

// ============================================================================
// TABLA DE SIMULACIÓN Y FILTROS
// ============================================================================
function claveFechaOrden(ddmmaa) {
    if (!ddmmaa || ddmmaa.length !== 6) return "000000";
    return ddmmaa.substring(4, 6) + ddmmaa.substring(2, 4) + ddmmaa.substring(0, 2);
}

function itemCumpleFiltros(item) {
    const fEstado = document.getElementById("filtroSimulador")?.value || "ALL";
    const qFecha = (document.getElementById("filtroFechaSimulador")?.value || "").trim().toLowerCase();
    const qTexto = (document.getElementById("filtroTextoSimulador")?.value || "").trim().toLowerCase();

    if (fEstado === "LISTO" && (item.es_error || item.colision)) return false;
    if (fEstado === "ERROR" && !item.es_error) return false;
    if (fEstado === "HIDE_EXISTING" && item.colision) return false;
    if (fEstado === "DATE_MISMATCH" && !item.fecha_discrepa) return false;

    if (qFecha) {
        if (!(item.fecha_nombre || "").toLowerCase().includes(qFecha) &&
            !(item.fecha_archivo || "").toLowerCase().includes(qFecha)) return false;
    }
    if (qTexto) {
        const ok = (item.ns || "").toLowerCase().includes(qTexto) ||
                   (item.origen_rel || "").toLowerCase().includes(qTexto) ||
                   (item.nuevo_nombre || "").toLowerCase().includes(qTexto) ||
                   (item.tipo || "").toLowerCase().includes(qTexto);
        if (!ok) return false;
    }
    return true;
}

function obtenerItemsFiltradosYOrdenados() {
    const orden = document.getElementById("ordenSimulador")?.value || "NOMBRE_ASC";
    const lista = PNA_STATE.archivosSimulados.filter(itemCumpleFiltros);
    lista.sort((a, b) => {
        if (orden === "NOMBRE_ASC") return (a.nuevo_nombre || "").localeCompare(b.nuevo_nombre || "", undefined, { numeric: true });
        if (orden === "NOMBRE_DESC") return (b.nuevo_nombre || "").localeCompare(a.nuevo_nombre || "", undefined, { numeric: true });
        if (orden === "NS_ASC") return (a.ns || "").localeCompare(b.ns || "", undefined, { numeric: true });
        if (orden === "NS_DESC") return (b.ns || "").localeCompare(a.ns || "", undefined, { numeric: true });
        if (orden === "FECHA_DESC") return claveFechaOrden(b.fecha_archivo).localeCompare(claveFechaOrden(a.fecha_archivo));
        if (orden === "FECHA_ASC") return claveFechaOrden(a.fecha_archivo).localeCompare(claveFechaOrden(b.fecha_archivo));
        return 0;
    });
    return lista;
}

function renderTablaSimuladorPna() {
    const tbody = document.getElementById("tbodySimuladorPna");
    if (!tbody) return;
    tbody.innerHTML = "";

    const filtrados = obtenerItemsFiltradosYOrdenados();
    if (!filtrados.length) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--text-muted);">No hay archivos que coincidan con los filtros actuales.</td></tr>`;
        actualizarContadorSeleccion();
        return;
    }

    filtrados.forEach(item => {
        const idxReal = PNA_STATE.archivosSimulados.indexOf(item);
        const tr = document.createElement("tr");

        let badge = `<span class="lobby-chip" style="background:#16a34a;color:#fff;">✅ LISTO</span>`;
        if (item.es_error) badge = `<span class="lobby-chip" style="background:#dc2626;color:#fff;">❌ ERROR</span>`;
        else if (item.colision) badge = `<span class="lobby-chip" style="background:#ca8a04;color:#fff;">⚠️ Ya existe</span>`;

        const fNom = item.fecha_nombre || `<span style="opacity:0.4;">—</span>`;
        const fArc = item.fecha_archivo || "—";
        const warnEmoji = item.fecha_discrepa ? ` <span title="La fecha en el nombre (${item.fecha_nombre}) no coincide con la del archivo (${item.fecha_archivo})">📅⚠️</span>` : "";

        tr.innerHTML = `
            <td class="celda-drag-check" data-idx="${idxReal}" style="text-align:center;cursor:pointer;">
                <input type="checkbox" class="chk-item-pna" data-idx="${idxReal}" ${item.seleccionado ? "checked" : ""} style="pointer-events:none;">
            </td>
            <td style="font-family:Consolas,monospace;font-weight:800;color:${item.es_error ? '#dc2626' : 'inherit'}">${escAttr(item.ns)}</td>
            <td><span class="lobby-chip" style="background:#0284c7;color:#fff;">${escAttr(item.tipo)}</span></td>
            <td style="font-family:Consolas,monospace;font-size:11px;color:var(--text-muted);">${escAttr(item.origen_rel)}</td>
            <td style="font-family:Consolas,monospace;font-size:11px;">${fNom} / ${fArc}${warnEmoji}</td>
            <td>
                <div style="font-size:10px;color:var(--text-muted);font-family:Consolas,monospace;">📁 ${escAttr(item.destino_dir)}\\</div>
                <input type="text" class="pna-edit-name" data-idx="${idxReal}" value="${escAttr(item.nuevo_nombre)}">
            </td>
            <td>${badge}</td>
        `;
        tbody.appendChild(tr);
    });

    tbody.querySelectorAll(".celda-drag-check").forEach(td => {
        td.addEventListener("mousedown", e => {
            e.preventDefault();
            const idx = Number(td.dataset.idx);
            const nuevo = !PNA_STATE.archivosSimulados[idx].seleccionado;
            PNA_STATE.arrastrandoSeleccion = true;
            PNA_STATE.valorArrastre = nuevo;
            PNA_STATE.archivosSimulados[idx].seleccionado = nuevo;
            td.querySelector(".chk-item-pna").checked = nuevo;
            actualizarContadorSeleccion();
        });
        td.addEventListener("mouseenter", () => {
            if (!PNA_STATE.arrastrandoSeleccion) return;
            const idx = Number(td.dataset.idx);
            PNA_STATE.archivosSimulados[idx].seleccionado = PNA_STATE.valorArrastre;
            td.querySelector(".chk-item-pna").checked = PNA_STATE.valorArrastre;
            actualizarContadorSeleccion();
        });
    });

    tbody.querySelectorAll(".pna-edit-name").forEach(inp => {
        inp.addEventListener("input", e => {
            PNA_STATE.archivosSimulados[Number(e.target.dataset.idx)].nuevo_nombre = e.target.value;
        });
    });

    actualizarContadorSeleccion();
}

function actualizarContadorSeleccion() {
    const sel = PNA_STATE.archivosSimulados.filter(a => a.seleccionado === true).length;
    const lbl = document.getElementById("lblConteoSeleccionPna");
    const btn = document.getElementById("btnEjecutarPna");
    if (lbl) lbl.textContent = sel;
    if (btn) btn.disabled = sel === 0;

    const chkAll = document.getElementById("chkSelectAllPna");
    if (chkAll) {
        const vis = obtenerItemsFiltradosYOrdenados();
        chkAll.checked = vis.length > 0 && vis.every(a => a.seleccionado === true);
    }
}

function actualizarEstadoRollbackUI(lote) {
    PNA_STATE.ultimoLote = lote;
    const lbl = document.getElementById("lblUltimoLotePna");
    const btn = document.getElementById("btnRollbackPna");
    if (lbl && btn) {
        if (lote && lote.id) {
            lbl.textContent = `Último: ${lote.fecha}`;
            btn.disabled = false;
        } else {
            lbl.textContent = "Sin lotes";
            btn.disabled = true;
        }
    }
}

function configurarEventosGlobalesPna() {
    const bindSafe = (id, event, fn) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener(event, fn);
    };

    bindSafe("ctxBtnDuplicate", "click", () => {
        ocultarMenuContextual();
        if (PNA_STATE.selectedNodes.size > 1) {
            duplicarSeleccionados();
        } else if (PNA_STATE.contextNodeId) {
            const nid = duplicarNodoPorId(PNA_STATE.contextNodeId, 35, 35);
            if (nid) {
                PNA_STATE.selectedNodes.clear();
                PNA_STATE.selectedNodes.add(nid);
                renderGraph();
                autoguardarGrafoActual();
            }
        }
    });

    bindSafe("ctxBtnSelectGroup", "click", () => {
        ocultarMenuContextual();
        if (!PNA_STATE.contextNodeId) return;
        const baseId = PNA_STATE.contextNodeId;
        PNA_STATE.selectedNodes.add(baseId);
        (PNA_STATE.graph.edges || []).forEach(e => {
            if (e.from === baseId) PNA_STATE.selectedNodes.add(e.to);
            if (e.to === baseId) PNA_STATE.selectedNodes.add(e.from);
        });
        renderGraph();
    });

    bindSafe("ctxBtnDelete", "click", () => {
        ocultarMenuContextual();
        const ids = Array.from(PNA_STATE.selectedNodes);
        ids.forEach(id => eliminarNodo(id));
    });

    bindSafe("hiddenPdfInputNote", "change", e => {
        const file = e.target.files?.[0];
        const nodeId = PNA_STATE.uploadingPdfForNodeId;
        if (!file || !nodeId) return;
        const reader = new FileReader();
        reader.onload = () => {
            const n = PNA_STATE.graph.nodes.find(x => x.id === nodeId);
            if (n) {
                n.data.pdf_nombre = file.name;
                n.data.pdf_data_url = reader.result;
                renderGraph();
                if (PNA_STATE.activePopupNoteId === nodeId) abrirPopupNota(nodeId);
                autoguardarGrafoActual();
            }
        };
        reader.readAsDataURL(file);
    });

    const rightPane = document.querySelector(".pipeline-right-pane");
    const resizer = document.getElementById("panelResizerPna");
    const btnExpand = document.getElementById("btnToggleExpandSim");
    let redimensionandoPanel = false;
    let panelExpandido = false;

    const aplicarAlturaSimulador = (alturaPx) => {
        if (!rightPane) return;
        const maxAlto = window.innerHeight - 170;
        const minAlto = 140;
        const hFinal = Math.max(minAlto, Math.min(maxAlto, Math.round(alturaPx)));
        rightPane.style.setProperty("--sim-panel-height", `${hFinal}px`);
        localStorage.setItem("rf_pna_sim_height", String(hFinal));
        if (btnExpand) {
            panelExpandido = hFinal > (window.innerHeight * 0.5);
            btnExpand.textContent = panelExpandido ? "🔽 Reducir Tabla" : "🔼 Ampliar Tabla";
        }
    };

    const alturaGuardada = Number(localStorage.getItem("rf_pna_sim_height"));
    if (alturaGuardada > 120) aplicarAlturaSimulador(alturaGuardada);

    if (resizer && rightPane) {
        resizer.addEventListener("mousedown", (e) => {
            e.preventDefault();
            redimensionandoPanel = true;
            resizer.classList.add("dragging");
        });

        window.addEventListener("mousemove", (e) => {
            if (!redimensionandoPanel) return;
            const rectPane = rightPane.getBoundingClientRect();
            const nuevaAltura = rectPane.bottom - e.clientY - 6;
            aplicarAlturaSimulador(nuevaAltura);
        });

        window.addEventListener("mouseup", () => {
            if (redimensionandoPanel) {
                redimensionandoPanel = false;
                resizer.classList.remove("dragging");
            }
        });

        resizer.addEventListener("dblclick", () => {
            aplicarAlturaSimulador(panelExpandido ? 260 : window.innerHeight * 0.68);
        });
    }

    bindSafe("btnToggleExpandSim", "click", () => {
        aplicarAlturaSimulador(panelExpandido ? 260 : window.innerHeight * 0.68);
    });

    bindSafe("btnToggleThemePna", "click", () => {
        const html = document.documentElement;
        html.dataset.theme = html.dataset.theme === "dark" ? "light" : "dark";
        localStorage.setItem("rf_trace_theme", html.dataset.theme);
    });

    const cargarPresetSel = () => {
        const sel = document.getElementById("selectPresetPna");
        if (!sel) return;
        const prevTemp = sel.querySelector('option[value="__PLANTILLA_TEMP__"]');
        if (prevTemp && sel.value !== "__PLANTILLA_TEMP__") prevTemp.remove();

        const selId = Number(sel.value);
        const preset = PNA_STATE.presets.find(p => Number(p.id) === selId);
        actualizarDescripcionPresetUI();
        if (preset && preset.config && preset.config.graph) {
            PNA_STATE.graph = JSON.parse(JSON.stringify(preset.config.graph));
            PNA_STATE.selectedNodes.clear();
            renderGraph();
            autoguardarGrafoActual();
        }
    };

    bindSafe("selectPresetPna", "change", cargarPresetSel);

    // BOTÓN DINÁMICO: "💾 Guardar y sobreescribir" (vacío) <-> "➕ Crear" (con texto)
    const actualizarTextoBotonGuardar = () => {
        const inp = document.getElementById("inputNombrePresetPna");
        const btn = document.getElementById("btnGuardarPresetPna");
        if (!inp || !btn) return;
        if (inp.value.trim().length > 0) {
            btn.textContent = "➕ Crear";
            btn.title = "Crear un nuevo estado con este nombre y el flujo actual";
        } else {
            btn.textContent = "💾 Guardar y sobreescribir";
            btn.title = "Guardar los cambios actuales del lienzo dentro del estado seleccionado";
        }
    };

    bindSafe("inputNombrePresetPna", "input", actualizarTextoBotonGuardar);
    actualizarTextoBotonGuardar();

    bindSafe("btnGuardarPresetPna", "click", async () => {
        const inp = document.getElementById("inputNombrePresetPna");
        const nombreNuevo = (inp?.value || "").trim();

        // MODO CREAR (hay texto escrito)
        if (nombreNuevo) {
            try {
                const res = await apiPna("/api/pna/preset/save", "POST", { nombre: nombreNuevo, config: { graph: PNA_STATE.graph } });
                PNA_STATE.presets = res.presets || [];
                const guardado = PNA_STATE.presets.find(p => p.nombre.toLowerCase() === nombreNuevo.toLowerCase());
                renderSelectorPresets(guardado ? guardado.id : null);
                inp.value = "";
                actualizarTextoBotonGuardar();
                alert(`✅ Nuevo estado "${nombreNuevo}" creado con éxito.`);
            } catch (err) {
                alert(err.message);
            }
            return;
        }

        // MODO GUARDAR Y SOBREESCRIBIR (campo vacío)
        const selVal = document.getElementById("selectPresetPna")?.value;
        if (!selVal || selVal === "__PLANTILLA_TEMP__") {
            return alert("Has cargado una plantilla base (o no hay ningún estado guardado seleccionado).\n\nEscribe un nombre en el recuadro de al lado y pulsa \"➕ Crear\" para guardarlo como tu estado personalizado.");
        }
        const selId = Number(selVal);
        const act = PNA_STATE.presets.find(p => Number(p.id) === selId);
        if (!act) {
            return alert("No hay ningún estado seleccionado. Escribe un nombre para crear el primero.");
        }
        if (!confirm(`¿Sobreescribir "${act.nombre}" con los cambios actuales del flujo?`)) return;

        try {
            const nuevaConfig = { ...(act.config || {}), graph: PNA_STATE.graph };
            const res = await apiPna("/api/pna/preset/save", "POST", { nombre: act.nombre, config: nuevaConfig });
            PNA_STATE.presets = res.presets || [];
            renderSelectorPresets(act.id);
            alert(`💾 Estado "${act.nombre}" sobreescrito con el flujo actual.`);
        } catch (err) {
            alert(err.message);
        }
    });

    // POP-UP DEL LÁPIZ (RENOMBRAR Y ELIMINAR CON DOBLE CONFIRMACIÓN)
    window.cerrarModalEditarPreset = () => {
        const bd = document.getElementById("presetEditBackdrop");
        if (bd) bd.style.display = "none";
    };

    bindSafe("btnEditarPresetPna", "click", () => {
        const selVal = document.getElementById("selectPresetPna")?.value;
        if (!selVal || selVal === "__PLANTILLA_TEMP__") {
            return alert("Primero guarda esta plantilla con un nombre (➕ Crear) o selecciona un estado de tu lista.");
        }
        const selId = Number(selVal);
        const act = PNA_STATE.presets.find(p => Number(p.id) === selId);
        if (!act) return alert("No hay ningún estado seleccionado para editar.");
        const inp = document.getElementById("inputModalRenombrarPreset");
        if (inp) inp.value = act.nombre;
        const bd = document.getElementById("presetEditBackdrop");
        if (bd) bd.style.display = "flex";
    });

    bindSafe("presetEditBackdrop", "click", e => {
        if (e.target.id === "presetEditBackdrop") cerrarModalEditarPreset();
    });

    bindSafe("btnConfirmarRenombrarPreset", "click", async () => {
        const selId = Number(document.getElementById("selectPresetPna").value);
        const act = PNA_STATE.presets.find(p => Number(p.id) === selId);
        if (!act) return;

        const nuevoNombre = (document.getElementById("inputModalRenombrarPreset")?.value || "").trim();
        if (!nuevoNombre) return alert("El nombre no puede estar vacío.");
        if (nuevoNombre === act.nombre) return cerrarModalEditarPreset();
        const duplicado = PNA_STATE.presets.some(x =>
            x.nombre.toLowerCase() === nuevoNombre.toLowerCase() && Number(x.id) !== selId
        );
        if (duplicado) {
            return alert(`Ya existe otro estado llamado "${nuevoNombre}". Elige un nombre diferente.`);
        }

        try {
            await apiPna("/api/pna/preset/save", "POST", { nombre: nuevoNombre, config: act.config });
            const res = await apiPna("/api/pna/preset/delete", "POST", { id: selId });
            PNA_STATE.presets = res.presets || [];
            const renombrado = PNA_STATE.presets.find(p => p.nombre.toLowerCase() === nuevoNombre.toLowerCase());
            renderSelectorPresets(renombrado ? renombrado.id : null);
            cerrarModalEditarPreset();
            alert(`✏️ Estado renombrado a "${nuevoNombre}".`);
        } catch (err) {
            alert(err.message);
        }
    });

    bindSafe("btnConfirmarEliminarPreset", "click", async () => {
        const selId = Number(document.getElementById("selectPresetPna").value);
        const act = PNA_STATE.presets.find(p => Number(p.id) === selId);
        if (!act) return;

        if (!confirm(`¿Seguro que quieres eliminar el estado "${act.nombre}"?`)) return;
        if (!confirm(`⚠️ SEGUNDA CONFIRMACIÓN:\nEsta acción no se puede deshacer.\n¿Confirmas definitivamente que deseas BORRAR "${act.nombre}"?`)) return;

        try {
            const res = await apiPna("/api/pna/preset/delete", "POST", { id: selId });
            PNA_STATE.presets = res.presets || [];
            cerrarModalEditarPreset();
            renderSelectorPresets();
            cargarPresetSel();
        } catch (err) {
            alert(err.message);
        }
    });

    bindSafe("chkSelectAllPna", "change", e => {
        const m = e.target.checked;
        PNA_STATE.archivosSimulados.forEach(it => {
            it.seleccionado = itemCumpleFiltros(it) ? m : false;
        });
        renderTablaSimuladorPna();
    });

    const alCambiarFiltro = () => {
        PNA_STATE.archivosSimulados.forEach(it => {
            if (!itemCumpleFiltros(it)) it.seleccionado = false;
        });
        renderTablaSimuladorPna();
    };

    bindSafe("filtroSimulador", "change", alCambiarFiltro);
    bindSafe("filtroFechaSimulador", "input", alCambiarFiltro);
    bindSafe("filtroTextoSimulador", "input", alCambiarFiltro);
    bindSafe("ordenSimulador", "change", renderTablaSimuladorPna);

    bindSafe("btnSimularPna", "click", async () => {
        try {
            const res = await apiPna("/api/pna/simulate", "POST", { graph: PNA_STATE.graph });
            PNA_STATE.archivosSimulados = (res.archivos || []).map(a => {
                const c = { ...a, seleccionado: true };
                c.seleccionado = itemCumpleFiltros(c);
                return c;
            });
            renderTablaSimuladorPna();
            if (res.invalidos && res.invalidos.length > 0) {
                alert(`ℹ️ El nodo de filtro descartó ${res.invalidos.length} archivos por extensión:\n\n` + res.invalidos.slice(0, 8).join("\n"));
            }
        } catch (err) {
            alert("⚠️ " + err.message);
        }
    });

    bindSafe("btnEjecutarPna", "click", async () => {
        const sel = PNA_STATE.archivosSimulados.filter(a => a.seleccionado === true);
        if (!sel.length || !confirm(`¿Ejecutar el flujo sobre los ${sel.length} archivos seleccionados?`)) return;
        try {
            const res = await apiPna("/api/pna/execute", "POST", { items: sel, graph: PNA_STATE.graph });
            actualizarEstadoRollbackUI(res.ultimo_lote);
            let msg = `✅ Flujo completado:\n- Procesados: ${res.procesados}\n- Omitidos: ${res.omitidos}`;
            if (res.backups_creados && res.backups_creados.length) {
                msg += `\n\n💾 Copia(s) de seguridad en crudo creada(s) ANTES de mover:\n- ` + res.backups_creados.join("\n- ");
            }
            if (res.carpetas_origen_limpiadas > 0) {
                msg += `\n\n🧹 Subcarpetas de NS vaciadas en Origen (AD/GAIN listos para nuevo lote): ${res.carpetas_origen_limpiadas}`;
            }
            if (res.errores && res.errores.length) {
                msg += `\n\n⚠️ Errores (${res.errores.length}):\n` + res.errores.slice(0, 5).join("\n");
            }
            alert(msg);
            document.getElementById("btnSimularPna").click();
        } catch (err) {
            alert("❌ " + err.message);
        }
    });

    bindSafe("btnRollbackPna", "click", async () => {
        if (!confirm("¿Deshacer el último lote y limpiar las carpetas vacías creadas?")) return;
        try {
            const res = await apiPna("/api/pna/rollback", "POST", {});
            actualizarEstadoRollbackUI(res.ultimo_lote);
            alert(`↩️ Rollback completado:\n- Archivos revertidos: ${res.revertidos}\n- Carpetas vacías eliminadas: ${res.carpetas_borradas || 0}`);
            document.getElementById("btnSimularPna").click();
        } catch (err) {
            alert("Error: " + err.message);
        }
    });
}

// ============================================================================
// GESTOR RÁPIDO Y ORDENACIÓN POR ARRASTRE DE ESTADOS GUARDADOS
// ============================================================================
const PRESET_ORDER_KEY = "rf_pna_preset_order";
let _draggedPresetId = null;

function aplicarOrdenGuardadoPresets() {
    if (!Array.isArray(PNA_STATE.presets) || PNA_STATE.presets.length <= 1) return;
    try {
        const guardado = JSON.parse(localStorage.getItem(PRESET_ORDER_KEY) || "[]");
        if (!Array.isArray(guardado) || !guardado.length) return;
        const posMap = new Map(guardado.map((id, idx) => [Number(id), idx]));
        PNA_STATE.presets.sort((a, b) => {
            const pa = posMap.has(Number(a.id)) ? posMap.get(Number(a.id)) : 999999;
            const pb = posMap.has(Number(b.id)) ? posMap.get(Number(b.id)) : 999999;
            return pa - pb;
        });
    } catch (e) {
        console.warn("No se pudo leer el orden de estados:", e);
    }
}

function guardarOrdenActualPresets() {
    const ids = PNA_STATE.presets.map(p => Number(p.id));
    localStorage.setItem(PRESET_ORDER_KEY, JSON.stringify(ids));
}

window.abrirGestorPresets = () => {
    aplicarOrdenGuardadoPresets();
    renderListaGestorPresets();
    const bd = document.getElementById("presetManagerBackdrop");
    if (bd) bd.style.display = "flex";
};

window.cerrarGestorPresets = () => {
    const bd = document.getElementById("presetManagerBackdrop");
    if (bd) bd.style.display = "none";
};

function renderListaGestorPresets() {
    const cont = document.getElementById("presetManagerList");
    if (!cont) return;
    cont.innerHTML = "";

    const sel = document.getElementById("selectPresetPna");
    const activoId = sel ? Number(sel.value) : null;

    if (!PNA_STATE.presets.length) {
        cont.innerHTML = `<div style="text-align:center;padding:20px;color:var(--text-muted);">No hay estados guardados en tu lista.<br><small>Pulsa 📦 arriba a la derecha para cargar una plantilla base.</small></div>`;
        return;
    }

    PNA_STATE.presets.forEach(p => {
        const item = document.createElement("div");
        const esActivo = Number(p.id) === activoId;
        item.className = `preset-mgr-item${esActivo ? " is-active" : ""}`;
        item.draggable = true;
        item.dataset.presetId = String(p.id);

        const numBloques = p.config?.graph?.nodes?.length || 0;
        item.innerHTML = `
            <span class="preset-mgr-handle" title="Arrastra para reordenar">☰</span>
            <span class="preset-mgr-name" title="Clic para cargar: ${escAttr(p.nombre)}">
                ${esActivo ? "⭐ " : ""}${escAttr(p.nombre)}
                <small style="opacity:0.6;font-weight:400;">(${numBloques} bloques)</small>
            </span>
            <button type="button" class="btn btn-primary btn-sm" data-act="load" title="Cargar este estado">⚡</button>
            <button type="button" class="btn btn-secondary btn-sm" data-act="rename" title="Renombrar">✏️</button>
            <button type="button" class="btn btn-secondary btn-sm" data-act="delete" style="color:#ef4444;" title="Eliminar">🗑️</button>
        `;

        item.addEventListener("dragstart", e => {
            _draggedPresetId = Number(p.id);
            item.classList.add("dragging");
            e.dataTransfer.effectAllowed = "move";
        });

        item.addEventListener("dragend", () => {
            _draggedPresetId = null;
            cont.querySelectorAll(".preset-mgr-item").forEach(el => {
                el.classList.remove("dragging", "drop-above", "drop-below");
            });
        });

        item.addEventListener("dragover", e => {
            e.preventDefault();
            if (_draggedPresetId === null || _draggedPresetId === Number(p.id)) return;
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
            if (_draggedPresetId === null || _draggedPresetId === targetId) return;

            const idxFrom = PNA_STATE.presets.findIndex(x => Number(x.id) === _draggedPresetId);
            if (idxFrom === -1) return;

            const rect = item.getBoundingClientRect();
            const insertarDespues = e.clientY >= (rect.top + rect.height / 2);

            const [movido] = PNA_STATE.presets.splice(idxFrom, 1);
            let idxTo = PNA_STATE.presets.findIndex(x => Number(x.id) === targetId);
            if (insertarDespues) idxTo += 1;
            PNA_STATE.presets.splice(idxTo, 0, movido);

            guardarOrdenActualPresets();
            renderSelectorPresets(activoId);
            renderListaGestorPresets();
        });

        const cargarEste = () => {
            if (sel) {
                sel.value = String(p.id);
                sel.dispatchEvent(new Event("change"));
            }
            cerrarGestorPresets();
        };

        item.querySelector(".preset-mgr-name").addEventListener("click", cargarEste);
        item.querySelector('[data-act="load"]').addEventListener("click", cargarEste);

        item.querySelector('[data-act="rename"]').addEventListener("click", async () => {
            const nuevoNombre = prompt("Nuevo nombre para este estado:", p.nombre);
            if (!nuevoNombre || !nuevoNombre.trim() || nuevoNombre.trim() === p.nombre) return;
            const limpio = nuevoNombre.trim();
            const duplicado = PNA_STATE.presets.some(x =>
                x.nombre.toLowerCase() === limpio.toLowerCase() && Number(x.id) !== Number(p.id)
            );
            if (duplicado) {
                return alert(`Ya existe otro estado llamado "${limpio}". Elige un nombre diferente.`);
            }
            try {
                await apiPna("/api/pna/preset/save", "POST", { nombre: limpio, config: p.config });
                const ordenViejo = PNA_STATE.presets.map(x => Number(x.id));
                const res = await apiPna("/api/pna/preset/delete", "POST", { id: Number(p.id) });
                PNA_STATE.presets = res.presets || [];
                const nuevoObj = PNA_STATE.presets.find(x => x.nombre.toLowerCase() === limpio.toLowerCase());
                if (nuevoObj) {
                    const pos = ordenViejo.indexOf(Number(p.id));
                    if (pos !== -1) {
                        ordenViejo[pos] = Number(nuevoObj.id);
                        localStorage.setItem(PRESET_ORDER_KEY, JSON.stringify(ordenViejo));
                    }
                }
                renderSelectorPresets(esActivo && nuevoObj ? nuevoObj.id : activoId);
                renderListaGestorPresets();
            } catch (err) {
                alert(err.message);
            }
        });

        item.querySelector('[data-act="delete"]').addEventListener("click", async () => {
            if (!confirm(`¿Seguro que quieres eliminar el estado "${p.nombre}"?`)) return;
            if (!confirm(`⚠️ SEGUNDA CONFIRMACIÓN:\nEsta acción no se puede deshacer.\n¿Confirmas definitivamente que deseas BORRAR "${p.nombre}"?`)) return;
            try {
                const res = await apiPna("/api/pna/preset/delete", "POST", { id: Number(p.id) });
                PNA_STATE.presets = res.presets || [];
                guardarOrdenActualPresets();
                renderSelectorPresets();
                renderListaGestorPresets();
            } catch (err) {
                alert(err.message);
            }
        });

        cont.appendChild(item);
    });
}

window.addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("btnAbrirGestorPresets");
    if (btn) btn.addEventListener("click", abrirGestorPresets);

    const bd = document.getElementById("presetManagerBackdrop");
    if (bd) {
        bd.addEventListener("click", e => {
            if (e.target === bd) cerrarGestorPresets();
        });
    }

    window.addEventListener("keydown", e => {
        if (e.key === "Escape") cerrarGestorPresets();
    });
});

// ============================================================================
// CATÁLOGO PERMANENTE DE ESTADOS PREDETERMINADOS (PLANTILLAS BASE)
// ============================================================================
const ESTADOS_PREDETERMINADOS_BASE = [
    {
        nombre: "Perfil 1 — Estándar AD + GAIN (Fusión Clásica)",
        descripcion: "Lee carpetas estructuradas AD y GAIN, valida el {NS} contra la carpeta, aplica nombres condicionales según sea AD o GAIN y los guarda en {NS}\\{TIPO}.",
        graph: {
            nodes: [
                { id: "n1", type: "SOURCE_STRUCTURED", x: 40, y: 70, data: { ruta_origen: "", modo_lectura: "CATEGORIAS_Y_NS", subcarpetas: "AD, GAIN" } },
                { id: "n2", type: "FILTER_EXT", x: 340, y: 70, data: { extensiones: ".png, .jpg, .s1p, .s2p, .s3p, .s4p, .prn" } },
                { id: "n3", type: "TRANSFORM_EXTRACT", x: 640, y: 70, data: { origen_ns: "AUTO_VALIDATE", delimitador: "_", indice: 0 } },
                { id: "n4", type: "TRANSFORM_NAME", x: 940, y: 70, data: { plantilla: "{NS}_{FECHA}{EXT}", reglas_carpeta: [{ carpeta: "AD", plantilla: "adapt_123456_{NS}_{FECHA}{EXT}" }, { carpeta: "GAIN", plantilla: "GAIN_123456_{NS}_{FECHA}{EXT}" }], unificar_carpeta_par: false, patron_carpeta_par: "{NS}_{FECHA}", buscar_str: "", reemplazar_str: "" } },
                { id: "n5", type: "OUTPUT_DEST", x: 1270, y: 70, data: { ruta_destino: "", subcarpeta_patron: "{NS}\\{TIPO}", agrupar_por_stem: true, accion: "COPY", colision: "RENAME" } }
            ],
            edges: [
                { id: "e1", from: "n1", outPort: "out", to: "n2", inPort: "in" },
                { id: "e2", from: "n2", outPort: "out", to: "n3", inPort: "in" },
                { id: "e3", from: "n3", outPort: "out", to: "n4", inPort: "in" },
                { id: "e4", from: "n4", outPort: "out", to: "n5", inPort: "in" }
            ]
        }
    },
    {
        nombre: "Perfil 2 — Híbrido AD + GAIN con Polaridad L/R (Carpeta Unificada)",
        descripcion: "Separa AD y GAIN con el Enrutador por Carpeta; envía GAIN al Enrutador L/R hacia dos bloques de nombre distintos, envía AD a un 3er bloque, y junta L y R en la misma subcarpeta {NS}_{FECHA}.",
        graph: {
            nodes: [
                { id: "n1", type: "SOURCE_STRUCTURED", x: 25, y: 120, data: { ruta_origen: "", modo_lectura: "CATEGORIAS_Y_NS", subcarpetas: "AD, GAIN" } },
                { id: "n2", type: "FILTER_EXT", x: 305, y: 120, data: { extensiones: ".png, .jpg, .s1p, .s2p, .s3p, .s4p, .prn" } },
                { id: "n3", type: "TRANSFORM_EXTRACT", x: 585, y: 120, data: { origen_ns: "AUTO_VALIDATE", delimitador: "_", indice: 0 } },
                { id: "n4", type: "ROUTER_FOLDER", x: 865, y: 120, data: { salidas: [{ port: "out_dir_ad", carpeta: "AD" }, { port: "out_dir_gain", carpeta: "GAIN" }] } },
                { id: "n5", type: "ROUTER_TEXT", x: 1155, y: 40, data: { unificar_subcarpeta_lr: true, patron_subcarpeta_comun: "{NS}_{FECHA}", salidas: [{ port: "out_txt_l", texto: "_L_" }, { port: "out_txt_r", texto: "_R_" }] } },
                { id: "n6", type: "TRANSFORM_NAME", x: 1455, y: 15, data: { plantilla: "GAIN_L_111111_{NS}_{FECHA}{EXT}", reglas_carpeta: [], unificar_carpeta_par: true, patron_carpeta_par: "{NS}_{FECHA}", buscar_str: "", reemplazar_str: "" } },
                { id: "n7", type: "TRANSFORM_NAME", x: 1455, y: 235, data: { plantilla: "GAIN_R_222222_{NS}_{FECHA}{EXT}", reglas_carpeta: [], unificar_carpeta_par: true, patron_carpeta_par: "{NS}_{FECHA}", buscar_str: "", reemplazar_str: "" } },
                { id: "n8", type: "TRANSFORM_NAME", x: 1455, y: 455, data: { plantilla: "adapt_123456_{NS}_{FECHA}{EXT}", reglas_carpeta: [], unificar_carpeta_par: false, patron_carpeta_par: "{NS}_{FECHA}", buscar_str: "", reemplazar_str: "" } },
                { id: "n9", type: "OUTPUT_DEST", x: 1790, y: 210, data: { ruta_destino: "", subcarpeta_patron: "{NS}\\{TIPO}", agrupar_por_stem: true, accion: "COPY", colision: "RENAME" } },
                { id: "n10", type: "NOTE_NODE", x: 25, y: 370, data: { titulo: "Guía: Híbrido AD + GAIN (L/R)", texto: "1. Router Carpeta separa AD y GAIN.\n2. GAIN pasa al Router L/R hacia los bloques 1 y 2.\n3. AD va directo al bloque 3.\n4. L y R se guardan juntos en {NS}\\GAIN\\{NS}_{FECHA}.", estado_vista: "EXPANDED", ancho_px: 330, alto_px: 210, pdf_nombre: "", pdf_data_url: "" } }
            ],
            edges: [
                { id: "e1", from: "n1", outPort: "out", to: "n2", inPort: "in" },
                { id: "e2", from: "n2", outPort: "out", to: "n3", inPort: "in" },
                { id: "e3", from: "n3", outPort: "out", to: "n4", inPort: "in" },
                { id: "e4", from: "n4", outPort: "out_dir_gain", to: "n5", inPort: "in" },
                { id: "e5", from: "n5", outPort: "out_txt_l", to: "n6", inPort: "in" },
                { id: "e6", from: "n5", outPort: "out_txt_r", to: "n7", inPort: "in" },
                { id: "e7", from: "n4", outPort: "out_dir_ad", to: "n8", inPort: "in" },
                { id: "e8", from: "n6", outPort: "out", to: "n9", inPort: "in" },
                { id: "e9", from: "n7", outPort: "out", to: "n9", inPort: "in" },
                { id: "e10", from: "n8", outPort: "out", to: "n9", inPort: "in" }
            ]
        }
    },
    {
        nombre: "Perfil 3 — Monocarpeta Polaridad L/R Directa",
        descripcion: "Lee una carpeta simple sin subcarpetas AD/GAIN, separa archivos por _L_ y _R_, asigna códigos propios a cada polaridad y los agrupa juntos por {NS}_{FECHA}.",
        graph: {
            nodes: [
                { id: "n1", type: "SOURCE_SIMPLE", x: 35, y: 110, data: { ruta_origen: "", incluir_subcarpetas: true } },
                { id: "n2", type: "FILTER_EXT", x: 320, y: 110, data: { extensiones: ".png, .jpg, .s1p, .s2p, .s3p, .s4p, .prn" } },
                { id: "n3", type: "TRANSFORM_EXTRACT", x: 605, y: 110, data: { origen_ns: "FILENAME", delimitador: "_", indice: 0 } },
                { id: "n4", type: "ROUTER_TEXT", x: 890, y: 100, data: { unificar_subcarpeta_lr: true, patron_subcarpeta_comun: "{NS}_{FECHA}", salidas: [{ port: "out_txt_l", texto: "_L_" }, { port: "out_txt_r", texto: "_R_" }] } },
                { id: "n5", type: "TRANSFORM_NAME", x: 1200, y: 30, data: { plantilla: "POL_L_{NS}_{FECHA}{EXT}", reglas_carpeta: [], unificar_carpeta_par: true, patron_carpeta_par: "{NS}_{FECHA}", buscar_str: "", reemplazar_str: "" } },
                { id: "n6", type: "TRANSFORM_NAME", x: 1200, y: 250, data: { plantilla: "POL_R_{NS}_{FECHA}{EXT}", reglas_carpeta: [], unificar_carpeta_par: true, patron_carpeta_par: "{NS}_{FECHA}", buscar_str: "", reemplazar_str: "" } },
                { id: "n7", type: "OUTPUT_DEST", x: 1530, y: 115, data: { ruta_destino: "", subcarpeta_patron: "{NS}", agrupar_por_stem: true, accion: "COPY", colision: "RENAME" } }
            ],
            edges: [
                { id: "e1", from: "n1", outPort: "out", to: "n2", inPort: "in" },
                { id: "e2", from: "n2", outPort: "out", to: "n3", inPort: "in" },
                { id: "e3", from: "n3", outPort: "out", to: "n4", inPort: "in" },
                { id: "e4", from: "n4", outPort: "out_txt_l", to: "n5", inPort: "in" },
                { id: "e5", from: "n4", outPort: "out_txt_r", to: "n6", inPort: "in" },
                { id: "e6", from: "n5", outPort: "out", to: "n7", inPort: "in" },
                { id: "e7", from: "n6", outPort: "out", to: "n7", inPort: "in" }
            ]
        }
    },
    {
        nombre: "Perfil 4 — Carpeta Única Rápida (Archivos Sueltos)",
        descripcion: "Ideal para memorias USB con archivos sueltos: extrae el {NS} directamente del nombre del archivo, renombra con fecha y clasifica en carpetas por {NS}.",
        graph: {
            nodes: [
                { id: "n1", type: "SOURCE_SIMPLE", x: 50, y: 110, data: { ruta_origen: "", incluir_subcarpetas: true } },
                { id: "n2", type: "FILTER_EXT", x: 350, y: 110, data: { extensiones: ".png, .jpg, .s1p, .s2p, .s3p, .s4p, .prn, .csv, .txt" } },
                { id: "n3", type: "TRANSFORM_EXTRACT", x: 650, y: 110, data: { origen_ns: "FILENAME", delimitador: "_", indice: 0 } },
                { id: "n4", type: "TRANSFORM_NAME", x: 950, y: 110, data: { plantilla: "{NS}_{FECHA}{EXT}", reglas_carpeta: [], unificar_carpeta_par: false, patron_carpeta_par: "{NS}_{FECHA}", buscar_str: "", reemplazar_str: "" } },
                { id: "n5", type: "OUTPUT_DEST", x: 1270, y: 110, data: { ruta_destino: "", subcarpeta_patron: "{NS}", agrupar_por_stem: false, accion: "COPY", colision: "RENAME" } }
            ],
            edges: [
                { id: "e1", from: "n1", outPort: "out", to: "n2", inPort: "in" },
                { id: "e2", from: "n2", outPort: "out", to: "n3", inPort: "in" },
                { id: "e3", from: "n3", outPort: "out", to: "n4", inPort: "in" },
                { id: "e4", from: "n4", outPort: "out", to: "n5", inPort: "in" }
            ]
        }
    },
    {
        nombre: "Perfil 5 — Separador Multimedia (Gráficos PNG vs Datos S2P/PRN)",
        descripcion: "Divide automáticamente las capturas de imagen (.png, .jpg) y los archivos de datos de RF (.s2p, .prn) guardándolos en subcarpetas separadas (Graficos y Mediciones).",
        graph: {
            nodes: [
                { id: "n1", type: "SOURCE_SIMPLE", x: 40, y: 120, data: { ruta_origen: "", incluir_subcarpetas: true } },
                { id: "n2", type: "TRANSFORM_EXTRACT", x: 330, y: 120, data: { origen_ns: "FILENAME", delimitador: "_", indice: 0 } },
                { id: "n3", type: "TRANSFORM_NAME", x: 620, y: 120, data: { plantilla: "{NS}_{FECHA}{EXT}", reglas_carpeta: [], unificar_carpeta_par: false, patron_carpeta_par: "{NS}_{FECHA}", buscar_str: "", reemplazar_str: "" } },
                { id: "n4", type: "ROUTER_TYPE", x: 940, y: 120, data: {} },
                { id: "n5", type: "OUTPUT_DEST", x: 1240, y: 35, data: { ruta_destino: "", subcarpeta_patron: "{NS}\\Graficos", agrupar_por_stem: false, accion: "COPY", colision: "RENAME" } },
                { id: "n6", type: "OUTPUT_DEST", x: 1240, y: 245, data: { ruta_destino: "", subcarpeta_patron: "{NS}\\Mediciones", agrupar_por_stem: false, accion: "COPY", colision: "RENAME" } }
            ],
            edges: [
                { id: "e1", from: "n1", outPort: "out", to: "n2", inPort: "in" },
                { id: "e2", from: "n2", outPort: "out", to: "n3", inPort: "in" },
                { id: "e3", from: "n3", outPort: "out", to: "n4", inPort: "in" },
                { id: "e4", from: "n4", outPort: "out_img", to: "n5", inPort: "in" },
                { id: "e5", from: "n4", outPort: "out_data", to: "n6", inPort: "in" }
            ]
        }
    }
];

let _viendoPredeterminados = false;

window.mostrarVistaPredeterminados = (mostrar) => {
    _viendoPredeterminados = Boolean(mostrar);
    const listMain = document.getElementById("presetManagerList");
    const contDef = document.getElementById("presetDefaultsContainer");
    const titleEl = document.getElementById("presetManagerTitle");
    const subEl = document.getElementById("presetManagerSub");
    const btnIcon = document.getElementById("btnToggleDefaultsPresets");

    if (listMain) listMain.style.display = _viendoPredeterminados ? "none" : "flex";
    if (contDef) contDef.style.display = _viendoPredeterminados ? "flex" : "none";

    if (titleEl) titleEl.textContent = _viendoPredeterminados ? "📦 Plantillas Predeterminadas" : "☰ Gestionar y Ordenar Estados";
    if (subEl) subEl.textContent = _viendoPredeterminados
        ? "Carga cualquier flujo base como plantilla en el lienzo (⚡ Cargar) o añádelo a tu lista (➕ Añadir)"
        : "Arrastra desde ☰ para cambiar el orden · Clic en un nombre para cargarlo";

    if (btnIcon) {
        btnIcon.classList.toggle("btn-primary", _viendoPredeterminados);
        btnIcon.classList.toggle("btn-secondary", !_viendoPredeterminados);
    }

    if (_viendoPredeterminados) renderListaPredeterminados();
};

function renderListaPredeterminados() {
    const cont = document.getElementById("presetDefaultsList");
    if (!cont) return;
    cont.innerHTML = "";

    ESTADOS_PREDETERMINADOS_BASE.forEach(def => {
        const yaExiste = (PNA_STATE.presets || []).some(p => p.nombre.toLowerCase() === def.nombre.toLowerCase());
        const item = document.createElement("div");
        item.className = "preset-mgr-item";
        item.style.cursor = "default";
        item.style.alignItems = "flex-start";

        item.innerHTML = `
            <div style="flex:1;min-width:0;">
                <div style="font-size:12.5px;font-weight:800;margin-bottom:3px;">📦 ${def.nombre}</div>
                <div style="font-size:11px;color:var(--text-muted);line-height:1.35;">${def.descripcion}</div>
            </div>
            <div style="display:flex;flex-direction:column;gap:4px;flex-shrink:0;">
                <button type="button" class="btn btn-primary btn-sm" data-def-act="load" title="Cargar directamente en el lienzo como plantilla sin añadirlo a la lista">⚡ Cargar</button>
                <button type="button" class="btn btn-accent btn-sm" data-def-act="restore" title="Añadir o restaurar en tu lista de estados">${yaExiste ? "🔄 Restaurar" : "➕ Añadir"}</button>
            </div>
        `;

        item.querySelector('[data-def-act="load"]').addEventListener("click", () => {
            PNA_STATE.graph = JSON.parse(JSON.stringify(def.graph));
            PNA_STATE.selectedNodes.clear();
            const encontrado = (PNA_STATE.presets || []).find(p => p.nombre.toLowerCase() === def.nombre.toLowerCase());
            if (encontrado) {
                renderSelectorPresets(encontrado.id);
            } else {
                mostrarPlantillaTemporalEnSelector(def);
            }
            renderGraph();
            autoguardarGrafoActual();
            cerrarGestorPresets();
        });

        item.querySelector('[data-def-act="restore"]').addEventListener("click", async () => {
            if (yaExiste && !confirm(`"${def.nombre}" ya está en tu lista de estados.\n¿Quieres restaurarlo a su flujo original de fábrica?`)) return;
            try {
                const payload = {
                    descripcion: def.descripcion,
                    graph: JSON.parse(JSON.stringify(def.graph))
                };
                const res = await apiPna("/api/pna/preset/save", "POST", { nombre: def.nombre, config: payload });
                PNA_STATE.presets = res.presets || [];
                const guardado = PNA_STATE.presets.find(p => p.nombre.toLowerCase() === def.nombre.toLowerCase());
                renderSelectorPresets(guardado ? guardado.id : null);
                if (guardado && guardado.config && guardado.config.graph) {
                    PNA_STATE.graph = JSON.parse(JSON.stringify(guardado.config.graph));
                    PNA_STATE.selectedNodes.clear();
                    renderGraph();
                    autoguardarGrafoActual();
                }
                renderListaGestorPresets();
                renderListaPredeterminados();
                alert(`✅ "${def.nombre}" añadido y seleccionado en la barra izquierda.`);
            } catch (err) {
                alert(err.message);
            }
        });

        cont.appendChild(item);
    });
}

window.addEventListener("DOMContentLoaded", () => {
    const btnToggle = document.getElementById("btnToggleDefaultsPresets");
    if (btnToggle) {
        btnToggle.addEventListener("click", () => mostrarVistaPredeterminados(!_viendoPredeterminados));
    }
    const btnAbrir = document.getElementById("btnAbrirGestorPresets");
    if (btnAbrir) {
        btnAbrir.addEventListener("click", () => mostrarVistaPredeterminados(false));
    }
});

// ============================================================================
// BOTONES IMPORTAR / EXPORTAR / ABRIR CARPETA "estados/carpetas" (PNA)
// ============================================================================
window.addEventListener("DOMContentLoaded", () => {
    const btnExp = document.getElementById("btnExportarPresetPna");
    if (btnExp) {
        btnExp.addEventListener("click", async () => {
            const selVal = document.getElementById("selectPresetPna")?.value;
            if (!selVal || selVal === "__PLANTILLA_TEMP__") return alert("No hay ningún estado guardado seleccionado para exportar.");
            const selId = Number(selVal);
            try {
                const res = await apiPna("/api/pna/preset/export", "POST", { id: selId });
                if (res.cancelado) return;
                alert(`✅ Estado exportado correctamente:\n\n📄 Archivo: ${res.archivo}\n📂 Ruta: ${res.ruta}`);
            } catch (err) {
                alert("❌ " + err.message);
            }
        });
    }

    const btnImp = document.getElementById("btnImportarPresetPna");
    if (btnImp) {
        btnImp.addEventListener("click", async () => {
            try {
                const res = await apiPna("/api/pna/preset/import", "POST", {});
                if (res.cancelado) return;
                PNA_STATE.presets = res.presets || [];
                const nuevo = PNA_STATE.presets.find(p => p.nombre.toLowerCase() === String(res.importado).toLowerCase());
                renderSelectorPresets(nuevo ? nuevo.id : null);
                if (nuevo && nuevo.config && nuevo.config.graph) {
                    PNA_STATE.graph = JSON.parse(JSON.stringify(nuevo.config.graph));
                    PNA_STATE.selectedNodes.clear();
                    renderGraph();
                    autoguardarGrafoActual();
                }
                renderListaGestorPresets();
                alert(`✅ Estado "${res.importado}" importado y copiado a 'estados/carpetas':\n\n📂 ${res.ruta_copia}`);
            } catch (err) {
                alert("❌ " + err.message);
            }
        });
    }

    const btnDir = document.getElementById("btnAbrirCarpetaEstadosPna");
    if (btnDir) {
        btnDir.addEventListener("click", async () => {
            try {
                await apiPna("/api/pna/preset/open_folder", "POST", {});
            } catch (err) {
                alert("❌ " + err.message);
            }
        });
    }
});