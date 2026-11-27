# Póliza Clara

Prototipo independiente para el reto de Pacífico: convierte una póliza pública en una guía móvil de una página (qué cubre, qué no cubre, condiciones decisivas y qué hacer), con cada afirmación enlazada a su página del PDF. No es un servicio de Pacífico Seguros ni usa su marca.

Documentos de partida: [PRD](docs/PRD.md), [arquitectura y ADR](docs/ADR.md), [guía visual](docs/GUIA-VISUAL.md) y [encargo de implementación](docs/PROMPT-IMPLEMENTACION.md).

## Estado de la entrega

| Entregable | Estado |
| - | - |
| Repositorio | https://github.com/LucioY250/reto-pacifico (privado; falta dar acceso al revisor) |
| Lint, typecheck, unitarias, build, E2E | En verde en local y en GitHub Actions (ver [Evidencia](#evidencia)) |
| Despliegue en Vercel (E01) | **Pendiente.** Ver [Pruebas pendientes](#pruebas-pendientes) |
| Propuesta de hasta 10 láminas (E04) | Fuera de este repositorio; no se hizo aquí |

## Cómo ejecutar

Requiere Node.js 22.18 o superior y pnpm.

```bash
pnpm install
pnpm dev                 # http://localhost:3000
pnpm check               # lint + typecheck + unitarias + build + E2E
pnpm exec playwright install chromium   # solo la primera vez, antes de los E2E
```

Otros comandos:

| Comando | Qué hace |
| - | - |
| `pnpm generar` | Ejecuta el análisis de las tres muestras y guarda sus revisiones en `data/` |
| `pnpm evidencia` | Corre los E2E y regenera capturas, tiempos e inventario de citas en `evidence/` |
| `node scripts/paginas.ts celu-seguro 2 4` | Muestra el texto leído de esas páginas, para auditar a mano |

Rutas: `/` es gestión; `/guia/{documento}/{revision}` es la guía del asegurado; `/guia/{documento}` solo redirige a la revisión compartible vigente.

## Interfaz

Cuatro pantallas:

| Pantalla | Ruta | Quién la usa |
| - | - | - |
| Gestión | `/` | El equipo que prepara la guía: elige la póliza, genera, revisa alertas y evidencias, ve la vista previa, comparte y evalúa o retira |
| Guía del asegurado | `/guia/{documento}/{revision}` | El cliente, desde el enlace de correo o WhatsApp, sin iniciar sesión |
| Fuente | `/guia/{documento}/{revision}/fuente/{cita}` | Cualquiera que toque una cita: el texto exacto del PDF y su página |
| Aviso | la misma URL de la guía | Lo que se ve si la revisión fue retirada o está bloqueada |

Todo cabe en una pantalla, sin desplazarse. En la guía, cada bloque (qué cubre, qué no cubre, condiciones, qué hacer) es una sola lista con separadores finos y la cifra clave al lado del título («Hasta S/ 5,000», «3 días», «Por verificar»). En escritorio se ven los cuatro bloques a la vez; en móvil son pestañas. Si un bloque no cabe, se muestran primero los datos pendientes y críticos y el resto queda en «Ver N más». Tocar una fila abre el detalle en una hoja inferior con sus citas.

La línea visual sigue el portal de Pacífico: logotipo oficial (el SVG del encabezado de pacifico.com.pe), fondo blanco, títulos en cian, botón principal magenta en cápsula y tipografía Roboto. No se usa la fuente Foco.

**Uso de la marca.** El logotipo de Pacífico se incluyó a pedido del usuario para presentar el prototipo en el reto. Los [términos de Pacífico](https://www.pacifico.com.pe/transparencia/terminos/) restringen el uso de sus signos distintivos sin autorización escrita, y la [guía visual](docs/GUIA-VISUAL.md) lo desaconsejaba. Antes de publicar el despliegue fuera del reto conviene confirmar esa autorización o volver a la marca propia.

## Cómo funciona

1. **Catálogo cerrado.** `corpus/manifest.json` fija los tres PDF con URL, SHA-256 y número de páginas. La API solo acepta un ID del catálogo, nunca un archivo ni una URL.
2. **Lectura.** PDF.js extrae texto nativo por página física, con posición. Se detectan dos columnas por su medianil y las filas de tabla por su franja vertical. No hay OCR: los tres PDF traen texto.
3. **Reglas.** `src/lib/specs/` declara, por documento, el inventario de hechos esperados y dónde debe estar cada uno (página, sección y fila). El motor (`src/lib/rules.ts`) localiza el texto, toma los valores del PDF y decide el estado:
   - **verificado**: el texto está donde se espera y los valores son coherentes;
   - **falta**: el documento trae el campo sin completar (`XXX`, `[MTOCUOTA]`, en blanco);
   - **conflicto**: dos fuentes del mismo documento no coinciden. Se muestran todas y no se elige ninguna.
4. **Bloqueo.** Si un hecho esperado no se localiza, un valor no tiene el formato esperado o una cita contiene datos identificatorios, la revisión nace bloqueada y no se puede compartir.
5. **Revisión inmutable.** El resultado se guarda como JSON en `data/revisions/`. El identificador de revisión sale de la huella del PDF más las versiones de esquema, lector, reglas y plantilla: mismo PDF y mismas versiones dan la misma revisión. Abrir una guía solo lee ese JSON.
6. **Estados de una revisión.** `demo` (compartible), `blocked` (fallo de integridad o evaluación crítica) y `withdrawn` (retirada). Una revisión bloqueada o retirada muestra un aviso con acceso al PDF original; no se reemplaza por otra en silencio.

No hay modelo de IA en tiempo de ejecución. Por tanto no hay tokens, costo de inferencia ni secretos que configurar.

**Esto es extracción preparada para tres documentos.** Los valores (montos, plazos, fechas) se leen del PDF en cada generación, pero la ubicación de cada hecho y la redacción de la guía están curadas a mano por documento. No analiza PDF arbitrarios.

## Fuentes

| Muestra | Archivo | SHA-256 | Páginas | Origen |
| - | - | - | - | - |
| Celu Seguro | `public/polizas/celu-seguro.pdf` | `da3c0100…dedaeb5` | 17 | Binario entregado por el usuario. La URL del PRD respondió 404 desde la VM: la correspondencia URL–archivo no está comprobada. |
| Protección de Tarjetas Plus | `public/polizas/proteccion-tarjetas-plus.pdf` | `2042741c…093d0fa` | 8 | [Certificado alojado por Pacífico](https://www.pacifico.com.pe/documents/28730/88332729/Poliza-Certificado%2BPT.pdf/726238fd-ad3f-5239-c253-cbc31f9ad57c), verificado por hash. **No es el PDF de viabcp.com que cita el PRD**: esa URL respondió 403 y no se comparó. |
| Efectivo Protegido | `public/polizas/efectivo-protegido.pdf` | `67d52a4c…0299ad5` | 10 | [URL del PRD](https://www.pacifico.com.pe/data/asset/blt24798eb1677d8ed4/6b05cdfb44ab1c660cd8a149/POLIZA_SIMPLIFICADA_-_Efectivo_Protegido.pdf), verificado por hash. |

Los hashes completos están en `corpus/manifest.json`. Una prueba unitaria falla si un archivo deja de coincidir.

## Auditoría del plan

Antes de programar se contrastaron PRD, ADR, guía visual y encargo contra los tres PDF. Lo que se encontró y cómo se resolvió:

### Contradicciones

| Hallazgo | Resolución |
| - | - |
| El PRD pide el certificado de Tarjetas de BCP; el archivo disponible es el alojado por Pacífico, y el encargo prohíbe hacerlo pasar por el otro. | Se usa el de Pacífico, declarado como tal en el manifiesto, en gestión y aquí. |
| El PRD pide mostrar la guía con el dato pendiente; el ADR dice que en producción no se publica una revisión con un dato crítico ambiguo. | La demo comparte la guía con el dato marcado «por verificar». El bloqueo de toda la revisión queda para fallos de integridad y evaluaciones críticas. En producción, un conflicto crítico debería bloquear hasta que Legal lo resuelva. |
| El PRD habla del conflicto de vigencia «entre las páginas 2 y 4»; el encargo, de tres fuentes. | El PDF tiene tres: p. 1 (21/02/2024 – 21/02/2024), p. 2 (21/02/2024 al 21/03/2024) y p. 4 (21/02/2023 – 21/03/2023). Se muestran las tres. |
| El ADR propone Neon/PostgreSQL y un LLM pequeño; ninguno está disponible en la VM y el encargo prohíbe contratar servicios. | JSON versionado y reglas deterministas, que el ADR admite como alternativa declarada. |
| El ADR modela un estado `not_applicable`; ninguna muestra lo necesita. | No se implementó. |
| El encargo pide reportar tokens y costo. | No aplica: no hubo llamadas a modelos en tiempo de ejecución. |

### Hallazgos en los PDF que el plan no preveía

- **Celu Seguro, carencia.** Las condiciones particulares (p. 3) cuentan los 25 días desde el inicio de vigencia; las generales (p. 7), desde la fecha de contratación. Se marca como conflicto, y la guía no calcula cuándo termina.
- **Tarjetas, causas en transferencias.** El certificado (p. 1) incluye el hurto; el resumen informativo (p. 6) no lo menciona. Se marca como conflicto.
- **Tarjetas, cancelación.** El certificado (p. 3) dice que el seguro queda resuelto cuando la aseguradora recibe la solicitud; el resumen (p. 7) pide 30 días de anticipación. Se marca como conflicto.
- **Tarjetas, campos del modelo.** La prima (`[MTOCUOTA]`) y la fecha de inicio están sin completar. Se marcan como pendientes.
- **Tarjetas, numeración.** La página física 4 lleva impresa la etiqueta «3/7», igual que la 3. Las citas usan la página física y muestran la etiqueta impresa.
- **Efectivo, más campos vacíos de los previstos.** Además de zona, suma y primas: horario, cobertura marcada, horas cubiertas tras el retiro (`xx (xx)`) y vigencia (`00:00`).
- **Celu Seguro, datos identificatorios.** La carta de la p. 1 lleva un nombre propio. Ninguna cita lo incluye; una regla y una prueba lo impiden.

El PRD esperaba dos alertas (R05). Las dos están; las demás son adicionales y reales.

### Riesgos

| Riesgo | Mitigación actual |
| - | - |
| Una heurística de columnas o filas asocia un monto a otra cobertura. | Cada fila exige exactamente un monto en su franja; si no, la revisión se bloquea. La matriz esperada fija monto y página por cobertura. |
| Coincidir texto no prueba que el sentido sea el mismo. | La redacción de la guía es manual y revisable. Las comprobaciones son mecánicas; una persona debe validar el sentido. |
| Redistribuir los PDF en un despliegue público. | Son documentos públicos de muestra; el de Celu trae un nombre propio en la carta. Conviene confirmar con el evaluador antes de desplegar. |
| Gestión no tiene autenticación. | Aceptable en local. En un despliegue de solo lectura no hay escritura. En piloto requiere SSO y roles. |

### Criterios sin prueba automática

| Criterio | Por qué | Qué queda |
| - | - | - |
| R01 y E01: recorrido en Vercel desde incógnito | No hay despliegue | Repetir los tres recorridos sobre la URL pública |
| R04: «el enlace abre el apartado correcto» en un celular real | El visor de PDF de cada móvil decide si respeta `#page=N` | La página de fuente muestra la cita y el número de página; comprobar el salto a mano en Android e iOS |
| Comprensión en menos de 60 s y demás métricas de negocio | Requieren personas y línea base | Fuera de la demo, como indica el PRD |
| Meta de 99 % de exactitud | Exige un corpus independiente y representativo | No se declara con tres PDF |
| Lector de pantalla y zoom | Solo se automatizó axe, foco y desbordamiento | Revisión manual con VoiceOver o TalkBack |

## Evidencia

Todo se ejecutó en local sobre `next start`, con Chromium sin interfaz a 360 × 740 px y el almacén vacío al empezar.

| Comprobación | Resultado |
| - | - |
| `pnpm lint` | Sin errores |
| `pnpm typecheck` | Sin errores |
| `pnpm test:unit` | 26 de 26 |
| `pnpm build` | Correcto, sin avisos |
| `pnpm test:e2e` | 12 de 12 |
| `fe-verify` (4 rutas, móvil y escritorio) | PASS |
| Detector de diseño de Impeccable | Sin hallazgos |

| Requisito | Qué se comprobó | Dónde |
| - | - | - |
| R01 | 3 de 3 muestras: elegir, generar, revisar y abrir la URL directa desde otra sesión sin estado; recargar conserva la revisión | `tests/e2e/01-recorrido.spec.ts`, `evidence/capturas/*-gestion.png` y `*-guia.png` |
| R02 | Los cuatro bloques con contenido, «Qué hacer» mueve el foco al bloque, detalle y PDF a un toque. Ninguna pantalla exige desplazarse a 360 × 740, 320 × 640 ni 1440 × 900: la prueba mide la página y cada panel | Mismo archivo |
| R03 | 98 afirmaciones (31 + 41 + 26) coinciden en estado, páginas y datos con la matriz esperada. La revisión independiente encontró 2 errores críticos y 3 omisiones en la primera versión; están corregidos (ver [Revisión independiente](#revisión-independiente)) | [`evidence/matriz-esperado-observado.md`](evidence/matriz-esperado-observado.md) |
| R04 | Todas las afirmaciones tienen cita; cada enlace abre su fuente con la cita literal y el número de página; cada cita existe como fragmento en esa página física del PDF | `evidence/citas.json`, `tests/unit/pipeline.test.ts` |
| R05 | Conflicto de vigencia en Celu, faltantes en Efectivo y límites por fila en Tarjetas | `evidence/capturas/celu-seguro-fuente.png` y la matriz |
| R06 | 2 vistas previas por muestra con el mismo enlace exacto; 6 aperturas correctas; sin campos de contacto ni solicitudes a terceros | `evidence/capturas/*-canales.png` |
| R07 | Tiempo medido en las 3 muestras y error recuperable al alterar el PDF en disco | `evidence/tiempos.json`, `evidence/capturas/error-recuperable.png` |

Tiempos medidos (una corrida, no son una línea base):

| Muestra | Hasta ver la guía | Servidor |
| - | - | - |
| Celu Seguro (17 pág.) | 0,35 s | 224 ms, de los cuales 207 ms son lectura del PDF |
| Protección de Tarjetas Plus (8 pág.) | 0,25 s | 82 ms |
| Efectivo Protegido (10 pág.) | 0,25 s | 79 ms |

Pruebas negativas E2E: revisión bloqueada por una evaluación crítica (desde gestión, desde el enlace directo, tras recargar y desde la ruta estable), revisión retirada, cita de otra revisión o de otro documento, IDs fuera del catálogo, y ausencia de datos identificatorios y secretos en interfaz, API y artefactos.

## Defensas añadidas

| Fallo que previene | Defensa |
| - | - |
| Servir un PDF distinto al registrado | Verificación de SHA-256 antes de leer; prueba unitaria |
| Omitir un dato esperado sin avisar | Inventario por documento: lo no localizado bloquea la revisión |
| Afirmar un dato en conflicto o vacío | Estados `conflict` y `missing`; prueba de que un pendiente nunca contiene un monto ni una fecha |
| Heredar el límite de otra cobertura | Fila delimitada por geometría, con un solo monto permitido |
| Tomar una frase fuera de su sección | Ventanas `after`/`before` (por ejemplo, dentro de «Exclusiones») |
| Copiar datos identificatorios | Lista de patrones que bloquea la revisión; prueba E2E sobre interfaz y artefactos |
| Resolver una cita contra otra revisión | El ID de evidencia incluye la revisión; se resuelve solo dentro del JSON de la URL |
| Reescribir una revisión ya compartida | Escritura con `wx` (falla si existe) y comparación de huella de contenido |
| Que el código y las revisiones versionadas diverjan | Prueba unitaria que compara la salida actual con `data/`; el CI falla si `data/` cambia |
| Datos mal formados | Esquemas zod en manifiesto, revisiones, eventos y cuerpos de la API |
| Importar disco o pipeline desde el cliente | Regla `no-restricted-imports` para `src/components` |
| Mostrar «lista» una revisión bloqueada | Mensaje según estado; regresión E2E (defecto encontrado durante las pruebas) |
| Servir un JSON de revisión editado a mano | La huella de contenido se recalcula en cada lectura |
| Error 500 si dos personas generan a la vez | Publicación atómica; la segunda solicitud reutiliza la revisión |
| Cita que apunta a otra fuente de la misma afirmación | El E2E compara, enlace por enlace, la cita literal y la página con la revisión |

## Límites

- **Solo tres documentos, con extracción curada.** Un PDF nuevo requiere escribir su especificación.
- **Sin base de datos.** Revisiones y eventos son archivos JSON. En Vercel el disco es de solo lectura: allí se puede generar y leer las revisiones versionadas, pero no evaluar ni retirar.
- **Sin modelo de IA, OCR ni analizador de tablas externo.** No se comparó ningún proveedor del benchmark del ADR.
- **Sin autenticación ni aprobaciones.** La evaluación registra lo que observó quien revisa; no es una aprobación de Legal ni de Cumplimiento.
- **Sin envíos.** Correo y WhatsApp son vistas previas.
- **Solo Chromium** en las pruebas automáticas, y sin tema oscuro.
- **El estado bloqueada o retirada vive en `data/events.jsonl`.** Si ese archivo se pierde o se despliega sin actualizar, la revisión vuelve a verse como válida. Con base de datos sería una columna de la revisión.
- **«Verificado» significa que la cita está donde se espera, no que la paráfrasis sea fiel.** La redacción es manual; los errores que encontró la revisión independiente estaban ahí, no en la extracción.
- **La detección de datos identificatorios es por patrones** (correo, DNI, IMEI, número de póliza). No reconoce nombres propios; lo cubre una lista en el E2E.
- **Una revisión bloqueada no se desbloquea.** Hay que cambiar reglas o plantilla, lo que crea otra revisión.
- **No hay PDF descargable de la guía** (el encargo lo marca como opcional).

## Pruebas pendientes

1. **Despliegue en Vercel.** La sesión de Vercel de la VM pertenece a la cuenta `taoboy`, con los equipos Yalo, Proper y The AI Office. No se desplegó porque no está claro que alguno sea el espacio personal donde debe vivir este prototipo. Falta decidir el destino y repetir R01 sobre la URL pública.
2. **Acceso del revisor al repositorio** (E02): hoy es privado.
3. **Comparar el PDF de Tarjetas con el de viabcp.com** y confirmar la URL de Celu Seguro.
4. **Segunda revisión humana de la matriz esperada.**
5. **Salto a página del PDF en móviles reales**, lector de pantalla y zoom.

## Uso de IA

- **En el producto:** ninguno. La guía sale de reglas deterministas sobre el texto del PDF.
- **En la construcción:** el código, las especificaciones de hechos, la matriz esperada, las pruebas y este README se escribieron con Claude Code (modelo Claude Fable 5.2), a partir del PRD, el ADR y la lectura de los tres PDF. Una segunda instancia del mismo modelo, sin acceso a la conversación, auditó la fidelidad de las guías contra los PDF y el código; sus hallazgos están en [Revisión independiente](#revisión-independiente). La matriz esperada y las especificaciones tienen el mismo autor: por eso falta una revisión humana.

## Revisión independiente

Una segunda instancia del modelo, sin acceso a la conversación de desarrollo, leyó los tres PDF completos y contrastó las 79 afirmaciones de la primera versión. Sus hallazgos se registraron como evaluaciones en la propia aplicación (`data/events.jsonl`), y por eso las revisiones de la primera versión quedaron así:

| Muestra | Revisión v1 | Estado | Revisión vigente |
| - | - | - | - |
| Celu Seguro | `r8ef0f43037` | Bloqueada por 2 evaluaciones críticas | `r67107c2e72` |
| Efectivo Protegido | `reb89627a3b` | Bloqueada por 2 evaluaciones críticas | `r2256c0f994` |
| Protección de Tarjetas Plus | `r345d2911be` | Retirada tras 3 observaciones | `r2d02745146` |

Sirven además para ver los avisos de «en revisión» y «retirada» desde un enlace directo.

| Hallazgo | Gravedad | Resolución |
| - | - | - |
| Celu: la guía afirmaba que el plazo del aviso corre «desde que te enteras»; el PDF no lo precisa | Crítica | Corregido: la guía dice que el documento no lo precisa |
| Efectivo: la exclusión del vehículo se redactó como «roban el vehículo»; el PDF dice «el robo se produce al vehículo» | Crítica | Corregido |
| Celu y Efectivo: faltaba la suspensión de cobertura por falta de pago | Crítica (omisión) | Añadido como condición crítica |
| Tarjetas: se mostraban 8 de 13 exclusiones sin avisar | Crítica a criterio | Añadidas las 5 restantes |
| Tarjetas: frase añadida sobre límites, condición faltante en arrepentimiento e inicio de cobertura | Menor | Corregido |
| Omisiones menores: término de cobertura, renovación, cancelación, devolución de lo pagado, silencio positivo, voucher, otros seguros | Menor | Añadidas en condiciones o detalle |
| Una revisión editada a mano se servía; dos generaciones simultáneas podían fallar | Menor (código) | Corregido |
| Pruebas de citas que no comprobaban contigüidad ni la cita enlazada | Menor (pruebas) | Reforzadas |
| Sin autenticación en evaluación y retiro; estado solo en el registro de eventos; nombres propios fuera de los patrones | Menor | Documentado en [Límites](#límites) |

No se añadieron, por alcance de una guía de una página: nulidad, modificaciones de contrato durante la vigencia, agravación del riesgo y solución de controversias. La guía lo advierte en el pie.

Límite de esta revisión: usó el mismo lector PDF.js que el proyecto, así que no detectaría un error de extracción compartido. No sustituye a una revisión humana.

## Veredicto sobre el plan

**Para tres PDF con texto nativo y una exigencia de cero errores críticos, la ruta elegida es la correcta:** lectura con PDF.js, reglas deterministas y plantilla fija. Un modelo en el camino crítico habría añadido variabilidad sin resolver nada que aquí fallara.

Lo que la construcción enseñó y el plan no anticipaba: **el riesgo no estuvo en leer el PDF, sino en parafrasearlo y en decidir qué incluir.** La extracción acertó todos los montos, plazos y páginas; los errores críticos fueron de redacción manual y de omisión. Por eso la mejora con más retorno no es un mejor analizador, sino un segundo lector de la paráfrasis.

Lo que no escala es escribir a mano 30 a 40 especificaciones por documento. Para más productos:

| Opción | Qué aporta | Veredicto |
| - | - | - |
| Mantener PDF.js como lector principal | Página física y posición, sin costo ni envío de datos | Mantener |
| Modelo pequeño con salida estructurada que propone hechos citando bloques existentes, validado por las mismas reglas | Quita el trabajo manual de localizar hechos en documentos nuevos | Es el siguiente paso, tal como propone el ADR-02. El modelo propone; reglas y personas deciden |
| Segunda lectura automática de cada paráfrasis contra su cita, más revisión humana | Ataca el tipo de error que sí ocurrió | Añadir antes que cualquier analizador |
| [OpenDataLoader PDF](https://github.com/opendataloader-project/opendataloader-pdf) | Apache-2.0, paquete para Node, cajas y número de página, sin GPU; requiere Java 11 | Mejor candidato de código abierto para este stack, solo como respaldo cuando una tabla no se asocia bien |
| [Docling](https://github.com/docling-project/docling) | MIT, ejecución local, buen análisis de tablas y layout; solo Python | Alternativa sólida si se acepta un servicio aparte en Python |
| [Marker](https://github.com/datalab-to/marker) | Buena conversión, pero los pesos del modelo restringen el uso comercial por encima de USD 5 millones de ingresos | Descartar para una aseguradora sin licencia comercial |
| [MinerU](https://github.com/opendatalab/MinerU) | Licencia propia con condiciones adicionales; solo Python | Sin ventaja clara frente a Docling |
| Jev de TypeSafe con un analizador | Jev responde preguntas tipadas (elección, puntaje, caja) sobre texto, JSON o imágenes. No genera texto ni extrae campos libres, y su documentación no menciona entrada PDF. Es una API cerrada de pago | No reemplaza al extractor ni a las reglas. Puede clasificar bloques ya leídos («¿es una exclusión?», «¿requiere revisión?») a bajo costo. Evaluarlo solo cuando haya un volumen de clasificación que medir, y tras revisar su política de retención |
| PDF completo a un modelo multimodal | Menos integración | Solo como comparación; exige revalidar cada cita y envía todo el documento a un tercero |

Lo que quitaría del plan para una demo: PostgreSQL, cola y respuesta 202. Con generación de menos de medio segundo no aportan nada todavía.

Las licencias y capacidades de la tabla se tomaron de la documentación pública de cada proyecto el 27/11/2026. Ninguna de estas herramientas se ejecutó sobre el corpus.
