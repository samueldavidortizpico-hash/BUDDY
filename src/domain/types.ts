/**
 * Modelo de dominio de BUDDY v2.1. Fechas de calendario en hora local `YYYY-MM-DD`; horas `HH:mm` (24 h, local);
 * instantes en ISO 8601. Todo registro lleva `SyncMeta` para sincronizar con el servidor (docs/SINCRONIZACION.md).
 */
import type { TextScale } from '@/theme';

export type ISODate = string;
export type ClockTime = string;
export type Timestamp = string;

export type SyncStatus = 'local' | 'pending' | 'synced';

export interface SyncMeta {
  id: string;
  /** Cuenta dueña del dato (cuidador). */
  ownerUserId: string;
  /** Adulto mayor al que pertenece (null en datos de la cuenta). */
  elderId: string | null;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  /** Borrado lógico: el registro se oculta pero se conserva para sincronizar y deshacer. */
  deletedAt: Timestamp | null;
  syncStatus: SyncStatus;
  /** Versión del registro (sube en cada cambio): base de la resolución de conflictos del SyncEngine. */
  version?: number;
  /** Ya existe en el servidor (modo servidor, `src/sync`). Lo escribe solo la sincronización. */
  remote?: RemoteRef;
}

/** Versiones que dio el servidor: se devuelven al escribir para que detecte cambios de otra persona (`VERSION_CONFLICT`). */
export interface RemoteRef {
  version: number;
  /** Medicamentos: su horario en el servidor (uno por medicamento). */
  schedId?: string;
  schedVersion?: number;
  /** Medicamentos: existencias en el servidor (contrato 0.15.0). `stockQty` es la última cantidad que se sabe igual allá. */
  stockVersion?: number;
  stockQty?: number | null;
  /** Medicamentos: con cuántos días de anticipación avisa el servidor. */
  stockAlertDays?: number;
  /** Medicamentos: horarios de más en el servidor. La app los muestra juntos y, al guardar, deja uno solo. */
  extraSchedIds?: string[];
  /** Personas: la hora del chequeo que tiene el servidor (se envía solo si aquí se cambió). */
  checkinTime?: ClockTime | null;
  /** Personas: desde cuándo se borrará, si se pidió. */
  deletionAt?: string | null;
  /** Personas (1.1.0): cómo suena su alarma. Ausente = el servidor todavía no lo guarda. */
  alarmProfile?: { preset: 'NORMAL' | 'SUAVE' | 'INSISTENTE' | 'CUSTOM' | null; rings: { ringMin: number; pauseMin: number }[]; caregiverNoticeMin: number };
  /** Personas (1.1.0): si se puede usar IA. */
  ai?: { available: boolean; enabled: boolean; consent: 'NONE' | 'GRANTED' | 'REVOKED' | null };
  /** Medicamentos (1.1.0): cuándo se subió su foto al servidor (`null` = no hay) y qué foto de este celular es la misma. */
  photoAt?: string | null;
  photoSent?: string | null;
}

/** V4.3: `nurse` = enfermera o cuidadora invitada por el administrador (plan Salud). */
export type Role = 'caregiver' | 'elder' | 'nurse';

/** 0 = domingo … 6 = sábado. Lista vacía = todos los días. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

// ── Adulto mayor ─────────────────────────────────────────────
export type Gender = 'female' | 'male' | 'other' | 'undisclosed';
export type Relation = 'mother' | 'father' | 'grandmother' | 'grandfather' | 'other';
export type SummaryFrequency = 'daily' | 'weekly' | 'none';
export type ElderAppearance = 'auto' | 'light' | 'dark' | 'contrast';

export interface ElderScreenPrefs {
  textScale: TextScale;
  appearance: ElderAppearance;
  voice: boolean;
  /** 0.7 (lenta) … 1.1 (normal+). */
  voiceRate: number;
  maxSnoozes: number;
  /** Hora del aviso del día anterior a una cita (la define el cuidador; 18:00 por defecto). */
  apptNoticeTime?: ClockTime;
  /** Mostrar el nombre del medicamento en las notificaciones (pantalla de bloqueo). Apagado por defecto. */
  showMedName?: boolean;
  /** Aviso escalonado (V3.0): segundo aviso a T+N min y "sin confirmar" a T+M min. Lo define el administrador. */
  remindAfterMin?: number;
  unconfirmedAfterMin?: number;
  /** Detección de silencio: horas sin señal del celular del adulto mayor para "No puedo verificar" (12 por defecto). */
  silenceHours?: number;
}

/** Consentimiento de ubicación del adulto mayor (solo él decide; revocable en cualquier momento). */
export type LocationConsent = 'none' | 'requested' | 'granted' | 'denied' | 'revoked';

/** Ubicación compartida en primer plano, con su hora y precisión (metros). */
export interface LocationFix extends SyncMeta {
  lat: number;
  lng: number;
  accuracy: number | null;
  at: Timestamp;
}

export interface Elder extends SyncMeta {
  /** Ubicación: estado del consentimiento y fechas de solicitud y decisión. */
  locationConsent?: LocationConsent;
  locationRequestedAt?: Timestamp | null;
  locationDecidedAt?: Timestamp | null;
  /**
   * Trazabilidad del consentimiento: quién lo decidió (id de la cuenta con sesión) y por qué vía: con la cuenta propia
   * del adulto mayor (`account`) o en el teléfono entregado por su administrador (`handoff`).
   */
  locationDecidedBy?: string | null;
  locationDecidedVia?: 'account' | 'handoff' | null;
  firstName: string;
  lastName: string;
  gender: Gender;
  birthDate: ISODate | null;
  /** Edad declarada cuando no se conoce la fecha de nacimiento. */
  age: number | null;
  weightKg: number | null;
  heightCm: number | null;
  relation: Relation;
  relationOther: string;
  /** Celular del adulto mayor (opcional): para llamarlo desde las alertas y recomendaciones de BUDDY. */
  phone?: string;
  /** Quién es, en palabras de su familia: gustos, cómo le gusta que le hablen. No viaja al servidor. */
  bio?: string;
  allergies: string[];
  conditions: string[];
  /** Contraindicaciones o cosas que debe evitar (texto del cuidador). */
  avoid: string[];
  surgeries: string[];
  insurer: string;
  doctor: string;
  dietRestrictions: string[];
  foodAllergies: string[];
  checkinTime: ClockTime | null;
  summaries: SummaryFrequency;
  /** Hora del resumen diario de una línea para el administrador (20:00 por defecto). */
  summaryTime?: ClockTime;
  alertPrefs: Record<AlertKind, boolean>;
  screen: ElderScreenPrefs;
  /** Equivalencias editables para la revisión de alergias: { "penicilina": ["amoxicilina", …] }. */
  equivalences: Record<string, string[]>;
  /** Paso del asistente de registro (1–8); `setupDone` cuando se completó. */
  setupStep: number;
  setupDone: boolean;
}

// ── Medicamentos ─────────────────────────────────────────────
export type MedForm = 'tablet' | 'capsule' | 'syrup' | 'drops' | 'cream' | 'injection' | 'patch' | 'other';
export type DoseUnit = 'unit' | 'ml' | 'drops' | 'application';

export type MedSchedule =
  | { kind: 'times'; times: ClockTime[]; days: Weekday[] }
  | { kind: 'interval'; everyHours: number; from: ClockTime; days: Weekday[] };

export interface Medication extends SyncMeta {
  name: string;
  activeIngredient: string;
  /** Concentración del producto, p. ej. "50 mg". Distinta de la dosis. */
  strength: string;
  form: MedForm;
  /** Cuánto se toma cada vez (0.25, 0.5, 1, 1.5…). */
  doseAmount: number;
  doseUnit: DoseUnit;
  schedule: MedSchedule;
  startDate: ISODate;
  endDate: ISODate | null;
  /** Instrucciones del cuidador: con comida, en ayunas… */
  instructions: string;
  /** Para qué sirve, en palabras del cuidador. */
  purpose: string;
  /** Descripción: la escribe el cuidador o el servicio farmacológico futuro. Nunca la inventa BUDDY. */
  description: string;
  /** Código ATC del registro elegido (si se eligió una presentación del INVIMA). */
  atc?: string;
  /** De dónde salieron nombre, principio activo y concentración (trazabilidad); ausente = escrito a mano. */
  verifiedSource?: { source: string; id?: string; date: string } | null;
  unitsPerPackage: number | null;
  /** Existencias actuales en unidades de dosis (tabletas, ml, gotas…). null = no se registran. */
  unitsOnHand: number | null;
  refillAlertDays: number;
  /** Avisos de existencias ya dados en el ciclo actual (se limpia al volver a nivel normal, p. ej. tras una compra). */
  stockAlerted?: ('stock_low' | 'stock_out')[];
  photoUri: string | null;
  paused: boolean;
}

/** "taken" es una confirmación declarada, no una ingestión comprobada. */
export type DoseStatus = 'pending' | 'taken' | 'snoozed' | 'skipped';
/** Estado mostrado: añade "unconfirmed" cuando pasó el margen sin respuesta (no es omisión ni emergencia). */
export type DisplayDoseStatus = DoseStatus | 'unconfirmed';

/** Estado capturado en un evento; los campos nuevos son opcionales para datos anteriores. */
export interface DoseSnapshot {
  status?: DoseStatus;
  time?: ClockTime;
  date?: ISODate;
  snoozedTo?: ClockTime | null;
  stockApplied?: number | null;
}

export interface DoseHistoryEntry {
  at: Timestamp;
  by: string;
  role?: Role;
  action: string;
  from?: DoseSnapshot;
  to?: DoseSnapshot;
}

export interface DoseEvent extends SyncMeta {
  /** Posición del día, desde cero; no cambia al editar la hora. */
  slot?: number;
  /** Cupo del día capturado antes de editar; mañana rige el horario nuevo. */
  dayLimit?: number;
  cancelledAt?: Timestamp | null;
  safetyHold?: boolean;
  /** Solo agregar eventos; los registros históricos no se eliminan. */
  history?: DoseHistoryEntry[];
  medicationId: string;
  date: ISODate;
  time: ClockTime;
  status: DoseStatus;
  respondedAt: Timestamp | null;
  snoozedTo: ClockTime | null;
  snoozeCount: number;
  answeredBy: Role | null;
  /** Unidades descontadas de las existencias al confirmar (idempotencia y compensación); null = no se descontó. */
  stockApplied?: number | null;
}

export interface StockEntry extends SyncMeta {
  medicationId: string;
  /** Positivo = compra; negativo = corrección. */
  units: number;
  note: string;
}

// ── Rutina ───────────────────────────────────────────────────
export interface WaterPlan extends SyncMeta {
  glasses: number;
  times: ClockTime[];
}

export interface WaterEntry extends SyncMeta {
  date: ISODate;
  at: Timestamp;
}

export type MealKind = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface Meal extends SyncMeta {
  kind: MealKind;
  time: ClockTime;
}

export interface MealLog extends SyncMeta {
  mealId: string;
  date: ISODate;
  answer: 'yes' | 'no';
}

export type ActivityKind = 'walk' | 'stretch' | 'air' | 'breath' | 'music' | 'read' | 'call' | 'custom';

export interface Activity extends SyncMeta {
  kind: ActivityKind;
  title: string;
  time: ClockTime;
  minutes: number | null;
  days: Weekday[];
  /** Para "llamar a un familiar". */
  contactId: string | null;
  /** Meta de pasos: solo se mide con reloj conectado. */
  stepsGoal: number | null;
}

export interface ActivityLog extends SyncMeta {
  activityId: string;
  date: ISODate;
  done: boolean;
}

export interface Contact extends SyncMeta {
  name: string;
  relation: string;
  phone: string;
  primary: boolean;
}

export interface Reminder extends SyncMeta {
  title: string;
  time: ClockTime;
  days: Weekday[];
  /** Solo ese día (mensajes del cuidador). Sin valor = se repite según `days`. */
  date?: ISODate | null;
  /** Pregunta/aviso recurrente administrable desde Rutina. Ausente en recordatorios antiguos. */
  automation?: { kind: 'mood' | 'sleep' | 'emotional' | 'water' | 'meal' | 'walk' | 'medication_alert'; enabled: boolean; medicationId?: string };
}

export interface Appointment extends SyncMeta {
  title: string;
  date: ISODate;
  time: ClockTime;
  /** Dirección (calle y número). */
  place: string;
  /** Especialidad o médico. */
  doctor?: string;
  /** Clínica, hospital o consultorio. */
  institution?: string;
  city?: string;
  /** Punto de referencia ("frente al parque"). */
  reference?: string;
  /** Teléfono del consultorio. */
  phone?: string;
  notes?: string;
  /** Preguntas para llevar a la cita. */
  questions?: string[];
}

/** "Calle 10 # 5-20, Bogotá (frente al parque)". */
export function appointmentAddress(a: Pick<Appointment, 'place' | 'city' | 'reference'> & { institution?: string }): string {
  const main = [a.institution, a.place, a.city].map((x) => x?.trim()).filter(Boolean).join(', ');
  return a.reference?.trim() ? `${main}${main ? ' ' : ''}(${a.reference.trim()})` : main;
}

// ── Respuestas del adulto mayor ──────────────────────────────
export type Answer3 = 'good' | 'regular' | 'bad';

export interface CheckinAnswer extends SyncMeta {
  date: ISODate;
  mood: Answer3 | null;
  sleep: Answer3 | null;
  /** ¿Tiene algún malestar? */
  unwell: boolean | null;
  /** Modo servidor (contrato, preguntas versión 1): ¿ya comiste algo? y ¿quieres que te llamen? Ahí no se pregunta por el sueño. */
  ate?: boolean | null;
  wantsCall?: boolean | null;
  /** Respuestas exactas de automatizaciones, además de las métricas diarias ya normalizadas. */
  /** `waterEntryId`: el vaso que esa respuesta sumó (para no sumarlo dos veces ni dejarlo si la respuesta cambia). */
  automationAnswers?: Record<string, { answer: string; respondedAt: Timestamp; waterEntryId?: string }>;
}

// ── Avisos ───────────────────────────────────────────────────
export type AlertKind =
  | 'dose_unconfirmed'
  | 'stock_low'
  | 'stock_out'
  | 'allergy_match'
  | 'duplicate_ingredient'
  | 'same_class'
  | 'schedule_overlap'
  | 'help_requested'
  | 'checkin_unwell'
  /** V4: el adulto mayor activó o desactivó un permiso en su celular (avisos, ubicación, cámara). */
  | 'permission_changed';

export interface Alert extends SyncMeta {
  kind: AlertKind;
  title: string;
  detail: string;
  /** Registro relacionado (medicamento, toma, chequeo…). */
  refId: string | null;
  status: 'pending' | 'attended';
  snoozedUntil: Timestamp | null;
}

// ── Asistente ────────────────────────────────────────────────
export interface AssistantMessage extends SyncMeta {
  from: 'user' | 'buddy';
  text: string;
  /** Propuesta de acciones (JSON de AssistantAction) pendiente de confirmar. */
  proposal: string | null;
  proposalState: 'open' | 'confirmed' | 'cancelled' | null;
  quickReplies: string[];
  imageUri: string | null;
}

// ── Cuenta ───────────────────────────────────────────────────
export interface AccountSettings extends SyncMeta {
  activeElderId: string | null;
  /** PIN de 4 dígitos (hash con sal) para salir de la pantalla del adulto mayor. */
  pinHash: string | null;
  pinSalt: string | null;
  /** Sin valor = SHA-256 iterado (anterior a 2026-12-11): se migra a scrypt al escribir el PIN correcto. */
  pinKdf?: 'scrypt';
  myAlerts: Record<AlertKind, boolean>;
  permissions: { camera: boolean; notifications: boolean; health: boolean };
  demoMode: boolean;
}

export const ALERT_KINDS: AlertKind[] = [
  'dose_unconfirmed',
  'stock_low',
  'stock_out',
  'allergy_match',
  'duplicate_ingredient',
  'same_class',
  'schedule_overlap',
  'help_requested',
  'checkin_unwell',
  'permission_changed',
];
