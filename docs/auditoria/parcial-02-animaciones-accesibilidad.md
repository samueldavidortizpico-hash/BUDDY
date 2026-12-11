# Parcial 02 — Animaciones, rendimiento y accesibilidad (áreas 5–6)

## 5. Animaciones y rendimiento

Lo medido: Reanimated 4.7 en 30 archivos de UI (grep), Lottie no está. `withRepeat` (bucles infinitos) en 9 archivos: `robot/buddy.tsx` (5), `charts.tsx` (4), `onboarding/hero.tsx` (5), `boot-screen.tsx` (3), `buddy.tsx` (2), `plus.tsx` (2), `button.tsx` (2), `feedback.tsx` (2), `states.tsx` (2). Todas las que revisé respetan "reducir movimiento" (`useReducedMotion` en `robot/buddy.tsx:52` y en 8 puntos de `hero.tsx` desde la línea 104; transiciones con fundido en `src/app/_layout.tsx` `ThemedStack`).

| Animación | ¿Aporta? | Decisión para gama baja |
|---|---|---|
| Transición entre pantallas 280 ms / modal desde abajo (`_layout.tsx`) | Guía (orientación) | Conservar |
| Feedback de botón (`pressable-scale`, `button.tsx`) | Feedback | Conservar, sin bucle |
| Toast y estados (`feedback.tsx`, `states.tsx`) | Estado | Conservar; quitar los bucles de "respiración" |
| Robot BUDDY parpadeando y saludando en bucle infinito (`robot/buddy.tsx:75`, `:79`), usado en 10 pantallas | Decoración | **Quitar el bucle**: animar una vez y quedarse quieto. Un bucle infinito gasta batería en la pantalla que el adulto mayor deja abierta |
| Onboarding hero (`features/onboarding/hero.tsx`, 1 045 líneas, 5 bucles) | Mitad guía, mitad decoración | Simplificar a 3 diapositivas estáticas con un solo gesto |
| Gráficas animadas (`charts.tsx`, 4 bucles) | Decoración | Sin animación de entrada en bucle |
| Portada de arranque animada (`boot-screen.tsx`) por encima del splash nativo | Decoración; alarga la percepción de arranque | Quitar o limitar a menos de 300 ms |
| Liquid Glass / desenfoque en la barra de pestañas (`bottom-tab-bar.tsx:47`, `expo-blur`, `expo-glass-effect`) | Decoración | En Android de gama baja el blur cuesta GPU: usar color sólido |
| `LinearGradient` en 15 archivos | Decoración | Reducir |

Otros costos:
- **Arranque:** carga 5 pesos de la fuente Manrope (`_layout.tsx` `useFonts`), hidrata todo el store de AsyncStorage de una vez (un solo JSON para las 18 colecciones, `db.ts:149-153`) y, en desarrollo, lo descifra con AES. Ese JSON crece con cada toma, vaso de agua, comida y mensaje del chat, y no hay paginación ni retención (solo el ChangeLog sincronizado se recorta, `db.ts:114`). **Riesgo de que el arranque se vuelva lento con los meses.** NO VERIFICADO en un celular.
- **scrypt en JS** (`local/auth.ts:26`, N=2^14, 16 MiB) en cada inicio de sesión: en gama baja puede tardar segundos. El código mismo dice "medir antes". NO VERIFICADO.
- **Recursos:** `assets/` ocupa 2,8 MB; varios PNG de 230–330 KB (`buddy-robot@max.png`, `logo-glow.png`, `splash-icon.png`). El índice del INVIMA (1,4 MB JSON) se carga de forma perezosa (`infrastructure/knowledge.ts:32`), bien hecho.
- **Re-renders:** la pantalla del adulto mayor recalcula el plan de avisos en cada cambio de 10 dependencias (`features/elder/screen.tsx:117-142`); `applyPlan` evita reprogramar si la firma no cambia (`infrastructure/notifications.ts:75-76`). React Compiler está activo (`app.json` `reactCompiler: true`). Sin perfil medido: NO VERIFICADO.
- Dependencias nativas sin uso agrandan el binario (parcial 01).

## 6. Accesibilidad para adulto mayor

**Bien resuelto (en el código):**
- Escala del sistema respetada con tope de 200 % (`components/app-text.tsx:16-29`, `allowFontScaling`); los campos de formulario también (`forms.tsx:81-82`).
- Tamaños táctiles definidos: adulto mayor 72 dp, mínimo 64 (`theme/index.ts:503`).
- Contraste con prueba automática (`src/theme/__tests__/contrast.test.ts`, `theme/contrast.ts`).
- Modo oscuro automático (`app.json` `userInterfaceStyle: automatic`, `theme/provider.tsx`).
- Encabezados con `accessibilityRole="header"` automático (`app-text.tsx:30`).

**Falencias:**
- `touch.compact = 40` (`theme/index.ts:503`) se usa en los botones `size="sm"` (`components/button.tsx:80`), con **46 usos**. Queda por debajo de 44 pt (iOS) y 48 dp (Android). Revisar si el área táctil se amplía con `hitSlop`: NO VERIFICADO.
- Hay 63 `<Pressable` directos frente a 114 `accessibilityLabel` en todo `src/`. No pude asegurar que todos los Pressable tengan rol y etiqueta: auditar uno por uno con TalkBack. NO VERIFICADO.
- La pantalla del adulto mayor (`features/elder/screen.tsx`, 592 líneas) combina toma actual, "más tarde", agua, comidas, actividades, citas, chequeo, llamar y pedir ayuda. Son muchas decisiones para el usuario con menos destreza. Recomiendo una sola tarea a la vez y dos botones fijos (Llamar y Pedir ayuda).
- La portada y el título limitan el texto a 1,4–1,6× (`boot-screen.tsx:114-117`): aceptable para el logotipo.
- Mensajes largos en i18n (1 332 líneas) sin revisión de lectura fácil: NO VERIFICADO con usuarios.
- No encontré pruebas con TalkBack ni VoiceOver registradas: NO VERIFICADO.
