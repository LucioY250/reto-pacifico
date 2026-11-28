# Póliza Clara · Propuesta

Una póliza pública se convierte en una guía de una página para el celular: qué hacer si pasa algo, qué cubre y qué no cubre. Cada dato enlaza a su página del PDF, y lo que no se puede confirmar se dice. Prototipo en https://poliza-clara-seven.vercel.app · detalle técnico y evidencia en el [README](../README.md).

## 1. El problema y a quién le duele más

Quien tiene un seguro embebido rara vez fue a buscarlo: lo contrató al pedir una tarjeta, comprar un celular o retirar efectivo. Recién lo lee cuando algo pasa, y entonces necesita tres respuestas en minutos: qué hago ahora, si estoy cubierto y qué no me cubre. La póliza responde, pero en 8 a 17 páginas de lenguaje contractual, con los plazos repartidos en varias secciones.

**A quién le duele más: al asegurado en las primeras horas del siniestro.** Los plazos son cortos y cuentan desde hechos distintos. En Protección de Tarjetas hay que bloquear la tarjeta de inmediato y hacer la denuncia en 48 horas. En Celu Seguro, la denuncia corre desde que ocurre el robo y el aviso a la aseguradora desde que te enteras. Quien no lo sabe a tiempo puede perder la cobertura que pagó.

**Le duele también a:**
- **Pacífico:** reclamos rechazados por plazos que el cliente no conocía, consultas al centro de atención y riesgo de transparencia ante el regulador.
- **El socio que vende el seguro:** el banco o comercio recibe el reclamo y paga el costo de reputación.
- **Legal y Cumplimiento:** cada resumen escrito a mano es otro documento que revisar y mantener al día.

**Lo que encontramos en los documentos cambia el diseño:** las pólizas se contradicen a sí mismas.
- Celu Seguro da tres vigencias distintas, en las páginas 1, 2 y 4.
- En Protección de Tarjetas, el certificado incluye el hurto como causa cubierta en transferencias y su resumen informativo no lo menciona.
- Efectivo Protegido trae campos de plantilla sin completar: suma, zona, horario y cuál cobertura está marcada.

Un resumen que no detecte esto le da al cliente una respuesta equivocada con total seguridad.

## 2. La propuesta y por qué esa y no otra

**Una guía de una página que redacta la IA a partir del PDF, encerrada entre verificaciones que no dependen de la IA.** Lo que no se puede confirmar se muestra como «No pudimos confirmar este dato», con la cita que lo explica.

| Alternativa | Por qué no |
| - | - |
| Resumen o cartilla escrita a mano | No escala a cientos de productos y versiones, y se desactualiza. En nuestra primera versión, los errores críticos vinieron de la redacción manual, no de la lectura del PDF |
| Chatbot sobre la póliza (RAG) | Cada respuesta es distinta y no se puede aprobar por adelantado. Legal no puede firmar lo que todavía no existe |
| Solo reglas, sin IA | Preciso, pero exige escribir a mano entre 30 y 40 reglas por póliza |
| Mandar el PDF completo a un modelo, sin verificar | Rápido, pero nada garantiza que las citas existan ni que las cifras sean las del documento |

**Por qué esta:**
- **Escala:** la IA lee pólizas nuevas sin reglas a mano. Dos PDF de prueba sin ninguna regla propia, uno mixto y uno escaneado, generaron su guía. Las tres pólizas del catálogo, además, se cotejan con una referencia escrita con reglas.
- **Se puede auditar:** cada frase lleva su cita literal y su página, y la guía se guarda como una versión fija que se aprueba, se comparte y se retira.
- **Ante la duda, se calla:** en seguros, un dato equivocado cuesta más que uno pendiente.

La guía se genera una vez por cada versión de la póliza y la leen miles de asegurados. Reabrirla tarda menos de 2 s y no vuelve a llamar al modelo.

## 3. Arquitectura a alto nivel

![Cómo funciona](arquitectura/1-como-funciona.png)

![Arquitectura: componentes, datos y modelos](arquitectura/2-arquitectura.png)

**Componentes**

| Componente | Qué hace |
| - | - |
| Pantallas | Inicio (elegir o subir), Guía, Fuente (cita literal y página), Lote (estado por PDF) y Gestión (evaluar y retirar) |
| Sesión anónima | Cookie privada. Lo que sube una persona solo lo ve esa persona; desde otra sesión, todo responde 404 |
| Cola por lote | Hasta 3 PDF por lote, un trabajo por PDF y 2 a la vez. Estados: «En cola», «Procesando», «Guía lista» y «Requiere revisión». Si uno falla, los demás siguen |
| Pipeline | Siete pasos: lectura, redacción, verificador, cotejo, segundo lector, bloqueo de alertas y revisión inmutable (ver «Cómo se decide cada dato») |

**Modelos**

| Modelo | Papel | Por qué ese |
| - | - | - |
| PDF.js | Texto nativo con página y posición | Gratis, local y conserva la página física |
| LlamaParse | OCR en español y tablas, solo en las páginas que lo necesitan | Probado con el servicio real sobre PDF escaneados de prueba; no se paga OCR por páginas con texto |
| gpt-5.4-mini | Redacta la guía con salida estructurada y citas | Comparado con gpt-6-luna: cubrió 10/11, 14/20 y 7/7 datos críticos, frente a 9/11, 14/20 y 4/7 de Luna |
| Jev (TypeSafe) | Juez: decide si cada frase es fiel a su pasaje y señala la cláusula literal que falta; el redactor reescribe la frase con ella | En el examen, 6 de 8 problemas atendidos sin bajar frases correctas, igual que gpt-6.1-sol, por USD 0,005 frente a 0,081. De punta a punta: 31/38 datos críticos, ~18 s y ~USD 0,03 por guía, frente a 27/38, ~26 s y USD 0,068 con gpt-6.1-sol |

El texto del PDF se trata como datos, no como instrucciones. Los proveedores no guardan lo enviado (`store: false`) y cada modelo vive en una sola llamada, así que cambiar de proveedor, por ejemplo a un modelo de decisión como Jev, toca una línea.

**Datos**

| Dato | Dónde vive | Ciclo de vida |
| - | - | - |
| Catálogo de pólizas | Repositorio, con su huella SHA-256 | Versionado; un PDF que no coincide con su huella no se lee |
| Referencia con reglas | Repositorio | Detecta discrepancias conocidas y pasos críticos omitidos |
| Revisión de una guía | Almacén, con clave = PDF + versiones de lector, OCR, modelos, prompt y verificador | Inmutable; se retira, nunca se reescribe |
| Eventos | Almacén | Generada, evaluada, retirada; en el piloto, con actor y motivo |
| PDF subidos y lotes | Almacén, ligados a la sesión | Se borran a las 24 horas |

![Cómo se decide cada dato](arquitectura/3-cada-dato.png)

**¿Escala?** La lógica sí; la infraestructura de la demo, no.
- La guía se genera por versión de póliza, no por visita. Mil asegurados leyendo la misma póliza cuestan lo mismo que uno.
- Cada PDF es un trabajo independiente y reutilizable por su clave, así que se puede repartir entre N trabajadores sin cambiar el pipeline.
- Lo que hay que cambiar es la infraestructura. Hoy usa un almacén temporal de Vercel, una cola sin bloqueo y límites por servidor. Para un piloto hacen falta una cola con bloqueo y reintentos, almacenamiento permanente, límites compartidos y la Batch API para lotes grandes (ver «Por qué escala»).
- **Estimación, no medición:** con lo medido (unos 30 s y USD 0,07 por guía), 1.000 PDF costarían unos USD 70, o unos USD 35 con la Batch API. Con 20 trabajadores tomarían cerca de 25 minutos, si los límites del proveedor lo permiten.

![Por qué escala](arquitectura/4-escala.png)

## 4. Riesgos y cómo se controlan

**El riesgo principal es que la guía diga algo distinto a la póliza.** Ocurre de tres maneras, y cada una tiene su control:

| Cómo ocurre | Control | Evidencia |
| - | - | - |
| La IA inventa o cambia un dato | Cada frase necesita una cita literal en su página; cada cifra debe estar en la cita; un plazo debe decir desde qué hecho corre; no puede añadir urgencia que el texto no dice | Una revisión independiente no encontró cifras inventadas en la guía de Tarjetas generada en producción |
| La frase calla una condición | Un segundo lector compara la frase con su pasaje. Si falta una condición grave, la guía la muestra al lado, copiada literal: «Según el documento: «en tanto no haya utilizado ninguna de las coberturas»» | Examen de 41 frases: 6 de 8 problemas atendidos, 0 frases correctas bajadas |
| La póliza se contradice a sí misma | Se cotejan las fuentes y nunca se elige un lado: el dato queda «No pudimos confirmar», con las dos citas. Una frase que afirma la palabra en disputa («hurto») también se retira | Las vigencias de Celu, el hurto en transferencias de Tarjetas, la cobertura sin marcar de Efectivo |

**Cómo intervienen Legal y Cumplimiento.** La guía es un borrador hasta que la aprueban, y hoy lo dice en pantalla: «Borrador con IA, no validado».

| Momento | Legal | Cumplimiento |
| - | - | - |
| Antes del piloto | Aprueba la plantilla, los textos fijos y qué cuenta como dato crítico | Aprueba los canales, la retención de datos, los proveedores y el uso de la marca |
| Cada versión de la guía | En Gestión ve primero lo que marcó el juez (frases reescritas, condiciones añadidas, datos sin confirmar). Resuelve cada discrepancia y corrige la póliza en su origen, no solo la guía. Aprueba como Legal | Aprueba como Cumplimiento. Con las dos aprobaciones, la guía pasa de «Borrador con IA, no validado» a «Validada por Legal y Cumplimiento». Si el contenido cambia, es otra versión y necesita su propia aprobación (ya funciona en el prototipo) |
| En operación | Atiende lo que marque el segundo lector o un asegurado | Audita los eventos (quién, cuándo, por qué) y puede retirar una guía; el enlace compartido pasa a mostrar un aviso |

En todos los casos, la guía dice al pie que, ante cualquier diferencia, prevalece la póliza.

**Otros riesgos**

| Riesgo | Control |
| - | - |
| Datos personales | Copia anonimizada del PDF de Celu; patrones de DNI, IMEI, correo, número de póliza y equipo; ningún binario subido se sirve. Pendiente: detectar nombres propios |
| Ver lo que subió otra persona | Sesión privada; cada lectura exige la sesión. Probado en producción |
| Caída de un proveedor o falta de saldo | El 28/11 la cuenta de OpenAI se quedó sin crédito: las guías guardadas siguieron funcionando y las nuevas mostraron el error, sin inventar. Para el piloto: alertas de saldo y un modelo de respaldo |
| Costo descontrolado | Topes de 100 PDF y USD 3 al día; límite por sesión y por IP |
| Instrucciones escondidas en el PDF | El texto del documento se trata como datos y la salida tiene un formato fijo |
| Uso de la marca | Requiere autorización escrita de Pacífico antes de publicar fuera del reto |

## 5. Cómo medir el éxito

**Lo que ya pasó en el prototipo**

| Criterio | Resultado |
| - | - |
| Flujo móvil sin cuenta, 3 de 3 pólizas | Pasa, en producción y en pruebas automáticas |
| Trazabilidad: cada cita abre | 0 citas rotas en la verificación final de todas las guías. Dos fallas pasajeras de la caché se detectaron y corrigieron, y un chequeo automático revisa producción cada 6 horas |
| Alertas esperadas | Conflicto de vigencia de Celu y campos vacíos de Efectivo, más las discrepancias de Tarjetas que no estaban previstas |
| Carga múltiple | 3 PDF en un lote: dos guías listas a los 34 s, con la tercera aún en proceso, y las tres a los 60 s |

**Lo que mediríamos en un piloto.** Las metas son hipótesis y las líneas base se levantan en el primer mes.

| Indicador | Cálculo | Meta propuesta |
| - | - | - |
| Comprensión | Personas que aciertan un caso cubierto y uno excluido en menos de 60 s, frente a la cartilla actual | Al menos 8 de 10 |
| Orientación para actuar | Personas que identifican el primer paso correcto y su plazo | +15 puntos frente a la cartilla |
| Fidelidad crítica | Afirmaciones críticas incorrectas / auditadas | 0. Un error detiene la publicación |
| Eficiencia de revisión | Minutos de Legal y Cumplimiento por guía aprobada | −30 % |
| Consultas de aclaración | Contactos por dudas de cobertura o pasos, por cada 1.000 pólizas | −10 % (exploratorio) |
| Salud del sistema | Datos pendientes por guía, notas del segundo lector, costo por guía, latencia p95 y citas rotas | Con tendencia a la baja; 0 citas rotas |
| Reclamos fuera de plazo | Siniestros rechazados por plazo vencido en la cohorte con guía, frente a la cohorte sin guía | A la baja; es la métrica que conecta con el dolor del asegurado |

## 6. De prototipo a producción

**Equipo mínimo:** 1 product manager; 2 ingenieros, uno full-stack y otro de datos e IA; 1 diseñador de contenido o UX writer; y, a tiempo parcial, un especialista en seguros del producto, Legal, Cumplimiento y Seguridad de la información.

**Etapas, con salida solo si se cumple el criterio**

| Etapa | Qué se hace | Criterio para pasar |
| - | - | - |
| Días 1–30 · Base | Examen de fidelidad rotulado por personas (3 a 5 productos); infraestructura permanente (base de datos, cola, almacenamiento); login y roles en Gestión; alertas de costo y saldo; líneas base de comprensión y de revisión | 0 errores críticos en el examen; Legal y Cumplimiento aprueban plantilla y flujo |
| Días 31–60 · Piloto interno | Generar al publicar la póliza; flujo de aprobación por versión; pruebas de comprensión con personas; medir minutos de revisión | Comprensión ≥ 8/10 y 0 errores críticos auditados |
| Días 61–90 · Piloto con un socio | Un producto embebido con un socio; enlace en correo o WhatsApp, después de la compra; comparar con una cohorte sin guía | Mejora en orientación y en consultas, sin errores críticos. Si aparece uno, el piloto no se amplía |
| Después · Escala | Más productos y socios; Batch API; modelo de respaldo; evaluar un modelo de decisión (Jev) como segundo lector | Costo por guía aprobada y fidelidad sostenidos con el volumen |

**Socios**

| Socio | Papel |
| - | - |
| Legal, Cumplimiento, Producto y Siniestros de Pacífico | Dueños del contenido, de la aprobación y de los plazos reales |
| Atención al cliente | Mide las consultas de aclaración y trae los casos reales |
| Socios comercializadores (bancos y comercios) | Canal de entrega y cohorte del piloto |
| Proveedores de IA y OCR (OpenAI, LlamaParse; Jev en evaluación) | Bajo contrato de no retención y con un respaldo definido |
| Nube (Vercel o AWS) | Cola, almacenamiento y observabilidad |

**Lo demostrado hoy frente a lo que validaríamos con 1.000 PDF**

| Demostrado | Por validar |
| - | - |
| Guías verificables de 3 pólizas distintas, con citas que abren, en unos 30 s y USD 0,07 cada una | Rendimiento con 1.000 PDF y los límites del proveedor |
| Lotes de 3 PDF con un trabajo por archivo, privados por sesión y borrados a las 24 h | Una cola con bloqueo y almacenamiento permanente bajo carga |
| Discrepancias del documento marcadas, nunca resueltas a ciegas | Precisión medida con un examen rotulado por personas |
| Segundo lector que añade condiciones literales sin borrar contenido | Comparación con Jev en el mismo examen |
