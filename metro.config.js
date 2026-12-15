/**
 * Configuración de Expo sin cambios, salvo una: la pantalla temporal de pruebas (src/app/dev/sandbox.tsx) solo existe en
 * desarrollo y con EXPO_PUBLIC_DEV_SANDBOX=1. Expo Router convierte en ruta todo archivo de src/app y no tiene cómo excluir uno;
 * si Metro no lo ve, no hay ruta ni código en el paquete. Expo fija NODE_ENV=production al exportar y al compilar en EAS.
 */
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

if (process.env.NODE_ENV !== 'development' || process.env.EXPO_PUBLIC_DEV_SANDBOX !== '1') {
  config.resolver.blockList = [config.resolver.blockList ?? [], /[\\/]src[\\/]app[\\/]dev[\\/]sandbox\.tsx$/].flat();
}

module.exports = config;
