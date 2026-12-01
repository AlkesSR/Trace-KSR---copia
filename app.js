const ANCHO_COL_NS = 210;

// Paleta de colores industriales que hacen juego con el estilo de la interfaz
const PALETA_ESTILO_UI = [
    { hex: "#475569", nombre: "Gris Pizarra (Neutro / Pendiente)" },
    { hex: "#2563eb", nombre: "Azul Eléctrico (Fase / Activo)" },
    { hex: "#0284c7", nombre: "Cian Industrial (Proceso)" },
    { hex: "#16a34a", nombre: "Verde Éxito (HECHO / OK)" },
    { hex: "#ca8a04", nombre: "Ámbar Alerta (En Espera / 70)" },
    { hex: "#dc2626", nombre: "Rojo Peligro (FALLO / NOK)" },
    { hex: "#7c3aed", nombre: "Violeta Especial (Laboratorio)" }
];

const DESCRIPCION_TIPOS_SUBPRUEBA = {
    multistate: "🔄 Botón Multiestado: Cada clic avanza al siguiente estado de la lista en ciclo. Ideal para pasos secuenciales (ej: PENDIENTE ➔ HECHO!! ➔ FALLO).",
    yesno: "🌗 Botón SÍ / NO: Interruptor rápido entre 2 estados opuestos (ej: NO / SÍ o PASA / NO PASA) con colores personalizables.",
    dropdown: "📋 Desplegable (Dropdown): Abre un menú flotante con todas las opciones para elegir directamente sin dar varios clics. Ideal para configuraciones o fases.",
    datetime: "⏱️ Fecha y Hora: Estampa con 1 clic la fecha y hora exacta del momento en que se realiza la prueba. Un segundo clic permite borrarla.",
    text: "📝 Bloque Texto (100% Celda): Ocupa toda la celda para escribir notas libremente. Haciendo clic derecho encima abre un editor amplio en ventana emergente."
};

const STATE = {
    vistaActual: "MENU",
    equipos: [],
    biblioteca: [],
    packs: [],
    equipoActualId: null,
    columnas: [],
    registros: [],
    registrosFiltrados: [],
    rowHeight: 100,
    datosLobby: [],
    filaContexto: null,
    ctxInfoEspecial: null,
    edicionNotaActiva: null,
    subtestsBorrador: [],
    dragEstadoIdx: null,
    seleccionados: new Set(),
    ultimoIdxSeleccionado: null,
    arrastrandoSeleccion: false,
    modoArrastreSeleccion: true
};

function escHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function getContrastText(hexcolor) {
    if (!hexcolor || !hexcolor.startsWith("#")) return "#ffffff";
    const r = parseInt(hexcolor.substr(1, 2), 16);
    const g = parseInt(hexcolor.substr(3, 2), 16);
    const b = parseInt(hexcolor.substr(5, 2), 16);
    const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
    return (yiq >= 145) ? "#0f172a" : "#ffffff";
}

function formatNow() {
    const d = new Date();
    const pad = n => String(n).padStart(2, "0");
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function api(url, method = "GET", body = null) {
    const opts = { method, headers: { "Content-Type": "application/json" } };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    if (!res.ok) {
        const txt = await res.text();
        let msg = txt || `HTTP ${res.status}`;
        try {
            const parsed = JSON.parse(txt);
            if (parsed && parsed.error) msg = parsed.error;
        } catch (_) {}
        throw new Error(msg);
    }
    return await res.json();
}

window.addEventListener("DOMContentLoaded", async () => {
    const temaGuardado = localStorage.getItem("rf_trace_theme") || "dark";
    document.documentElement.dataset.theme = temaGuardado;

    configurarPlaceholderInteligente();
    configurarEventosGlobales();
    await cargarBootstrap();
    irAlMenuPrincipal();
});

async function cargarBootstrap() {
    const data = await api("/api/bootstrap");
    STATE.equipos = data.equipos || [];
    STATE.biblioteca = data.biblioteca || [];
    STATE.packs = data.packs || [];

    const sel = document.getElementById("selectEquipo");
    sel.innerHTML = "";
    STATE.equipos.forEach(eq => {
        const opt = document.createElement("option");
        opt.value = eq.id;
        opt.textContent = eq.nombre;
        sel.appendChild(opt);
    });

    if (STATE.equipos.length > 0) {
        if (!STATE.equipoActualId || !STATE.equipos.some(e => e.id == STATE.equipoActualId)) {
            STATE.equipoActualId = STATE.equipos[0].id;
        }
        sel.value = STATE.equipoActualId;
        await cargarDatosEquipo(STATE.equipoActualId);
    } else {
        STATE.columnas = [];
        STATE.registros = [];
        renderHeader();
        aplicarFiltrosYRenderizar();
    }
}

async function cargarDatosEquipo(equipoId) {
    STATE.equipoActualId = Number(equipoId);
    STATE.seleccionados.clear();
    STATE.ultimoIdxSeleccionado = null;

    const data = await api(`/api/equipo_data?equipo_id=${STATE.equipoActualId}`);
    STATE.columnas = data.columnas;
    STATE.registros = data.registros;

    let maxSubceldas = 1;
    let tieneVertical = false;
    STATE.columnas.forEach(c => {
        if (Number(c.es_vertical) !== 0) {
            tieneVertical = true;
        } else if (c.esquema && c.esquema.length > maxSubceldas) {
            maxSubceldas = c.esquema.length;
        }
    });
    const altoCalculado = Math.max(76, maxSubceldas * 38 + 16);
    STATE.rowHeight = tieneVertical ? Math.max(92, altoCalculado) : altoCalculado;

    renderHeader();
    actualizarSelectorBulkLote();
    aplicarFiltrosYRenderizar();
}

// NAVEGACIÓN ENTRE MENÚ PRINCIPAL, TABLA BBDD Y LOBBY
function irAlMenuPrincipal() {
    STATE.vistaActual = "MENU";
    document.querySelector(".topbar").classList.add("hidden");
    document.getElementById("vistaMenuContainer").classList.remove("hidden");
    document.getElementById("vistaEquipoContainer").classList.add("hidden");
    document.getElementById("vistaLobbyContainer").classList.add("hidden");
    document.getElementById("barraMetricas").classList.add("hidden");
    document.getElementById("barraAccionesLote").classList.add("hidden");
    document.getElementById("btnToggleLobby").textContent = "🏢🔙 LOBBY GLOBAL";
}

async function irAVistaEquipo() {
    STATE.vistaActual = "EQUIPO";
    document.querySelector(".topbar").classList.remove("hidden");
    document.getElementById("vistaMenuContainer").classList.add("hidden");
    document.getElementById("vistaLobbyContainer").classList.add("hidden");
    document.getElementById("vistaEquipoContainer").classList.remove("hidden");
    document.getElementById("barraMetricas").classList.remove("hidden");
    document.getElementById("btnToggleLobby").textContent = "🏢🔙 LOBBY GLOBAL";
    aplicarFiltrosYRenderizar();
}

async function irAVistaLobby() {
    STATE.vistaActual = "LOBBY";
    document.querySelector(".topbar").classList.remove("hidden");
    document.getElementById("vistaMenuContainer").classList.add("hidden");
    document.getElementById("vistaEquipoContainer").classList.add("hidden");
    document.getElementById("vistaLobbyContainer").classList.remove("hidden");
    document.getElementById("barraMetricas").classList.remove("hidden");
    document.getElementById("barraAccionesLote").classList.add("hidden");
    document.getElementById("btnToggleLobby").textContent = "🔜Tabla de Equipos";
    await construirDatosLobbyGlobal();
    renderTablaLobby();
}

async function alternarVistaLobby() {
    if (STATE.vistaActual === "LOBBY") {
        await irAVistaEquipo();
    } else {
        await irAVistaLobby();
    }
}

window.alternarTemaOscuroClaro = function() {
    const html = document.documentElement;
    const nuevoTema = html.dataset.theme === "dark" ? "light" : "dark";
    html.dataset.theme = nuevoTema;
    localStorage.setItem("rf_trace_theme", nuevoTema);
};

function renderHeader() {
    const header = document.getElementById("gridHeader");
    header.innerHTML = "";

    const nsHeader = document.createElement("div");
    nsHeader.className = "header-cell";
    nsHeader.style.width = `${ANCHO_COL_NS}px`;
    nsHeader.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;">
            <input type="checkbox" id="chkSelectAllRows" class="row-select-chk" title="Seleccionar / Deseleccionar todas las filas visibles">
            <span>NÚMERO DE SERIE</span>
        </div>
    `;
    header.appendChild(nsHeader);

    const chkAll = document.getElementById("chkSelectAllRows");
    if (chkAll) {
        chkAll.addEventListener("change", e => {
            if (e.target.checked) {
                STATE.registrosFiltrados.forEach(r => STATE.seleccionados.add(r.id));
            } else {
                STATE.seleccionados.clear();
            }
            actualizarBarraAccionesLote();
            renderVirtualRows();
        });
    }

    STATE.columnas.forEach(col => {
        const orientacion = Number(col.es_vertical || 0);
        const cell = document.createElement("div");
        let clsExtra = "";
        if (orientacion === 1) clsExtra = " header-90";
        else if (orientacion === -1) clsExtra = " header-neg90";

        cell.className = "header-cell" + clsExtra;
        cell.style.width = `${col.ancho}px`;
        if (orientacion !== 0) {
            cell.innerHTML = `<span title="${escHtml(col.nombre)}">${escHtml(col.nombre)}</span>`;
        } else {
            cell.innerHTML = `<span>${escHtml(col.nombre)}</span> <small>${col.esquema.length} sub</small>`;
        }
        header.appendChild(cell);
    });
}

function aplicarFiltrosYRenderizar() {
    if (STATE.vistaActual === "LOBBY") {
        renderTablaLobby();
        return;
    }

    const q = document.getElementById("inputFiltroGlobal").value.trim().toLowerCase();
    const modoVista = document.getElementById("selectFiltroVista").value;

    let totalAlertas = 0;
    let totalBloqueados = 0;

    STATE.registrosFiltrados = STATE.registros.filter(reg => {
        if (reg.bloqueado) totalBloqueados++;

        const tieneAlerta = registroTieneAlerta(reg);
        if (tieneAlerta) totalAlertas++;

        if (modoVista === "HIDE_LOCKED" && reg.bloqueado) return false;
        if (modoVista === "ONLY_ALERTS" && !tieneAlerta) return false;

        if (!q) return true;
        if (reg.numero_serie.toLowerCase().includes(q)) return true;
        if (reg.fecha_creacion.toLowerCase().includes(q)) return true;

        for (const colId in reg.valores) {
            const subMap = reg.valores[colId];
            for (const subId in subMap) {
                const item = subMap[subId];
                if (item.valor && String(item.valor).toLowerCase().includes(q)) return true;
                if (item.nota && String(item.nota).toLowerCase().includes(q)) return true;
            }
        }
        return false;
    });

    document.getElementById("metricTotal").textContent = STATE.registros.length;
    document.getElementById("metricVisibles").textContent = STATE.registrosFiltrados.length;
    document.getElementById("metricBloqueados").textContent = totalBloqueados;
    document.getElementById("metricAlertas").textContent = totalAlertas;

    actualizarBarraAccionesLote();

    if (STATE.vistaActual === "EQUIPO") {
        renderVirtualRows();
    }
}

function registroTieneAlerta(reg) {
    for (const col of STATE.columnas) {
        const colVals = reg.valores[col.id] || {};
        for (const sub of col.esquema) {
            if (sub.tipo === "text") continue;
            const opciones = sub.opciones || [];
            const guardado = colVals[sub.id];
            const estadoActual = (guardado && guardado.valor !== undefined)
                ? guardado.valor
                : (opciones[0] ? opciones[0].label : "");

            const opConfig = opciones.find(o => o.label === estadoActual);
            if (opConfig && opConfig.es_lobby) return true;

            const texto = String(estadoActual).toUpperCase();
            if (texto.includes("FALLO") || texto.includes("RECHAZO") || texto.includes("ERROR") || texto.includes("NOK")) {
                return true;
            }
        }
    }
    return false;
}

// SELECCIÓN MÚLTIPLE Y BARRA DE ACCIONES EN LOTE
function actualizarBarraAccionesLote() {
    const barra = document.getElementById("barraAccionesLote");
    if (!barra) return;

    const totalSel = STATE.seleccionados.size;
    const chkAll = document.getElementById("chkSelectAllRows");
    if (chkAll) {
        chkAll.checked = STATE.registrosFiltrados.length > 0 && STATE.registrosFiltrados.every(r => STATE.seleccionados.has(r.id));
    }

    if (totalSel === 0 || STATE.vistaActual !== "EQUIPO") {
        barra.classList.add("hidden");
        return;
    }

    barra.classList.remove("hidden");
    document.getElementById("bulkSelectedCount").textContent = `${totalSel} seleccionada${totalSel === 1 ? "" : "s"}`;
}

function actualizarSelectorBulkLote() {
    const selSub = document.getElementById("selectBulkSubprueba");
    const selVal = document.getElementById("selectBulkValor");
    if (!selSub || !selVal) return;

    selSub.innerHTML = "";
    STATE.columnas.forEach(c => {
        (c.esquema || []).forEach(s => {
            if (s.tipo === "text") return;
            const opt = document.createElement("option");
            opt.value = `${c.id}::${s.id}`;
            opt.textContent = `${c.nombre} ➔ ${s.nombre}`;
            selSub.appendChild(opt);
        });
    });

    rellenarValoresBulkLote();
}

function rellenarValoresBulkLote() {
    const selSub = document.getElementById("selectBulkSubprueba");
    const selVal = document.getElementById("selectBulkValor");
    if (!selSub || !selVal) return;

    selVal.innerHTML = "";
    const val = selSub.value;
    if (!val || !val.includes("::")) return;

    const [colIdStr, subId] = val.split("::");
    const col = STATE.columnas.find(c => String(c.id) === colIdStr);
    const sub = col ? col.esquema.find(s => s.id === subId) : null;
    if (!sub) return;

    if (sub.tipo === "datetime") {
        const optNow = document.createElement("option");
        optNow.value = "__NOW__";
        optNow.textContent = "⏱️ Estampar Fecha/Hora Actual";
        selVal.appendChild(optNow);

        const optClear = document.createElement("option");
        optClear.value = "";
        optClear.textContent = "🧹 Limpiar Fecha/Hora";
        selVal.appendChild(optClear);
        return;
    }

    const opciones = (sub.opciones && sub.opciones.length) ? sub.opciones : [
        { label: "NO", vinculo: "" },
        { label: "SÍ", vinculo: "" }
    ];

    opciones.forEach(op => {
        const opt = document.createElement("option");
        opt.value = op.label;
        opt.dataset.vinculo = op.vinculo || "";
        opt.textContent = op.label;
        selVal.appendChild(opt);
    });
}

function renderVirtualRows() {
    const viewport = document.getElementById("gridViewport");
    const phantom = document.getElementById("gridPhantom");
    const content = document.getElementById("gridContent");

    const rowH = STATE.rowHeight || 100;
    const totalRows = STATE.registrosFiltrados.length;
    phantom.style.height = `${totalRows * rowH}px`;

    const scrollTop = viewport.scrollTop;
    const viewportHeight = viewport.clientHeight || 800;

    const startIdx = Math.max(0, Math.floor(scrollTop / rowH) - 6);
    const endIdx = Math.min(totalRows, Math.ceil((scrollTop + viewportHeight) / rowH) + 6);

    content.style.transform = `translateY(${startIdx * rowH}px)`;
    content.innerHTML = "";

    const fragment = document.createDocumentFragment();
    for (let i = startIdx; i < endIdx; i++) {
        fragment.appendChild(crearElementoFila(STATE.registrosFiltrados[i], i));
    }
    content.appendChild(fragment);
}

function crearElementoFila(reg, visibleIdx) {
    const rowH = STATE.rowHeight || 100;
    const estaSeleccionada = STATE.seleccionados.has(reg.id);
    const row = document.createElement("div");
    row.className = "grid-row" + (reg.bloqueado ? " is-locked" : "") + (estaSeleccionada ? " is-selected" : "");
    row.style.height = `${rowH}px`;

    row.addEventListener("contextmenu", e => {
        if (!e.defaultPrevented) {
            e.preventDefault();
            abrirMenuContextual(e.clientX, e.clientY, reg, null);
        }
    });

    const nsCell = document.createElement("div");
    nsCell.className = "grid-cell ns-cell";
    nsCell.style.width = `${ANCHO_COL_NS}px`;
    nsCell.innerHTML = `
        <div class="ns-badge">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
                <input type="checkbox" class="row-select-chk" ${estaSeleccionada ? "checked" : ""} title="Seleccionar (Shift+Clic para seleccionar rango)">
                <span style="overflow:hidden;text-overflow:ellipsis;">${escHtml(reg.numero_serie)}</span>
            </div>
            <span>${reg.bloqueado ? "🔒" : ""}</span>
        </div>
        <div class="ns-date">${escHtml(reg.fecha_creacion)}</div>
    `;

    const chk = nsCell.querySelector(".row-select-chk");

    const aplicarSeleccionFila = (seleccionar) => {
        if (seleccionar) STATE.seleccionados.add(reg.id);
        else STATE.seleccionados.delete(reg.id);
        chk.checked = seleccionar;
        row.classList.toggle("is-selected", seleccionar);
    };

    // Anulamos el cambio nativo del clic para controlarlo al 100% con mousedown + arrastre
    chk.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
    });

    chk.addEventListener("mousedown", e => {
        if (e.button !== 0) return; // Solo botón izquierdo
        e.preventDefault();
        e.stopPropagation();

        const nuevoEstado = !STATE.seleccionados.has(reg.id);
        STATE.arrastrandoSeleccion = true;
        STATE.modoArrastreSeleccion = nuevoEstado;

        if (e.shiftKey && STATE.ultimoIdxSeleccionado !== null) {
            const desde = Math.min(STATE.ultimoIdxSeleccionado, visibleIdx);
            const hasta = Math.max(STATE.ultimoIdxSeleccionado, visibleIdx);
            for (let k = desde; k <= hasta; k++) {
                const rItem = STATE.registrosFiltrados[k];
                if (rItem) {
                    if (nuevoEstado) STATE.seleccionados.add(rItem.id);
                    else STATE.seleccionados.delete(rItem.id);
                }
            }
            renderVirtualRows();
        } else {
            aplicarSeleccionFila(nuevoEstado);
        }

        STATE.ultimoIdxSeleccionado = visibleIdx;
        actualizarBarraAccionesLote();
    });

    // Al pasar el ratón manteniendo pulsado por la casilla o la celda del Nº de Serie
    nsCell.addEventListener("mouseenter", () => {
        if (!STATE.arrastrandoSeleccion) return;
        aplicarSeleccionFila(STATE.modoArrastreSeleccion);
        STATE.ultimoIdxSeleccionado = visibleIdx;
        actualizarBarraAccionesLote();
    });

    row.appendChild(nsCell);

    STATE.columnas.forEach(col => {
        const orientacion = Number(col.es_vertical || 0);
        const cell = document.createElement("div");
        cell.className = "grid-cell" + (orientacion !== 0 ? " cell-90" : "");
        cell.style.width = `${col.ancho}px`;

        const valoresColumna = reg.valores[col.id] || {};

        col.esquema.forEach(sub => {
            const datosSub = valoresColumna[sub.id] || { valor: "", fecha: "", nota: "" };
            const subRow = document.createElement("div");

            if (sub.tipo === "text") {
                subRow.className = "subcell-row text-block-full";
                const controlTexto = construirControlSubcelda(reg, col, sub, datosSub);
                subRow.appendChild(controlTexto);
            } else {
                subRow.className = "subcell-row";

                const label = document.createElement("span");
                label.className = "subcell-label";
                label.title = sub.nombre;
                label.textContent = sub.nombre;

                const controls = document.createElement("div");
                controls.className = "subcell-controls";

                const controlInteractivo = construirControlSubcelda(reg, col, sub, datosSub);
                if (orientacion === 1 && controlInteractivo.classList.contains("phys-btn")) {
                    controlInteractivo.classList.add("rotado-90");
                } else if (orientacion === -1 && controlInteractivo.classList.contains("phys-btn")) {
                    controlInteractivo.classList.add("rotado-neg90");
                }
                controls.appendChild(controlInteractivo);

                if (Boolean(sub.permitir_notas)) {
                    const btnNota = document.createElement("button");
                    btnNota.className = "mini-note-trigger" + (datosSub.nota ? " has-note" : "");
                    btnNota.title = datosSub.nota ? `Nota: ${datosSub.nota}` : "Añadir nota a esta sub-prueba";
                    btnNota.textContent = "📝";
                    btnNota.onclick = e => {
                        e.stopPropagation();
                        if (reg.bloqueado) return;
                        abrirModalNota(reg, col.id, sub.id, `${reg.numero_serie} · ${sub.nombre}`, datosSub.nota || "");
                    };
                    controls.appendChild(btnNota);
                }

                subRow.appendChild(label);
                subRow.appendChild(controls);
            }

            cell.appendChild(subRow);
        });

        row.appendChild(cell);
    });

    return row;
}

function construirControlSubcelda(reg, col, sub, datosSub) {
    const procesarEstadoYVinculo = async (nuevoEstadoObj) => {
        const snapshotValores = JSON.parse(JSON.stringify(reg.valores || {}));
        if (!reg.valores[col.id]) reg.valores[col.id] = {};
        reg.valores[col.id][sub.id] = {
            valor: nuevoEstadoObj.label,
            fecha: formatNow(),
            nota: datosSub.nota || ""
        };

        const columnasModificadas = new Set([col.id]);

        if (nuevoEstadoObj.vinculo && nuevoEstadoObj.vinculo.includes(":")) {
            const reglas = nuevoEstadoObj.vinculo.split(/[;,]+/).map(s => s.trim()).filter(Boolean);

            reglas.forEach(regla => {
                if (!regla.includes(":")) return;
                const [ rawTarget, ...restVal ] = regla.split(":");
                const targetValor = restVal.join(":").trim();
                const targetLimpio = rawTarget.trim().toLowerCase();

                STATE.columnas.forEach(cLoop => {
                    cLoop.esquema.forEach(sLoop => {
                        const nombreSub = sLoop.nombre.trim().toLowerCase();
                        const nombreCompuesto = `${cLoop.nombre.trim().toLowerCase()}.${nombreSub}`;
                        if (nombreSub === targetLimpio || nombreCompuesto === targetLimpio) {
                            if (!reg.valores[cLoop.id]) reg.valores[cLoop.id] = {};
                            const prevTarget = reg.valores[cLoop.id][sLoop.id] || {};
                            reg.valores[cLoop.id][sLoop.id] = {
                                valor: targetValor,
                                fecha: formatNow(),
                                nota: prevTarget.nota || ""
                            };
                            columnasModificadas.add(cLoop.id);
                        }
                    });
                });
            });
        }

        aplicarFiltrosYRenderizar();

        try {
            for (const cId of columnasModificadas) {
                await api("/api/valores/guardar", "POST", {
                    registro_id: reg.id,
                    columna_id: cId,
                    datos: reg.valores[cId]
                });
            }
        } catch (err) {
            reg.valores = snapshotValores;
            aplicarFiltrosYRenderizar();
            alert("❌ No se pudo guardar el cambio: " + err.message);
        }
    };

    if (sub.tipo === "multistate" || sub.tipo === "yesno") {
        const opciones = sub.opciones && sub.opciones.length ? sub.opciones : [
            { label: "NO", color: "#475569" },
            { label: "SÍ", color: "#16a34a" }
        ];
        let idxActual = opciones.findIndex(o => o.label === datosSub.valor);
        if (idxActual === -1) idxActual = 0;
        const estadoObj = opciones[idxActual];

        const btn = document.createElement("button");
        btn.className = "phys-btn";
        btn.style.backgroundColor = estadoObj.color;
        btn.style.color = getContrastText(estadoObj.color);
        btn.textContent = estadoObj.label;
        if (datosSub.fecha) btn.title = `Actualizado: ${datosSub.fecha}`;

        btn.onclick = async () => {
            if (reg.bloqueado) return;
            const sigIdx = (idxActual + 1) % opciones.length;
            await procesarEstadoYVinculo(opciones[sigIdx]);
        };
        return btn;
    }

    if (sub.tipo === "dropdown") {
        const opciones = sub.opciones && sub.opciones.length ? sub.opciones : [{ label: "Seleccionar", color: "#334155" }];
        const encontrado = opciones.find(o => o.label === datosSub.valor) || opciones[0];

        const btn = document.createElement("button");
        btn.className = "phys-btn";
        btn.style.backgroundColor = encontrado.color;
        btn.style.color = getContrastText(encontrado.color);
        btn.textContent = `${encontrado.label} ▾`;

        btn.onclick = e => {
            e.stopPropagation();
            if (reg.bloqueado) return;
            abrirDropdownFlotante(e.currentTarget, opciones, async opcionElegida => {
                await procesarEstadoYVinculo(opcionElegida);
            });
        };
        return btn;
    }

    if (sub.tipo === "datetime") {
        const btn = document.createElement("button");
        btn.className = "phys-btn";
        const tieneFecha = Boolean(datosSub.valor);
        btn.style.backgroundColor = tieneFecha ? "#0f766e" : "#334155";
        btn.style.color = "#ffffff";
        btn.textContent = tieneFecha ? datosSub.valor : "⏱️ Hora";

        btn.onclick = async () => {
            if (reg.bloqueado) return;
            if (!tieneFecha) {
                await procesarEstadoYVinculo({ label: formatNow(), vinculo: "" });
            } else if (confirm(`¿Deseas borrar el registro de fecha (${datosSub.valor})?`)) {
                await procesarEstadoYVinculo({ label: "", vinculo: "" });
            }
        };
        return btn;
    }

    const txtArea = document.createElement("textarea");
    txtArea.className = "inline-textarea";
    txtArea.value = datosSub.valor || "";
    txtArea.placeholder = `${sub.nombre}... (Clic derecho aquí -> Abrir comentario en Pop-up)`;
    if (reg.bloqueado) txtArea.disabled = true;

    txtArea.addEventListener("blur", async () => {
        if (txtArea.value !== (datosSub.valor || "")) {
            await actualizarValorSubcelda(reg, col.id, sub.id, {
                valor: txtArea.value,
                fecha: formatNow(),
                nota: txtArea.value
            }, false);
        }
    });

    txtArea.addEventListener("contextmenu", e => {
        e.preventDefault();
        e.stopPropagation();
        abrirMenuContextual(e.clientX, e.clientY, reg, {
            colId: col.id,
            subId: sub.id,
            titulo: `${reg.numero_serie} · ${col.nombre} (${sub.nombre})`,
            valorActual: txtArea.value
        });
    });

    return txtArea;
}

async function actualizarValorSubcelda(reg, colId, subId, nuevoSubObjeto, reRender = true) {
    const prevSnapshot = reg.valores[colId] ? JSON.parse(JSON.stringify(reg.valores[colId])) : undefined;
    if (!reg.valores[colId]) reg.valores[colId] = {};
    reg.valores[colId][subId] = nuevoSubObjeto;

    if (reRender) aplicarFiltrosYRenderizar();
    try {
        await api("/api/valores/guardar", "POST", {
            registro_id: reg.id,
            columna_id: colId,
            datos: reg.valores[colId]
        });
    } catch (err) {
        if (prevSnapshot === undefined) delete reg.valores[colId];
        else reg.valores[colId] = prevSnapshot;
        aplicarFiltrosYRenderizar();
        alert("❌ Error guardando el valor: " + err.message);
    }
}

// DATOS Y RENDERIZADO DEL LOBBY GLOBAL
async function construirDatosLobbyGlobal() {
    const filasLobby = [];
    for (const eq of STATE.equipos) {
        const data = await api(`/api/equipo_data?equipo_id=${eq.id}`);
        const cols = data.columnas;
        const regs = data.registros;

        regs.forEach(r => {
            const alertasVisionLobby = [];
            const resumenEstados = [];

            cols.forEach(c => {
                const cVals = r.valores[c.id] || {};
                c.esquema.forEach(sub => {
                    const guardada = cVals[sub.id];
                    const opciones = sub.opciones || [];
                    const valorEfectivo = guardada && guardada.valor !== undefined
                        ? guardada.valor
                        : (opciones[0] ? opciones[0].label : "");

                    if (valorEfectivo && sub.tipo !== "text") {
                        resumenEstados.push(`${sub.nombre}: ${valorEfectivo}`);
                    }

                    const opMatch = opciones.find(o => o.label === valorEfectivo);
                    if (opMatch && opMatch.es_lobby) {
                        alertasVisionLobby.push({
                            columna: c.nombre,
                            prueba: sub.nombre,
                            estado: valorEfectivo,
                            color: opMatch.color || "#dc2626"
                        });
                    }
                });
            });

            if (alertasVisionLobby.length > 0) {
                filasLobby.push({
                    equipo_id: eq.id,
                    antena: eq.nombre,
                    numero_serie: r.numero_serie,
                    fecha: r.fecha_creacion,
                    resumen: resumenEstados.slice(0, 3).join(" · ") || "Inicial",
                    alertas: alertasVisionLobby
                });
            }
        });
    }
    STATE.datosLobby = filasLobby;
}

function renderTablaLobby() {
    const cont = document.getElementById("vistaLobbyContainer");
    const q = document.getElementById("inputFiltroGlobal").value.trim().toLowerCase();

    const filtrados = STATE.datosLobby.filter(item => {
        if (!q) return true;
        if (item.antena.toLowerCase().includes(q)) return true;
        if (item.numero_serie.toLowerCase().includes(q)) return true;
        if (item.fecha.toLowerCase().includes(q)) return true;
        if (item.resumen.toLowerCase().includes(q)) return true;
        return item.alertas.some(a =>
            a.columna.toLowerCase().includes(q) ||
            a.prueba.toLowerCase().includes(q) ||
            a.estado.toLowerCase().includes(q)
        );
    });

    let htmlFilas = filtrados.map((item, idx) => {
        const chips = item.alertas.map(a => {
            const txtColor = getContrastText(a.color);
            return `<span class="lobby-chip" style="background:${escHtml(a.color)};color:${txtColor}">${escHtml(a.columna)} (${escHtml(a.prueba)}): ${escHtml(a.estado)}</span>`;
        }).join("");

        return `
            <tr>
                <td><button class="lobby-link" data-lobby-idx="${idx}">${escHtml(item.antena)}</button></td>
                <td style="font-family:Consolas,monospace;font-weight:700;">${escHtml(item.numero_serie)}</td>
                <td>${escHtml(item.fecha)}</td>
                <td>${escHtml(item.resumen)}</td>
                <td>${chips}</td>
            </tr>
        `;
    }).join("");

    if (!htmlFilas) {
        htmlFilas = `<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--text-muted)">No hay antenas con estados pendientes marcados con 🚩Lobby.</td></tr>`;
    }

    cont.innerHTML = `
        <div class="lobby-header-bar">
            <h3>🏢 LOBBY DE CONTROL GLOBAL (${filtrados.length} antenas pendientes / en espera)</h3>
            <span style="font-size:12px;color:var(--text-muted)">Haz clic en el nombre de la ANTENA para ir directamente a ese equipo</span>
        </div>
        <table class="lobby-table">
            <thead>
                <tr>
                    <th>ANTENA</th>
                    <th>Nº SERIE</th>
                    <th>FECHA</th>
                    <th>ESTADO / CÓDIGO</th>
                    <th>ALERTAS VISIÓN LOBBY (🚩 EN ESPERA / PENDIENTES)</th>
                </tr>
            </thead>
            <tbody>${htmlFilas}</tbody>
        </table>
    `;

    cont.querySelectorAll(".lobby-link[data-lobby-idx]").forEach(btn => {
        btn.addEventListener("click", () => {
            const item = filtrados[Number(btn.dataset.lobbyIdx)];
            if (item) saltarAEquipoDesdeLobby(item.equipo_id, item.numero_serie);
        });
    });
}

window.saltarAEquipoDesdeLobby = async (equipoId, numeroSerie) => {
    document.getElementById("selectEquipo").value = equipoId;
    document.getElementById("inputFiltroGlobal").value = numeroSerie;
    await cargarDatosEquipo(equipoId);
    await irAVistaEquipo();
};

// GESTIÓN DE ESTADOS / MODELOS (DRAG & DROP + RENOMBRAR + PREDETERMINADO)
async function abrirModalEstadosBBDD() {
    document.getElementById("modalEstadosBBDD").classList.remove("hidden");
    renderListaEstadosArrastrables();
    try {
        await cargarListaArchivosEstadosBBDD();
    } catch (err) {
        const cont = document.getElementById("listaArchivosEstadosBBDD");
        if (cont) {
            cont.innerHTML = `<div style="font-size:12px;color:#ef4444;padding:6px;">⚠️ Cierra y vuelve a abrir con <b>INICIAR.bat</b> para activar la sincronización de plantillas (${err.message}).</div>`;
        }
    }
}

function renderListaEstadosArrastrables() {
    const cont = document.getElementById("listaEstadosArrastrables");
    cont.innerHTML = "";

    STATE.equipos.forEach((eq, idx) => {
        const div = document.createElement("div");
        div.className = "drag-state-item";
        div.draggable = true;
        div.dataset.index = idx;

        const esActual = eq.id == STATE.equipoActualId;
        div.innerHTML = `
            <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                <span class="drag-handle" title="Arrastra para reordenar">⠿</span>
                <div>
                    <strong style="font-size:13px;">${escHtml(eq.nombre)}</strong>
                    ${esActual ? `<span style="margin-left:6px;font-size:10px;padding:2px 6px;border-radius:4px;background:var(--accent);color:#fff;">ACTIVO</span>` : ""}
                    <div style="font-size:11px;color:var(--text-muted);">Creado: ${escHtml(eq.creado_en || "—")} ${eq.descripcion ? "· " + escHtml(eq.descripcion) : ""}</div>
                </div>
            </div>
            <div style="display:flex;gap:5px;flex-shrink:0;">
                <button class="btn btn-sm" data-est-act="up" title="Subir">⬆️</button>
                <button class="btn btn-sm" data-est-act="down" title="Bajar">⬇️</button>
                <button class="btn btn-primary btn-sm" data-est-act="open" title="Abrir este estado">Abrir</button>
                <button class="btn btn-secondary btn-sm" data-est-act="rename" title="Renombrar estado">✏️</button>
                <button class="btn btn-secondary btn-sm" data-est-act="clone" title="Clonar estructura de columnas a un nuevo estado">📋 Clonar</button>
                <button class="btn btn-sm" data-est-act="delete" title="Eliminar estado">🗑️</button>
            </div>
        `;

        div.querySelector('[data-est-act="up"]').addEventListener("click", () => moverEstadoOrden(idx, -1));
        div.querySelector('[data-est-act="down"]').addEventListener("click", () => moverEstadoOrden(idx, 1));
        div.querySelector('[data-est-act="open"]').addEventListener("click", () => seleccionarEstadoDesdeModal(eq.id));
        div.querySelector('[data-est-act="rename"]').addEventListener("click", () => renombrarEstadoModelo(eq.id, eq.nombre));
        div.querySelector('[data-est-act="clone"]').addEventListener("click", () => duplicarEstadoModelo(eq.id, eq.nombre));
        div.querySelector('[data-est-act="delete"]').addEventListener("click", () => eliminarEstadoDesdeModal(eq.id));

        div.addEventListener("dragstart", e => {
            STATE.dragEstadoIdx = idx;
            div.classList.add("dragging");
            e.dataTransfer.effectAllowed = "move";
        });

        div.addEventListener("dragend", () => {
            div.classList.remove("dragging");
            document.querySelectorAll(".drag-state-item").forEach(el => el.classList.remove("drag-over"));
        });

        div.addEventListener("dragover", e => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            div.classList.add("drag-over");
        });

        div.addEventListener("dragleave", () => {
            div.classList.remove("drag-over");
        });

        div.addEventListener("drop", async e => {
            e.preventDefault();
            div.classList.remove("drag-over");
            const fromIdx = STATE.dragEstadoIdx;
            const toIdx = idx;
            if (fromIdx === null || fromIdx === toIdx) return;

            const movido = STATE.equipos.splice(fromIdx, 1)[0];
            STATE.equipos.splice(toIdx, 0, movido);
            STATE.dragEstadoIdx = null;

            await guardarNuevoOrdenEstados();
        });

        cont.appendChild(div);
    });
}

async function guardarNuevoOrdenEstados() {
    try {
        const ordenIds = STATE.equipos.map(e => e.id);
        await api("/api/equipos/reordenar", "POST", { orden_ids: ordenIds });
        await cargarBootstrap();
        renderListaEstadosArrastrables();
    } catch (err) {
        alert("❌ Error al reordenar estados: " + err.message);
    }
}

window.moverEstadoOrden = async (idx, dir) => {
    const nuevoIdx = idx + dir;
    if (nuevoIdx < 0 || nuevoIdx >= STATE.equipos.length) return;
    const temp = STATE.equipos[idx];
    STATE.equipos[idx] = STATE.equipos[nuevoIdx];
    STATE.equipos[nuevoIdx] = temp;
    await guardarNuevoOrdenEstados();
};

window.seleccionarEstadoDesdeModal = async eqId => {
    try {
        STATE.equipoActualId = eqId;
        document.getElementById("selectEquipo").value = eqId;
        await cargarDatosEquipo(eqId);
        cerrarModal("modalEstadosBBDD");
        await irAVistaEquipo();
    } catch (err) {
        alert("❌ Error al abrir el estado: " + err.message);
    }
};

window.renombrarEstadoModelo = async (eqId, nombreActual) => {
    const nuevoNombre = prompt(`Nuevo nombre para el estado/modelo "${nombreActual}":`, nombreActual);
    if (!nuevoNombre || !nuevoNombre.trim() || nuevoNombre.trim() === nombreActual) return;
    try {
        await api("/api/equipos/renombrar", "POST", {
            equipo_id: eqId,
            nuevo_nombre: nuevoNombre.trim()
        });
        await cargarBootstrap();
        renderListaEstadosArrastrables();
        await cargarListaArchivosEstadosBBDD();
    } catch (err) {
        alert("❌ No se pudo renombrar el estado: " + err.message);
    }
};

window.duplicarEstadoModelo = async (eqId, nombreActual) => {
    const nuevoNombre = prompt(`Clonar estructura de "${nombreActual}".\nNombre del nuevo estado/modelo:`, `${nombreActual} - Copia`);
    if (!nuevoNombre || !nuevoNombre.trim()) return;
    const copiarSeries = confirm("¿Quieres copiar también los Números de Serie actuales?\n\n- Aceptar = Copiar columnas y números de serie\n- Cancelar = Copiar solo las columnas limpias (0 series)");
    try {
        const res = await api("/api/equipos/duplicar", "POST", {
            equipo_id: eqId,
            nuevo_nombre: nuevoNombre.trim(),
            copiar_series: copiarSeries
        });
        if (res.equipo_id) {
            STATE.equipoActualId = res.equipo_id;
            await cargarBootstrap();
            renderListaEstadosArrastrables();
            await cargarListaArchivosEstadosBBDD();
        }
    } catch (err) {
        alert("❌ No se pudo clonar el estado: " + err.message);
    }
};

window.eliminarEstadoDesdeModal = async eqId => {
    if (STATE.equipos.length <= 1) return alert("Debe existir al menos un estado/modelo en la base de datos.");
    if (!confirm("¿Eliminar este estado/modelo y todos sus números de serie?")) return;
    try {
        await api("/api/equipos/delete", "POST", { equipo_id: eqId });
        if (STATE.equipoActualId == eqId) STATE.equipoActualId = null;
        await cargarBootstrap();
        renderListaEstadosArrastrables();
    } catch (err) {
        alert("❌ No se pudo eliminar el estado: " + err.message);
    }
};

async function cargarListaArchivosEstadosBBDD() {
    const cont = document.getElementById("listaArchivosEstadosBBDD");
    if (!cont) return;
    const data = await api("/api/estados_bbdd/listar");
    const plantillas = data.plantillas || [];
    if (!plantillas.length) {
        cont.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:6px;">No hay archivos .json guardados todavía.</div>`;
        return;
    }
    cont.innerHTML = plantillas.map((p, idx) => {
        const badge = p.tipo === "predeterminado"
            ? `<span style="font-size:10px;padding:1px 6px;border-radius:4px;background:#0284c7;color:#fff;">Predeterminado</span>`
            : `<span style="font-size:10px;padding:1px 6px;border-radius:4px;background:#475569;color:#fff;">estados/bbdd</span>`;
        return `
            <div class="col-item">
                <div>
                    <strong>${escHtml(p.nombre)}</strong> ${badge}
                    <div style="font-size:11px;color:var(--text-muted);">${escHtml(p.archivo)} · ${p.columnas_count} columnas</div>
                </div>
                <button class="btn btn-primary btn-sm" data-plantilla-idx="${idx}">⚡ Cargar Modelo</button>
            </div>
        `;
    }).join("");

    cont.querySelectorAll("[data-plantilla-idx]").forEach(btn => {
        btn.addEventListener("click", () => {
            const p = plantillas[Number(btn.dataset.plantillaIdx)];
            if (p) inyectarArchivoEstadoBBDD(p.tipo, p.archivo);
        });
    });
}

window.inyectarArchivoEstadoBBDD = async (tipo, archivo) => {
    const incluirMuestras = document.getElementById("chkIncluirMuestrasPredet")?.checked ?? true;
    try {
        const res = await api("/api/estados_bbdd/cargar_archivo", "POST", {
            tipo,
            archivo,
            incluir_muestras: incluirMuestras
        });
        if (res.equipo_id) {
            STATE.equipoActualId = res.equipo_id;
            await cargarBootstrap();
            renderListaEstadosArrastrables();
            cerrarModal("modalEstadosBBDD");
            await irAVistaEquipo();
        }
    } catch (err) {
        alert("❌ No se pudo cargar el archivo de estado: " + err.message);
    }
};

// GESTIÓN DE COPIAS DE SEGURIDAD ROTATIVAS (BACKUPS)
async function cargarPanelBackups() {
    const data = await api("/api/backups");
    const cfg = data.config || { activo: true, intervalo_min: 15, max_copias: 20 };
    document.getElementById("chkBackupActivo").checked = Boolean(cfg.activo);
    document.getElementById("inputBackupIntervalo").value = cfg.intervalo_min || 15;
    document.getElementById("inputBackupMax").value = cfg.max_copias || 20;

    const cont = document.getElementById("listaBackupsDisponibles");
    const lista = data.backups || [];
    if (!lista.length) {
        cont.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:8px;">Aún no hay copias automáticas en <code>datos/backups/</code>. Pulsa "💾 Copiar Ahora" para crear la primera.</div>`;
        return;
    }

    cont.innerHTML = lista.map((b, idx) => `
        <div class="col-item">
            <div>
                <strong style="font-family:Consolas,monospace;font-size:12px;">${escHtml(b.archivo)}</strong>
                <div style="font-size:11px;color:var(--text-muted);">📅 ${escHtml(b.fecha)} · 💾 ${b.tamano_kb} KB</div>
            </div>
            <button class="btn btn-accent btn-sm" data-backup-idx="${idx}">⏪ Restaurar</button>
        </div>
    `).join("");

    cont.querySelectorAll("[data-backup-idx]").forEach(btn => {
        btn.addEventListener("click", () => {
            const b = lista[Number(btn.dataset.backupIdx)];
            if (b) restaurarCopiaBackup(b.archivo);
        });
    });
}

window.restaurarCopiaBackup = async archivo => {
    if (!confirm(`¿Restaurar la copia "${archivo}"?\n\nSe creará automáticamente un respaldo del estado actual antes de restaurar.`)) return;
    try {
        await api("/api/backups/restaurar", "POST", { archivo });
        STATE.equipoActualId = null;
        await cargarBootstrap();
        await cargarPanelBackups();
        alert("✅ Copia de seguridad restaurada correctamente.");
    } catch (err) {
        alert("❌ No se pudo restaurar la copia de seguridad: " + err.message);
    }
};

// DESCARGAS LOCALES POR BLOB
function descargarArchivoBlob(contenido, nombreArchivo, mimeType) {
    const blob = new Blob([contenido], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }, 150);
}

function exportarExcelCSVLocal() {
    const eq = STATE.equipos.find(e => e.id == STATE.equipoActualId);
    const nombreEq = eq ? eq.nombre : "Modelo";

    const escaparCSV = val => `"${String(val ?? "").replace(/"/g, '""')}"`;

    const cabeceras = ["ANTENA", "NUMERO_SERIE", "FECHA", "BLOQUEADO"];
    STATE.columnas.forEach(c => {
        c.esquema.forEach(sub => {
            cabeceras.push(`${c.nombre} [${sub.nombre}]`);
            cabeceras.push(`${c.nombre} [${sub.nombre} - NOTA]`);
        });
    });

    const lineas = [cabeceras.map(escaparCSV).join(";")];

    STATE.registros.forEach(r => {
        const fila = [
            nombreEq,
            r.numero_serie,
            r.fecha_creacion,
            r.bloqueado ? "SI" : "NO"
        ];
        STATE.columnas.forEach(c => {
            const cVals = r.valores[c.id] || {};
            c.esquema.forEach(sub => {
                const sData = cVals[sub.id] || {};
                const opciones = sub.opciones || [];
                const valEfectivo = (sData.valor !== undefined && sData.valor !== "")
                    ? sData.valor
                    : (opciones[0] ? opciones[0].label : "");
                fila.push(valEfectivo);
                fila.push(sData.nota || "");
            });
        });
        lineas.push(fila.map(escaparCSV).join(";"));
    });

    const contenidoFinal = "\uFEFF" + lineas.join("\r\n");
    const nombreLimpio = nombreEq.replace(/[^a-zA-Z0-9_-]/g, "_");
    descargarArchivoBlob(contenidoFinal, `Trazabilidad_${nombreLimpio}.csv`, "text/csv;charset=utf-8;");
}

async function descargarBBDDCompletaLocal() {
    const paquete = {
        version_formato: "3.5",
        fecha_exportacion: formatNow(),
        biblioteca_global: STATE.biblioteca,
        packs_columnas: STATE.packs,
        equipos: []
    };

    for (const eq of STATE.equipos) {
        const data = await api(`/api/equipo_data?equipo_id=${eq.id}`);
        const mapaColIdNombre = {};
        const colsExport = data.columnas.map(c => {
            mapaColIdNombre[c.id] = c.nombre;
            return {
                nombre: c.nombre,
                ancho: c.ancho,
                orden: c.orden,
                es_vertical: c.es_vertical,
                esquema: c.esquema
            };
        });

        const regsExport = data.registros.map(r => {
            const valoresPorNombre = {};
            for (const colId in r.valores) {
                const nombreCol = mapaColIdNombre[colId];
                if (nombreCol) {
                    valoresPorNombre[nombreCol] = r.valores[colId];
                }
            }
            return {
                numero_serie: r.numero_serie,
                fecha_creacion: r.fecha_creacion,
                bloqueado: r.bloqueado,
                valores_columnas: valoresPorNombre
            };
        });

        paquete.equipos.push({
            nombre: eq.nombre,
            descripcion: eq.descripcion || "",
            creado_en: eq.creado_en || formatNow(),
            columnas: colsExport,
            registros: regsExport
        });
    }

    const jsonString = JSON.stringify(paquete, null, 2);
    descargarArchivoBlob(jsonString, "BBDD_Trazabilidad_RF.json", "application/json;charset=utf-8;");
}

async function importarBBDDCompletaLocal(paquete, modo) {
    if (modo === "REPLACE") {
        for (const eq of STATE.equipos) {
            await api("/api/equipos/delete", "POST", { equipo_id: eq.id });
        }
    }

    const bootInicial = await api("/api/bootstrap");
    let equiposActuales = bootInicial.equipos;
    let equiposNuevos = 0;
    let nsProcesados = 0;

    for (const eqImport of (paquete.equipos || [])) {
        let eqExistente = equiposActuales.find(e => e.nombre.toLowerCase() === eqImport.nombre.trim().toLowerCase());
        let targetEqId;

        if (!eqExistente) {
            const creado = await api("/api/equipos", "POST", {
                nombre: eqImport.nombre.trim(),
                descripcion: eqImport.descripcion || ""
            });
            targetEqId = creado.id;
            equiposNuevos++;
        } else {
            targetEqId = eqExistente.id;
        }

        const datosEqActual = await api(`/api/equipo_data?equipo_id=${targetEqId}`);
        const colsActuales = datosEqActual.columnas;

        for (const colImp of (eqImport.columnas || [])) {
            const colMatch = colsActuales.find(c => c.nombre.toLowerCase() === colImp.nombre.trim().toLowerCase());
            await api("/api/columnas/guardar", "POST", {
                id: colMatch ? colMatch.id : null,
                equipo_id: targetEqId,
                nombre: colImp.nombre.trim(),
                ancho: colImp.ancho || 280,
                es_vertical: Number(colImp.es_vertical || 0),
                esquema: colImp.esquema || []
            });
        }

        const listaNS = (eqImport.registros || []).map(r => r.numero_serie.trim()).filter(Boolean);
        if (listaNS.length > 0) {
            await api("/api/registros/lote", "POST", {
                equipo_id: targetEqId,
                series: listaNS
            });
        }

        const datosRefrescados = await api(`/api/equipo_data?equipo_id=${targetEqId}`);
        const mapaCols = {};
        datosRefrescados.columnas.forEach(c => { mapaCols[c.nombre] = c.id; });
        const mapaRegs = {};
        datosRefrescados.registros.forEach(r => { mapaRegs[r.numero_serie] = r.id; });

        for (const regImp of (eqImport.registros || [])) {
            const regId = mapaRegs[regImp.numero_serie.trim()];
            if (!regId) continue;
            nsProcesados++;

            if (regImp.bloqueado) {
                await api("/api/registros/bloquear", "POST", { registro_id: regId, bloqueado: true });
            }

            const valCols = regImp.valores_columnas || {};
            for (const nombreCol in valCols) {
                const colId = mapaCols[nombreCol];
                if (colId) {
                    await api("/api/valores/guardar", "POST", {
                        registro_id: regId,
                        columna_id: colId,
                        datos: valCols[nombreCol]
                    });
                }
            }
        }
    }

    return { equiposNuevos, nsProcesados };
}

function abrirDropdownFlotante(anchorEl, opciones, callback) {
    const menu = document.getElementById("floatingDropdown");
    menu.innerHTML = "";
    opciones.forEach(op => {
        const b = document.createElement("button");
        b.innerHTML = `<span style="width:12px;height:12px;border-radius:3px;background:${escHtml(op.color)};display:inline-block;"></span> ${escHtml(op.label)}`;
        b.onclick = () => {
            menu.classList.add("hidden");
            callback(op);
        };
        menu.appendChild(b);
    });

    const rect = anchorEl.getBoundingClientRect();
    menu.style.top = `${Math.min(window.innerHeight - 200, rect.bottom + 4)}px`;
    menu.style.left = `${Math.min(window.innerWidth - 210, rect.left)}px`;
    menu.classList.remove("hidden");
}

function abrirMenuContextual(x, y, reg, infoBloqueTexto = null) {
    STATE.filaContexto = reg;
    STATE.ctxInfoEspecial = infoBloqueTexto;

    const menu = document.getElementById("contextMenu");
    const btnNota = document.getElementById("ctxAbrirNota");
    const divisorNota = document.getElementById("ctxDivisorNota");

    if (infoBloqueTexto) {
        btnNota.classList.remove("hidden");
        divisorNota.classList.remove("hidden");
    } else {
        btnNota.classList.add("hidden");
        divisorNota.classList.add("hidden");
    }

    menu.style.top = `${Math.min(window.innerHeight - 170, y)}px`;
    menu.style.left = `${Math.min(window.innerWidth - 230, x)}px`;
    menu.classList.remove("hidden");
}

function abrirModalNota(reg, colId, subId, titulo, contenidoInicial, esCampoPrincipal = false) {
    STATE.edicionNotaActiva = { reg, colId, subId, esCampoPrincipal };
    document.getElementById("modalTextoTitulo").textContent = titulo;
    const area = document.getElementById("textareaNotaModal");
    area.value = contenidoInicial;
    document.getElementById("modalTexto").classList.remove("hidden");
    area.focus();
}

window.cerrarModal = id => {
    document.getElementById(id).classList.add("hidden");
};

function configurarPlaceholderInteligente() {
    const input = document.getElementById("inputBatchNS");
    const ph = input.dataset.placeholder;
    input.classList.add("is-placeholder");

    input.addEventListener("focus", () => {
        if (input.value === ph) {
            input.value = "";
            input.classList.remove("is-placeholder");
        }
    });

    input.addEventListener("blur", () => {
        if (!input.value.trim()) {
            input.value = ph;
            input.classList.add("is-placeholder");
        }
    });
}

// CONSTRUCTOR UI DE COLUMNAS, PALETA DE COLORES, VISTA PREVIA Y PACKS
function abrirConstructorUI() {
    renderListaColumnasActuales();
    prepararEditorNuevaColumna();
    document.getElementById("modalConstructor").classList.remove("hidden");
}

function renderListaColumnasActuales() {
    const cont = document.getElementById("listaColumnasActuales");
    cont.innerHTML = "";

    STATE.columnas.forEach((col, index) => {
        const item = document.createElement("div");
        item.className = "col-item";
        const orient = Number(col.es_vertical || 0);
        const orientacionTxt = orient === 1 ? "Girado +90º ⤴️" : (orient === -1 ? "Girado -90º ⤵️" : "Normal ↔️");
        item.innerHTML = `
            <div>
                <strong>${escHtml(col.nombre)}</strong>
                <div style="font-size:10px;color:var(--text-muted)">${col.ancho}px · ${orientacionTxt} · ${col.esquema.length} sub</div>
            </div>
            <div style="display:flex;gap:4px;">
                <button class="btn btn-sm" onclick="moverColumna(${index}, -1)">⬆️</button>
                <button class="btn btn-sm" onclick="moverColumna(${index}, 1)">⬇️</button>
                <button class="btn btn-sm" onclick="cargarColumnaEnEditor(${col.id})">✏️</button>
                <button class="btn btn-sm" onclick="eliminarColumna(${col.id})">🗑️</button>
            </div>
        `;
        cont.appendChild(item);
    });
}

window.moverColumna = async (idx, dir) => {
    const nuevoIdx = idx + dir;
    if (nuevoIdx < 0 || nuevoIdx >= STATE.columnas.length) return;
    const temp = STATE.columnas[idx];
    STATE.columnas[idx] = STATE.columnas[nuevoIdx];
    STATE.columnas[nuevoIdx] = temp;

    try {
        const ordenIds = STATE.columnas.map(c => c.id);
        await api("/api/columnas/reordenar", "POST", { orden_ids: ordenIds });
        await cargarDatosEquipo(STATE.equipoActualId);
        renderListaColumnasActuales();
    } catch (err) {
        alert("❌ Error reordenando columnas: " + err.message);
    }
};

function prepararEditorNuevaColumna() {
    document.getElementById("tituloEditorColumna").textContent = "Nueva Columna";
    document.getElementById("editColId").value = "";
    document.getElementById("editColNombre").value = "";
    document.getElementById("editColAncho").value = 280;
    const selOrient = document.getElementById("editColOrientacion");
    if (selOrient) selOrient.value = "0";

    STATE.subtestsBorrador = [
        {
            id: "sub_" + Date.now(),
            nombre: "Prueba 1",
            tipo: "multistate",
            permitir_notas: false,
            opciones: [
                { label: "PENDIENTE", color: "#475569", es_lobby: true, vinculo: "" },
                { label: "HECHO!!", color: "#16a34a", es_lobby: false, vinculo: "" },
                { label: "FALLO", color: "#dc2626", es_lobby: true, vinculo: "" }
            ]
        }
    ];
    renderSubtestsBorrador();
}

window.cargarColumnaEnEditor = colId => {
    const col = STATE.columnas.find(c => c.id === colId);
    if (!col) return;
    document.getElementById("tituloEditorColumna").textContent = `Editando: ${col.nombre}`;
    document.getElementById("editColId").value = col.id;
    document.getElementById("editColNombre").value = col.nombre;
    document.getElementById("editColAncho").value = col.ancho;
    const selOrient = document.getElementById("editColOrientacion");
    if (selOrient) selOrient.value = String(Number(col.es_vertical || 0));

    STATE.subtestsBorrador = JSON.parse(JSON.stringify(col.esquema)).map(s => ({
        ...s,
        permitir_notas: Boolean(s.permitir_notas)
    }));
    renderSubtestsBorrador();
};

window.eliminarColumna = async colId => {
    if (!confirm("¿Eliminar esta columna y sus datos asociados?")) return;
    try {
        await api("/api/columnas/eliminar", "POST", { columna_id: colId });
        await cargarDatosEquipo(STATE.equipoActualId);
        renderListaColumnasActuales();
    } catch (err) {
        alert("❌ No se pudo eliminar la columna: " + err.message);
    }
};

function obtenerOpcionesVinculoDisponibles() {
    const lista = [];
    STATE.columnas.forEach(c => {
        (c.esquema || []).forEach(s => {
            (s.opciones || []).forEach(o => {
                if (o.label) {
                    lista.push({
                        texto: `${c.nombre} ➔ ${s.nombre}: ${o.label}`,
                        valor: `${s.nombre}:${o.label}`
                    });
                }
            });
        });
    });
    STATE.subtestsBorrador.forEach(s => {
        (s.opciones || []).forEach(o => {
            if (o.label && s.nombre) {
                const v = `${s.nombre}:${o.label}`;
                if (!lista.some(x => x.valor === v)) {
                    lista.push({
                        texto: `(Actual) ${s.nombre}: ${o.label}`,
                        valor: v
                    });
                }
            }
        });
    });
    return lista;
}

window.renderVistaPreviaColumna = function() {
    const cont = document.getElementById("contenedorVistaPreviaColumna");
    const dimLabel = document.getElementById("previewDimLabel");
    if (!cont) return;

    const nombreCol = document.getElementById("editColNombre").value.trim() || "NOMBRE COLUMNA";
    const ancho = Math.max(55, Math.min(800, Number(document.getElementById("editColAncho").value) || 280));
    const orientacion = Number(document.getElementById("editColOrientacion")?.value || 0);
    const esVertical = orientacion !== 0;

    const txtOrient = orientacion === 1 ? "Vertical +90º ⤴️" : (orientacion === -1 ? "Vertical -90º ⤵️" : "Horizontal ↔️");
    if (dimLabel) {
        dimLabel.textContent = `${ancho} px · ${txtOrient} · ${STATE.subtestsBorrador.length} sub-prueba(s)`;
    }

    const transformCss = orientacion === 1
        ? "writing-mode:vertical-rl;transform:rotate(180deg);"
        : (orientacion === -1 ? "writing-mode:vertical-rl;transform:none;" : "");

    const subCellsHTML = STATE.subtestsBorrador.map(sub => {
        if (sub.tipo === "text") {
            return `<div style="width:100%;padding:6px 8px;border-radius:6px;border:1px solid var(--border-color);background:var(--bg-panel);font-size:11px;color:var(--text-muted);">📝 ${escHtml(sub.nombre || "Texto libre")}...</div>`;
        }
        const primeraOp = (sub.opciones && sub.opciones[0]) ? sub.opciones[0] : { label: sub.tipo === "datetime" ? "⏱️ Hora" : "ESTADO", color: "#475569" };
        const bg = sub.tipo === "datetime" ? "#334155" : (primeraOp.color || "#475569");
        const fg = sub.tipo === "datetime" ? "#ffffff" : getContrastText(bg);
        const sufijo = sub.tipo === "dropdown" ? " ▾" : "";
        const notaHtml = sub.permitir_notas ? `<span style="padding:2px 5px;border:1px solid var(--border-color);border-radius:4px;font-size:11px;">📝</span>` : "";

        return `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;">
                ${esVertical ? "" : `<span style="font-size:11px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(sub.nombre || "Sub")}</span>`}
                <div style="display:flex;align-items:center;gap:4px;${esVertical ? "margin:0 auto;" : ""}">
                    <span style="padding:${esVertical ? "14px 6px" : "4px 10px"};border-radius:6px;background:${escHtml(bg)};color:${fg};font-size:11px;font-weight:700;${transformCss}">
                        ${escHtml(primeraOp.label)}${sufijo}
                    </span>
                    ${notaHtml}
                </div>
            </div>
        `;
    }).join("");

    cont.innerHTML = `
        <div style="width:${ancho}px;border:1px solid var(--border-color);border-radius:8px;overflow:hidden;background:var(--bg-panel);">
            <div style="padding:6px 8px;background:rgba(148,163,184,0.12);border-bottom:1px solid var(--border-color);font-size:11px;font-weight:800;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escHtml(nombreCol)}
            </div>
            <div style="padding:8px;display:flex;flex-direction:column;gap:6px;min-height:${esVertical ? "92px" : "56px"};justify-content:center;">
                ${subCellsHTML}
            </div>
        </div>
    `;
};

function renderSubtestsBorrador() {
    const cont = document.getElementById("contenedorSubtests");
    cont.innerHTML = "";
    const vinculosDisponibles = obtenerOpcionesVinculoDisponibles();

    STATE.subtestsBorrador.forEach((sub, sIdx) => {
        const card = document.createElement("div");
        card.className = "subtest-card";

        let htmlOpciones = "";
        if (sub.tipo === "multistate" || sub.tipo === "dropdown" || sub.tipo === "yesno") {
            const chips = (sub.opciones || []).map((op, oIdx) => {
                const swatchesHTML = PALETA_ESTILO_UI.map(p => `
                    <button type="button" class="color-swatch-quick" style="background:${p.hex};"
                            title="${p.nombre}" onclick="elegirColorRapido(${sIdx}, ${oIdx}, '${p.hex}')"></button>
                `).join("");

                const opcionesHelperHTML = vinculosDisponibles.map(v =>
                    `<option value="${escHtml(v.valor)}">${escHtml(v.texto)}</option>`
                ).join("");

                return `
                    <div class="state-chip" style="flex-wrap:wrap;">
                        <div class="color-picker-group" title="Colores de estilo + Selector libre">
                            ${swatchesHTML}
                            <input type="color" value="${escHtml(op.color)}" title="Elegir cualquier color personalizado"
                                   onchange="actualizarOpcionSubtest(${sIdx}, ${oIdx}, 'color', this.value)">
                        </div>
                        <input type="text" class="input-modern" style="width:105px;padding:4px 6px;" value="${escHtml(op.label)}" 
                               placeholder="Estado" oninput="actualizarOpcionSubtest(${sIdx}, ${oIdx}, 'label', this.value); renderVistaPreviaColumna();">
                        <label title="Enviar al LOBBY cuando la antena tenga este estado" style="font-size:11px;display:flex;align-items:center;gap:3px;cursor:pointer;">
                            <input type="checkbox" ${op.es_lobby ? "checked" : ""} onchange="actualizarOpcionSubtest(${sIdx}, ${oIdx}, 'es_lobby', this.checked)">
                            🚩Lobby
                        </label>
                        <div style="display:flex;gap:4px;flex:1;min-width:190px;">
                            <input type="text" id="vinculoInput_${sIdx}_${oIdx}" class="input-modern" style="flex:1;padding:4px 8px;font-size:11px;" 
                                   placeholder="🔗 Vínculo (Ej: Código:90)" value="${escHtml(op.vinculo || "")}"
                                   title="Escribe NombreSubprueba:Valor para que se cambie automáticamente al elegir este estado"
                                   oninput="actualizarOpcionSubtest(${sIdx}, ${oIdx}, 'vinculo', this.value)">
                            <select class="input-modern" style="max-width:34px;padding:2px;" title="Asistente: insertar vínculo existente"
                                    onchange="if(this.value){ insertarVinculoAsistido(${sIdx}, ${oIdx}, this.value); this.value=''; }">
                                <option value="">🔗</option>
                                ${opcionesHelperHTML}
                            </select>
                        </div>
                        ${sub.tipo !== "yesno" ? `<button class="btn-close" onclick="eliminarOpcionSubtest(${sIdx}, ${oIdx})">×</button>` : ""}
                    </div>
                `;
            }).join("");

            htmlOpciones = `
                <div class="states-list">
                    ${chips}
                    ${sub.tipo !== "yesno" ? `<button class="btn btn-sm" style="align-self:flex-start;" onclick="agregarOpcionSubtest(${sIdx})">+ Añadir Estado</button>` : ""}
                </div>
            `;
        }

        const mostrarCheckNota = sub.tipo !== "text" ? `
            <label title="Activar icono 📝 junto al estado para añadir notas adicionales" 
                   style="font-size:11px;display:flex;align-items:center;gap:4px;cursor:pointer;padding:4px 8px;border:1px solid var(--border-color);border-radius:6px;background:var(--bg-panel);">
                <input type="checkbox" ${sub.permitir_notas ? "checked" : ""} 
                       onchange="STATE.subtestsBorrador[${sIdx}].permitir_notas = this.checked; renderVistaPreviaColumna();">
                📝 Icono Nota
            </label>
        ` : "";

        const textoAyudaTipo = DESCRIPCION_TIPOS_SUBPRUEBA[sub.tipo] || "";

        card.innerHTML = `
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <input type="text" class="input-modern" style="flex:1;min-width:150px;" value="${escHtml(sub.nombre)}" 
                       placeholder="Nombre de sub-prueba (Ej: Fase, Código, RT)" oninput="STATE.subtestsBorrador[${sIdx}].nombre = this.value; renderVistaPreviaColumna();">
                <select class="input-modern" onchange="cambiarTipoSubtest(${sIdx}, this.value)">
                    <option value="multistate" ${sub.tipo === "multistate" ? "selected" : ""}>Botón Multiestado (Ciclo)</option>
                    <option value="yesno" ${sub.tipo === "yesno" ? "selected" : ""}>Botón SÍ / NO</option>
                    <option value="dropdown" ${sub.tipo === "dropdown" ? "selected" : ""}>Desplegable (Dropdown)</option>
                    <option value="datetime" ${sub.tipo === "datetime" ? "selected" : ""}>Fecha y Hora</option>
                    <option value="text" ${sub.tipo === "text" ? "selected" : ""}>Bloque Texto (100% Celda + Pop-up Clic Der.)</option>
                </select>
                ${mostrarCheckNota}
                <button class="btn btn-sm" onclick="eliminarSubtestBorrador(${sIdx})">🗑️</button>
            </div>
            <div class="subtest-type-hint">${textoAyudaTipo}</div>
            ${htmlOpciones}
        `;
        cont.appendChild(card);
    });

    renderVistaPreviaColumna();
}

window.insertarVinculoAsistido = (sIdx, oIdx, valorElegido) => {
    const actual = STATE.subtestsBorrador[sIdx].opciones[oIdx].vinculo || "";
    const nuevo = actual ? `${actual}; ${valorElegido}` : valorElegido;
    STATE.subtestsBorrador[sIdx].opciones[oIdx].vinculo = nuevo;
    const inp = document.getElementById(`vinculoInput_${sIdx}_${oIdx}`);
    if (inp) inp.value = nuevo;
};

window.elegirColorRapido = (sIdx, oIdx, hexColor) => {
    STATE.subtestsBorrador[sIdx].opciones[oIdx].color = hexColor;
    renderSubtestsBorrador();
};

window.cambiarTipoSubtest = (sIdx, nuevoTipo) => {
    STATE.subtestsBorrador[sIdx].tipo = nuevoTipo;
    if (nuevoTipo === "yesno") {
        STATE.subtestsBorrador[sIdx].opciones = [
            { label: "NO", color: "#475569", es_lobby: false, vinculo: "" },
            { label: "SÍ", color: "#16a34a", es_lobby: false, vinculo: "" }
        ];
    } else if ((nuevoTipo === "multistate" || nuevoTipo === "dropdown") && (!STATE.subtestsBorrador[sIdx].opciones || !STATE.subtestsBorrador[sIdx].opciones.length)) {
        STATE.subtestsBorrador[sIdx].opciones = [
            { label: "PENDIENTE", color: "#475569", es_lobby: true, vinculo: "" },
            { label: "HECHO!!", color: "#16a34a", es_lobby: false, vinculo: "" },
            { label: "FALLO", color: "#dc2626", es_lobby: true, vinculo: "" }
        ];
    }
    renderSubtestsBorrador();
};

window.actualizarOpcionSubtest = (sIdx, oIdx, campo, valor) => {
    STATE.subtestsBorrador[sIdx].opciones[oIdx][campo] = valor;
};

window.agregarOpcionSubtest = sIdx => {
    STATE.subtestsBorrador[sIdx].opciones.push({ label: "EN ESPERA", color: "#ca8a04", es_lobby: true, vinculo: "" });
    renderSubtestsBorrador();
};

window.eliminarOpcionSubtest = (sIdx, oIdx) => {
    STATE.subtestsBorrador[sIdx].opciones.splice(oIdx, 1);
    renderSubtestsBorrador();
};

window.eliminarSubtestBorrador = sIdx => {
    if (STATE.subtestsBorrador.length <= 1) return alert("La columna debe tener al menos 1 sub-prueba.");
    STATE.subtestsBorrador.splice(sIdx, 1);
    renderSubtestsBorrador();
};

// BIBLIOTECA DE PACKS COMPLETOS Y COLUMNAS INDIVIDUALES
async function abrirModalBibliotecaCompleta() {
    const data = await api("/api/bootstrap");
    STATE.biblioteca = data.biblioteca || [];
    STATE.packs = data.packs || [];
    renderBibliotecaModal();
    document.getElementById("modalBiblioteca").classList.remove("hidden");
}

function renderBibliotecaModal() {
    const contPacks = document.getElementById("listaPacksBiblioteca");
    contPacks.innerHTML = "";
    if (!STATE.packs.length) {
        contPacks.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:8px;">No hay Packs guardados todavía. Usa el botón "💾 Guardar" dentro de ⚙️ Columnas para guardar todas tus columnas como un Pack.</div>`;
    } else {
        STATE.packs.forEach(p => {
            const div = document.createElement("div");
            div.className = "col-item";
            const resumenCols = (p.columnas || []).map(c => c.nombre).join(" · ");
            div.innerHTML = `
                <div>
                    <strong>📦 ${escHtml(p.nombre)}</strong> <small style="color:var(--text-muted)">(${p.columnas.length} columnas · ${escHtml(p.creado_en)})</small>
                    <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">
                        Columnas: ${escHtml(resumenCols)}
                    </div>
                </div>
                <div style="display:flex;gap:6px;flex-shrink:0;">
                    <button class="btn btn-primary btn-sm" onclick="cargarPackDesdeBiblioteca(${p.id}, false)" title="Añadir estas columnas al modelo actual">➕ Añadir Pack</button>
                    <button class="btn btn-accent btn-sm" onclick="cargarPackDesdeBiblioteca(${p.id}, true)" title="Reemplazar las columnas actuales por este Pack">🔄 Reemplazar</button>
                    <button class="btn btn-sm" onclick="eliminarPackDeBiblioteca(${p.id})" title="Eliminar Pack">🗑️</button>
                </div>
            `;
            contPacks.appendChild(div);
        });
    }

    const cont = document.getElementById("listaBibliotecaGlobal");
    cont.innerHTML = "";
    if (!STATE.biblioteca.length) {
        cont.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:8px;">No hay columnas individuales guardadas.</div>`;
    } else {
        STATE.biblioteca.forEach(b => {
            const orient = Number(b.es_vertical || 0);
            const txtOrient = orient === 1 ? "+90º Vertical" : (orient === -1 ? "-90º Vertical" : "Normal");
            const div = document.createElement("div");
            div.className = "col-item";
            div.innerHTML = `
                <div>
                    <strong>${escHtml(b.nombre)}</strong> (${b.ancho}px · ${txtOrient})
                    <div style="font-size:11px;color:var(--text-muted)">
                        Sub-pruebas: ${escHtml(b.esquema.map(s => s.nombre).join(" · "))}
                    </div>
                </div>
                <div style="display:flex;gap:6px;">
                    <button class="btn btn-primary btn-sm" onclick="inyectarDesdeBiblioteca(${b.id})">⚡ Inyectar</button>
                    <button class="btn btn-sm" onclick="eliminarDeBiblioteca(${b.id})">🗑️</button>
                </div>
            `;
            cont.appendChild(div);
        });
    }
}

window.cargarPackDesdeBiblioteca = async (packId, reemplazar) => {
    if (reemplazar && !confirm("¿Reemplazar todas las columnas del equipo actual por las de este Pack?")) return;
    try {
        await api("/api/packs/inyectar", "POST", {
            equipo_id: STATE.equipoActualId,
            pack_id: packId,
            reemplazar
        });
        await cargarDatosEquipo(STATE.equipoActualId);
        renderListaColumnasActuales();
        cerrarModal("modalBiblioteca");
    } catch (err) {
        alert("❌ Error aplicando pack: " + err.message);
    }
};

window.eliminarPackDeBiblioteca = async packId => {
    if (!confirm("¿Eliminar este Pack de columnas de la Biblioteca?")) return;
    try {
        await api("/api/packs/eliminar", "POST", { pack_id: packId });
        const data = await api("/api/bootstrap");
        STATE.packs = data.packs || [];
        renderBibliotecaModal();
    } catch (err) {
        alert("❌ Error eliminando pack: " + err.message);
    }
};

window.inyectarDesdeBiblioteca = async bibId => {
    try {
        await api("/api/biblioteca/inyectar", "POST", {
            equipo_id: STATE.equipoActualId,
            biblioteca_id: bibId
        });
        await cargarDatosEquipo(STATE.equipoActualId);
        renderListaColumnasActuales();
        cerrarModal("modalBiblioteca");
    } catch (err) {
        alert("❌ Error inyectando columna: " + err.message);
    }
};

window.eliminarDeBiblioteca = async bibId => {
    try {
        await api("/api/biblioteca/eliminar", "POST", { biblioteca_id: bibId });
        const data = await api("/api/bootstrap");
        STATE.biblioteca = data.biblioteca || [];
        renderBibliotecaModal();
    } catch (err) {
        alert("❌ Error eliminando de biblioteca: " + err.message);
    }
};

function configurarEventosGlobales() {
    const viewport = document.getElementById("gridViewport");
    const header = document.getElementById("gridHeader");

    viewport.addEventListener("scroll", () => {
        header.scrollLeft = viewport.scrollLeft;
        requestAnimationFrame(renderVirtualRows);
    });

    window.addEventListener("resize", () => {
        if (STATE.vistaActual === "EQUIPO") renderVirtualRows();
    });

    window.addEventListener("mouseup", () => {
        STATE.arrastrandoSeleccion = false;
    });

    document.addEventListener("click", () => {
        document.getElementById("floatingDropdown").classList.add("hidden");
        document.getElementById("contextMenu").classList.add("hidden");
    });

    document.getElementById("btnHomeBrand").onclick = irAlMenuPrincipal;
    document.getElementById("cardIrLobby").onclick = irAVistaLobby;
    document.getElementById("cardIrTablaBBDD").onclick = irAVistaEquipo;
    document.getElementById("btnToggleLobby").onclick = alternarVistaLobby;

    document.getElementById("btnToggleTheme").onclick = alternarTemaOscuroClaro;
    const btnThemeMenu = document.getElementById("btnToggleThemeMenu");
    if (btnThemeMenu) {
        btnThemeMenu.onclick = alternarTemaOscuroClaro;
    }

    const selOrient = document.getElementById("editColOrientacion");
    if (selOrient) {
        selOrient.addEventListener("change", e => {
            const inputAncho = document.getElementById("editColAncho");
            const val = Number(e.target.value);
            if (val !== 0 && Number(inputAncho.value) >= 240) {
                inputAncho.value = 75;
            } else if (val === 0 && Number(inputAncho.value) <= 100) {
                inputAncho.value = 280;
            }
            renderVistaPreviaColumna();
        });
    }

    // Eventos de selección múltiple / lote
    document.getElementById("selectBulkSubprueba").addEventListener("change", rellenarValoresBulkLote);

    document.getElementById("btnBulkLimpiar").onclick = () => {
        STATE.seleccionados.clear();
        actualizarBarraAccionesLote();
        renderVirtualRows();
    };

    document.getElementById("btnBulkBloquear").onclick = async () => {
        const ids = Array.from(STATE.seleccionados);
        if (!ids.length) return;
        try {
            await api("/api/registros/lote_accion", "POST", { registro_ids: ids, accion: "bloquear" });
            await cargarDatosEquipo(STATE.equipoActualId);
        } catch (err) {
            alert("❌ No se pudo bloquear el lote: " + err.message);
        }
    };

    document.getElementById("btnBulkDesbloquear").onclick = async () => {
        const ids = Array.from(STATE.seleccionados);
        if (!ids.length) return;
        try {
            await api("/api/registros/lote_accion", "POST", { registro_ids: ids, accion: "desbloquear" });
            await cargarDatosEquipo(STATE.equipoActualId);
        } catch (err) {
            alert("❌ No se pudo desbloquear el lote: " + err.message);
        }
    };

    document.getElementById("btnBulkEliminar").onclick = async () => {
        const ids = Array.from(STATE.seleccionados);
        if (!ids.length) return;
        if (!confirm(`¿Eliminar permanentemente las ${ids.length} filas seleccionadas?`)) return;
        try {
            await api("/api/registros/lote_accion", "POST", { registro_ids: ids, accion: "eliminar" });
            await cargarDatosEquipo(STATE.equipoActualId);
        } catch (err) {
            alert("❌ No se pudo eliminar el lote: " + err.message);
        }
    };

    document.getElementById("btnBulkAplicarEstado").onclick = async () => {
        const ids = Array.from(STATE.seleccionados);
        if (!ids.length) return;

        const selSub = document.getElementById("selectBulkSubprueba");
        const selVal = document.getElementById("selectBulkValor");
        if (!selSub.value) return;

        const [colIdStr, subId] = selSub.value.split("::");
        const valorElegido = selVal.value === "__NOW__" ? formatNow() : selVal.value;
        const optSeleccionada = selVal.options[selVal.selectedIndex];
        const vinculoStr = optSeleccionada ? (optSeleccionada.dataset.vinculo || "") : "";

        const ahora = formatNow();
        const cambiosPorCol = {
            [colIdStr]: {
                [subId]: { valor: valorElegido, fecha: ahora }
            }
        };

        // Aplicar también vínculos automáticos en el lote si existen
        if (vinculoStr && vinculoStr.includes(":")) {
            const reglas = vinculoStr.split(/[;,]+/).map(s => s.trim()).filter(Boolean);
            reglas.forEach(regla => {
                if (!regla.includes(":")) return;
                const [rawTarget, ...restVal] = regla.split(":");
                const targetValor = restVal.join(":").trim();
                const targetLimpio = rawTarget.trim().toLowerCase();

                STATE.columnas.forEach(cLoop => {
                    cLoop.esquema.forEach(sLoop => {
                        const nombreSub = sLoop.nombre.trim().toLowerCase();
                        const nombreCompuesto = `${cLoop.nombre.trim().toLowerCase()}.${nombreSub}`;
                        if (nombreSub === targetLimpio || nombreCompuesto === targetLimpio) {
                            const cKey = String(cLoop.id);
                            if (!cambiosPorCol[cKey]) cambiosPorCol[cKey] = {};
                            cambiosPorCol[cKey][sLoop.id] = { valor: targetValor, fecha: ahora };
                        }
                    });
                });
            });
        }

        try {
            await api("/api/registros/lote_accion", "POST", {
                registro_ids: ids,
                accion: "estado",
                cambios_por_col: cambiosPorCol
            });
            await cargarDatosEquipo(STATE.equipoActualId);
        } catch (err) {
            alert("❌ No se pudo aplicar el estado al lote: " + err.message);
        }
    };

    document.getElementById("selectEquipo").addEventListener("change", async e => {
        try {
            await cargarDatosEquipo(e.target.value);
            if (STATE.vistaActual !== "EQUIPO") {
                await irAVistaEquipo();
            }
        } catch (err) {
            alert("❌ Error al cargar el modelo: " + err.message);
        }
    });

    document.getElementById("btnNuevoEquipo").onclick = async () => {
        const nombre = prompt("Nombre del nuevo modelo/estado de antena (Ej: EJ in, CD balun, KL):");
        if (!nombre || !nombre.trim()) return;
        try {
            const res = await api("/api/equipos", "POST", { nombre: nombre.trim() });
            if (res.id) {
                STATE.equipoActualId = res.id;
                await cargarBootstrap();
                await irAVistaEquipo();
            }
        } catch (err) {
            alert("❌ No se pudo crear el modelo: " + err.message);
        }
    };

    document.getElementById("btnGestionarEstados").onclick = abrirModalEstadosBBDD;

    document.getElementById("btnCargarEstadoPredeterminado").onclick = async () => {
        const incluirMuestras = document.getElementById("chkIncluirMuestrasPredet").checked;
        try {
            const res = await api("/api/estado_predeterminado/cargar", "POST", { incluir_muestras: incluirMuestras });
            if (res.equipo_id) {
                STATE.equipoActualId = res.equipo_id;
                await cargarBootstrap();
                renderListaEstadosArrastrables();
                cerrarModal("modalEstadosBBDD");
                await irAVistaEquipo();
            }
        } catch (err) {
            alert("❌ No se pudo cargar el estado predeterminado: " + err.message);
        }
    };

    document.getElementById("btnEliminarEquipo").onclick = async () => {
        if (STATE.equipos.length <= 1) return alert("Debe existir al menos un modelo de antena.");
        if (!confirm("¿Eliminar este modelo de antena y todos sus números de serie?")) return;
        try {
            await api("/api/equipos/delete", "POST", { equipo_id: STATE.equipoActualId });
            STATE.equipoActualId = null;
            await cargarBootstrap();
        } catch (err) {
            alert("❌ No se pudo eliminar el modelo: " + err.message);
        }
    };

    const ejecutarInsercionLote = async () => {
        const input = document.getElementById("inputBatchNS");
        const val = input.value.trim();
        if (!val || val === input.dataset.placeholder) return;

        try {
            await api("/api/registros/lote", "POST", {
                equipo_id: STATE.equipoActualId,
                input: val
            });
            input.value = "";
            input.blur();
            await cargarDatosEquipo(STATE.equipoActualId);
            if (STATE.vistaActual === "MENU") await irAVistaEquipo();
        } catch (err) {
            alert("❌ " + err.message);
        }
    };

    document.getElementById("btnInsertarNS").onclick = ejecutarInsercionLote;
    document.getElementById("inputBatchNS").addEventListener("keydown", e => {
        if (e.key === "Enter") ejecutarInsercionLote();
    });

    document.getElementById("inputFiltroGlobal").addEventListener("input", aplicarFiltrosYRenderizar);
    document.getElementById("selectFiltroVista").addEventListener("change", aplicarFiltrosYRenderizar);

    document.getElementById("btnExportarCSV").onclick = exportarExcelCSVLocal;
    document.getElementById("btnAbrirModalBBDD").onclick = async () => {
        try {
            await cargarPanelBackups();
            document.getElementById("modalBBDD").classList.remove("hidden");
        } catch (err) {
            alert("❌ Error cargando panel de BBDD: " + err.message);
        }
    };

    document.getElementById("btnGuardarConfigBackup").onclick = async () => {
        const activo = document.getElementById("chkBackupActivo").checked;
        const intervalo_min = Number(document.getElementById("inputBackupIntervalo").value) || 15;
        const max_copias = Number(document.getElementById("inputBackupMax").value) || 20;
        try {
            await api("/api/backups/config", "POST", { activo, intervalo_min, max_copias });
            alert(`✅ Configuración guardada: cada ${intervalo_min} min (máx. ${max_copias} copias).`);
        } catch (err) {
            alert("❌ Error guardando configuración de backup: " + err.message);
        }
    };

    document.getElementById("btnCrearBackupAhora").onclick = async () => {
        try {
            const res = await api("/api/backups/ahora", "POST", {});
            await cargarPanelBackups();
            if (res.archivo) {
                alert(`✅ Copia de seguridad creada: ${res.archivo}`);
            }
        } catch (err) {
            alert("❌ No se pudo crear la copia de seguridad: " + err.message);
        }
    };

    document.getElementById("btnDescargarBBDD").onclick = descargarBBDDCompletaLocal;

    document.getElementById("btnEjecutarImportacion").onclick = async () => {
        const fileInput = document.getElementById("inputFileBBDD");
        const modo = document.getElementById("selectModoImportacion").value;
        if (!fileInput.files || !fileInput.files.length) {
            return alert("Selecciona primero un archivo .json de Base de Datos.");
        }
        try {
            const texto = await fileInput.files[0].text();
            const paquete = JSON.parse(texto);
            const res = await importarBBDDCompletaLocal(paquete, modo);
            alert(`✅ Base de Datos Importada:\n- Nuevos modelos creados: ${res.equiposNuevos}\n- Números de Serie sincronizados: ${res.nsProcesados}`);
            fileInput.value = "";
            cerrarModal("modalBBDD");
            await cargarBootstrap();
        } catch (err) {
            alert("Error al procesar el archivo de BBDD: " + err.message);
        }
    };

    document.getElementById("ctxAbrirNota").onclick = () => {
        const info = STATE.ctxInfoEspecial;
        const r = STATE.filaContexto;
        if (!r || !info) return;
        abrirModalNota(r, info.colId, info.subId, info.titulo, info.valorActual, true);
    };

    document.getElementById("ctxBloquear").onclick = async () => {
        const r = STATE.filaContexto;
        if (!r) return;
        try {
            await api("/api/registros/bloquear", "POST", { registro_id: r.id, bloqueado: !r.bloqueado });
            r.bloqueado = r.bloqueado ? 0 : 1;
            aplicarFiltrosYRenderizar();
        } catch (err) {
            alert("❌ No se pudo cambiar el bloqueo: " + err.message);
        }
    };

    document.getElementById("ctxDuplicar").onclick = async () => {
        const r = STATE.filaContexto;
        if (!r) return;
        const nuevoNS = prompt(`Duplicar "${r.numero_serie}". Nuevo Número de Serie:`, `${r.numero_serie}-COPIA`);
        if (!nuevoNS || !nuevoNS.trim()) return;
        try {
            await api("/api/registros/duplicar", "POST", { registro_id: r.id, nuevo_ns: nuevoNS.trim() });
            await cargarDatosEquipo(STATE.equipoActualId);
        } catch (err) {
            alert("❌ No se pudo duplicar el registro: " + err.message);
        }
    };

    document.getElementById("ctxEliminar").onclick = async () => {
        const r = STATE.filaContexto;
        if (!r) return;
        if (!confirm(`¿Eliminar el equipo ${r.numero_serie}?`)) return;
        try {
            await api("/api/registros/eliminar", "POST", { registro_id: r.id });
            await cargarDatosEquipo(STATE.equipoActualId);
        } catch (err) {
            alert("❌ No se pudo eliminar el registro: " + err.message);
        }
    };

    document.getElementById("btnGuardarNotaModal").onclick = async () => {
        const ctx = STATE.edicionNotaActiva;
        if (!ctx) return;
        const texto = document.getElementById("textareaNotaModal").value;
        const actual = (ctx.reg.valores[ctx.colId] && ctx.reg.valores[ctx.colId][ctx.subId]) || { valor: "", fecha: "", nota: "" };

        const nuevoObjeto = ctx.esCampoPrincipal
            ? { valor: texto, fecha: formatNow(), nota: texto }
            : { valor: actual.valor, fecha: actual.fecha, nota: texto };

        await actualizarValorSubcelda(ctx.reg, ctx.colId, ctx.subId, nuevoObjeto, true);
        cerrarModal("modalTexto");
    };

    document.getElementById("btnAbrirConstructor").onclick = abrirConstructorUI;
    document.getElementById("btnNuevaColumnaLimpiar").onclick = prepararEditorNuevaColumna;

    document.getElementById("btnGuardarPackColumnas").onclick = async () => {
        if (!STATE.columnas.length) {
            return alert("No hay columnas en el modelo actual para guardar como Pack.");
        }
        const eq = STATE.equipos.find(e => e.id == STATE.equipoActualId);
        const sugerencia = eq ? `Pack ${eq.nombre}` : "Pack Estándar RF";
        const nombrePack = prompt("Nombre para guardar este Pack con todas las columnas actuales:", sugerencia);
        if (!nombrePack || !nombrePack.trim()) return;

        const columnasParaPack = STATE.columnas.map(c => ({
            nombre: c.nombre,
            ancho: c.ancho,
            es_vertical: Number(c.es_vertical || 0),
            esquema: c.esquema
        }));

        try {
            await api("/api/packs/guardar", "POST", {
                nombre: nombrePack.trim(),
                columnas: columnasParaPack
            });

            const data = await api("/api/bootstrap");
            STATE.packs = data.packs || [];
            alert(`✅ Pack "${nombrePack.trim()}" (${columnasParaPack.length} columnas) guardado en la Biblioteca.`);
        } catch (err) {
            alert("❌ No se pudo guardar el Pack: " + err.message);
        }
    };

    document.getElementById("btnAbrirBiblioteca").onclick = abrirModalBibliotecaCompleta;
    document.getElementById("btnAbrirBibliotecaDesdeConstructor").onclick = abrirModalBibliotecaCompleta;

    document.getElementById("btnAddSubtest").onclick = () => {
        STATE.subtestsBorrador.push({
            id: "sub_" + Date.now() + "_" + Math.floor(Math.random() * 999),
            nombre: "Nueva Sub-prueba",
            tipo: "multistate",
            permitir_notas: false,
            opciones: [
                { label: "PENDIENTE", color: "#475569", es_lobby: true, vinculo: "" },
                { label: "HECHO!!", color: "#16a34a", es_lobby: false, vinculo: "" },
                { label: "FALLO", color: "#dc2626", es_lobby: true, vinculo: "" }
            ]
        });
        renderSubtestsBorrador();
    };

    document.getElementById("btnGuardarColumna").onclick = async () => {
        const nombre = document.getElementById("editColNombre").value.trim();
        const ancho = Number(document.getElementById("editColAncho").value) || 280;
        const es_vertical = Number(document.getElementById("editColOrientacion")?.value || 0);
        const colId = document.getElementById("editColId").value;
        if (!nombre) return alert("Indica un nombre para la columna.");

        try {
            await api("/api/columnas/guardar", "POST", {
                id: colId ? Number(colId) : null,
                equipo_id: STATE.equipoActualId,
                nombre,
                ancho,
                es_vertical,
                esquema: STATE.subtestsBorrador
            });

            await cargarDatosEquipo(STATE.equipoActualId);
            renderListaColumnasActuales();
            prepararEditorNuevaColumna();
        } catch (err) {
            alert("❌ Error guardando la columna: " + err.message);
        }
    };

    document.getElementById("btnGuardarEnBiblioteca").onclick = async () => {
        const nombre = document.getElementById("editColNombre").value.trim();
        const ancho = Number(document.getElementById("editColAncho").value) || 280;
        const es_vertical = Number(document.getElementById("editColOrientacion")?.value || 0);
        if (!nombre) return alert("Ponle un nombre a la columna antes de guardarla.");

        try {
            await api("/api/biblioteca/guardar", "POST", {
                nombre,
                ancho,
                es_vertical,
                esquema: STATE.subtestsBorrador
            });
            const data = await api("/api/bootstrap");
            STATE.biblioteca = data.biblioteca || [];
            alert(`Columna "${nombre}" guardada en la Biblioteca.`);
        } catch (err) {
            alert("❌ No se pudo guardar en la Biblioteca: " + err.message);
        }
    };
}