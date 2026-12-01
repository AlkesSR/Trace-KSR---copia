import docx

coordenadas_txt = {
    "CMB01": (14, 2),  # Buscará en la Fila 15, Columna 3
    "CMB02": (15, 2),  # Buscará en la Fila 16, Columna 3
    "FREQ_MAX": (20, 1) # Buscará en la Fila 21, Columna 2
}

def leer_datos_por_coordenadas(ruta_txt, mapa_coordenadas):
    datos_extraidos = {}
    with open(ruta_txt, "r", encoding="utf-8") as archivo:
        lineas = archivo.readlines()
    
    for etiqueta, (idx_fila, idx_columna) in mapa_coordenadas.items():
        try:
            linea_texto = lineas[idx_fila]
            columnas = linea_texto.split() 
            datos_extraidos[etiqueta] = columnas[idx_columna]
        except IndexError:
            datos_extraidos[etiqueta] = "ERROR_COORD"
            
    return datos_extraidos

def inyectar_en_word(ruta_plantilla, ruta_salida, datos_a_reemplazar):
    doc = docx.Document(ruta_plantilla)
    
    for parrafo in doc.paragraphs:
        for etiqueta, valor in datos_a_reemplazar.items():
            if etiqueta in parrafo.text:
                parrafo.text = parrafo.text.replace(etiqueta, valor)
                
    for tabla in doc.tables:
        for fila in tabla.rows:
            for celda in fila.cells:
                for parrafo in celda.paragraphs:
                    for etiqueta, valor in datos_a_reemplazar.items():
                        if etiqueta in parrafo.text:
                            parrafo.text = parrafo.text.replace(etiqueta, valor)
                            
    doc.save(ruta_salida)
    print(f"✅ Informe generado: {ruta_salida}")

# --- EJECUCIÓN REAL DE LA PRUEBA ---
print("1. Extrayendo datos del TXT...")
valores_listos = leer_datos_por_coordenadas("medicion_prueba.txt", coordenadas_txt)
print("Datos encontrados:", valores_listos)

print("2. Generando Word...")
inyectar_en_word("plantilla_prueba.docx", "informe_final_generado.docx", valores_listos)