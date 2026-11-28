# Lectura real por página (27–28/11/2026)

Corridas desde la interfaz (`/` → «Adjuntar PDF de prueba» → «Generar guía»), en móvil, con `OPENAI_API_KEY` y `LLAMA_CLOUD_API_KEY` del servidor.

| PDF | Ruta por página | Modelo | Tokens entrada / salida | Costo del modelo | Hasta ver la guía |
| - | - | - | - | - | - |
| `tests/fixtures/pdf/escaneado.pdf` (sintético, sin capa de texto) | p1 OCR (LlamaParse) · p2 OCR (LlamaParse) | gpt-5.4-mini-2026-03-17 | 1 448 / 1 162 | USD 0,0063 | 7,7 s |
| `public/polizas/efectivo-protegido.pdf` adjuntado (texto seleccionable) | p1–p10 texto nativo (PDF.js), sin llamar a OCR | gpt-5.4-mini-2026-03-17 | 8 465 / 4 248 | USD 0,0255 | 21,7 s |
| `tests/fixtures/pdf/mixto.pdf` (script, no interfaz) | p1 texto nativo · p2 OCR (LlamaParse) | — | — | — | 2,4 s de lectura |
| Protección de Tarjetas Plus p. 1 (script) | tabla con estructura (LlamaParse `agentic`) | — | — | — | 4,6 s de lectura |

El OCR se cobra por página. Con la tarifa publicada que cita el ADR (USD 4,50 por 1 000 páginas en `cost_effective`), las 2 páginas del escaneado cuestan cerca de USD 0,009. **Es una estimación:** no se midió con la factura.

## Cotejo del escaneado con la imagen de la página original

| Dato | Guía generada | Imagen de la página | Veredicto |
| - | - | - | - |
| Cobertura | «Cubre el robo de la bicicleta con violencia hasta S/ 2,500, con deducible de 10%.» (p. 1) | Fila «Robo de la bicicleta con violencia · S/ 2,500 · 10%» | Correcto, monto y deducible en su fila |
| Exclusión | «No cubre el robo de la bicicleta dejada sin candado en la vía pública.» (p. 2) | «a) el robo de la bicicleta dejada sin candado en la vía pública» | Correcto |
| Plazo y disparador | «Presenta la denuncia policial dentro de las 48 horas de ocurrido el robo.» y «Avisa a la aseguradora dentro de los 5 días desde que tomas conocimiento del hecho.» (p. 2) | «dentro de las 48 horas de ocurrido el robo … dentro de los 5 días desde que tome conocimiento del hecho» | Correcto, cada plazo con su disparador |

La frase de resumen «qué cubre» fue descartada porque citaba S/ 800 sin respaldo en su cita. La primera pantalla muestra en su lugar la primera cobertura verificada.

## PDF con texto: pendientes

Sin OCR. Quedaron como pendientes, con su fuente:
- prima, prima con IGV y forma de pago;
- zona, radio urbano y horario;
- suma asegurada;
- cobertura marcada;
- horas cubiertas tras el retiro;
- vigencia «00:00».

Varios los añadió el verificador, porque el PDF adjuntado tiene la misma huella que la muestra del catálogo.

## Límite observado

En la ruta de tabla, el nivel `agentic` de LlamaParse transcribió «cambazo» donde el texto nativo dice «cambiazo». Las citas de esa página se verifican contra el texto del proveedor, no contra la capa nativa.
