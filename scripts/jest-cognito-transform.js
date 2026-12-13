// Solo para Jest: amazon-cognito-identity-js carga su BigInteger con `import()`, que Jest no admite en CommonJS. Metro sí lo
// resuelve, así que la app no pasa por aquí.
module.exports = {
  process: (source) => ({ code: source.replace(/\bimport\(('[^']+')\)/g, 'Promise.resolve().then(() => ({ default: require($1) }))') }),
};
