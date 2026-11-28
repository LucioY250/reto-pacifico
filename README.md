# Póliza Clara

Una póliza en PDF se convierte en una guía de una página para el celular: **qué hacer si pasa algo, qué cubre y qué no cubre.** Cada dato enlaza a su página del PDF, y lo que no se puede confirmar se dice.

**[Demo](https://poliza-clara-seven.vercel.app)** · [Propuesta](docs/PROPUESTA.md) · [Evidencia y detalle técnico](docs/EVIDENCIA.md)

<img src="docs/capturas/demo.gif" alt="Demo: elegir una póliza, leer su guía, abrir una cita y subir dos PDF a la vez" width="300">

*Demo en producción: elegir una póliza, leer su guía, abrir una cita en su página y subir dos PDF a la vez. La espera de la generación va acelerada.*

## Cómo funciona

![Cómo funciona](docs/arquitectura/1-como-funciona.png)

## Arquitectura

![Arquitectura](docs/arquitectura/2-arquitectura.png)

| Pieza | Qué hace |
| - | - |
| PDF.js · LlamaParse | Leen cada página: texto, tablas y OCR en español |
| gpt‑5.4‑mini | Redacta la guía con una cita por dato, siguiendo la ficha estándar del tipo de producto |
| Reglas fijas | Exigen cita literal, cifras exactas y plazos con su punto de partida |
| Jev (TypeSafe) | Juzga cada frase contra el PDF; si falta algo, el redactor la reescribe con el texto exacto |
| Legal y Cumplimiento | Aprueban la versión exacta; hasta entonces dice «Borrador con IA, no validado» |

## Cómo se decide cada dato

![Cómo se decide cada dato](docs/arquitectura/3-cada-dato.png)

## Por qué escala

![Por qué escala](docs/arquitectura/4-escala.png)

## Resultados medidos

| | |
| - | - |
| Generar una guía | ~20–25 s · ~USD 0,03 |
| Reabrir una guía | < 2 s, sin volver a usar IA |
| Citas que abren su página | 100 % en la verificación final |
| Subir 3 PDF en un lote | dos guías listas a los 34 s, las tres a los 60 s |
| Juez Jev en el examen de 41 frases | 6 de 8 problemas atendidos, 0 frases correctas bajadas |
| Pruebas | 50 unitarias · 15 E2E · chequeo de producción cada 6 h |

## Ejecutar

```bash
pnpm install
pnpm dev        # http://localhost:3000
pnpm check      # lint + tipos + unitarias + build + E2E
```

| Variable (solo en el servidor) | Para qué |
| - | - |
| `OPENAI_API_KEY` | Redactar la guía |
| `JEV_API_KEY` | Juez Jev |
| `LLAMA_CLOUD_API_KEY` | OCR y tablas (opcional) |
| `POLIZA_REPARAR=si` | Reescribir lo que marca el juez |
| `POLIZA_CARGAS=si` | Permitir subir PDF |

Más comandos: `pnpm smoke` (recorrido contra producción), `pnpm experimento` (comparar configuraciones), `pnpm evaluar-juez` (examen del juez) y `pnpm diagramas` (diagramas con [Pele](https://pele.run)).

## Límites

- **Variación:** la misma póliza cubre entre 24 y 31 de 38 datos críticos según la corrida. Por eso cada versión se guarda fija y la aprueba Legal.
- **Ficha estándar:** es un ejemplo para la demo, no un formato oficial de Pacífico.
- **Infraestructura de demo:** almacén temporal, sin login en Gestión y sin base de datos ni cola con bloqueo.
- **Examen:** lo rotuló otro modelo, no personas.
- **Ante cualquier diferencia, prevalece la póliza.**

## Uso de IA

- **En el producto:** gpt‑5.4‑mini redacta, Jev juzga y LlamaParse lee los escaneos. OpenAI se llama con `store: false`; la retención de Jev y LlamaParse falta revisarla antes de un piloto.
- **En la construcción:** código, pruebas y documentos con Claude Code.
