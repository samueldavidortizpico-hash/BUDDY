/**
 * Lectura estricta de las respuestas: un JSON que no cumple el contrato da `BAD_RESPONSE`, nunca un dato mal tipado en
 * pantalla. Sin dependencias: el contrato es pequeño.
 */
import { ApiError } from './errors';

export type Parse<T> = (value: unknown) => T;

const bad = () => new ApiError('BAD_RESPONSE');

export const str: Parse<string> = (v) => {
  if (typeof v !== 'string') throw bad();
  return v;
};
export const num: Parse<number> = (v) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw bad();
  return v;
};
export const bool: Parse<boolean> = (v) => {
  if (typeof v !== 'boolean') throw bad();
  return v;
};
export const oneOf =
  <T extends string>(...allowed: readonly T[]): Parse<T> =>
  (v) => {
    const found = allowed.find((a) => a === v);
    if (found === undefined) throw bad();
    return found;
  };
/** Acepta `null` y también la ausencia del campo. */
export const nullable =
  <T>(parse: Parse<T>): Parse<T | null> =>
  (v) =>
    v === null || v === undefined ? null : parse(v);
/** Un campo que el contrato omite cuando está vacío. */
export const optional =
  <T>(parse: Parse<T>): Parse<T | undefined> =>
  (v) =>
    v === null || v === undefined ? undefined : parse(v);
/** Un valor que esta versión de la app no conoce se lee como `null`. Solo donde `null` es lo seguro (un rol sin permisos). */
export const knownOrNull =
  <T extends string>(...allowed: readonly T[]): Parse<T | null> =>
  (v) =>
    allowed.find((a) => a === v) ?? null;
export const list =
  <T>(parse: Parse<T>): Parse<T[]> =>
  (v) => {
    if (!Array.isArray(v)) throw bad();
    return v.map((x) => parse(x));
  };
/** Los campos de más se descartan. */
export const object =
  <T extends object>(shape: { [K in keyof T]-?: Parse<T[K]> }): Parse<T> =>
  (v) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw bad();
    const source = v as Record<string, unknown>;
    const out: Partial<T> = {};
    for (const key of Object.keys(shape) as (keyof T & string)[]) out[key] = shape[key](source[key]);
    return out as T;
  };
export const nothing: Parse<void> = () => undefined;
