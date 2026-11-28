# Handoff para armar la presentación de Póliza Clara

Pega este documento en tu sesión de ChatGPT junto con las imágenes del zip. Pide: «Arma un deck de máximo 10 láminas para el reto de Pacífico con este contenido. Estilo limpio: fondo blanco, una idea por lámina, cifras grandes, el cian #0099cc como único acento. No inventes cifras: usa solo las de este documento».

## El proyecto en una frase

Póliza Clara convierte una póliza de seguro en PDF en una guía de una página para el celular: qué hacer si pasa algo, qué cubre y qué no cubre. Cada dato enlaza a su página del PDF y lo que no se puede confirmar se dice.

- Demo en vivo: https://poliza-clara-seven.vercel.app
- Pólizas públicas de ejemplo: Celu Seguro, Protección de Tarjetas Plus y Efectivo Protegido. También se pueden subir hasta 3 PDF a la vez.

## Guion de láminas (máximo 10)

**1. Título.** «Póliza Clara: entiende tu seguro en un minuto». Subtítulo: guía verificable de una página, generada con IA desde la póliza. Imagen: `capturas/guia-celular.png`.

**2. El problema y a quién le duele más.**
- Quien tiene un seguro embebido lo contrató sin buscarlo: al pedir una tarjeta, comprar un celular o retirar efectivo. Lo lee recién cuando algo pasa.
- Le duele más al asegurado en las primeras horas del siniestro. Los plazos son cortos y cuentan desde hechos distintos: en Tarjetas hay que bloquear de inmediato y denunciar en 48 horas; en Celu, la denuncia cuenta desde el robo y el aviso desde que te enteras. Quien no lo sabe puede perder la cobertura que pagó.
- También le duele a Pacífico (reclamos rechazados, consultas, riesgo regulatorio), al socio que vendió el seguro y a Legal, que revisa resúmenes a mano.
- Hallazgo: las pólizas se contradicen a sí mismas. Celu tiene tres vigencias distintas; Tarjetas incluye el hurto en una página y no en otra; Efectivo trae campos sin completar.

**3. La solución.** Una guía de una página que redacta la IA, encerrada entre verificaciones que no dependen de la IA. Lo dudoso se muestra como «No pudimos confirmar». Imágenes: `capturas/guia-celular.png` y `capturas/cita-en-su-pagina.png`.

**4. Por qué esta y no otra.**

| Alternativa | Por qué no |
| - | - |
| Resumen escrito a mano | No escala y se desactualiza; los errores críticos de la primera versión vinieron de la redacción manual |
| Chatbot sobre la póliza | Cada respuesta es distinta y Legal no puede aprobarla por adelantado |
| Solo reglas, sin IA | Exige escribir 30 a 40 reglas a mano por póliza |
| PDF a un modelo, sin verificar | Nada garantiza que las citas existan ni que las cifras sean las del documento |

**5. Cómo funciona.** Imagen: `arquitectura/1-como-funciona.png`. Póliza → se lee cada página (texto, OCR o tabla) → la IA redacta con citas → reglas y un juez verifican y corrigen → guía de una página → el asegurado en su celular.

**6. Arquitectura: componentes, datos y modelos.** Imagen: `arquitectura/2-arquitectura.png`.
- Componentes: app web (Next.js en Vercel), pipeline (leer, redactar, verificar).
- Datos: pólizas públicas versionadas por huella, guías versionadas e inmutables, PDF subidos privados de cada sesión y borrados a las 24 h.
- Modelos:
  - PDF.js y LlamaParse leen texto, tablas y escaneos;
  - gpt‑5.4‑mini redacta;
  - Jev (TypeSafe), un modelo de decisión, juzga cada frase contra el PDF;
  - si falta algo, el redactor reescribe la frase con el texto exacto que señaló Jev, y la frase vuelve a verificarse.
- Ficha estándar por tipo de producto (ejemplo, no oficial), al estilo del IPID europeo: las mismas preguntas para todas las pólizas del mismo tipo, cada una respondida con cita o marcada.

**7. Riesgos y cómo se controlan.** Imagen: `arquitectura/3-cada-dato.png`.
- **Que la guía diga algo distinto a la póliza:**
  - cada frase necesita una cita literal en su página;
  - cada cifra debe estar en la cita, y cada plazo debe decir desde cuándo corre;
  - el juez revisa si calla una condición;
  - si la póliza se contradice, el dato queda «No pudimos confirmar» con las dos citas, sin elegir un lado.
- **Legal y Cumplimiento:** en Gestión ven primero lo que marcó el juez y aprueban la versión exacta. La guía dice «Borrador con IA, no validado» hasta que aprueban los dos; un contenido distinto es otra versión y necesita su propia aprobación.
- **Otros riesgos:**
  - datos personales: copia anonimizada y patrones bloqueados;
  - privacidad entre usuarios: lo subido solo lo ve su sesión;
  - caída del proveedor: el 28/11 OpenAI se quedó sin crédito, las guías guardadas siguieron funcionando y las nuevas mostraron un error sin inventar nada;
  - costo: topes diarios de 100 PDF y USD 3.

**8. Resultados y cómo medir el éxito.**
- Medido en el prototipo:
  - 3 de 3 pólizas generan su guía en el celular sin cuenta, en ~20–25 s y ~USD 0,03 por guía;
  - reabrir una guía tarda menos de 2 s, sin volver a usar IA;
  - 0 citas rotas en la verificación final;
  - lote de 3 PDF: dos guías listas a los 34 s y las tres a los 60 s;
  - juez Jev: 6 de 8 problemas atendidos en un examen de 41 frases, sin bajar frases correctas, por USD 0,005 frente a 0,081 del modelo grande.
- Metas del piloto (hipótesis):
  - 8 de 10 personas entienden un caso cubierto y uno excluido en menos de 60 s;
  - +15 puntos en identificar el primer paso correcto;
  - 0 errores críticos;
  - −30 % en minutos de revisión de Legal;
  - −10 % en consultas de aclaración;
  - menos reclamos rechazados por plazo vencido.

**9. Por qué escala.** Imagen: `arquitectura/4-escala.png`.
- Se genera una vez por versión de la póliza y se lee miles de veces.
- 1.000 PDF costarían unos USD 30 con el juez Jev (estimación, no medición).
- Para el piloto hacen falta base de datos, una cola con bloqueo y login para quien aprueba.

**10. De prototipo a producción.**
- **Equipo:** product manager, 2 ingenieros, un redactor UX y, a tiempo parcial, Legal, Cumplimiento y Seguridad.
- **Etapas:**
  - días 1–30: examen de fidelidad rotulado por personas, infraestructura permanente y login;
  - días 31–60: piloto interno con pruebas de comprensión;
  - días 61–90: piloto con un socio por WhatsApp o correo.

  No se avanza a la siguiente etapa si aparece un error crítico.
- **Socios:** Legal, Cumplimiento, Producto y Siniestros de Pacífico; atención al cliente; socios comercializadores; proveedores de IA bajo contrato de no retención.

## Guion de la demo en vivo (3 minutos)

1. **Caso claro:** abre la web, elige Protección de Tarjetas Plus y pulsa «Generar guía». Arriba, «Bloquea de inmediato»; toca la cita y se abre la página del PDF.
2. **Caso «No pudimos confirmar»:** Efectivo Protegido. El certificado no marca qué cobertura está contratada, y la guía lo dice en vez de inventarlo.
3. **No está amarrada a una póliza:** «Subir PDFs», sube 2 o 3 PDF a la vez y muestra cómo cada uno avanza por su cuenta.
4. **Control humano:** en Gestión, pestaña Revisión → Aprobar. Lo que marcó el juez está arriba; al aprobar, la guía pasa de «Borrador» a «Validada».

## Lo que no hay que prometer

- Que soporta 1.000 PDF: el flujo está diseñado para escalar, pero no se midió a ese volumen.
- Que la ficha estándar es de Pacífico: es un ejemplo.
- Que la precisión está medida con personas: el examen lo rotuló otro modelo.
- Que la guía reemplaza la póliza: dice al pie que, ante cualquier diferencia, prevalece la póliza.
- Variación conocida: la misma póliza cubre entre 24 y 31 de 38 datos críticos según la corrida. Por eso cada versión se guarda fija y la aprueba Legal.

## Imágenes del zip

| Archivo | Para qué lámina |
| - | - |
| `arquitectura/1-como-funciona.png` | 5 · Cómo funciona |
| `arquitectura/2-arquitectura.png` | 6 · Arquitectura |
| `arquitectura/3-cada-dato.png` | 7 · Riesgos |
| `arquitectura/4-escala.png` | 9 · Escala |
| `capturas/guia-celular.png` | 1 y 3 · La guía en el celular |
| `capturas/cita-en-su-pagina.png` | 3 · Cada dato con su cita |
| `capturas/lote-guia-lista.png` | 8 · Carga de PDF |

Los PNG tienen fondo transparente y doble resolución. Los SVG se pueden editar.
