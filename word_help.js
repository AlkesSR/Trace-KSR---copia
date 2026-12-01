// ============================================================================
// GUÍA VISUAL DE MÉTODOS DE EXTRACCIÓN (TXT -> WORD) — RF-TRACE
// ============================================================================

const WORD_HELP_METHODS = [
    {
        id: "COORD",
        badge: "📍 Coordenadas TXT (Ln / Col Bloc Notas)",
        color: "#0284c7",
        resumen: "Extrae un dato usando exactamente la Línea (Ln) y la Columna (Col) que muestra el Bloc de Notas de Windows abajo a la derecha (o haciendo clic directamente en el Visor TXT).",
        cuando: "Ideal para archivos con formato fijo o columnas alineadas donde el dato siempre cae en la misma posición.",
        campos: [
            ["Ln (Fila)", "Número de línea empezando en 1 (tal cual sale en el Bloc de Notas)."],
            ["Col (Carácter)", "Posición horizontal del primer carácter del dato (cuenta tabulaciones como el Bloc de Notas)."],
            ["Letras (Auto)", "Si lo dejas vacío o en 0, coge automáticamente la palabra/número entero hasta el siguiente espacio. Si pones un número (ej: 8), corta exactamente 8 caracteres."]
        ],
        svg: `
            <svg viewBox="0 0 640 125" width="100%" height="125" xmlns="http://www.w3.org/2000/svg" style="display:block;">
                <rect x="8" y="8" width="385" height="108" rx="8" fill="#0b1220" stroke="#334155" stroke-width="1.5"/>
                <text x="20" y="26" fill="#64748b" font-size="10" font-family="Consolas, monospace">Bloc de Notas — Ejemplo (Ln 4, Col 31, Letras 4)</text>
                <text x="20" y="48" fill="#64748b" font-size="11" font-family="Consolas, monospace">Ln 3 | MODELO: ANTENA_RF_V2</text>
                <text x="20" y="70" fill="#e2e8f0" font-size="11" font-family="Consolas, monospace">Ln 4 | SERIAL NUMBER ......... </text>
                <rect x="225" y="56" width="36" height="18" rx="4" fill="#0284c7" fill-opacity="0.35" stroke="#38bdf8" stroke-width="1.5"/>
                <text x="229" y="70" fill="#38bdf8" font-size="11" font-weight="700" font-family="Consolas, monospace">2127</text>
                <text x="266" y="70" fill="#94a3b8" font-size="11" font-family="Consolas, monospace">  OK</text>
                <text x="20" y="96" fill="#38bdf8" font-size="10" font-family="Consolas, monospace">↑ Empieza en Col 31 y coge 4 letras (o auto hasta espacio)</text>
                <line x1="398" y1="62" x2="446" y2="62" stroke="#38bdf8" stroke-width="2.2"/>
                <polygon points="452,62 444,57.5 444,66.5" fill="#38bdf8"/>
                <rect x="456" y="34" width="174" height="56" rx="8" fill="#0c4a6e" stroke="#38bdf8" stroke-width="2"/>
                <text x="543" y="56" text-anchor="middle" fill="#bae6fd" font-size="10" font-family="Segoe UI, sans-serif">DATO EXTRAÍDO</text>
                <text x="543" y="76" text-anchor="middle" fill="#ffffff" font-size="15" font-weight="800" font-family="Consolas, monospace">2127</text>
            </svg>
        `
    },
    {
        id: "COORD_WORD",
        badge: "🔢 Por Fila y Nº Palabra",
        color: "#0ea5e9",
        resumen: "Va a una línea concreta del TXT, la divide en bloques/palabras y coge la palabra en la posición que le indiques.",
        cuando: "Úsalo cuando los espacios entre columnas varían de longitud (y por tanto la Columna del Bloc de Notas se mueve), pero el orden de las palabras siempre es el mismo.",
        campos: [
            ["Fila", "Número de línea del archivo (empezando en 1)."],
            ["Palabra", "Posición de la palabra/columna dentro de esa línea (1 = primera, 2 = segunda...)."],
            ["Sep (Separador)", "Déjalo vacío para separar por espacios/tabulaciones, o pon ';' / ',' si es un CSV."]
        ],
        svg: `
            <svg viewBox="0 0 640 125" width="100%" height="125" xmlns="http://www.w3.org/2000/svg" style="display:block;">
                <rect x="8" y="8" width="385" height="108" rx="8" fill="#0b1220" stroke="#334155" stroke-width="1.5"/>
                <text x="20" y="26" fill="#64748b" font-size="10" font-family="Consolas, monospace">Ejemplo: Fila 12 · Palabra 3 · Sep vacío (espacios)</text>
                <rect x="20" y="42" width="76" height="24" rx="4" fill="#1e293b" stroke="#475569"/>
                <text x="58" y="58" text-anchor="middle" fill="#cbd5e1" font-size="11" font-family="Consolas, monospace">1: GAIN</text>
                <rect x="106" y="42" width="84" height="24" rx="4" fill="#1e293b" stroke="#475569"/>
                <text x="148" y="58" text-anchor="middle" fill="#cbd5e1" font-size="11" font-family="Consolas, monospace">2: 2.4GHz</text>
                <rect x="200" y="42" width="90" height="24" rx="4" fill="#0284c7" fill-opacity="0.35" stroke="#38bdf8" stroke-width="1.8"/>
                <text x="245" y="58" text-anchor="middle" fill="#38bdf8" font-size="11" font-weight="700" font-family="Consolas, monospace">3: -14.8</text>
                <rect x="300" y="42" width="78" height="24" rx="4" fill="#1e293b" stroke="#475569"/>
                <text x="339" y="58" text-anchor="middle" fill="#cbd5e1" font-size="11" font-family="Consolas, monospace">4: dB</text>
                <text x="20" y="96" fill="#94a3b8" font-size="10" font-family="Consolas, monospace">Ignora cuántos espacios haya entre cada bloque</text>
                <line x1="398" y1="62" x2="446" y2="62" stroke="#38bdf8" stroke-width="2.2"/>
                <polygon points="452,62 444,57.5 444,66.5" fill="#38bdf8"/>
                <rect x="456" y="34" width="174" height="56" rx="8" fill="#0c4a6e" stroke="#38bdf8" stroke-width="2"/>
                <text x="543" y="56" text-anchor="middle" fill="#bae6fd" font-size="10" font-family="Segoe UI, sans-serif">DATO EXTRAÍDO</text>
                <text x="543" y="76" text-anchor="middle" fill="#ffffff" font-size="15" font-weight="800" font-family="Consolas, monospace">-14.8</text>
            </svg>
        `
    },
    {
        id: "LABEL",
        badge: "🏷️ Por Etiqueta",
        color: "#eab308",
        resumen: "Busca una palabra clave (etiqueta) en todo el archivo y extrae todo lo que aparece a su derecha después del separador.",
        cuando: "Perfecto para cabeceras tipo Clave: Valor donde la línea puede cambiar de número de un archivo a otro.",
        campos: [
            ["Etiqueta / Inicio", "Texto a buscar (ej: NUMERO_SERIE, FECHA, MODELO). No distingue mayúsculas."],
            ["Sep (Separador)", "Carácter que separa la etiqueta del valor (por defecto ':'). Puede ser '=' o '-'."]
        ],
        svg: `
            <svg viewBox="0 0 640 125" width="100%" height="125" xmlns="http://www.w3.org/2000/svg" style="display:block;">
                <rect x="8" y="8" width="385" height="108" rx="8" fill="#0b1220" stroke="#334155" stroke-width="1.5"/>
                <text x="20" y="26" fill="#64748b" font-size="10" font-family="Consolas, monospace">Ejemplo: Etiqueta = "MODELO" · Sep = ":"</text>
                <text x="20" y="50" fill="#64748b" font-size="11" font-family="Consolas, monospace">FECHA: 19/11/2026</text>
                <rect x="18" y="60" width="60" height="19" rx="3" fill="#eab308" fill-opacity="0.25" stroke="#eab308"/>
                <text x="22" y="73" fill="#fde047" font-size="11" font-weight="700" font-family="Consolas, monospace">MODELO</text>
                <text x="82" y="73" fill="#94a3b8" font-size="11" font-family="Consolas, monospace"> : </text>
                <rect x="102" y="60" width="128" height="19" rx="3" fill="#16a34a" fill-opacity="0.3" stroke="#4ade80"/>
                <text x="108" y="73" fill="#4ade80" font-size="11" font-weight="700" font-family="Consolas, monospace">ANTENA_ESPIRAL</text>
                <text x="20" y="100" fill="#94a3b8" font-size="10" font-family="Consolas, monospace">No importa en qué número de línea aparezca</text>
                <line x1="398" y1="62" x2="446" y2="62" stroke="#eab308" stroke-width="2.2"/>
                <polygon points="452,62 444,57.5 444,66.5" fill="#eab308"/>
                <rect x="456" y="34" width="174" height="56" rx="8" fill="#422006" stroke="#eab308" stroke-width="2"/>
                <text x="543" y="56" text-anchor="middle" fill="#fef08a" font-size="10" font-family="Segoe UI, sans-serif">DATO EXTRAÍDO</text>
                <text x="543" y="76" text-anchor="middle" fill="#ffffff" font-size="13" font-weight="800" font-family="Consolas, monospace">ANTENA_ESPIRAL</text>
            </svg>
        `
    },
    {
        id: "LINE",
        badge: "📏 Nº Línea completa (ej: 5 o 3-8)",
        color: "#8b5cf6",
        resumen: "Copia íntegra una línea específica del TXT o un bloque seguido de varias líneas usando un guion.",
        cuando: "Útil para copiar comentarios, observaciones o bloques de texto completos que siempre ocupan las mismas líneas.",
        campos: [
            ["Línea (ej: 4)", "Escribe un número (ej: 5) para coger solo la línea 5, o un rango (ej: 3-6) para coger de la línea 3 a la 6."]
        ],
        svg: `
            <svg viewBox="0 0 640 125" width="100%" height="125" xmlns="http://www.w3.org/2000/svg" style="display:block;">
                <rect x="8" y="8" width="385" height="108" rx="8" fill="#0b1220" stroke="#334155" stroke-width="1.5"/>
                <text x="20" y="26" fill="#64748b" font-size="10" font-family="Consolas, monospace">Ejemplo: Criterio = "2-3"</text>
                <text x="20" y="46" fill="#64748b" font-size="11" font-family="Consolas, monospace">1 | Cabecera del instrumento</text>
                <rect x="16" y="52" width="365" height="38" rx="4" fill="#8b5cf6" fill-opacity="0.25" stroke="#a78bfa"/>
                <text x="20" y="67" fill="#ddd6fe" font-size="11" font-weight="700" font-family="Consolas, monospace">2 | Ensayo realizado en cámara anecoica</text>
                <text x="20" y="83" fill="#ddd6fe" font-size="11" font-weight="700" font-family="Consolas, monospace">3 | Banda 2-18 GHz · Calibración OK</text>
                <text x="20" y="104" fill="#64748b" font-size="11" font-family="Consolas, monospace">4 | Fin de notas</text>
                <line x1="398" y1="62" x2="446" y2="62" stroke="#a78bfa" stroke-width="2.2"/>
                <polygon points="452,62 444,57.5 444,66.5" fill="#a78bfa"/>
                <rect x="456" y="26" width="174" height="72" rx="8" fill="#2e1065" stroke="#a78bfa" stroke-width="2"/>
                <text x="543" y="45" text-anchor="middle" fill="#ddd6fe" font-size="10" font-family="Segoe UI, sans-serif">DATO EXTRAÍDO</text>
                <text x="543" y="64" text-anchor="middle" fill="#ffffff" font-size="10" font-family="Consolas, monospace">Ensayo realizado...</text>
                <text x="543" y="80" text-anchor="middle" fill="#ffffff" font-size="10" font-family="Consolas, monospace">Banda 2-18 GHz...</text>
            </svg>
        `
    },
    {
        id: "BETWEEN",
        badge: "📐 Entre Marcadores",
        color: "#ec4899",
        resumen: "Recorta y extrae todo el contenido que quede atrapado entre un texto inicial y un texto final.",
        cuando: "Útil cuando el dato está rodeado por dos textos fijos en la misma línea o incluso repartido en varias líneas.",
        campos: [
            ["Etiqueta / Inicio", "Texto justo anterior al dato que quieres sacar (ej: 'GAIN=[')."],
            ["Marcador Fin", "Texto justo posterior donde debe detenerse la lectura (ej: '] dB')."]
        ],
        svg: `
            <svg viewBox="0 0 640 125" width="100%" height="125" xmlns="http://www.w3.org/2000/svg" style="display:block;">
                <rect x="8" y="8" width="385" height="108" rx="8" fill="#0b1220" stroke="#334155" stroke-width="1.5"/>
                <text x="20" y="26" fill="#64748b" font-size="10" font-family="Consolas, monospace">Ejemplo: Inicio = "S21=[" · Marcador Fin = "] dB"</text>
                <text x="20" y="66" fill="#94a3b8" font-size="11" font-family="Consolas, monospace">RESULTADO </text>
                <rect x="92" y="52" width="46" height="20" rx="3" fill="#ec4899" fill-opacity="0.25" stroke="#f472b6"/>
                <text x="97" y="66" fill="#f9a8d4" font-size="11" font-weight="700" font-family="Consolas, monospace">S21=[</text>
                <rect x="142" y="52" width="54" height="20" rx="3" fill="#16a34a" fill-opacity="0.3" stroke="#4ade80"/>
                <text x="148" y="66" fill="#4ade80" font-size="11" font-weight="700" font-family="Consolas, monospace">+4.25</text>
                <rect x="200" y="52" width="40" height="20" rx="3" fill="#ec4899" fill-opacity="0.25" stroke="#f472b6"/>
                <text x="204" y="66" fill="#f9a8d4" font-size="11" font-weight="700" font-family="Consolas, monospace">] dB</text>
                <text x="20" y="98" fill="#94a3b8" font-size="10" font-family="Consolas, monospace">Funciona tanto en 1 línea como en bloques multilínea</text>
                <line x1="398" y1="62" x2="446" y2="62" stroke="#f472b6" stroke-width="2.2"/>
                <polygon points="452,62 444,57.5 444,66.5" fill="#f472b6"/>
                <rect x="456" y="34" width="174" height="56" rx="8" fill="#500724" stroke="#f472b6" stroke-width="2"/>
                <text x="543" y="56" text-anchor="middle" fill="#fbcfe8" font-size="10" font-family="Segoe UI, sans-serif">DATO EXTRAÍDO</text>
                <text x="543" y="76" text-anchor="middle" fill="#ffffff" font-size="15" font-weight="800" font-family="Consolas, monospace">+4.25</text>
            </svg>
        `
    },
    {
        id: "REGEX",
        badge: "🧩 Expresión Regular",
        color: "#14b8a6",
        resumen: "Usa un patrón avanzado de búsqueda (Regex) para localizar datos complejos. Si pones paréntesis (...), extrae solo lo que haya dentro del paréntesis.",
        cuando: "Para formatos variables donde necesitas detectar un patrón exacto (ej: un SN de 4 cifras o un número con signo y decimales).",
        campos: [
            ["Etiqueta / Inicio", "Escribe tu patrón Regex (ej: SN\\s*(\\d{4}) para capturar los 4 dígitos tras 'SN')."]
        ],
        svg: `
            <svg viewBox="0 0 640 125" width="100%" height="125" xmlns="http://www.w3.org/2000/svg" style="display:block;">
                <rect x="8" y="8" width="385" height="108" rx="8" fill="#0b1220" stroke="#334155" stroke-width="1.5"/>
                <text x="20" y="26" fill="#64748b" font-size="10" font-family="Consolas, monospace">Ejemplo: Patrón = "SN\\s*(\\d{4})"</text>
                <text x="20" y="64" fill="#94a3b8" font-size="11" font-family="Consolas, monospace">Equipo validado: </text>
                <text x="142" y="64" fill="#5eead4" font-size="11" font-weight="700" font-family="Consolas, monospace">SN </text>
                <rect x="163" y="50" width="42" height="20" rx="3" fill="#14b8a6" fill-opacity="0.3" stroke="#2dd4bf" stroke-width="1.5"/>
                <text x="169" y="64" fill="#2dd4bf" font-size="11" font-weight="700" font-family="Consolas, monospace">2186</text>
                <text x="212" y="64" fill="#94a3b8" font-size="11" font-family="Consolas, monospace"> (PASS)</text>
                <text x="20" y="98" fill="#94a3b8" font-size="10" font-family="Consolas, monospace">Captura automáticamente el grupo 1 entre paréntesis (...)</text>
                <line x1="398" y1="62" x2="446" y2="62" stroke="#2dd4bf" stroke-width="2.2"/>
                <polygon points="452,62 444,57.5 444,66.5" fill="#2dd4bf"/>
                <rect x="456" y="34" width="174" height="56" rx="8" fill="#134e4a" stroke="#2dd4bf" stroke-width="2"/>
                <text x="543" y="56" text-anchor="middle" fill="#ccfbf1" font-size="10" font-family="Segoe UI, sans-serif">DATO EXTRAÍDO</text>
                <text x="543" y="76" text-anchor="middle" fill="#ffffff" font-size="15" font-weight="800" font-family="Consolas, monospace">2186</text>
            </svg>
        `
    },
    {
        id: "TABLE_BLOCK",
        badge: "📊 Bloque de Filas",
        color: "#16a34a",
        resumen: "Lee varias filas seguidas de una tabla de mediciones en el TXT y las vuelca automáticamente añadiendo filas nuevas a una Tabla del Word.",
        cuando: "Ideal para barridos de frecuencia (Frec | S11 | S21) que quieres insertar enteros dentro de la Tabla 1 (T1) de tu plantilla Word.",
        campos: [
            ["Etiqueta / Inicio", "Texto de la línea justo anterior donde empiezan los datos (ej: 'BEGIN_DATA'). Vacío = desde la línea 1."],
            ["Marcador Fin", "Texto donde deja de leer filas (ej: 'END_DATA'). Vacío = hasta el final del archivo."],
            ["Sep (Separador)", "Separador de columnas (vacío = espacios/tabs, o ';' / ',')."],
            ["Operación / Destino Word", "Usa 'Volcar Filas en Tabla (T1)' y pon T1 (o T2 según el nº de tabla del Word)."]
        ],
        svg: `
            <svg viewBox="0 0 640 125" width="100%" height="125" xmlns="http://www.w3.org/2000/svg" style="display:block;">
                <rect x="8" y="8" width="385" height="108" rx="8" fill="#0b1220" stroke="#334155" stroke-width="1.5"/>
                <text x="20" y="24" fill="#64748b" font-size="10" font-family="Consolas, monospace">TXT: Inicio="BEGIN_DATA" · Fin="END_DATA" · Destino="T1"</text>
                <text x="20" y="42" fill="#f59e0b" font-size="10.5" font-family="Consolas, monospace">BEGIN_DATA</text>
                <rect x="16" y="47" width="365" height="44" rx="4" fill="#16a34a" fill-opacity="0.22" stroke="#4ade80"/>
                <text x="24" y="61" fill="#86efac" font-size="10.5" font-family="Consolas, monospace">2.0 GHz   -18.4 dB   +3.1 dB</text>
                <text x="24" y="74" fill="#86efac" font-size="10.5" font-family="Consolas, monospace">6.0 GHz   -15.2 dB   +4.0 dB</text>
                <text x="24" y="87" fill="#86efac" font-size="10.5" font-family="Consolas, monospace">18.0 GHz  -12.7 dB   +2.8 dB</text>
                <text x="20" y="106" fill="#f59e0b" font-size="10.5" font-family="Consolas, monospace">END_DATA</text>
                <line x1="398" y1="62" x2="446" y2="62" stroke="#4ade80" stroke-width="2.2"/>
                <polygon points="452,62 444,57.5 444,66.5" fill="#4ade80"/>
                <rect x="456" y="22" width="174" height="80" rx="8" fill="#14532d" stroke="#4ade80" stroke-width="2"/>
                <text x="543" y="40" text-anchor="middle" fill="#bbf7d0" font-size="10" font-weight="700" font-family="Segoe UI, sans-serif">TABLA WORD (T1)</text>
                <line x1="468" y1="47" x2="618" y2="47" stroke="#4ade80" stroke-opacity="0.5"/>
                <text x="543" y="61" text-anchor="middle" fill="#fff" font-size="9.5" font-family="Consolas, monospace">2.0  | -18.4 | +3.1</text>
                <text x="543" y="76" text-anchor="middle" fill="#fff" font-size="9.5" font-family="Consolas, monospace">6.0  | -15.2 | +4.0</text>
                <text x="543" y="91" text-anchor="middle" fill="#fff" font-size="9.5" font-family="Consolas, monospace">18.0 | -12.7 | +2.8</text>
            </svg>
        `
    },
    {
        id: "FIXED",
        badge: "📌 Valor Fijo / Fecha Automática",
        color: "#f97316",
        resumen: "Inserta directamente un texto fijo o variables automáticas (fecha actual, hora o nombre del TXT) sin necesidad de buscarlo dentro del archivo.",
        cuando: "Perfecto para rellenar marcadores como {{FECHA_INFORME}}, el nombre del operario o el estado 'CONFORME / PASS' en todos los informes.",
        campos: [
            ["Texto o Variable", "Escribe cualquier texto fijo (ej: 'CONFORME') o usa {FECHA} (25/11/2026), {FECHA_ISO} (2026-11-25), {FECHA_CORTA} (251126), {HORA} (22:38) o {TXT}."]
        ],
        svg: `
            <svg viewBox="0 0 640 125" width="100%" height="125" xmlns="http://www.w3.org/2000/svg" style="display:block;">
                <rect x="8" y="8" width="385" height="108" rx="8" fill="#0b1220" stroke="#334155" stroke-width="1.5"/>
                <text x="20" y="26" fill="#64748b" font-size="10" font-family="Consolas, monospace">No depende del TXT · Variables dinámicas disponibles</text>
                <rect x="20" y="42" width="165" height="24" rx="4" fill="#f97316" fill-opacity="0.22" stroke="#fb923c"/>
                <text x="102" y="58" text-anchor="middle" fill="#fdba74" font-size="11" font-weight="700" font-family="Consolas, monospace">{FECHA}</text>
                <rect x="200" y="42" width="175" height="24" rx="4" fill="#1e293b" stroke="#475569"/>
                <text x="287" y="58" text-anchor="middle" fill="#cbd5e1" font-size="11" font-family="Consolas, monospace">Ensayo {FECHA} - OK</text>
                <text x="20" y="96" fill="#94a3b8" font-size="10" font-family="Consolas, monospace">Soporta {FECHA}, {FECHA_ISO}, {FECHA_CORTA}, {HORA} y {TXT}</text>
                <line x1="398" y1="62" x2="446" y2="62" stroke="#fb923c" stroke-width="2.2"/>
                <polygon points="452,62 444,57.5 444,66.5" fill="#fb923c"/>
                <rect x="456" y="34" width="174" height="56" rx="8" fill="#431407" stroke="#fb923c" stroke-width="2"/>
                <text x="543" y="56" text-anchor="middle" fill="#fed7aa" font-size="10" font-family="Segoe UI, sans-serif">VALOR GENERADO</text>
                <text x="543" y="76" text-anchor="middle" fill="#ffffff" font-size="15" font-weight="800" font-family="Consolas, monospace">25/11/2026</text>
            </svg>
        `
    }
];

window.abrirGuiaMetodosWord = () => {
    const bd = document.getElementById("wordHelpModalBackdrop");
    const nav = document.getElementById("wordHelpQuickNav");
    const body = document.getElementById("wordHelpModalBody");
    if (!bd || !body) return;

    if (nav && !nav.dataset.rendered) {
        nav.innerHTML = WORD_HELP_METHODS.map(m =>
            `<button type="button" class="btn btn-secondary btn-sm" style="font-size:11px;padding:3px 8px;" onclick="document.getElementById('whelp_${m.id}')?.scrollIntoView({behavior:'smooth',block:'start'})">${m.badge.split(" ")[0]} ${m.badge.split(" ").slice(1, 3).join(" ")}</button>`
        ).join("");
        nav.dataset.rendered = "1";
    }

    if (!body.dataset.rendered) {
        body.innerHTML = WORD_HELP_METHODS.map(m => {
            const camposHtml = m.campos.map(([k, v]) => `<li><strong>${k}:</strong> ${v}</li>`).join("");
            return `
                <div id="whelp_${m.id}" class="word-help-card" style="border-left:4px solid ${m.color};">
                    <div class="word-help-card-title" style="color:${m.color};">${m.badge}</div>
                    <p style="margin:4px 0 8px 0;line-height:1.45;">${m.resumen}</p>
                    <div class="word-help-svg-wrap">${m.svg}</div>
                    <ul class="word-help-fields">${camposHtml}</ul>
                    <div class="word-help-tip">💡 <strong>Cuándo usarlo:</strong> ${m.cuando}</div>
                </div>
            `;
        }).join("");
        body.dataset.rendered = "1";
    }

    bd.style.display = "flex";
};

window.cerrarGuiaMetodosWord = () => {
    const bd = document.getElementById("wordHelpModalBackdrop");
    if (bd) bd.style.display = "none";
};

window.addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("btnAbrirGuiaMetodosWord");
    if (btn) btn.addEventListener("click", abrirGuiaMetodosWord);

    const bd = document.getElementById("wordHelpModalBackdrop");
    if (bd) {
        bd.addEventListener("click", e => {
            if (e.target === bd) cerrarGuiaMetodosWord();
        });
    }

    window.addEventListener("keydown", e => {
        if (e.key === "Escape") cerrarGuiaMetodosWord();
    });
});