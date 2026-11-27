**Objetivo del prototipo.** Transformar una póliza pública seleccionada en una guía móvil de una página con fuentes verificables, accesible desde un enlace directo. La guía permite distinguir qué cubre, qué queda fuera y qué hacer ante un incidente.

# Problema

Quien compra un seguro embebido rara vez fue a buscarlo. Después de la compra necesita saber en su celular qué le cubre, qué queda fuera y qué debe hacer si pasa algo. La guía tiene que ayudarlo a actuar sin cambiar el sentido del contrato.

# Supuestos y alcance

Tres documentos públicos fijos y un mismo esquema de salida. La demo orienta con datos de una muestra; no determina si el siniestro de una persona está cubierto. Sin autenticación del asegurado, documentos privados, envíos reales ni publicación operativa. El alcance prioriza tres guías completas y verificables.

# Flujo crítico

1. **Vista de gestión.** El evaluador elige una de las tres muestras públicas y pulsa **Generar guía**. La pantalla devuelve el resultado para esa muestra y permite revisar sus citas y alertas. Mostrar un mensaje claro si no se puede generar; nunca devolver la guía de otra póliza. No se requiere carga de archivos propios.

2. **Vista del asegurado.** Una URL estable por muestra abre directamente la guía, sin registro ni paso por gestión. La primera página muestra **qué cubre**, **qué no cubre**, las **condiciones, montos y plazos que cambian la respuesta**, y un botón **Qué hacer** que lleva al primer paso. Desde ahí se puede abrir el detalle y el PDF original.

3. **Evidencia y alertas.** Ambas vistas vinculan cada afirmación importante a su página o cláusula. Gestión muestra las fuentes que discrepan; la guía marca el dato como pendiente junto a la condición afectada, sin afirmar una vigencia, monto ni cobertura que el texto no respalda. Las partes verificables siguen visibles.

**Por qué así.** El asegurado entra a la información, no a un formulario de carga. Se usa una sola estructura de guía para las tres muestras y se cambia el contenido según las condiciones de cada documento. Legal resuelve interpretaciones dudosas y Cumplimiento valida antes del uso en producción; sus flujos internos no forman parte de esta demo.

# Canales

**Demo:** mostrar vistas previas de correo y WhatsApp, ambas con un enlace funcional a la guía exacta. No pedir teléfonos o correos ni implementar envíos.

**Producción:** validar email y WhatsApp como canales de distribución. Según [OSIPTEL, Erestel 2025](https://www.osiptel.gob.pe/portal-del-usuario/noticias/erestel-2025-cu%C3%A1les-son-las-herramientas-y-servicios-digitales-que-m%C3%A1s-usan-los-peruanos/), el 98,6% de quienes usaron mensajería instantánea utilizó WhatsApp. Eso respalda probar el canal, no asumir que el asegurado lo prefiere para su póliza. El [IPID probado por EIOPA con consumidores](https://www.eiopa.europa.eu/system/files/2019-07/ipid_consumer_testing_and_design_work_final.pdf) inspira la estructura; era un documento previo a la compra. Aquí el foco es actuar después de comprar.

# Tres documentos para probar el flujo

- [Celu Seguro](https://www.pacifico.com.pe/documents/28730/148557479/POLIZA%2BCELU%2BSEGURO.pdf/38df724d-9c5a-0c3a-3e1367173c7e). Separar prima, suma asegurada, deducible e indemnización. Mostrar la carencia y el conflicto de inicio de vigencia entre las páginas 2 y 4. La pérdida o extravío está excluida. El aviso a la aseguradora y la denuncia policial tienen disparadores distintos: enterarse del hecho frente a que ocurra.

- [Protección de Tarjetas Plus](https://www.viabcp.com/wcm/connect/4f2bdac6-bf39-4754-9d1b-c072bbaffb06/CERTIFICADO%2BSPT.pdf?CVID=pPDKTSh\&MOD=AJPERES\&attachment=false\&id=1773414491683). Mantener los montos, plazos y condiciones asociados a su cobertura. No aplicar a todo el plan el límite de una cobertura.

- [Efectivo Protegido](https://www.pacifico.com.pe/data/asset/blt24798eb1677d8ed4/6b05cdfb44ab1c660cd8a149/POLIZA_SIMPLIFICADA_-_Efectivo_Protegido.pdf). Detectar valores sin completar en el modelo, como zona o suma. Remitir al certificado o condiciones particulares; no inferir un monto ni copiarlo de otro producto.

# Requisitos y criterios de aceptación

**Estado inicial: todos pendientes de verificar en el nuevo prototipo.** Los criterios son umbrales de aceptación, no resultados de la demo previa.

| ID | Requisito y umbral | Método | Evidencia |
| - | - | - | - |
| R01 | Flujo móvil: **3/3** muestras permiten elegir, generar, revisar y abrir la URL directa correcta sin ayuda ni inicio de sesión. | Recorrido por velocidad normal desde incógnito, ancho 360 px, en Vercel; recargar la URL y confirmar identidad. | Registro de 3 recorridos, URLs y capturas. |
| R02 | UX: **100%** de los bloques requeridos por muestra: cobertura, exclusiones, condiciones decisivas y Qué hacer; detalle y original a un toque, sin scroll horizontal a 360 px. Un faltante se indica, no desaparece. | Revisar los 3 resultados y accionar ambos enlaces y el CTA desde celular. | Checklist por muestra y capturas. |
| R03 | Fidelidad: **100%** de datos críticos del inventario esperado y **0** errores críticos en las 3 muestras; monto y moneda, unidad y disparador, límite por cobertura y excepciones quedan juntos. | Contrastar guía contra matriz esperada extraída de los PDF. Segunda revisión cuando sea posible. | Matriz esperado–observado con página y veredicto. |
| R04 | Trazabilidad: **100%** de afirmaciones que cambian una decisión tienen enlace y se auditan; el enlace abre el apartado correcto. | Abrir manualmente todas las citas materiales. Excluir notas de interfaz del denominador. | Inventario de citas, destino y resultado. |
| R05 | Alertas: **2/2** esperadas (conflicto Celu y faltante Efectivo); no resolver ni completar sin fuente. En Tarjetas no se hereda el límite de otra cobertura. | Comparar ambas páginas en Celu, revisar los campos sin completar en Efectivo y contrastar límites por cobertura en Tarjetas. | Captura de cada alerta y fila Tarjetas en la matriz. |
| R06 | Canales: **2/2** vistas previas por muestra (email y WhatsApp) abren la misma guía exacta. **0** envíos reales. | Probar ambos enlaces con cada muestra y confirmar que no se piden datos de contacto. | 6 clics registrados y capturas de previsualización. |
| R07 | Generación: medir tiempo en **3/3** muestras y mostrar error recuperable si no hay resultado. Sin umbral de latencia hasta tener línea base. | Cronometrar desde Generar hasta la guía visible; simular un fallo y comprobar que no aparece otra póliza. | Tabla con segundos por PDF, condiciones de prueba y captura del error. |

**Cierre de la demo:** R01–R06 pasan, R07 tiene medición en las tres muestras y se verifica el estado de error. Medir comprensión es un objetivo de producto separado.

# Cómo medirlo

**En la demo se comprueban recorrido, fidelidad y trazabilidad.** Las metas de impacto son hipótesis. Las líneas base todavía no se han medido.

Benchmark principal: [cartilla de Celu Seguro de Pacífico](https://www.pacifico.com.pe/documents/28730/148557479/Cartilla%2BInformativa%2BSeguro%2BCeluSeguro.pdf/c9711d30-52af-1c63-284e-9002de15d9ea). Comparar **acierto en ambos casos y tiempo** con las mismas preguntas, alternando el orden. Si las versiones difieren, usar solo casos cuya condición coincida o el PDF de la misma revisión. Separar la prueba de comprensión de la auditoría de fidelidad: contrastar cifras, plazos, citas, conflictos y faltantes directamente con cada PDF.

## Métricas de negocio

| Indicador | Cálculo | Línea base | Meta propuesta | Fuente y período |
| - | - | - | - | - |
| Comprensión en menos de 60 s | Personas que aciertan un caso cubierto y uno excluido sin ayuda en menos de 60 s / personas que iniciaron la prueba. | Pendiente: cartilla de la misma revisión. | **Al menos 8 de 10**. Reportar también mediana de tiempo de quienes acertaron. | Respuestas y cronómetro por participante; prueba comparativa inicial. |
| Orientación para actuar | Personas que identifican el primer paso correcto sin ayuda / personas que reciben el escenario. | Pendiente: cartilla de la misma revisión. | **+15 puntos porcentuales**, hipótesis. | Guion y respuestas; prueba inicial y repetición en piloto. |
| Eficiencia de revisión | Mediana de minutos-persona acumulados por revisión aprobada, desde borrador hasta aprobación, incluyendo retrabajo y excluyendo espera sin actividad. | Pendiente: flujo actual, con revisiones de complejidad similar. | **−30%**, hipótesis. | Bitácora de tiempo por rol y revisión; línea base días 1–30 y comparación en piloto interno. |
| Consultas de aclaración | Contactos etiquetados por dudas de cobertura, exclusión o pasos / pólizas activas de la cohorte × 1.000. | Pendiente: cohorte comparable, misma ventana y definición. | **−10% relativo**, exploratorio. | CRM y cartera en ventanas de 30 días; segmentar por canal y producto. Una diferencia observada no prueba causalidad. |
| Fidelidad crítica | Afirmaciones críticas incorrectas / afirmaciones críticas auditadas. Incluir cobertura, exclusión, montos y plazos; registrar el denominador. | Pendiente: auditar cartilla y demo por separado. | **0 errores críticos en la muestra**. Un error detiene la salida hasta corregirlo. | Contraste documentado con PDF o expediente aplicable; antes de liberar cada revisión y durante el piloto. |
| Acceso por canal | Personas con clic único / mensajes entregados, por canal. | Pendiente: no hay envíos en demo. | Sin umbral inicial; diagnóstico, no comprensión. | Eventos de entrega y clic en ventanas de 30 días del piloto. |

**Plan 30/60/90.** Días 1–30: acordar definiciones y levantar líneas base. Días 31–60: probar comprensión y eficiencia internamente y auditar toda la guía. Días 61–90: comparar cohortes de un socio, por canal y producto. No ampliar el piloto si aparece un error crítico o si la muestra no permite evaluar las metas.

# Construcción y entrega

**Secuencia de construcción y verificación.** Definir los resultados esperados de las tres muestras, implementar la generación y la guía móvil, incorporar citas, alertas y vistas previas de canales, y verificar los recorridos en Vercel desde una sesión limpia. La entrega incluye el prototipo, un repositorio accesible y un README que documenta ejecución, fuentes, alcance y uso de IA.

# Checklist de entrega

| ID | Umbral | Método y evidencia |
| - | - | - |
| E01 | **1/1** enlace Vercel abre sin cuenta y las tres guías pasan R01. | Abrir desde incógnito, guardar URL y evidencias R01. |
| E02 | **1/1** enlace a repositorio accesible para el revisor y README con **4/4**: cómo ejecutar, fuentes, alcance/límites y uso real de IA. | Abrir sin sesión si es público o confirmar permiso del revisor si es privado; probar instrucciones en copia limpia. Guardar enlace y commit. |
| E03 | **3/3** pruebas con resultados reales, capturas y matriz de auditoría. | Revisar cobertura de R01–R07 y anotar cualquier fallo. Guardar evidencia junto al commit entregado. |
| E04 | **1/1** propuesta de hasta 10 páginas o láminas, cubre problema, alternativa, arquitectura, riesgos, métricas y paso a producción. | Contar páginas y marcar los seis puntos antes de adjuntar. |

**Decisión técnica posterior al flujo.** Empezar por texto nativo; OCR solo si el PDF es escaneado o pierde información necesaria. Si la demo usa datos curados o extracción preparada, declararlo en README y no presentarlo como análisis de PDFs arbitrarios. Quedan fuera: envíos reales, publicación operativa, integraciones con socios, personalización y subrayado del original. La arquitectura de componentes va después de cerrar el flujo.

# Preguntas abiertas

- ¿Qué cartilla coincide con la revisión del expediente de Celu Seguro? Confirmarlo antes de medir.

- ¿Qué campos críticos faltan en cada documento y qué decisiones del cliente cambian? Cerrar la matriz esperada antes de programar.

- ¿Qué método de extracción preserva la fidelidad de los datos y las citas en las muestras? Documentar cualquier preparación previa del contenido.

- ¿Qué canal recupera mejor la guía cuando el cliente perdió su dispositivo? Validarlo en piloto, sin asumir preferencia.

Estructura basada en la [guía de PRD de Atlassian](https://www.atlassian.com/agile/product-management/requirements).
