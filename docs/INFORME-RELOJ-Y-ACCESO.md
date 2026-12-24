# Informe: reloj y entrada con Google o Apple

2026-12-23. Investigación sin código. Los precios son los publicados ese día.

## 1. Conectar el reloj

Hoy la app muestra "Conecta tu reloj" solo en `pruebas` y dice que todavía no se conecta. No muestra ningún dato.

| | Health Connect (Android) | Apple Salud (iPhone) |
|---|---|---|
| Qué se leería | Pasos, sueño y pulso que el adulto mayor acepte | Lo mismo |
| Costo de la plataforma | Sin costo | Sin costo (requiere la cuenta de Apple Developer) |
| Qué hay que instalar | Una librería nativa y su config plugin: falta elegirla y comprobar que sirve con SDK 58. Exige una build nueva | Igual |
| Trámite | Declaración de apps de salud en Play Console con el motivo de cada dato, y política de privacidad publicada | Textos de permiso y ficha de privacidad |

**Límites.** Los datos están en el celular del adulto mayor: para que la familia los vea hacen falta rutas nuevas en el servidor y otro
consentimiento. El reloj debe escribir en Health Connect (Samsung Health y Fitbit lo permiten; hay que confirmarlo con el modelo real).
BUDDY mostraría lo medido, sin decir si está bien o mal: los umbrales los define un profesional.

**Orden sugerido:** 1) solo Android, pasos y sueño; 2) ruta y consentimiento en el backend; 3) librería y build; 4) iPhone.

Fuente: https://developer.android.com/health-and-fitness/health-connect/publish

## 2. Entrar con Google o Apple (Cognito)

Cognito ya lo permite: se agregan como proveedores del grupo de usuarios y la app recibe los mismos tokens. **Solo para cuidadores**: el
adulto mayor sigue con su código, que no exige correo.

| Requisito | Google | Apple |
|---|---|---|
| Cuenta | Google Cloud: pantalla de consentimiento y credenciales OAuth | Apple Developer (99 USD al año): App ID, Services ID y clave privada |
| En Cognito | Dominio del grupo de usuarios y proveedor Google | Dominio y proveedor Apple. La clave va en el backend, nunca en la app |
| En la app | Abrir el navegador del sistema y volver por `buddy://`. No se puede usar WebView con Google | Igual |

- **Regla de Apple (4.8):** si el iPhone ofrece Google, debe ofrecer también una opción equivalente que limite los datos y permita ocultar el
  correo. En la práctica, "Iniciar sesión con Apple".
- **Costo:** en los planes Lite y Essentials de Cognito, 10.000 usuarios activos al mes sin costo, contando a los que entran con Google o
  Apple. En Essentials, 0,015 USD por cada uno adicional.
- **Riesgo principal:** quien ya se registró con correo y luego toca "Google" puede terminar con dos cuentas. Hay que enlazarlas en el
  backend antes de encenderlo. También cambia cómo se borra la cuenta y se revoca el acceso (Apple lo exige).

**Recomendación:** después del lanzamiento en Android. Correo y contraseña ya funcionan, y Google solo no obliga a tener Apple en Android.

Fuentes: https://aws.amazon.com/cognito/pricing/ ·
https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-social-idp.html ·
https://developer.apple.com/app-store/review/guidelines/
