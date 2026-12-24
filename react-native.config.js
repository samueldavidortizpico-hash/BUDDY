/** La alarma es solo de Android: en iPhone, `react-native-notify-kit` se quedaría con los avisos que maneja `expo-notifications`. */
module.exports = { dependencies: { 'react-native-notify-kit': { platforms: { ios: null } } } };
