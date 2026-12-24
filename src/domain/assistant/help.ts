/**
 * Cómo usar la app, respondido en el chat sin IA: frases escritas aquí con los nombres de los menús actuales. Si cambia un menú,
 * cambia aquí. ponytail: una lista de temas; con el asistente del servidor (contrato 1.1.0, H) esto queda de respaldo sin conexión.
 */
const HOW =
  /\b(como (?:puedo |hago para |le )?(?:agreg|anad|pon|cambi|edit|quit|borr|elimin|invit|activ|veo|ver|configur|conect|registr|compart|cancel|apag|prob|prueb|pag|uso|usar|pid|pedir|entr|recuper)\w*|donde (?:puedo |se )?(?:veo|ver|cambi|encuentr|agreg|configur|activ|pag|invit|estan? (?:la|el|los|las) (?:alarma|plan|planes|ajustes|avisos|notificaciones|permisos|privacidad|contactos|citas))\w*)/;

const TOPICS: [RegExp, string][] = [
  [/\bdosis\b/, 'La dosis se cambia solo en la ficha del medicamento: Rutina, Medicamentos, toca el medicamento y "Editar". Hazlo únicamente si su médico lo indicó.'],
  [/\balarma|\bsuen[ae]\b|\bsonido\b/, 'Cómo suena la alarma se elige en el celular de tu familiar: Opciones, "Alarma y permisos". Ahí mismo está "Probar la alarma".'],
  [/\bfoto\b/, 'La foto se agrega en la ficha del medicamento: Rutina, Medicamentos, toca el medicamento, "Editar" y "Agregar foto".'],
  [/\bmedicamento|\bmedicina|\bpastilla|\bremedio/, 'En Rutina, pestaña Medicamentos, toca "Agregar medicamento". También puedes escribirme aquí, por ejemplo: Ponle losartán a las 8 de la mañana.'],
  [/\bcita/, 'En Rutina, pestaña Citas, toca "Agregar". También puedes escribirme: Cita con el cardiólogo el jueves a las 10.'],
  [/\bagua\b|\bvasos?\b/, 'En Rutina, pestaña Agua. También puedes escribirme: Ponle 8 vasos de agua al día.'],
  [/\bcontacto/, 'En Rutina, pestaña Contactos, toca "Agregar". El principal es el que aparece primero para llamar.'],
  [/\bfamilia|\bherman|\benfermera|\binvit/, 'En Ajustes (el engranaje de Inicio), Familia, crea un código y compártelo. Sirve una sola vez y vence en 30 minutos.'],
  [/\bplan(es)?\b|\bpag|\bprecio/, 'En Ajustes, Plan, ves lo que incluye cada uno. Los recordatorios y los avisos de ayuda no dependen del plan.'],
  [/\bubicacion|\bmapa/, 'En la pestaña Mapas. Tu familiar decide en su celular si comparte su posición y puede dejar de hacerlo cuando quiera.'],
  [/\bcontrasena|\bclave\b/, 'La tuya se cambia en Ajustes, Cuenta. La de tu familiar, en Ajustes, Personas.'],
  [/\bletra|\btamano|\boscuro|\bcontraste/, 'En Ajustes, Apariencia. El celular de tu familiar tiene su propio tamaño de letra, en Opciones.'],
  [/\baviso|\bnotificacion|\balerta/, 'Qué te avisa BUDDY está en Ajustes, "Avisos para mí". Los avisos del celular de tu familiar, en "Notificaciones de su celular".'],
  [/\bprivacidad|\bmis datos|\bborrar? (mi )?cuenta/, 'En Ajustes: "Privacidad y legal" explica qué se guarda, y en Cuenta puedes descargar tus datos o pedir que se borren.'],
  [/\bpregunta/, 'En Rutina, pestaña Preguntas. También puedes escribirme: Pregúntale todos los días a las 8 de la noche cómo se siente.'],
];

/** `t`: texto ya normalizado (sin tildes, en minúsculas). `null` si no es una pregunta sobre la app. */
export function howTo(t: string): string | null {
  return HOW.test(t) ? (TOPICS.find(([re]) => re.test(t))?.[1] ?? null) : null;
}
