# Póliza Clara · Evidencia y detalle técnico

Resumen en el [README](../README.md).

Prototipo independiente para el reto de Pacífico: convierte una póliza pública en una guía móvil de una página (qué cubre, qué no cubre, condiciones decisivas y qué hacer), con cada afirmación enlazada a su página del PDF. No es un servicio de Pacífico Seguros ni usa su marca.

**Propuesta (E04):** [docs/PROPUESTA.md](PROPUESTA.md), con diagramas para láminas en `docs/arquitectura/` (fuente Mermaid, render con [Pele](https://pele.run): `pnpm diagramas`).

Documentos de partida: [PRD](PRD.md), [arquitectura y ADR](ADR.md), [guía visual](GUIA-VISUAL.md) y [encargo de implementación](PROMPT-IMPLEMENTACION.md).

## Estado de la entrega

| Entregable | Estado |
| - | - |
| Recorrido del reto: elegir o adjuntar → generar con IA → leer la guía | Hecho y probado (E2E en móvil desde sesión limpia) |
| Generación real con IA | Hecha: ver [Evidencia de generación real](#evidencia-de-generación-real) |
| OCR por página (LlamaParse) | Hecho y probado con el servicio real (ver `evidence/lectura-real.md`) |
| Despliegue en Vercel (E01) | **https://poliza-clara-seven.vercel.app**: abre sin cuenta; claves como secretos del servidor; guías nuevas en Runtime Cache (Blob quedó suspendido por cuota). «Subir PDFs» está **activo** en producción: hasta 3 por lote, privados de la sesión y borrados a las 24 h |
| Repositorio | https://github.com/LucioY250/reto-pacifico (privado) |
| Propuesta de hasta 10 láminas (E04) | Fuera de este repositorio |

## Cómo ejecutar

Requiere Node.js 22.18 o superior y pnpm. Las claves van solo en el servidor, en `.env.local` (excluido de git) o en las variables de entorno del despliegue:

| Variable | Para qué | Sin ella |
| - | - | - |
| `OPENAI_API_KEY` | Redactar la guía con IA | «Generar guía» explica que la IA no está configurada; nunca muestra una guía precargada |
| `POLIZA_MODELO_IA` | Modelo a usar (por defecto `gpt-5.4-mini-2026-03-17`) | Usa el valor por defecto |
| `LLAMA_CLOUD_API_KEY` | OCR en español y tablas con estructura (LlamaParse) | Las páginas escaneadas quedan como «no se pudo leer»; las tablas se leen con texto nativo y control de filas |
| `POLIZA_OCR_TIER` | Nivel de LlamaParse para OCR (por defecto `cost_effective`) | Usa el valor por defecto |
| `BLOB_READ_WRITE_TOKEN` | Guardar revisiones, eventos y PDF adjuntos en Vercel Blob privado | En Vercel se guardan en Runtime Cache |
| `POLIZA_TTL_CARGAS_MIN` | Minutos hasta que se borra lo subido (por defecto 1440, 24 h) | 24 h |
| `POLIZA_BLOB` | `no` ignora Blob aunque el almacén siga conectado (Vercel reinyecta su token) | Usa Blob si hay token |
| `POLIZA_CARGAS` | `si` muestra «Subir PDFs» y acepta lotes. Activo en producción | Sin la opción; `POST /api/documents` responde 403 |

```bash
pnpm install
pnpm dev                       # http://localhost:3000
pnpm check                     # lint + typecheck + unitarias + build + E2E
pnpm exec playwright install chromium   # la primera vez, antes de los E2E
```

| Comando | Qué hace |
| - | - |
| `pnpm verificar-modelo` | Comprueba que la clave tenga acceso al modelo configurado, sin generar nada |
| `pnpm grabar-respuestas` | Llama al modelo real con las tres pólizas y los PDF sintéticos y graba sus respuestas para las pruebas |
| `pnpm comparar-modelos gpt-6-luna gpt-5.4-mini-2026-03-17` | Compara modelos con las mismas reglas y escribe `evidence/comparacion-modelos.json` |
| `pnpm generar` | Regenera la guía de referencia escrita con reglas (la usa el verificador, no es el resultado de «Generar guía») |
| `pnpm evaluar-juez [modelo]` | Mide al segundo lector contra el examen de Tarjetas (`tests/fixtures/juez/examen-tarjetas.json`) |
| `pnpm grabar-juez` | Corre el E2E con la clave de OpenAI solo para grabar las respuestas reales del segundo lector |
| `pnpm smoke <url> <póliza>` | Recorrido del evaluador contra un despliegue: genera, abre cada cita y busca datos personales. CI lo corre cada 6 horas contra producción |
| `node scripts/pdf-sinteticos.ts` | Regenera los PDF sintéticos de prueba (escaneado y mixto) |

Las pruebas E2E reproducen respuestas reales grabadas del modelo (`POLIZA_MODELO=fixture`): no gastan ni dependen de la red.

## Recorrido y pantallas

| Pantalla | Ruta | Qué hace |
| - | - | - |
| Lote | `/lote/{id}` | El estado de cada PDF subido («En cola», «Procesando», «Guía lista», «Requiere revisión»), con su guía en cuanto está lista. Solo para la sesión que lo subió |
| Inicio | `/` | Elegir una de las tres pólizas públicas o subir hasta 3 PDF, y pulsar «Generar guía» |
| Guía | `/guia/{documento}/{revision}` | Primera pantalla: «Qué hago ahora si pasa algo» con los pasos más urgentes, su plazo y desde cuándo corre; luego qué cubre y qué no cubre, con su fuente. Debajo: lo que no se pudo confirmar, las listas completas y, al pie, el modelo y cómo se leyó cada página |
| Fuente | `/guia/{documento}/{revision}/fuente/{cita}` | La cita literal del PDF y su página, con enlace al original |
| Gestión | `/gestion` | Para el equipo: alertas, evidencias, vista previa, envío simulado, evaluación y retiro |
| Aviso | la URL de la guía | Si la revisión fue retirada o está bloqueada |

La guía está pensada para leerse en una página: tres respuestas arriba, frases de 30 palabras como máximo y pocos puntos por sección. El detalle secundario queda plegado y opcional.

La línea visual sigue el portal de Pacífico: logotipo oficial, fondo blanco, títulos en cian, botón magenta en cápsula y Roboto. **Uso de la marca:** el logotipo se incluyó a pedido del usuario; los [términos de Pacífico](https://www.pacifico.com.pe/transparencia/terminos/) restringen el uso de sus signos distintivos sin autorización escrita. Conviene confirmarla antes de publicar fuera del reto.

## Cómo funciona

1. **Entrada.** Una de las tres pólizas del catálogo (`corpus/manifest.json`, con URL, SHA-256 y páginas) o, con `POLIZA_CARGAS=si`, un lote de hasta 3 PDF (`src/lib/lotes.ts`):

   ```
   almacenamiento privado de la sesión → cola por lote → un trabajo independiente por PDF → guía con citas
   ```

   - **Sesión anónima:** una cookie `httpOnly` con un token al azar; se guarda solo su huella. Cada PDF, guía, cita, revisión y lote queda ligado a ella, y desde otra sesión todo responde 404, también la API y la generación. El mismo PDF subido por dos sesiones son dos documentos.
   - **Subida:** cada archivo viaja en partes de 3 MB, porque Vercel corta el cuerpo de una función en 4,5 MB. El servidor las une y valida: firma `%PDF-`, hasta 10 MB y 40 páginas.
   - **Cola:** cada PDF es un trabajo con estado propio. Corren hasta 2 a la vez por lote y un lote por sesión, después de responder (`after()`). Al terminar uno, se toma el siguiente. Si uno falla, queda en «Requiere revisión» con su motivo y los demás siguen. Si la función de un trabajo muere, la consulta del lote lo detecta y reanuda la cola.
   - **Topes compartidos:** 100 PDF y USD 3 de modelo al día para todo el despliegue, y 5 lotes por hora por IP.
   - **Borrado:** todo lo subido caduca a las 24 horas. El binario nunca se sirve y el catálogo público no lo lista.

   Los límites son propuestos, no capacidad medida.
2. **Lectura por página** (`src/lib/lectura.ts`). Cada página se clasifica:
   - **texto**: la capa de texto es utilizable; se lee con PDF.js, con su posición.
   - **ocr**: no hay capa de texto o es ilegible; se envía a LlamaParse con OCR en español.
   - **tabla**: hay montos separados de su descripción; se envía a LlamaParse con estructura de tabla, y cada fila queda como un bloque con cobertura, monto y moneda juntos.

   Solo las páginas que lo necesitan van al proveedor, con su numeración original. Todo termina en bloques con página e ID estable.
3. **Redacción con IA** (`src/lib/modelo.ts`). El modelo recibe los bloques y devuelve, con salida estructurada, tres frases de resumen y los hechos por sección, cada uno con sus citas. Se le pide español claro, decir desde qué hecho corre cada plazo, distinguir un ejemplo de una promesa de pago y no copiar datos personales. El texto del PDF se trata como datos, no como instrucciones.
4. **Verificación.** Una afirmación se acepta solo si:
   - su cita está literal en la página;
   - cada cifra del texto aparece en la cita;
   - un monto citado está a la altura de su fila;
   - no contiene datos personales.

   - el plazo y el hecho desde el que corre («de ocurrido el siniestro», «desde que se tenga conocimiento») están en la cita;
   - no añade urgencia («de inmediato») que la cita no tiene.

   Lo demás se descarta con su motivo. Un dato **crítico** descartado no desaparece: queda como «no se pudo confirmar». Si la respuesta del modelo llega escasa (sin alguna de las tres respuestas o con menos de 8 hechos), se reintenta una vez.
5. **Cotejo con la referencia.** En las tres pólizas del catálogo, una guía escrita con reglas (`src/lib/specs/`) actúa de verificador:
   - descarta lo que afirma un valor en disputa o cita el mismo fragmento que una discrepancia conocida;
   - añade como pendiente la discrepancia que el modelo no señaló;
   - añade como «no pudimos confirmar» un paso crítico que el modelo omitió (por ejemplo, la denuncia policial), con la cita que trae su plazo.

   Después, **una alerta bloquea su dato en toda la guía**: se retira cualquier afirmación verificada, incluido el resumen, que cite el mismo fragmento que un pendiente. En cualquier PDF, un campo de plantilla sin completar (`XXX`, `[CAMPO]`) o una página sin leer queda como pendiente.
6. **Segundo lector** (`src/lib/juez.ts`). El verificador prueba que la cita y sus cifras estén literales, no que la frase sea fiel. Un modelo de decisión (`gpt-6.1-sol`) juzga cada frase verificada contra su pasaje, con contexto antes y después de la cita, y responde una elección cerrada: fiel, omite una condición, cambia un dato o elige un lado de una discrepancia. No redacta nada:
   - el veredicto solo cuenta si cita literal el fragmento del pasaje en que se basa, y si la omisión es grave (la persona podría perder la cobertura, el reembolso o un derecho);
   - si la frase calla o cambia algo sin cifras, la guía muestra al lado el fragmento literal: «Según el documento, p. 3: «en original o con certificación de reproducción notarial»»;
   - si elige un lado de una discrepancia o cambia una cifra, pasa a «no se pudo confirmar»;
   - el resumen no se juzga, porque reúne varias fuentes por diseño;
   - el juez solo puede bajar una frase, nunca confirmarla. Si no responde, no se publica la guía.

   Es el lugar de un modelo de decisión como Jev: basta reemplazar la llamada.
7. **Revisión inmutable.** La clave de análisis es la huella del PDF más las versiones de lector, OCR, modelo, prompt y verificador. Si ya existe, se reutiliza y la guía dice «generada previamente», sin volver a llamar al modelo. Si falta la clave o falla el modelo, se muestra el error; nunca una guía precargada.

Toda guía generada se presenta como **«Borrador generado con IA · no validado»**. La validación es de Legal y Cumplimiento.

## Fuentes

| Muestra | Archivo | SHA-256 | Páginas | Origen |
| - | - | - | - | - |
| Celu Seguro | `public/polizas/celu-seguro.pdf` | `f613e869…c816585c14e` | 17 | **Copia anonimizada** del binario entregado por el usuario: nombre, número de póliza, correo, DNI, IMEI, marca y modelo, firmante y firmas se retiraron del contenido con PyMuPDF (no solo se taparon). El resto del texto es idéntico. La URL del PRD respondió 404 desde la VM. |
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
| El encargo pide reportar tokens y costo. | Se reportan por guía en su pie y en [Evidencia de generación real](#evidencia-de-generación-real). |

### Hallazgos en los PDF que el plan no preveía

- **Celu Seguro, carencia.** Las condiciones particulares (p. 3) cuentan los 25 días desde el inicio de vigencia; las generales (p. 7), desde la fecha de contratación. Se marca como conflicto, y la guía no calcula cuándo termina.
- **Tarjetas, causas en transferencias.** El certificado (p. 1) incluye el hurto; el resumen informativo (p. 6) no lo menciona. Se marca como conflicto.
- **Tarjetas, cancelación.** El certificado (p. 3) dice que el seguro queda resuelto cuando la aseguradora recibe la solicitud; el resumen (p. 7) pide 30 días de anticipación. Se marca como conflicto.
- **Tarjetas, campos del modelo.** La prima (`[MTOCUOTA]`) y la fecha de inicio están sin completar. Se marcan como pendientes.
- **Tarjetas, numeración.** La página física 4 lleva impresa la etiqueta «3/7», igual que la 3. Las citas usan la página física y muestran la etiqueta impresa.
- **Efectivo, más campos vacíos de los previstos.** Además de zona, suma y primas: horario, cobertura marcada, horas cubiertas tras el retiro (`xx (xx)`) y vigencia (`00:00`).
- **Celu Seguro, datos identificatorios.** El PDF entregado traía nombre, número de póliza, correo, DNI, IMEI, equipo y firmas. Se sirve una copia anonimizada, y una regla y una prueba impiden copiarlos a la guía.

El PRD esperaba dos alertas (R05). Las dos están; las demás son adicionales y reales.

### Riesgos

| Riesgo | Mitigación actual |
| - | - |
| Una heurística de columnas o filas asocia un monto a otra cobertura. | Cada fila exige exactamente un monto en su franja; si no, la revisión se bloquea. La matriz esperada fija monto y página por cobertura. |
| Coincidir texto no prueba que el sentido sea el mismo. | La redacción de la guía es manual y revisable. Las comprobaciones son mecánicas; una persona debe validar el sentido. |
| Redistribuir los PDF en un despliegue público. | Son documentos públicos de muestra. El de Celu traía datos personales: se sirve una copia anonimizada. El original sigue en el historial de git del repositorio privado. |
| Gestión no tiene autenticación. | Aceptable en local. En un despliegue de solo lectura no hay escritura. En piloto requiere SSO y roles. |

### Criterios sin prueba automática

| Criterio | Por qué | Qué queda |
| - | - | - |
| R01 y E01: recorrido en Vercel desde incógnito | Se hizo con un script contra producción, no en CI | Ver [Recorrido en producción](#recorrido-en-producción) |
| R04: «el enlace abre el apartado correcto» en un celular real | El visor de PDF de cada móvil decide si respeta `#page=N` | La página de fuente muestra la cita y el número de página; comprobar el salto a mano en Android e iOS |
| Comprensión en menos de 60 s y demás métricas de negocio | Requieren personas y línea base | Fuera de la demo, como indica el PRD |
| Meta de 99 % de exactitud | Exige un corpus independiente y representativo | No se declara con tres PDF |
| Lector de pantalla y zoom | Solo se automatizó axe, foco y desbordamiento | Revisión manual con VoiceOver o TalkBack |

## Evidencia de generación real

Corridas reales con `OPENAI_API_KEY` el 27/11/2026, sobre las tres pólizas, texto nativo, sin OCR (no hay clave de LlamaParse):

| Póliza | Modelo | Tokens entrada / salida | Costo | Tiempo | Aceptadas por el verificador |
| - | - | - | - | - | - |
| Celu Seguro (17 pág.) | gpt-5.4-mini-2026-03-17 | 17 580 / 3 968 | USD 0,031 | 18,9 s | 23 de 28 |
| Protección de Tarjetas Plus (8 pág.) | gpt-5.4-mini-2026-03-17 | 13 039 / 3 802 | USD 0,027 | 17,7 s | 18 de 21 |
| Efectivo Protegido (10 pág.) | gpt-5.4-mini-2026-03-17 | 8 465 / 3 671 | USD 0,023 | 17,4 s | 18 de 20 |
| PDF sintético mixto (2 pág., 1 escaneada) | gpt-5.4-mini-2026-03-17 | 1 353 / 1 681 | USD 0,009 | 8,7 s | — (la página escaneada queda «sin leer») |
| PDF sintético escaneado | no se llama al modelo | — | USD 0 | — | Ninguna página legible |

Desde la interfaz, en móvil, Celu Seguro tardó 15,8 s hasta ver la guía (USD 0,028). Al volver a generarla, se reutilizó sin llamar al modelo.

**Comparación de modelos** (`evidence/comparacion-modelos.json`): datos críticos de la referencia que la guía respalda con el mismo fragmento del PDF.

| Modelo | Celu | Tarjetas | Efectivo | Costo por guía | Tiempo |
| - | - | - | - | - | - |
| gpt-6-luna | 9/11 | 14/20 | 4/7 | USD 0,003–0,004 | 22–30 s |
| gpt-5.4-mini-2026-03-17 | 10/11 | 14/20 | 7/7 | USD 0,022–0,030 | 15–18 s |

Luna es siete veces más barato pero omite más datos críticos, así que gpt-5.4-mini queda por defecto. **Las respuestas varían entre corridas:** en una corrida en vivo de Celu Seguro el verificador aceptó 11 de 19. Por eso los críticos descartados se muestran como pendientes, no se ocultan.

**Lo que el verificador detectó en respuestas reales del modelo:**
- fechas de vigencia afirmadas como ciertas cuando no coinciden entre páginas;
- la carencia contada desde un solo momento, cuando el documento da dos;
- un plazo de cancelación elegido entre dos que discrepan;
- la marca y el modelo del celular asegurado copiados en una frase.

Ninguno llegó a la guía.

## Recorrido en producción

**Incidente del 28/11/2026.** «Generar guía» respondía 500. Se reprodujo contra el despliegue y localmente con su token: `Vercel Blob: Failed to fetch blob: 403 Forbidden`, porque el almacén quedó suspendido por cuota del plan gratuito. Los registros solo decían `Error`; ahora incluyen el mensaje. La causa probable de la cuota: cada visita a una guía o cita listaba y leía todos los eventos guardados, uno por objeto. Con Runtime Cache los eventos son una sola entrada.

Verificación posterior, sobre https://poliza-clara-seven.vercel.app, en Chromium a 360 × 740 px, desde una sesión limpia sin cuenta, con `gpt-5.4-mini-2026-03-17` como redactor y `gpt-6.1-sol` como segundo lector:

| Póliza | Guía | Resultado | Hasta ver la guía | Citas probadas | Datos personales |
| - | - | - | - | - | - |
| Protección de Tarjetas Plus | [`r0f13087563`](https://poliza-clara-seven.vercel.app/guia/proteccion-tarjetas-plus/r0f13087563) | **Generada ahora**: 22 verificadas (7 con fragmento literal añadido) y 8 pendientes; USD 0,066 | 30,2 s | 32, ninguna rota | Ninguno |
| Efectivo Protegido | [`r3b62c814c3`](https://poliza-clara-seven.vercel.app/guia/efectivo-protegido/r3b62c814c3) | **Generada ahora**: 16 verificadas (6 con fragmento literal) y 12 pendientes; USD 0,055 | 30,3 s | 31, ninguna rota | Ninguno |
| Misma póliza, otra sesión | misma revisión | Reutilizada, sin llamar a los modelos | 0,4–1,7 s | — | — |

Celu Seguro no se generó con esta versión: el primer «Generar guía» del evaluador será una generación nueva.

Lo que muestra arriba la guía de Tarjetas: bloquear de inmediato; denuncia policial «original o certificada» en 48 horas «posteriores al siniestro…»; aviso en 3 días calendario «desde que tienes conocimiento…». El segundo lector dejó como pendiente la resolución sin causa: daba «30 días de anticipación» cuando el certificado y su resumen no coinciden. En Efectivo, dejó como pendiente la cobertura principal: el certificado no indica qué cobertura está marcada. Sin un resumen confirmado, la caja «Qué cubre» lo dice en vez de mostrar una frase suelta.

**Segundo lector contra el examen** (`pnpm evaluar-juez`). El examen son las 41 frases verificadas de dos guías de Tarjetas, rotuladas con los hallazgos críticos y mayores de la revisión independiente. Los rótulos son de otro modelo, no de una persona:

| Juez | Problemas atendidos | Frases fieles retiradas | Frases fieles con fragmento literal añadido | Costo del examen |
| - | - | - | - | - |
| gpt-5.4-mini, primera versión | 1 de 8 | 0 de 26 | — | USD 0,017 |
| gpt-6.1-sol, versión final | 6 de 8 | 0 de 26 | 6 de 26 | USD 0,081 |

Los dos problemas que no atiende están en el resumen, que no se juzga. Uno, montos sin su cobertura, ya lo rechaza la regla de «sin montos en el resumen». El otro sigue abierto: «tarjetas de terceros» en «Qué no cubre». Los fragmentos añadidos a frases fieles son condiciones reales del documento, como «dentro del menor plazo posible» en el aviso. También se probaron gpt-5.5 y gpt-6.2-astra: atendieron 6 y 8 de 8, pero retiraban entre 8 y 11 frases fieles con la regla anterior, que retiraba en vez de añadir.

**Cotejo independiente contra la póliza.** Una instancia separada del modelo, sin acceso al desarrollo, comparó la guía generada en producción con el texto completo del certificado, en dos pasadas:

| Hallazgo de la primera pasada | Estado |
| - | - |
| El resumen decía «S/ 5,000 o S/ 15,000» sin decir a qué cobertura va cada monto, y «retiros no reconocidos» sin «solo por secuestro» | Corregido: el resumen ya no lleva montos y nombra la condición |
| Plazos de cobertura sin su punto de partida («24 horas» por «24 horas previas al bloqueo») | Corregido: regla del verificador |
| «Bloquear de inmediato» como verificado y a la vez como paso omitido | Corregido: cotejo entre páginas |
| La transferencia afirmaba el hurto como causa cubierta, en discrepancia entre p. 1 y p. 6 (segunda pasada) | Corregido: regla de palabra en disputa |
| Los cinco montos por cobertura | En la segunda pasada, verificados y cada uno en su fila |

Lo que sigue sin resolver se marca como pendiente o falta, nunca como dato cierto: ver [Límites](#límites).

Además:
- Los despliegues anteriores solo abren con sesión de Vercel (302): el PDF original de Celu no es público en ninguna URL.
- Se revisaron 218 URL públicas (portada, gestión, guías y todas sus citas) en busca de las palabras que se retiraron al anonimizar Celu: ninguna aparece.
- Las claves no aparecen en el HTML servido.

## Pruebas automáticas

| Comprobación | Resultado |
| - | - |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | Sin errores |
| `pnpm test:unit` | 46 de 46 (reglas, verificador de propuestas del modelo, cotejo, bloqueo por alerta, plazos con su punto de partida, palabra en disputa, segundo lector, clave ausente) |
| `pnpm test:e2e` | 14 de 14, dos corridas seguidas |

E2E del recorrido, en móvil y desde sesión limpia:
- elegir cada póliza y generar;
- comprobar que las tres respuestas caben en la primera pantalla, sin clics;
- ver el paso clave arriba con su plazo y desde cuándo corre (denuncia de Celu en 3 días desde el siniestro; en Tarjetas, bloquear de inmediato primero y denuncia en 48 horas);
- abrir **cada** enlace de cita que emite la guía y comprobar que responde con la cita literal;
- comprobar que «00:00» de Efectivo nunca aparece como verificado;
- ver los pendientes con su fuente;
- abrir la fuente de un monto o plazo y comprobar que la cita contiene la cifra;
- reutilizar la guía desde otra sesión;
- subir 3 PDF en una acción (una póliza, un escaneado y un archivo que no es PDF): cada uno termina con su estado, el roto no detiene a los demás y la primera guía se abre con sus citas;
- desde otra sesión, el lote, la guía, sus citas, su revisión y su generación responden 404;
- subir el PDF mixto: la página 2 queda «sin leer» y ninguna cita apunta a ella;
- el PDF escaneado sin OCR: ninguna respuesta sin respaldo;
- validación del lote en el servidor: consentimiento, hasta 3 archivos, 10 MB por archivo y 4 MB por parte;
- revisión bloqueada y retirada;
- citas de otra revisión;
- ausencia de datos personales y secretos.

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
| Citas del resumen que devolvían 404 | La página de fuente resuelve también las afirmaciones del resumen; el E2E abre todos los enlaces emitidos |
| Un dato en alerta que reaparece como cierto en otra parte | `bloquearAlertas` retira lo verificado que cita el mismo fragmento que un pendiente; pruebas unitaria y E2E |
| Omitir un paso con plazo (denuncia policial) | Cotejo con la referencia: el paso crítico omitido aparece como «no pudimos confirmar» con su cita |
| Urgencia inventada («luego bloquea» frente a «de inmediato») | El verificador rechaza urgencia ausente de la cita; los pasos se ordenan por plazo |
| Respuesta escasa del modelo | Un reintento; se guarda la respuesta más completa |
| Exponer un PDF subido | Sin ruta que sirva el binario; E2E comprueba el 404 |
| Leer lo que subió otra persona | Sesión `httpOnly`; `getDocument` exige la sesión en cada llamada; E2E: desde otra sesión, lote, guía, cita, revisión y generación responden 404 |
| Que un PDF roto detenga el lote | Un trabajo por PDF con su propio estado; E2E con un archivo que no es PDF dentro del lote |
| Que lo subido quede para siempre | Caducidad de 24 h en el almacén; comprobada en producción con una caducidad de 3 minutos |
| Datos personales en el PDF servido | Copia anonimizada con redacción real; SHA en el manifiesto |
| Datos personales escritos en el repositorio | La prueba E2E los busca por huella SHA-256, no en texto plano |
| Un almacén caído que nadie ve | `pnpm smoke` contra producción cada 6 horas en CI; errores registrados con su mensaje |
| Un plazo sin su punto de partida («24 horas» por «24 horas previas al bloqueo») | El verificador exige nombrar el hecho al que el documento ancla el plazo; prueba unitaria |
| El mismo paso como verificado y como omitido | El cotejo compara el texto aunque venga de otra página; prueba unitaria |
| Montos sueltos en el resumen | El resumen no lleva montos; cada uno va con su cobertura |
| Publicar una guía que nadie revisó | Aprobación de Legal y de Cumplimiento sobre la versión exacta; la guía dice «Borrador con IA, no validado» hasta tener las dos; E2E |
| Una frase que calla una condición («en tanto no haya utilizado ninguna de las coberturas») | Segundo lector: fragmento literal junto a la frase, solo si está en el pasaje; prueba unitaria y examen |
| Un juez que «ve» condiciones que no existen | Su veredicto solo cuenta si cita literal el fragmento del pasaje; si no, se ignora |
| 404 en una cita recién generada | Una lectura vacía de Runtime Cache se reintenta dos veces; `pnpm smoke` lo detectó en producción |
| Una frase que elige un lado de una discrepancia expresada con palabras («hurto») | El cotejo descarta la frase verificada que usa una palabra que una fuente dice y otra no, en el mismo pasaje; prueba unitaria |

## Límites

- **OCR y tablas con LlamaParse se probaron con el servicio real** (`evidence/lectura-real.md`), pero solo con PDF sintéticos y las tablas del catálogo. En una prueba, la lectura `agentic` cambió una palabra («cambazo»); el verificador compara contra esa lectura, no contra el PDF.
- **El PDF original de Celu, con datos personales, sigue en el historial de git** del repositorio privado. Purgarlo exige reescribir el historial.
- **Experimentos que no se adoptaron** (`evidence/experimento-*.json`, una corrida por configuración):
  - **Glosario obligatorio de lenguaje claro:** subió la legibilidad de 55–59 a 62–71, pero los datos críticos cubiertos cayeron de 31/38 a 19/38. Hay que probarlo con ejemplos y con su propio examen.
  - **Cobertura por sección con Jev:** añadió 3 pendientes, pero ninguno era un dato crítico omitido; solo sumaba ruido.
  - **Luna con Jev:** cuesta unos USD 0,006 por guía, pero cubrió 24/38 y escribe más difícil.
  - **Dos redacciones en paralelo y quedarse con la mejor:** 31/38 y 25/38, sin reducir la variación.
- **Variación entre corridas.** La misma póliza cubre entre 25 y 31 de 38 datos críticos según la corrida; Tarjetas, entre 9 y 16 de 20. La revisión guardada fija lo que ve el asegurado, y la aprobación de Legal y Cumplimiento es el control antes de publicar.
- **Aprobación sin login.** En la demo cualquiera puede aprobar desde Gestión. En el piloto, inicio de sesión corporativo y roles.
- **El segundo lector es otro modelo.** Suma unos 12 s y USD 0,03–0,04 por guía, y la guía completa queda en unos 30 s. Su examen tiene 41 frases de una sola póliza, rotuladas por otro modelo. Antes de un piloto: un examen rotulado por personas, con las tres pólizas.
- **Runtime Cache no es durable.** En producción las guías nuevas y sus eventos duran 30 días o hasta que la caché, compartida por los proyectos de la cuenta, las desaloje. Un enlace desalojado responde 404 y volver a generar cuesta unos USD 0,03. Dos eventos simultáneos pueden pisarse. Para un piloto: Blob de pago o una base de datos.
- **Las revisiones anteriores al incidente**, que vivían solo en Blob, responden 404.
- **Subir PDFs en producción, probado el 28/11/2026:**
  - Un lote con las tres pólizas públicas, subidas como PDF desde el celular: la cola tomó 2 a la vez y el tercero esperó. Las dos primeras guías estuvieron listas a los 34 s, con la tercera aún en proceso, y las tres a los 60 s. Sus 93 citas abrieron.
  - Desde otra sesión, todas las URL del lote respondieron 404.
  - Con una caducidad de prueba de 3 minutos, el lote desapareció solo a los 3 minutos, también para su propia sesión.
  - Antes, con la carga de un solo PDF, el mixto (página 2 con OCR real) y el escaneado (páginas 1 y 2 con OCR) generaron su guía en 17 a 20 s, y sus 20 citas abrieron.
- **Límites de la carga múltiple:**
  - La cola vive en Runtime Cache, que no es permanente ni atómico. Dos avances simultáneos pueden procesar el mismo PDF dos veces; la revisión es inmutable y la segunda no la pisa.
  - El tope por IP vive en la memoria de cada instancia.
  - Para volumen real: una cola con bloqueo (Vercel Queues, Redis o una base de datos) y almacenamiento de pago.
- **Crédito de OpenAI:** el 28/11/2026 la cuenta se quedó sin crédito (`429 You have no credits remaining`) y se recargó el mismo día. Mientras faltó, las guías ya generadas siguieron abriendo y una guía nueva falló con el error controlado, sin inventar contenido. Una alerta de saldo queda para el piloto.
- **El modelo no es determinista.** La misma póliza puede dar más o menos afirmaciones aceptadas entre corridas. La revisión guardada fija el resultado que ve el asegurado.
- **Lo que el cotejo independiente dejó abierto en Tarjetas:**
  - Quedan como pendientes, aunque el documento los trae claros: el límite de «un evento por año» (el verificador no lee «un» como 1); la extinción a los 90 días sin pago y el plazo de 30 días para aprobar el siniestro (la marca de agua «Cliente» y la firma cortan la cita).
  - Son paráfrasis incompletas, sin cifras erróneas: al arrepentimiento le falta «en tanto no haya utilizado ninguna de las coberturas», y a la entrega de documentos, «en original o con certificación notarial».
  - Algunas exclusiones no entran en la guía de una página.
- **«Verificado» significa que la cita y sus cifras están literales en la página**, no que la paráfrasis sea fiel. Una frase puede elegir un lado de una contradicción expresada solo con palabras. El verificador cubre las discrepancias conocidas del catálogo, no las de un PDF nuevo.
- **Datos personales por patrones** (correo, DNI, IMEI, marca y modelo, número de póliza). No reconoce nombres propios.
- **Límite de adjuntos en memoria** por instancia (5 por hora por IP). Los adjuntos no caducan solos.
- **Sin autenticación en gestión** y sin aprobaciones institucionales.
- **Solo Chromium** en las pruebas automáticas.

## Pruebas pendientes

1. **OCR con un escaneo real**: hasta ahora se probó con un PDF sintético escaneado; falta el PDF que entregará el usuario.
2. **Rotar las claves** de OpenAI, LlamaParse y Vercel tras la demo: quedaron escritas en la conversación de desarrollo.
3. **Revisión humana** de las guías generadas y de la matriz de referencia.
4. Salto a página del PDF en móviles reales, lector de pantalla y zoom.

## Uso de IA

- **En el producto:** OpenAI `gpt-5.4-mini-2026-03-17` (configurable) redacta la guía a partir del texto del PDF y Jev de TypeSafe (`POLIZA_JUEZ_IA=jev-latest`), un modelo de decisión, juzga cada frase contra su pasaje del PDF. Si falta algo, el redactor la reescribe con ese texto (`POLIZA_REPARAR=si`) y vuelve a pasar reglas y juez. Comparación de configuraciones en `evidence/experimento-*.json`. Las reglas del servidor deciden qué se acepta. Sin clave, no se genera nada.
- **Solo propuesto, no activo:** GPT‑6 Luna como modelo principal y un modelo de respaldo. Luna se comparó y omitió más datos críticos; no hay respaldo implementado.
- **En la construcción:** código, reglas, pruebas y este README se escribieron con Claude Code (Claude Fable 5.2 y Claude Opus 5.5). Una instancia separada auditó la fidelidad de la guía de referencia contra los PDF.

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

## Lecciones de los datos sin confirmar (28/11/2026)

Se revisaron los 23 datos sin confirmar de las tres guías en producción, uno por uno:

| Causa | Cuántos | Qué se hizo |
| - | - | - |
| La póliza se contradice (vigencias de Celu; causas y cancelación de Tarjetas) | 6 | Correcto: siguen sin confirmar y Legal los revisa en Gestión |
| Campos de la plantilla sin completar (Efectivo, prima de Tarjetas) | 9 | Correcto |
| El mismo campo vacío, señalado por el modelo y por la referencia | 2 | Queda solo el de la referencia |
| «DNI» como documento pedido, tomado por dato personal | 1 | El patrón exige un número |
| «un evento por año» no respaldaba la cifra 1 | 1 | Los números en palabras cuentan |
| Citas que unen trozos separados del PDF | 2 | Se parten en trozos literales; cada uno debe estar en el PDF |
| El juez detecta que una frase cambia un dato | 1 | Correcto |

Con la configuración de producción, Celu pasó de 4 a 2 datos sin confirmar (las dos contradicciones reales) y de 17 a 22 datos confirmados; Efectivo, de 12 a 9. Las citas rechazadas se guardan en el registro para diagnosticar las siguientes.

Límite observado: justo después de generar, una cita puede responder 404 durante unos segundos mientras Runtime Cache propaga la guía. Las lecturas vacías se reintentan durante 2 s; una base de datos en el piloto lo elimina.
