# Referencias de la primera apertura de BUDDY

Estas son las referencias visuales del dueño para la primera apertura de BUDDY. El robot es la mascota oficial, pero con fondo menos blanco (degradado menta a turquesa). En Bienvenido se agregará una tercera opción, 'Soy enfermera o cuidadora', que no aparece en la imagen.

## Pantallas en orden

| Carpeta | Tamaño de pantalla.png | Contenido | Calidad |
| --- | --- | --- | --- |
| [00-icono](pantallas/00-icono/) | 121 × 163 | pantalla.png, robot.png, icono.png, descripcion.md | Baja resolución |
| [01-carga](pantallas/01-carga/) | 152 × 407 | pantalla.png, icono-centro.png, destello.png, descripcion.md | Baja resolución |
| [02-companero](pantallas/02-companero/) | 150 × 412 | pantalla.png, ilustracion.png, boton.png, descripcion.md | Baja resolución |
| [03-rutinas](pantallas/03-rutinas/) | 155 × 407 | pantalla.png, ilustracion.png, boton.png, descripcion.md, pantalla-alternativa-1.png | Baja resolución |
| [04-bienestar](pantallas/04-bienestar/) | 148 × 403 | pantalla.png, ilustracion.png, boton.png, descripcion.md | Baja resolución |
| [05-familia](pantallas/05-familia/) | 150 × 400 | pantalla.png, ilustracion.png, boton.png, descripcion.md | Baja resolución |
| [06-bienvenido](pantallas/06-bienvenido/) | 146 × 401 | pantalla.png, tarjeta-opciones.png, botones.png, descripcion.md | Baja resolución |

## Origen y calidad

Los siete archivos adjuntos se recuperaron directamente de los datos PNG del mensaje de esta sesión y se guardaron sin modificar en originales/. Cada captura contiene una sola pantalla. Las dos capturas de Rutinas son idénticas; ambas se conservan. Las pantallas 01 a 06 son copias exactas de sus originales, sin reescalado. Los elementos son recortes rectangulares con margen cuando el encuadre disponible lo permite; conservan el fondo.

No se recibió un archivo independiente de 00-icono: su pantalla.png, robot.png e icono.png se recortaron de Carga. El bloque de identidad incluye el cuadro y BUDDY debajo; no representa un diseño independiente confirmado. Falta esa referencia independiente si el dueño desea aportar otra versión.

Todas las imágenes disponibles son pequeñas y de baja resolución; ninguna es una referencia de alta nitidez. Las letras y detalles se suavizan o se ven borrosos al ampliar. Compañero además tiene texto cortado en el borde derecho. No se inventaron píxeles, texto oculto ni alternativas de mayor calidad.

Las medidas y muestras hexadecimales de cada descripcion.md se obtuvieron sobre los archivos guardados con Pillow. Las coordenadas de los recortes permiten rastrear cada elemento hasta el original. No se aplicó el cambio de fondo del robot ni se añadió la tercera opción: esas son instrucciones para el futuro diseño de la app.

## Originales preservados

- originales/01-carga.png
- originales/02-companero.png
- originales/03-rutinas.png
- originales/03-rutinas-alternativa-1.png
- originales/04-bienestar.png
- originales/05-familia.png
- originales/06-bienvenido.png

## Cómo reemplazar las ilustraciones por las grandes

La app usa las de `assets/onboarding/`: miden unos 146 × 184 px y se muestran **a su tamaño nítido, sin estirarlas**. Para cambiarlas:

1. Exportar cada una en PNG con fondo transparente, sin texto, de **1.200 px de alto** o más y con la misma proporción (cerca de 4:5).
2. Guardarlas con el mismo nombre: `companero.png`, `rutinas.png`, `bienestar.png` y `familia.png`.
3. No hay que tocar código: `src/features/onboarding/hero.tsx` lee el tamaño y la ilustración crece hasta llenar su espacio. Entran en la siguiente build.
