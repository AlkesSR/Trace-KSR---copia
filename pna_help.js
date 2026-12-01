// ============================================================================
// MÓDULO DE AYUDA VISUAL (SVG), MENÚ DE PALETA Y EXPORTADOR PDF — RF-TRACE
// ============================================================================

const HELP_SVG_HELPER = {
    box(x, y, w, h, title, sub, border = "#38bdf8", fill = "#1e293b") {
        return `
            <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${fill}" stroke="${border}" stroke-width="2"/>
            <text x="${x + w / 2}" y="${y + (sub ? 22 : h / 2 + 4)}" text-anchor="middle" fill="#f8fafc" font-size="11.5" font-weight="700" font-family="Segoe UI, sans-serif">${title}</text>
            ${sub ? `<text x="${x + w / 2}" y="${y + 40}" text-anchor="middle" fill="#94a3b8" font-size="10" font-family="Consolas, monospace">${sub}</text>` : ""}
        `;
    },
    arrow(x1, y1, x2, y2, color = "#38bdf8", dashed = false) {
        const dash = dashed ? 'stroke-dasharray="5,4"' : "";
        return `
            <line x1="${x1}" y1="${y1}" x2="${x2 - 6}" y2="${y2}" stroke="${color}" stroke-width="2.2" ${dash}/>
            <polygon points="${x2},${y2} ${x2 - 8},${y2 - 4.5} ${x2 - 8},${y2 + 4.5}" fill="${color}"/>
        `;
    },
    wrap(content, height = 120) {
        return `<svg viewBox="0 0 640 ${height}" width="100%" height="${height}" xmlns="http://www.w3.org/2000/svg" style="display:block;">${content}</svg>`;
    }
};

const PALETTE_HELP_DOCS = {
    SOURCE_SIMPLE: {
        titulo: "📂 ORIGEN: Carpeta Simple / Única",
        categoria: "A. Nodos de Origen (Inputs)",
        color: "#0284c7",
        resumen: "Lee todos los archivos sueltos dentro de una carpeta (y opcionalmente sus subcarpetas) sin exigir una estructura previa de AD o GAIN.",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(15, 32, 165, 56, "📁 Carpeta USB", "2127_S11.png / .s2p", "#64748b") +
            HELP_SVG_HELPER.arrow(180, 60, 235, 60, "#38bdf8") +
            HELP_SVG_HELPER.box(235, 28, 170, 64, "📂 ORIGEN SIMPLE", "Escanea archivos", "#0284c7", "#0c4a6e") +
            HELP_SVG_HELPER.arrow(405, 60, 460, 60, "#38bdf8") +
            HELP_SVG_HELPER.box(460, 32, 165, 56, "➡️ Flujo de Archivos", "Listos para filtrar", "#38bdf8")
        ),
        ejemplo: {
            entrada: "E:\\Mediciones\\2127_251026.s2p\nE:\\Mediciones\\2127_251026.png",
            salida: "Entran al flujo con TIPO = 'Mediciones' y NS inicial = '2127'"
        },
        campos: [
            ["Carpeta a leer", "Ruta principal donde están los archivos (usa 📂 para elegirla)."],
            ["Buscar también en subcarpetas", "Si se marca, entra recursivamente en todas las subcarpetas internas."]
        ],
        consejo: "Úsalo cuando tengas archivos sueltos en un pendrive sin separar por carpetas AD y GAIN."
    },

    SOURCE_STRUCTURED: {
        titulo: "🗂️ ORIGEN: Carpeta Estructurada (NS / Pruebas)",
        categoria: "A. Nodos de Origen (Inputs)",
        color: "#0284c7",
        resumen: "Lee carpetas organizadas por tipo de prueba (ej. AD y GAIN) y dentro de cada una busca las carpetas de Número de Serie (NS).",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(12, 14, 170, 42, "📁 AD \\ 2127", "archivos S11", "#64748b") +
            HELP_SVG_HELPER.box(12, 64, 170, 42, "📁 GAIN \\ 2127", "archivos S21", "#64748b") +
            HELP_SVG_HELPER.arrow(182, 35, 235, 55, "#38bdf8") +
            HELP_SVG_HELPER.arrow(182, 85, 235, 65, "#38bdf8") +
            HELP_SVG_HELPER.box(235, 28, 175, 64, "🗂️ ORIGEN ESTRUCT.", "Lee AD, GAIN ➔ NS", "#0284c7", "#0c4a6e") +
            HELP_SVG_HELPER.arrow(410, 60, 462, 60, "#38bdf8") +
            HELP_SVG_HELPER.box(462, 28, 165, 64, "🏷️ Etiquetados", "{TIPO}=AD/GAIN {NS}=2127", "#38bdf8")
        ),
        ejemplo: {
            entrada: "E:\\ANT\\AD\\2127\\2127_181126.png\nE:\\ANT\\GAIN\\2127\\2127_L_181126.s2p",
            salida: "Detecta automáticamente TIPO='AD' o 'GAIN' y NS de carpeta='2127'."
        },
        campos: [
            ["Carpeta Raíz del Equipo", "Carpeta padre que contiene AD y GAIN."],
            ["Estructura de subcarpetas", "Elige entre 'Carpetas Prueba ➔ NS' o 'Directo Carpetas Nº Serie'."],
            ["Carpetas a entrar", "Escribe AD, GAIN (o pulsa 🔄 Detectar). Si lo dejas vacío entra en todas salvo las que contengan 'PASADOS'."]
        ],
        consejo: "Al usar 'Mover' en Destino, las carpetas raíz AD y GAIN quedan protegidas y nunca se borran; solo se vacían las subcarpetas de NS."
    },

    BACKUP_RAW: {
        titulo: "💾 BACKUP: Copia de Seguridad en Crudo",
        categoria: "A. Nodos de Origen (Inputs)",
        color: "#06b6d4",
        resumen: "Hace una copia exacta e intacta (sin renombrar nada) de tus carpetas de origen en una carpeta con fecha y hora ANTES de que se mueva ningún archivo.",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(12, 32, 145, 56, "🗂️ ORIGEN", "AD + GAIN crudo", "#0284c7") +
            HELP_SVG_HELPER.arrow(157, 60, 210, 60, "#06b6d4") +
            HELP_SVG_HELPER.box(210, 24, 195, 72, "💾 BACKUP CRUDO", "Prioridad 1 (Antes de MOVE)", "#06b6d4", "#164e63") +
            HELP_SVG_HELPER.arrow(405, 44, 462, 34, "#22d3ee") +
            HELP_SVG_HELPER.box(462, 10, 166, 46, "🛡️ Backup_FechaHora", "AD\\... y GAIN\\...", "#22d3ee") +
            HELP_SVG_HELPER.arrow(405, 76, 462, 86, "#94a3b8", true) +
            HELP_SVG_HELPER.box(462, 66, 166, 44, "➡️ Sigue el flujo", "(si va en serie)", "#64748b")
        ),
        ejemplo: {
            entrada: "E:\\USB\\AD\\2127\\... y E:\\USB\\GAIN\\2127\\...",
            salida: "D:\\Backups\\Backup_20261119_081500\\AD\\2127\\...\nD:\\Backups\\Backup_20261119_081500\\GAIN\\2127\\..."
        },
        campos: [
            ["Carpeta Raíz de Backups", "Carpeta donde se irán creando los backups por fecha."],
            ["Crear carpeta Fecha_Hora", "Crea automáticamente una subcarpeta única (Backup_YYYYMMDD_HHMMSS) en cada ejecución."],
            ["Carpetas a copiar en crudo", "Déjalo vacío para heredar automáticamente las mismas carpetas (AD, GAIN) del bloque Origen conectado."]
        ],
        consejo: "Si ocurre cualquier fallo al hacer el backup (disco desconectado o lleno), el programa aborta automáticamente el MOVE para que nunca pierdas datos."
    },

    FILTER_EXT: {
        titulo: "🔍 FILTRO: Por Extensión",
        categoria: "B. Filtrado y Enrutamiento",
        color: "#eab308",
        resumen: "Deja pasar únicamente los archivos cuya extensión esté en tu lista y descarta archivos basura (.ini, .db, .tmp, etc.).",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(15, 32, 160, 56, "📄 Todos", ".png, .s2p, .tmp, .db", "#64748b") +
            HELP_SVG_HELPER.arrow(175, 60, 230, 60, "#eab308") +
            HELP_SVG_HELPER.box(230, 28, 175, 64, "🔍 FILTRO EXT", ".png, .s2p, .prn", "#eab308", "#422006") +
            HELP_SVG_HELPER.arrow(405, 60, 462, 60, "#4ade80") +
            HELP_SVG_HELPER.box(462, 32, 162, 56, "✅ Admitidos", "Solo .png y .s2p", "#16a34a")
        ),
        ejemplo: {
            entrada: "2127.png, 2127.s2p, Thumbs.db",
            salida: "Pasan: 2127.png y 2127.s2p (Thumbs.db se descarta con aviso)."
        },
        campos: [
            ["Extensiones admitidas", "Lista separada por comas (ej: .png, .jpg, .s1p, .s2p, .prn). No distingue mayúsculas."]
        ],
        consejo: "Colócalo justo después del bloque de Origen para evitar que archivos ocultos de Windows ensucien tus carpetas finales."
    },

    FILTER_NAME: {
        titulo: "🔤 FILTRO: Por Nombre / Regex",
        categoria: "B. Filtrado y Enrutamiento",
        color: "#eab308",
        resumen: "Filtra archivos según contengan una palabra concreta o cumplan un patrón avanzado de Expresión Regular (Regex).",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(15, 32, 160, 56, "📄 Archivos", "S11.png, S21.png", "#64748b") +
            HELP_SVG_HELPER.arrow(175, 60, 230, 60, "#eab308") +
            HELP_SVG_HELPER.box(230, 28, 175, 64, "🔤 FILTRO NOMBRE", "Contiene 'S11'", "#eab308", "#422006") +
            HELP_SVG_HELPER.arrow(405, 60, 462, 60, "#4ade80") +
            HELP_SVG_HELPER.box(462, 32, 162, 56, "✅ Coincidentes", "Solo S11.png", "#16a34a")
        ),
        ejemplo: {
            entrada: "2127_S11.png, 2127_S21.png (Criterio: S11)",
            salida: "Solo continúa 2127_S11.png."
        },
        campos: [
            ["Modo de coincidencia", "'Contiene el texto' (sencillo) o 'Expresión Regular (Regex)' (avanzado)."],
            ["Texto o patrón", "Palabra o regex a buscar dentro del nombre del archivo."]
        ],
        consejo: "Si lo dejas vacío, deja pasar todos los archivos sin filtrar."
    },

    ROUTER_FOLDER: {
        titulo: "🗂️ ROUTER: Por Carpeta (AD / GAIN)",
        categoria: "B. Filtrado y Enrutamiento",
        color: "#eab308",
        resumen: "Divide el flujo en varias salidas independientes según el nombre de la carpeta de origen (por ejemplo, una rama para AD y otra para GAIN).",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(12, 32, 145, 56, "📦 Flujo Mixto", "AD + GAIN", "#64748b") +
            HELP_SVG_HELPER.arrow(157, 60, 210, 60, "#eab308") +
            HELP_SVG_HELPER.box(210, 24, 180, 72, "🗂️ ROUTER CARPETA", "Separa por nombre", "#eab308", "#422006") +
            HELP_SVG_HELPER.arrow(390, 42, 460, 30, "#38bdf8") +
            HELP_SVG_HELPER.box(460, 8, 165, 44, "➡️ Salida AD", "Hacia plantilla AD", "#38bdf8") +
            HELP_SVG_HELPER.arrow(390, 78, 460, 90, "#c084fc") +
            HELP_SVG_HELPER.box(460, 68, 165, 44, "➡️ Salida GAIN", "Hacia Router L/R", "#c084fc")
        ),
        ejemplo: {
            entrada: "AD\\2127\\a.png y GAIN\\2127\\g.png",
            salida: "a.png sale por puerto AD; g.png sale por puerto GAIN."
        },
        campos: [
            ["+ Salida", "Añade tantas carpetas como necesites (AD, GAIN, VSWR...)."],
            ["Resto (Default)", "Puerto de respaldo para archivos que no coincidan con ninguna carpeta configurada."]
        ],
        consejo: "Es imprescindible en flujos híbridos donde GAIN necesita pasar por un Router L/R pero AD va directo al renombrado."
    },

    ROUTER_TEXT: {
        titulo: "🔀 ROUTER: Por Texto (_L_ / _R_)",
        categoria: "B. Filtrado y Enrutamiento",
        color: "#eab308",
        resumen: "Divide el flujo según una cadena de texto en el nombre del archivo (ideal para polaridad izquierda _L_ y derecha _R_) y permite juntar ambas ramas en la misma subcarpeta.",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(12, 32, 150, 56, "📄 GAIN", "2127_L / 2127_R", "#64748b") +
            HELP_SVG_HELPER.arrow(162, 60, 212, 60, "#eab308") +
            HELP_SVG_HELPER.box(212, 24, 178, 72, "🔀 ROUTER TEXTO", "Detecta _L_ / _R_", "#eab308", "#422006") +
            HELP_SVG_HELPER.arrow(390, 42, 460, 30, "#38bdf8") +
            HELP_SVG_HELPER.box(460, 8, 165, 44, "➡️ Rama _L_", "Código L (111111)", "#38bdf8") +
            HELP_SVG_HELPER.arrow(390, 78, 460, 90, "#f472b6") +
            HELP_SVG_HELPER.box(460, 68, 165, 44, "➡️ Rama _R_", "Código R (222222)", "#f472b6")
        ),
        ejemplo: {
            entrada: "2127_L_181126.png y 2127_R_181126.png",
            salida: "Cada uno recibe su máscara distinta, pero ambos se guardan juntos en 2127\\GAIN\\2127_181126\\."
        },
        campos: [
            ["Si el nombre contiene", "Define los textos clave (ej: _L_, _R_) y crea puertos de salida separados."],
            ["Juntar L y R en misma carpeta", "Actívalo para que al agrupar por par, L y R compartan la subcarpeta {NS}_{FECHA} en vez de separarse."]
        ],
        consejo: "No distingue mayúsculas ni minúsculas (_l_ y _L_ funcionan igual)."
    },

    ROUTER_TYPE: {
        titulo: "🖼️ ROUTER: Separador (Imagen vs Datos)",
        categoria: "B. Filtrado y Enrutamiento",
        color: "#eab308",
        resumen: "Separa automáticamente capturas de imagen (.png, .jpg, .bmp...) de archivos de datos RF (.s1p, .s2p, .prn, .txt, .csv).",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(12, 32, 150, 56, "📦 Par PNA", ".png + .s2p", "#64748b") +
            HELP_SVG_HELPER.arrow(162, 60, 212, 60, "#eab308") +
            HELP_SVG_HELPER.box(212, 24, 178, 72, "🖼️ SEPARADOR", "Por tipo de archivo", "#eab308", "#422006") +
            HELP_SVG_HELPER.arrow(390, 42, 460, 30, "#38bdf8") +
            HELP_SVG_HELPER.box(460, 8, 165, 44, "🖼️ Imágenes", ".png, .jpg...", "#38bdf8") +
            HELP_SVG_HELPER.arrow(390, 78, 460, 90, "#a855f7") +
            HELP_SVG_HELPER.box(460, 68, 165, 44, "📊 Datos RF", ".s2p, .prn, .txt", "#a855f7")
        ),
        ejemplo: {
            entrada: "2127.png y 2127.s2p",
            salida: "2127.png va a {NS}\\Graficos y 2127.s2p va a {NS}\\Mediciones."
        },
        campos: [
            ["Sin configuración", "Funciona de forma automática: conecta cada puerto de salida a un Destino distinto."]
        ],
        consejo: "Muy útil si quieres enviar los .txt/.prn al Generador de Word y las imágenes .png a otra carpeta."
    },

    TRANSFORM_EXTRACT: {
        titulo: "🏷️ EXTRAER: Variable {NS}",
        categoria: "C. Transformación",
        color: "#9333ea",
        resumen: "Extrae el Número de Serie ({NS}) de cada archivo y, en modo automático, comprueba que coincida con el nombre de su carpeta padre.",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(12, 32, 170, 56, "📁 2127 \\ 2127_S11", "Carpeta vs Archivo", "#64748b") +
            HELP_SVG_HELPER.arrow(182, 60, 232, 60, "#c084fc") +
            HELP_SVG_HELPER.box(232, 24, 178, 72, "🏷️ EXTRACTOR {NS}", "Valida coincidencia", "#9333ea", "#3b0764") +
            HELP_SVG_HELPER.arrow(410, 42, 465, 32, "#4ade80") +
            HELP_SVG_HELPER.box(465, 10, 162, 42, "✅ {NS} = 2127", "Coinciden", "#16a34a") +
            HELP_SVG_HELPER.arrow(410, 78, 465, 88, "#ef4444") +
            HELP_SVG_HELPER.box(465, 68, 162, 42, "❌ Marca _ERROR", "Si no coinciden", "#dc2626")
        ),
        ejemplo: {
            entrada: "Carpeta '2127' con archivo '2128_S11.png'",
            salida: "Detecta discrepancia y lo marca en rojo como ERROR (2128_S11_ERROR.png)."
        },
        campos: [
            ["¿De dónde obtener {NS}?", "Auto Validar (recomendado para AD/GAIN), Solo Carpeta o Solo Nombre Archivo."],
            ["Delimitador y Posición", "Carácter que separa los bloques del nombre (ej: '_') y qué trozo es el NS (0 = primero)."]
        ],
        consejo: "Usa 'Carpeta + Validar (_ERROR)' para detectar al vuelo si metiste por error un archivo de otra antena en la carpeta equivocada."
    },

    TRANSFORM_DATE: {
        titulo: "📅 FECHA: Modificador de {FECHA}",
        categoria: "C. Transformación",
        color: "#9333ea",
        resumen: "Define qué fecha se usará en la variable {FECHA} (la fecha real del archivo o la de hoy) y con qué formato (ddmmaa, aaaammdd, etc.).",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(15, 32, 160, 56, "🕒 Timestamp", "19/11/2026", "#64748b") +
            HELP_SVG_HELPER.arrow(175, 60, 230, 60, "#c084fc") +
            HELP_SVG_HELPER.box(230, 28, 175, 64, "📅 FORMATO FECHA", "DDMMYY / YYYYMMDD", "#9333ea", "#3b0764") +
            HELP_SVG_HELPER.arrow(405, 60, 462, 60, "#c084fc") +
            HELP_SVG_HELPER.box(462, 32, 162, 56, "🏷️ {FECHA}", "191126", "#c084fc")
        ),
        ejemplo: {
            entrada: "Archivo guardado el 19/11/2026 con formato DDMMYY",
            salida: "{FECHA} = '191126' (o '20261119' si eliges YYYYMMDD)."
        },
        campos: [
            ["Origen de {FECHA}", "Fecha real del archivo (respeta la fecha escrita en el nombre si ya trae una) o Fecha de Hoy."],
            ["Formato de Fecha", "Elige entre ddmmaa, ddmmaaaa, aaaammdd o dd-mm-aa."]
        ],
        consejo: "Si no añades este bloque, el sistema usa por defecto la fecha real del archivo en formato ddmmaa (ej: 191126)."
    },

    TRANSFORM_NAME: {
        titulo: "✏️ PLANTILLA: Constructor de Nombre Final",
        categoria: "C. Transformación",
        color: "#9333ea",
        resumen: "Construye el nombre definitivo de cada archivo combinando texto fijo con variables dinámicas ({NS}, {FECHA}, {REP}, {EXT}...).",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(12, 32, 160, 56, "📄 Original", "2127_191126.1.png", "#64748b") +
            HELP_SVG_HELPER.arrow(172, 60, 222, 60, "#c084fc") +
            HELP_SVG_HELPER.box(222, 24, 185, 72, "✏️ CONSTRUCTOR", "adapt_123_{NS}_{FECHA}", "#9333ea", "#3b0764") +
            HELP_SVG_HELPER.arrow(407, 60, 458, 60, "#4ade80") +
            HELP_SVG_HELPER.box(458, 28, 170, 64, "✨ Renombrado", "adapt_123_2127_191126.1.png", "#16a34a")
        ),
        ejemplo: {
            entrada: "Máscara: adapt_123456_{NS}_{FECHA}{EXT} (archivo con .1)",
            salida: "adapt_123456_2127_191126.1.png (conserva automáticamente el .1/.2)."
        },
        campos: [
            ["Variables rápidas", "Haz clic en los botones {NS}, {FECHA}, {TIPO}, {REP}, {ORIGINAL}, {EXT} para insertarlos."],
            ["Unificar en carpeta común", "Fuerza a que varios archivos (ej. L y R) compartan una misma subcarpeta ({NS}_{FECHA})."],
            ["Reglas opcionales por Carpeta", "Permite usar una máscara distinta si el archivo viene de AD o de GAIN sin usar un Router aparte."]
        ],
        consejo: "Si el archivo original tiene sufijo .1 o .2 (varias medidas el mismo día), se conserva automáticamente antes de la extensión."
    },

    OUTPUT_DEST: {
        titulo: "🎯 DESTINO: Ruta Final + Copiar / Mover",
        categoria: "D. Destino Final (Outputs)",
        color: "#16a34a",
        resumen: "Guarda o mueve los archivos ya renombrados en tu carpeta de destino definitiva, creando automáticamente las subcarpetas dinámicas.",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(12, 32, 160, 56, "✨ Renombrados", "adapt_2127_191126", "#c084fc") +
            HELP_SVG_HELPER.arrow(172, 60, 224, 60, "#4ade80") +
            HELP_SVG_HELPER.box(224, 24, 180, 72, "🎯 DESTINO", "Copiar / Mover + Política", "#16a34a", "#14532d") +
            HELP_SVG_HELPER.arrow(404, 60, 456, 60, "#4ade80") +
            HELP_SVG_HELPER.box(456, 26, 172, 68, "📁 2127 \\ AD \\ ...", "Estructura final", "#22c55e")
        ),
        ejemplo: {
            entrada: "Subcarpetas: {NS}\\{TIPO} | Acción: Mover | Si ya existe: Omitir",
            salida: "E:\\PASADOS\\2127\\AD\\adapt_123456_2127_191126\\adapt_123456_2127_191126.png"
        },
        campos: [
            ["Carpeta Raíz de Destino", "Directorio principal donde se almacenan todas las antenas procesadas."],
            ["Subcarpetas dinámicas", "Patrón de carpetas a crear (ej: {NS}\\{TIPO})."],
            ["Subcarpeta por cada par", "Agrupa el .png y .s2p que tengan el mismo nombre dentro de su propia subcarpeta."],
            ["Acción / Si ya existe", "Usa 'Mover' + 'Omitir' junto con el bloque Backup para dejar AD y GAIN limpios sin duplicar mediciones antiguas."]
        ],
        consejo: "Al usar 'Omitir' (SKIP), si vuelves a medir una antena otro día, solo mueve los archivos nuevos y respeta intactos los anteriores."
    },

    REPORT_DOCX: {
        titulo: "📄 INFORME: Generador de Word (.docx)",
        categoria: "D. Destino Final (Outputs)",
        color: "#16a34a",
        resumen: "Lee archivos de datos (.txt, .prn, .s2p), extrae valores por fila/columna y rellena automáticamente una plantilla de Word (.docx).",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(12, 32, 155, 56, "📊 Datos TXT", "Fila / Columna", "#64748b") +
            HELP_SVG_HELPER.arrow(167, 60, 220, 60, "#4ade80") +
            HELP_SVG_HELPER.box(220, 24, 185, 72, "📄 MOTOR WORD", "Inyecta etiquetas", "#16a34a", "#14532d") +
            HELP_SVG_HELPER.arrow(405, 60, 458, 60, "#38bdf8") +
            HELP_SVG_HELPER.box(458, 30, 170, 60, "📘 Informe .docx", "Informe_2127.docx", "#38bdf8")
        ),
        ejemplo: {
            entrada: "Plantilla con etiqueta CMB01 + archivo 2127.txt (Fila 12, Col 3)",
            salida: "Genera Informe_2127_191126.docx con el dato inyectado."
        },
        campos: [
            ["Ruta Plantilla Word", "Ruta completa al archivo .docx base con tus etiquetas."],
            ["Carpeta y Nombre Final", "Dónde guardar los informes y su máscara (ej: Informe_{NS}_{FECHA}.docx)."],
            ["Etiqueta ➔ Fila / Col", "Tabla de correspondencias entre cada etiqueta del Word y su posición en el TXT."]
        ],
        consejo: "Para informes complejos con vista previa en vivo, validación y pies de página XML, usa el módulo dedicado de Informes Word del Menú Principal."
    },

    NOTE_NODE: {
        titulo: "📝 NOTA / DOCUMENTACIÓN + Visor PDF",
        categoria: "E. Documentación y Notas",
        color: "#f59e0b",
        resumen: "Bloque flotante para escribir instrucciones, códigos de antena o adjuntar un PDF de procedimiento directamente dentro del perfil de flujo.",
        svg: HELP_SVG_HELPER.wrap(
            HELP_SVG_HELPER.box(35, 24, 175, 72, "📝 Nota en Lienzo", "Texto + Códigos L/R", "#f59e0b", "#451a03") +
            HELP_SVG_HELPER.arrow(210, 60, 265, 60, "#fbbf24") +
            HELP_SVG_HELPER.box(265, 24, 170, 72, "📄 PDF Adjunto", "Guardado en el perfil", "#fbbf24", "#451a03") +
            HELP_SVG_HELPER.arrow(435, 60, 485, 60, "#fbbf24") +
            HELP_SVG_HELPER.box(485, 24, 130, 72, "🔍 3 Vistas", "Min / Normal / Pop", "#f59e0b")
        ),
        ejemplo: {
            entrada: "No necesita cables: se guarda automáticamente con tu Perfil de Flujo.",
            salida: "Puedes minimizarla (🗕), redimensionarla o abrirla a pantalla completa (🔍) con el visor PDF."
        },
        campos: [
            ["Título y Texto", "Apuntes rápidos sobre las máscaras o reglas del equipo."],
            ["Ancho / Alto (px)", "Ajusta el tamaño de la tarjeta en el lienzo."],
            ["Importar PDF", "Incrusta un manual o procedimiento PDF para abrirlo en cualquier momento."]
        ],
        consejo: "Ideal para dejar apuntados los códigos de máscara (adapt_123456, GAIN_L...) junto al flujo para futuras tandas."
    }
};

// ============================================================================
// LÓGICA DEL MENÚ CONTEXTUAL DE LA PALETA Y POP-UP DE AYUDA
// ============================================================================
let _paletteCtxType = null;
let _currentHelpType = null;

function ocultarMenuPaleta() {
    const m = document.getElementById("paletteContextMenu");
    if (m) m.style.display = "none";
}

function obtenerPuertoSalidaDeNodo(nodo) {
    if (!nodo) return null;
    if (nodo.type === "ROUTER_FOLDER" || nodo.type === "ROUTER_TEXT") {
        const salidas = nodo.data?.salidas;
        if (Array.isArray(salidas) && salidas.length > 0 && salidas[0].port) {
            return salidas[0].port;
        }
        return "out_default";
    }
    const meta = typeof NODE_CATALOG !== "undefined" ? NODE_CATALOG[nodo.type] : null;
    if (meta && Array.isArray(meta.outs) && meta.outs.length > 0) {
        return meta.outs[0];
    }
    return null;
}

window.agregarYConectarDesdePaleta = (newType) => {
    if (typeof PNA_STATE === "undefined" || !Array.isArray(PNA_STATE.graph?.nodes)) {
        if (typeof agregarNodoDesdePaleta === "function") agregarNodoDesdePaleta(newType);
        return;
    }

    const selIds = Array.from(PNA_STATE.selectedNodes || []);
    const srcId = selIds.length ? selIds[selIds.length - 1] : null;
    const srcNode = srcId ? PNA_STATE.graph.nodes.find(n => n.id === srcId) : null;
    const destMeta = typeof NODE_CATALOG !== "undefined" ? NODE_CATALOG[newType] : null;
    const outPort = obtenerPuertoSalidaDeNodo(srcNode);

    if (!srcNode || !destMeta?.hasIn || !outPort) {
        agregarNodoDesdePaleta(newType);
        return;
    }

    const nuevoId = "node_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
    const nuevoNodo = {
        id: nuevoId,
        type: newType,
        x: Math.round(srcNode.x + 320),
        y: Math.round(srcNode.y),
        data: crearDatosPorDefectoNodo(newType)
    };

    PNA_STATE.graph.nodes.push(nuevoNodo);
    if (!Array.isArray(PNA_STATE.graph.edges)) PNA_STATE.graph.edges = [];
    PNA_STATE.graph.edges.push({
        id: "e_" + Date.now(),
        from: srcNode.id,
        outPort: outPort,
        to: nuevoId,
        inPort: "in"
    });

    PNA_STATE.selectedNodes.clear();
    PNA_STATE.selectedNodes.add(nuevoId);
    renderGraph();
    autoguardarGrafoActual();
};

window.abrirAyudaBloque = (type) => {
    const doc = PALETTE_HELP_DOCS[type];
    if (!doc) return;
    _currentHelpType = type;

    const header = document.getElementById("helpModalHeader");
    const titleEl = document.getElementById("helpModalTitle");
    const catEl = document.getElementById("helpModalCategory");
    const bodyEl = document.getElementById("helpModalBody");
    const backdrop = document.getElementById("helpNodeModalBackdrop");

    if (header) header.style.background = `linear-gradient(90deg, ${doc.color}, #0f172a)`;
    if (titleEl) titleEl.textContent = doc.titulo;
    if (catEl) catEl.textContent = doc.categoria;

    const camposHtml = (doc.campos || []).map(([k, v]) =>
        `<li><strong>${k}:</strong> ${v}</li>`
    ).join("");

    if (bodyEl) {
        bodyEl.innerHTML = `
            <p class="help-summary-text">${doc.resumen}</p>

            <div class="help-section-label">📊 ESQUEMA VISUAL DEL FLUJO</div>
            <div class="help-svg-box">${doc.svg}</div>

            <div class="help-section-label">🧪 EJEMPLO REAL (PNA / RF)</div>
            <div class="help-example-box">
                <div><span class="help-tag-in">ENTRADA</span><pre>${doc.ejemplo.entrada}</pre></div>
                <div><span class="help-tag-out">RESULTADO</span><pre>${doc.ejemplo.salida}</pre></div>
            </div>

            <div class="help-section-label">⚙️ QUÉ HACE CADA CAMPO</div>
            <ul class="help-fields-list">${camposHtml}</ul>

            <div class="help-tip-box">💡 <strong>Consejo práctico:</strong> ${doc.consejo}</div>
        `;
    }

    if (backdrop) backdrop.style.display = "flex";
};

window.cerrarAyudaBloque = () => {
    const backdrop = document.getElementById("helpNodeModalBackdrop");
    if (backdrop) backdrop.style.display = "none";
};

window.exportarAyudaActualAPdf = () => {
    const doc = PALETTE_HELP_DOCS[_currentHelpType];
    if (!doc) return;

    const camposHtml = (doc.campos || []).map(([k, v]) =>
        `<li style="margin-bottom:6px;"><strong>${k}:</strong> ${v}</li>`
    ).join("");

    const htmlPrint = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Guía RF-TRACE — ${doc.titulo}</title>
<style>
    @page { margin: 16mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 0; line-height: 1.5; }
    .banner { background: ${doc.color}; color: #fff; padding: 14px 18px; border-radius: 8px; margin-bottom: 16px; }
    .banner small { opacity: 0.88; font-size: 11px; text-transform: uppercase; letter-spacing: 0.6px; display: block; }
    .banner h1 { margin: 4px 0 0 0; font-size: 20px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px; color: #334155; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 4px; margin: 16px 0 8px 0; }
    .svg-box { background: #0f172a; padding: 12px; border-radius: 8px; }
    .ex-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; font-family: Consolas, monospace; font-size: 11.5px; }
    .ex-box pre { margin: 4px 0 10px 0; white-space: pre-wrap; font-family: inherit; }
    .tip { background: #ecfeff; border-left: 4px solid #06b6d4; padding: 10px 12px; border-radius: 4px; margin-top: 14px; font-size: 12.5px; }
    .footer { margin-top: 22px; font-size: 10px; color: #64748b; text-align: right; }
</style>
</head>
<body>
    <div class="banner">
        <small>RF-TRACE · Guía de Bloques PNA · ${doc.categoria}</small>
        <h1>${doc.titulo}</h1>
    </div>
    <p style="font-size:13.5px;">${doc.resumen}</p>
    <h2>Esquema Visual</h2>
    <div class="svg-box">${doc.svg}</div>
    <h2>Ejemplo Real (PNA / RF)</h2>
    <div class="ex-box">
        <strong>ENTRADA:</strong>
        <pre>${doc.ejemplo.entrada}</pre>
        <strong>RESULTADO:</strong>
        <pre style="margin-bottom:0;">${doc.ejemplo.salida}</pre>
    </div>
    <h2>Configuración de Campos</h2>
    <ul style="font-size:12.5px;padding-left:20px;">${camposHtml}</ul>
    <div class="tip"><strong>💡 Consejo práctico:</strong> ${doc.consejo}</div>
    <div class="footer">Generado desde RF-TRACE Pipeline Visual</div>
    <script>window.onload = () => { setTimeout(() => { window.print(); }, 180); };</script>
</body>
</html>`;

    const win = window.open("", "_blank", "width=860,height=780");
    if (!win) {
        alert("El navegador bloqueó la ventana emergente. Permite pop-ups en localhost para exportar a PDF.");
        return;
    }
    win.document.open();
    win.document.write(htmlPrint);
    win.document.close();
};

window.addEventListener("DOMContentLoaded", () => {
    const botonesPaleta = document.querySelectorAll(".palette-node-btn");
    botonesPaleta.forEach(btn => {
        const onclickAttr = btn.getAttribute("onclick") || "";
        const m = onclickAttr.match(/agregarNodoDesdePaleta\('([^']+)'\)/);
        if (!m) return;
        const nodeType = m[1];
        btn.title = "Clic izquierdo: Añadir · Clic derecho: Ayuda y opciones";

        btn.addEventListener("contextmenu", e => {
            e.preventDefault();
            e.stopPropagation();
            _paletteCtxType = nodeType;

            const canvasMenu = document.getElementById("nodeContextMenu");
            if (canvasMenu) canvasMenu.style.display = "none";

            const menu = document.getElementById("paletteContextMenu");
            if (!menu) return;

            // Deshabilitar "Añadir y conectar" si no aplica
            const btnConnect = document.getElementById("palCtxAddConnect");
            if (btnConnect && typeof PNA_STATE !== "undefined" && typeof NODE_CATALOG !== "undefined") {
                const selIds = Array.from(PNA_STATE.selectedNodes || []);
                const srcNode = selIds.length ? PNA_STATE.graph.nodes.find(n => n.id === selIds[selIds.length - 1]) : null;
                const puedeConectar = Boolean(srcNode && NODE_CATALOG[nodeType]?.hasIn && obtenerPuertoSalidaDeNodo(srcNode));
                btnConnect.style.opacity = puedeConectar ? "1" : "0.45";
                btnConnect.title = puedeConectar ? "Añade el bloque a la derecha del seleccionado y tira el cable" : "Selecciona primero un bloque con salida en el lienzo";
            }

            menu.style.display = "flex";
            const maxX = window.innerWidth - 245;
            const maxY = window.innerHeight - 130;
            menu.style.left = `${Math.min(e.clientX, maxX)}px`;
            menu.style.top = `${Math.min(e.clientY, maxY)}px`;
        });
    });

    const bind = (id, fn) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener("click", fn);
    };

    bind("palCtxHelp", () => {
        ocultarMenuPaleta();
        if (_paletteCtxType) abrirAyudaBloque(_paletteCtxType);
    });

    bind("palCtxAdd", () => {
        ocultarMenuPaleta();
        if (_paletteCtxType && typeof agregarNodoDesdePaleta === "function") {
            agregarNodoDesdePaleta(_paletteCtxType);
        }
    });

    bind("palCtxAddConnect", () => {
        ocultarMenuPaleta();
        if (_paletteCtxType) agregarYConectarDesdePaleta(_paletteCtxType);
    });

    const backdrop = document.getElementById("helpNodeModalBackdrop");
    if (backdrop) {
        backdrop.addEventListener("click", e => {
            if (e.target === backdrop) cerrarAyudaBloque();
        });
    }

    window.addEventListener("click", () => ocultarMenuPaleta());
    window.addEventListener("keydown", e => {
        if (e.key === "Escape") {
            ocultarMenuPaleta();
            cerrarAyudaBloque();
        }
    });
});