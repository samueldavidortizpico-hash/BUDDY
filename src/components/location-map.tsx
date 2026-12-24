/**
 * LocationMap (interfaz propia para poder cambiar de proveedor, docs/MAPAS.md). En el teléfono: react-native-maps
 * (incluido en Expo Go; Apple Maps en iOS, Google Maps en Android). En web hay otra implementación
 * (location-map.web.tsx). Solo muestra ubicaciones reales que llegan por props: nunca un punto inventado.
 */
import Constants from 'expo-constants';
import { Platform, StyleSheet } from 'react-native';
import MapView, { Circle, Marker } from 'react-native-maps';

import { AppText } from './app-text';
import { Card } from './card';

/**
 * En Android, Google Maps cierra la app si el build no lleva clave: sin ella no se dibuja el mapa. La pone `app.config.js`
 * (docs/MAPAS.md). En iPhone, Apple Maps no necesita ninguna.
 */
export const mapsReady = () => Platform.OS !== 'android' || Constants.expoConfig?.extra?.googleMaps === true;

export interface LocationMapProps {
  lat: number;
  lng: number;
  accuracy: number | null;
  label: string;
  height?: number;
}

export function LocationMap({ lat, lng, accuracy, label, height = 280 }: LocationMapProps) {
  if (!mapsReady())
    return (
      <Card variant="tint" tone="yellow" style={styles.missing}>
        <AppText variant="bodyStrong">El mapa no está disponible en esta versión</AppText>
        <AppText variant="secondary">Falta la clave de Google Maps. La ubicación sí es la real: ábrela con &quot;Cómo llegar&quot;.</AppText>
      </Card>
    );
  const delta = 0.01;
  return (
    <MapView
      style={[styles.map, { height }]}
      region={{ latitude: lat, longitude: lng, latitudeDelta: delta, longitudeDelta: delta }}
      accessibilityLabel={label}
      showsUserLocation={false}
      toolbarEnabled={false}
    >
      <Marker coordinate={{ latitude: lat, longitude: lng }} title={label} />
      {accuracy ? <Circle center={{ latitude: lat, longitude: lng }} radius={accuracy} strokeColor="rgba(23,74,89,0.6)" fillColor="rgba(94,217,181,0.18)" /> : null}
    </MapView>
  );
}

/** Atribución del proveedor (los mapas nativos ya muestran su propio logotipo y avisos legales). */
export const MAP_ATTRIBUTION = 'Mapa: Apple Maps (iOS) o Google Maps (Android)';

const styles = StyleSheet.create({ map: { width: '100%', borderRadius: 20 }, missing: { gap: 4 } });
