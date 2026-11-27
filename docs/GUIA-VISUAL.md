**Dirección de diseño.** Póliza Clara usará una línea visual inspirada en el portal público de Pacífico: superficies claras, jerarquía tipográfica marcada y acciones visibles en móvil. Mantendrá nombre e identidad propios. Esta guía distingue lo observado del diseño propuesto; no es el manual oficial de Pacífico.

# Referencia verificada

Inspección del [portal de Pacífico](https://www.pacifico.com.pe/) y de su [CSS público de componentes](https://www.pacifico.com.pe/fe-portal-corporativo-webapp/_next/static/chunks/41wz57hc-g4nk.css), 27 de noviembre de 2026. Se cotejaron las clases del HTML con los valores de la hoja; no se midió la fuente renderizada en cada dispositivo. El portal también carga [Roboto en su hoja de fuentes](https://www.pacifico.com.pe/fe-portal-corporativo-webapp/_next/static/chunks/1gsvu49xja7rs.css). La [Memoria Integrada](https://www.pacifico.com.pe/memoria-integrada) y la [presentación TRIN](https://somoscorredores.pacifico.com.pe/documents/282562/56e27468-0b27-237b-570a-36b9fcf6db73) son referencias públicas de composición, no plantillas ni licencias.

| Elemento | Observado en el portal oficial | Decisión para Póliza Clara |
| - | - | - |
| Logotipo | SVG incorporado en el botón «Ir al inicio» del encabezado; símbolo multicolor y marca en cian `#0099CC`. En la variante inspeccionada declara viewBox 181 × 39. | Usar wordmark de texto Póliza Clara y «Prototipo independiente» en encabezado o pie visible. Referenciar Pacífico como fuente. No copiar, alojar ni enlazar dinámicamente el SVG oficial. |
| Tipografía | El CSS declara **Foco** para títulos y subtítulos, **Roboto** para párrafos y leyendas. Foco tiene variantes web en el portal; no se encontró una licencia de reutilización para este reto. | **Roboto** desde una distribución con licencia verificada, o pila local del sistema. Títulos con peso 700. No descargar ni distribuir Foco desde el portal. |
| Color | Cian `#0099CC`; títulos cian `#0080AA`; texto `#2F373C`; CTA primario magenta `#E02667`; hover `#F04489`, pressed `#A81C4D`. Fondos `#FFFFFF`, `#F9FAFB`, `#E8F9FF`. | Cian oscuro para acciones principales de orientación. Magenta reservado a acentos de baja frecuencia, no como código de cobertura ni como marca. |
| Espaciado | Tokens 2/4/8/12/16/20/24/32/40/48/64/80 px. Encabezado observado: 20 px móvil y 44 px horizontal en escritorio. | Base 4 px; 16 px de margen móvil, 24 px en pantallas medianas y 40 px en escritorio. No copiar la cabecera comercial. |
| Radios y forma | 4/8/12/16/24/40 px y forma cápsula. Botones con cápsula y SVG de 24 px en componentes inspeccionados. | Tarjetas 16 px, controles 12 px, cápsula solo para etiquetas. Iconos de línea propios o de librería con licencia, de 20–24 px y con texto de acción. |
| Responsive | Puntos de corte declarados: 600, 900 y 1100 px; cabecera con adaptación por ancho. | Una columna en móvil; desde 900 px, gestión puede mostrar guía y evidencia lado a lado. Guía del asegurado en una columna incluso en escritorio, con ancho de lectura máximo 720 px. |

Los [términos publicados por Pacífico](https://www.pacifico.com.pe/transparencia/terminos/) señalan restricciones al uso de elementos protegidos y signos distintivos sin autorización escrita. Que una pieza sea pública no otorga permiso de republicarla. No copiar logo, ilustraciones, fuentes propias, el diseño completo ni recursos del portal en el repositorio o Vercel. Si Pacífico entrega un kit autorizado, usar solo la versión y los canales que apruebe.

# Tokens propuestos para el frontend

| Rol semántico | Token | Aplicación |
| - | - | - |
| Acción primaria | `#006688` con blanco; hover/pressed `#004C66` | Generar guía y Qué hacer. Un botón principal por sección. |
| Enlace y foco | Enlace `#006688`, subrayado; foco `#004C66` con contorno de 2 px y separación de 3 px | Fuentes, original y teclado. Mantener el foco visible sobre botones y fondos. |
| Texto | `#2F373C` principal; `#65737B` secundario | Texto, formularios y metadatos; no usar gris claro en letras pequeñas. |
| Superficie | `#FFFFFF` base; `#F9FAFB` página; `#E8F9FF` contexto; `#D4DBDE` borde decorativo | Para límites de controles que necesitan distinguirse, usar borde más contrastado, como `#65737B`. |
| Estado cubierto | `#14654A` sobre `#E8F5EF` | Etiqueta «Cubierto» con texto e icono, y condición si aplica. |
| Estado excluido | `#86173E` sobre `#FFEAF1` | «No cubre» y motivo, sin depender del color. |
| Estado por verificar | `#6F4900` sobre `#FFF2D8` | «Dato por verificar» y por qué. No presentarlo como exclusión. |
| Tipografía y layout | H1 móvil 28/34, escritorio 36/44; H2 20/26; cuerpo 16/24; cita 14/20; botones 16/22 | Tamaño/interlineado en px de referencia, implementar en rem. Objetivos táctiles de al menos 44 × 44 px para controles principales. |

**Contraste calculado** con [WCAG 2.2](https://www.w3.org/TR/WCAG22/): blanco sobre `#006688` 6,45:1, blanco sobre `#004C66` 9,44:1, `#2F373C` sobre blanco 12,12:1, `#65737B` sobre `#F9FAFB` 4,68:1. El blanco sobre el magenta primario del portal queda cerca del mínimo para texto normal (4,52:1); por eso no lo usaría como sistema de CTA. Medir también foco/contornos, estados y fondos en la implementación; estas parejas no certifican la aplicación.

# Vistas del prototipo

**Gestión.** Encabezado «Póliza Clara», título «Generar guía de una póliza», selector de documentos con tipo y muestra, botón **Generar guía**. Al terminar: vista previa del asegurado y panel de evidencias. Cada fila muestra afirmación, estado, página/cláusula y enlace al original. Si las fuentes discrepan, mostrar ambas y qué queda pendiente. «Compartir» abre previsualizaciones de correo y WhatsApp con la misma URL; no hay envíos ni captura de contactos.

**Asegurado.** Cargar directamente la guía móvil. Encabezado: nombre de muestra y estado «Ejemplo de una póliza pública». Mostrar qué cubre y qué no, con condiciones materiales en el bloque correspondiente. CTA **Qué hacer** cerca del encabezado, anclado al primer paso. Las citas se muestran como enlaces cortos, por ejemplo «Póliza, p. 3», con nombre accesible del dato respaldado. Detalle y PDF original después de lo esencial. No pedir registro y no reproducir el encabezado ni navegación de Pacífico.

**Estados.** Selección vacía, generando, resultado listo, resultado con dato pendiente, no se pudo generar y enlace no disponible. Mensajes específicos: «No se pudo leer esta muestra. Intenta de nuevo» o «La vigencia no coincide entre dos páginas; verifica el documento original». Conservar selección tras error y anunciar el estado con `aria-live` cuando corresponda.

# Verificación antes de entregar

- Sin desplazamiento horizontal a 360 px ni pérdida de información a 320 px. Comprobar zoom, teclado, foco visible y lectura del orden semántico. El panel de evidencias se apila en móvil.

- Texto normal con contraste mínimo 4,5:1; indicadores y bordes funcionales con al menos 3:1, y estados acompañados de palabra e icono. Los botones primarios tienen 44 × 44 px o más.

- Cada cita abre la página correcta; el nombre del enlace hace sentido sin contexto. «Qué hacer» mueve foco o posición al bloque. La previsualización de cada canal conserva la revisión correcta.

- Marca independiente identificable. Ningún logo o archivo Foco de Pacífico, ninguna copia completa de su interfaz ni afirmación de respaldo institucional.

[PRD y criterios de aceptación](https://chatgpt.com/space/page_0626533398448191af62d6dacb512286) · [Arquitectura y ADR](https://chatgpt.com/space/page_68992e768d0881918ba6de0470f30efc).
