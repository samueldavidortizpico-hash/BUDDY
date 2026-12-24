# Mapas y ubicación en BUDDY

Estado al 2026-12-23. Precios verificados ese día en la página oficial; el resto de la tabla es del 2026-10-12.

## Decidir ahora

| Opción | Costo | Qué hay que hacer |
|---|---|---|
| **A. Google Maps en Android y Apple Maps en iPhone (recomendada)** | El mapa nativo ("Maps SDK") figura con **uso ilimitado y sin precio**. Google exige una cuenta de facturación con tarjeta. Se cobran Street View y los mapas con *map ID*: BUDDY no usa ninguno | Crear una clave y guardarla en EAS. La app ya está lista |
| **B. MapLibre con OpenStreetMap** | La librería es gratis; el servidor de mapas no: los de OpenStreetMap no admiten apps en producción, así que toca un proveedor con plan gratuito limitado | Instalar un paquete, elegir proveedor y otra build |
| **C. Sin mapa** | 0 | Nada: sin clave, la app dice que falta el mapa, muestra la antigüedad y abre "Cómo llegar" en la app de mapas del celular |

### Cómo guardar la clave (Samuel)

1. En Google Cloud: proyecto nuevo, facturación activa, habilitar solo **Maps SDK for Android** y crear una clave.
2. Restringirla a *Apps para Android* con el paquete de `app.json` y la huella SHA-1 (`eas credentials -p android`), y a esa única API. Poner
   una alerta de presupuesto de 1 USD.
3. Guardarla en EAS, **nunca en el repo ni con el prefijo `EXPO_PUBLIC_`**: `eas env:create --name GOOGLE_MAPS_ANDROID_KEY --environment development --visibility secret`
   (la build `pruebas` usa el entorno `development`).

`app.config.js` la lee al compilar. La clave queda dentro del APK, como en toda app con Google Maps: por eso la restricción del paso 2 es la que protege.
Sin la clave no se dibuja el mapa, porque Google Maps cerraría la app.

## Comparación

| Opción | Costo | Límites | Expo Go | Build instalable | Atribución | Riesgos |
|---|---|---|---|---|---|---|
| **react-native-maps** (Apple Maps en iOS, Google Maps en Android) | Google: las cargas de mapa del SDK nativo para Android/iOS ("Mobile Native Dynamic Maps") figuran a **0 USD** en la página de facturación del Maps SDK. Apple Maps: sin costo en la app. | Términos de Google Maps Platform; Street View se cobra aparte. | **Sí, incluido y "No additional setup is required"** (doc. SDK 57) | Sí. En Android requiere clave de Google Maps restringida al paquete y SHA-1 (`androidGoogleMapsApiKey`) | Los mapas muestran su propio logotipo y avisos | Clave y cuenta de facturación de Google para producción en Android; no funciona en web |
| **MapLibre React Native** + teselas de un proveedor | Según el proveedor de teselas (p. ej. capas gratuitas con límite) | Los del proveedor elegido | **No** ("can't be used with Expo Go") | Sí, con su config plugin | La del proveedor y OpenStreetMap | Más configuración; elegir y pagar un proveedor de teselas |
| **Leaflet / mapa embebido de OpenStreetMap** (WebView o iframe) | Gratis | **Política de teselas de la OSMF**: uso ligero, User-Agent propio, sin descarga masiva ni uso sin conexión, sin garantía ("no SLA") y puede bloquearse sin aviso | Con WebView, sí | Sí | Obligatoria: "© colaboradores de OpenStreetMap" | No apto para tráfico de producción en tile.openstreetmap.org |
| **Mapbox** | Capa gratuita y luego pago por uso | Los de su plan | **No** (requiere build de desarrollo) | Sí | Obligatoria | Token y facturación |
| **Geocodificación (Nominatim de OSM)** | Gratis | Límites estrictos (uso bajo, sin masivo) | — | — | Obligatoria | No se usa: BUDDY no convierte direcciones en coordenadas; "Cómo llegar" abre la app de mapas del teléfono |

## Decisión

- **Ahora (Expo Go):** `react-native-maps` detrás del componente propio `LocationMap` (`src/components/location-map.tsx`), sin clave: Apple Maps en iOS y Google Maps en Android dentro de Expo Go.
- **En web** (solo para las pruebas y la vista previa en el navegador): mapa embebido de OpenStreetMap (`location-map.web.tsx`) con su atribución, uso ligero.
- **Producción:** `react-native-maps` con Apple Maps en iOS y Google Maps en Android con clave restringida al paquete (las cargas nativas cuestan 0 USD según Google; vigilar los términos). Alternativa sin Google: MapLibre con un proveedor de teselas con contrato (requiere build de desarrollo).
- Cambiar de proveedor solo toca `LocationMap`.

## Qué hace la app hoy

- Solo con el **consentimiento del adulto mayor** (él acepta, rechaza o revoca; el administrador solo solicita), en **primer plano** y con permiso pedido en contexto (`expo-location`, solo "mientras se usa la app").
- La ubicación se renueva cada 10 minutos mientras la pantalla del adulto mayor está abierta; se guardan las últimas 20; al revocar se **borran de verdad**.
- Sin ubicación real no hay mapa: estados "Ubicación no compartida", "Esperando la respuesta" y "Aceptó; aparecerá cuando abra BUDDY". Aviso de "desactualizada" después de 30 minutos.
- Lo anterior vale **sin servidor**. Con servidor (contrato 1.1.0) no hay registro continuo: el cuidador pide la última posición, el celular del
  adulto mayor toma **una** si BUDDY está abierto, y se muestra con su antigüedad y su margen. Se guarda solo la última, 7 días.
- **Hoy:** el servidor dev todavía responde 1.0.0. La pantalla lo dice y en `pruebas` ofrece un mapa de ejemplo rotulado, para comprobar la clave.
- `FEATURES.location` está encendida solo en `pruebas`.

## Fuentes

- Expo SDK 57, MapView: https://docs.expo.dev/versions/v57.0.0/sdk/map-view/
- Política de uso de teselas de la OSMF: https://operations.osmfoundation.org/policies/tiles/
- Lista de precios (fila "Maps SDK"): https://developers.google.com/maps/billing-and-pricing/pricing
- Facturación del Maps SDK para Android e iOS: https://developers.google.com/maps/documentation/android-sdk/usage-and-billing y https://developers.google.com/maps/documentation/ios-sdk/usage-and-billing
- MapLibre React Native con Expo: https://maplibre.org/maplibre-react-native/docs/setup/expo
