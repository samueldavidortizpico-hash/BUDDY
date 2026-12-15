# Primera apertura: decisiones pendientes al unir `feat/onboarding-login` con `develop`

2026-12-15. Las dos ramas rediseñaron **completa** la primera apertura. Se aplicó el criterio de Samuel: queda el diseño de Laura.
Nada se perdió: la versión de `develop` está en `086de5f` y la de Laura en `f6b2d92`.

## 1. Cuál diseño queda

| | Laura (`f6b2d92`) | develop (`086de5f`) |
|---|---|---|
| Pasos | 4 | 6 |
| Imagen | Ilustraciones PNG en una tarjeta con degradado | Escenas animadas dibujadas en código, a todo color |
| Progreso | Puntos y "Paso n de 4" | Una barra por paso |
| Último botón | "Siguiente" | "Empezar" |
| Qué muestra | Compañía, cuidado diario, bienestar y familia | El ciclo completo: configurar, recordar, confirmar, avisar, tranquilizar |

**Aplicado:** Laura. Salen las 6 escenas de `develop` y vuelven las 4 PNG que `develop` había borrado.
**Recomendación:** quedarse con el diseño de Laura, pero ver las dos en el teléfono antes de unir. Lo que se pierde es ver cómo se configura
y cómo se confirma una toma.

## 2. Qué textos van en las 4 ilustraciones (provisional)

| Paso | Etiqueta (Laura) | Texto de la versión de Laura | Texto de `develop`, aplicado |
|---|---|---|---|
| 1 | Compañía | Tu compañero diario | Hola, soy BUDDY |
| 2 | Cuidado diario | Tus rutinas bajo control | BUDDY le recuerda cada toma |
| 3 | Bienestar | ¿Cómo te sientes hoy? | Sabes que está bien |
| 4 | Familia | Cerca de quienes más quieres | Si algo falla, te enteras a tiempo |

Se usaron los de `develop` porque los otros le hablan al adulto mayor, y quien abre la app por primera vez es el hijo. Además prometen cosas
que hoy no existen: "ayudándote a mantener un equilibrio saludable" y unir a toda la familia, cuando una invitación todavía no se puede
aceptar desde otro celular.

Quedaron fuera "Lo configuras en minutos" y "Confirma con un solo toque".

**Recomendación:** aprobar estos cuatro. Si Samuel quiere los seis, Laura tendría que hacer dos ilustraciones más.

## 3. Un texto de `develop` por revisar

El paso 2 dice "A la hora exacta". En Android todavía no se ha comprobado: sin el permiso de alarma exacta, un aviso puede llegar tarde.
**Recomendación:** cambiarlo por "A su hora, con voz clara y letra grande" hasta terminar esas pruebas. No se cambió.

## Para Laura

El código menciona los bocetos `docs/referencias/onboarding-login/Paso1–4`, pero no están en el repositorio. Falta subirlos o quitar la mención.

## Fallo menor que ya estaba en `develop`

Al cambiar el ancho de la pantalla, el carrusel puede saltar a otro paso. Se vio en el navegador, igual en `develop` y en la rama unida. En
el teléfono la app está fija en vertical (`orientation: portrait`), así que solo podría pasar en un plegable o con pantalla dividida, y no
se ha probado. No se corrigió aquí.
