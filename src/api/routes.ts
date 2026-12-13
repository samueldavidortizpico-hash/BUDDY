/**
 * Todas las rutas que usa la app, en un solo lugar. `contract.test.ts` comprueba que cada una está en
 * docs/backend/openapi.yaml y que ninguna está marcada como NO DESPLEGADA en docs/backend/api-dev.md.
 * Medicamentos y horarios (entrega D) no están en dev: no añadirlos aquí hasta que el backend quite esa marca.
 */
export const ROUTES = {
  getMe: 'GET /me',
  putMe: 'PUT /me',
  putDevice: 'PUT /devices/{deviceId}',
  deleteDevice: 'DELETE /devices/{deviceId}',
} as const;

type Method = 'GET' | 'PUT' | 'POST' | 'DELETE';
type Params<R extends string> = R extends `${string}{${infer P}}${infer Rest}` ? P | Params<Rest> : never;

/** Método y ruta con sus parámetros codificados. Faltar un parámetro es un error de tipos. */
export function route<R extends (typeof ROUTES)[keyof typeof ROUTES]>(template: R, ...args: Params<R> extends never ? [] : [Record<Params<R>, string>]) {
  const [method, path] = template.split(' ') as [Method, string];
  const params: Record<string, string> = args[0] ?? {};
  return { method, path: path.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(params[name])) };
}
