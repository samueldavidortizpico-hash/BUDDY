/**
 * ¿Los avisos del adulto mayor pasaron a otro celular? El contrato 0.8.0 no trae cómo saberlo (en el backend es una propuesta sin
 * aprobar), así que esto responde siempre que no y `FEATURES.displacedDevice` está apagada.
 *
 * Cuando `GET /me` lo publique: copiar el contrato, leer el campo en `src/api/me.ts`, compararlo aquí con el id de este
 * celular y encender la bandera. `contract.test.ts` falla el día que el contrato lo traiga y esto siga igual.
 */
export async function isDisplaced(): Promise<boolean> {
  return false;
}
