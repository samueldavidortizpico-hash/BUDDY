/**
 * Celular del adulto mayor: responde a "¿dónde estás?" (contrato 1.1.0, D). Toma UNA posición y la envía; nada continuo ni en segundo
 * plano. Solo llega una petición si aceptó `LOCATION`; aun así, sin permiso del celular no se envía nada.
 */
import { sendMyLocation, type LocationRequest } from '@/api';
import { FEATURES } from '@/config/features';
import { currentFix } from '@/infrastructure/location';

let answered: string | null = null;

export async function answerLocationRequest(request: LocationRequest | null | undefined): Promise<void> {
  if (!FEATURES.location || !request || request.requestedAt === answered || Date.parse(request.expiresAt) <= Date.now()) return;
  answered = request.requestedAt;
  try {
    const fix = await currentFix(false);
    if (!fix.ok) {
      answered = null; // si da el permiso antes de que venza, la próxima revisión la responde
      return;
    }
    // Sin precisión conocida se dice la peor que admite el contrato, nunca una inventada.
    await sendMyLocation({ lat: fix.lat, lng: fix.lng, accuracyM: Math.min(100_000, Math.round(fix.accuracy ?? 100_000)), at: new Date().toISOString() });
  } catch (e) {
    // Venció o retiró el permiso: se descarta. Cualquier otro fallo se reintenta en la próxima revisión.
    if ((e as { code?: string }).code !== 'LOCATION_NOT_REQUESTED') answered = null;
  }
}
