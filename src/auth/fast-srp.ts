/**
 * SRP rápido en el teléfono. La librería calcula las potencias de 3072 bits con enteros escritos en JS. Hermes no tiene JIT:
 * medido sin JIT en un PC (2026-12-13), cada potencia grande tarda unos 6 s con la pantalla bloqueada, y un inicio de sesión
 * hace cuatro. `BigInt` es nativo en Hermes y hace lo mismo en milisegundos. Solo cambia esa operación; el resto es de AWS.
 *
 * Importa un archivo interno a propósito: la versión está fijada en package.json. Al actualizar la librería el nombre cambia
 * y Metro falla al empaquetar; hay que poner el nuevo (y el de Jest, en package.json) o borrar esto si ya usa BigInt.
 */
// @ts-expect-error -- archivo interno, sin tipos; abajo se le pone el suyo
import LibraryBigInteger from '../../node_modules/amazon-cognito-identity-js/dist/BigInteger-QWBFNGJE.js';

interface BigIntegerLike {
  toString(radix: number): string;
}
interface BigIntegerClass {
  new (value: string, radix: number): BigIntegerLike;
  prototype: { modPow(exponent: BigIntegerLike, modulus: BigIntegerLike): Promise<BigIntegerLike> };
}

const BigInteger = LibraryBigInteger as BigIntegerClass;

function toBigInt(n: BigIntegerLike): bigint {
  const hex = n.toString(16);
  return hex.startsWith('-') ? -BigInt(`0x${hex.slice(1)}`) : BigInt(`0x${hex}`);
}

BigInteger.prototype.modPow = async function (this: BigIntegerLike, exponent, modulus) {
  const m = toBigInt(modulus);
  let base = ((toBigInt(this) % m) + m) % m; // SRP resta: la base puede llegar negativa
  let result = 1n;
  for (let e = toBigInt(exponent); e > 0n; e >>= 1n) {
    if (e & 1n) result = (result * base) % m;
    base = (base * base) % m;
  }
  return new BigInteger(result.toString(16), 16);
};

export { BigInteger };
