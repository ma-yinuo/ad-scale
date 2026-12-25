import type { LocationQueryRaw } from 'vue-router'

export function scaleRecordRoute(
  patientId: string,
  recordId: string,
  query?: LocationQueryRaw,
) {
  return { name: 'scale', params: { patientId, recordId }, query }
}
