import { computed, shallowRef } from 'vue'
import {
  ApiError,
  apiGet,
  apiWrite,
  refreshCsrf,
  resetCsrf,
  sessionExpired,
} from './client'

interface HospitalRole {
  hospitalId: string
  hospitalName?: string
  role: string
  patientId?: string | null
  actions?: string[]
  scaleScope?: string[] | null
}

interface Identity {
  accountId: string
  displayName: string
  hospitalRoles?: HospitalRole[]
  grants?: HospitalRole[]
}

export const identity = shallowRef<Identity | null>(null)
export const reportGrants = computed(() =>
  (identity.value?.hospitalRoles ?? []).filter(
    ({ actions }) =>
      actions?.includes('READ') &&
      (actions.includes('QUERY') || actions.includes('STAT')),
  ),
)
export const importHospitals = computed(() => [
  ...new Map(
    (identity.value?.hospitalRoles ?? [])
      .filter(
        ({ role, actions, patientId, scaleScope }) =>
          role === 'DATA_MANAGER' &&
          actions?.includes('IMPORT') &&
          !patientId &&
          scaleScope == null,
      )
      .map(({ hospitalId, hospitalName }) => [
        hospitalId,
        hospitalName || '医院 ' + hospitalId,
      ]),
  ),
])
export const canExportRecords = computed(() =>
  (identity.value?.hospitalRoles ?? []).some(
    ({ actions }) => actions?.includes('READ') && actions.includes('EXPORT'),
  ),
)
const medicalGrants = computed(() =>
  (identity.value?.hospitalRoles ?? []).filter(
    ({ hospitalId, role, actions }) =>
      hospitalId &&
      ['DOCTOR', 'STAFF'].includes(role) &&
      (!actions || actions.includes('READ')),
  ),
)
const medicalWriteGrants = computed(() =>
  medicalGrants.value.filter(
    ({ actions }) => !actions || actions.includes('EDIT'),
  ),
)

export const writableHospitals = computed(() => {
  const hospitals = medicalWriteGrants.value.filter(
    ({ patientId, scaleScope }) => !patientId && scaleScope == null,
  )
  return [
    ...new Map(
      hospitals.map((hospital) => [hospital.hospitalId, hospital]),
    ).values(),
  ]
})

export function canReadPatientProfile(hospitalId: string) {
  return medicalGrants.value.some(
    (grant) =>
      grant.hospitalId === hospitalId &&
      !grant.patientId &&
      grant.scaleScope == null,
  )
}

export function canCreateScale(
  hospitalId: string,
  patientId: string,
  scaleCode: string,
) {
  return medicalWriteGrants.value.some(
    (grant) =>
      grant.hospitalId === hospitalId &&
      (!grant.patientId || grant.patientId === patientId) &&
      (grant.scaleScope == null || grant.scaleScope.includes(scaleCode)),
  )
}

export function canReadScaleRecord(
  hospitalId: string,
  patientId: string,
  scaleCode: string,
) {
  return medicalGrants.value.some((grant) =>
    coversScale(grant, hospitalId, patientId, scaleCode),
  )
}

export function canReviewScaleRecord(
  hospitalId: string,
  patientId: string,
  scaleCode: string,
) {
  return medicalGrants.value.some(
    (grant) =>
      coversScale(grant, hospitalId, patientId, scaleCode) &&
      (!grant.actions || grant.actions.includes('REVIEW')),
  )
}

export function hasMedicalReadGrant() {
  return medicalGrants.value.length > 0
}

function coversScale(
  grant: HospitalRole,
  hospitalId: string,
  patientId: string,
  scaleCode: string,
) {
  return (
    grant.hospitalId === hospitalId &&
    (!grant.patientId || grant.patientId === patientId) &&
    (grant.scaleScope == null || grant.scaleScope.includes(scaleCode))
  )
}

function setIdentity(user: Identity) {
  identity.value = { ...user, hospitalRoles: user.grants ?? user.hospitalRoles }
}

export async function restoreSession() {
  try {
    setIdentity(await apiGet<Identity>('/auth/me'))
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error
    identity.value = null
  }
}

export async function signIn(username: string, password: string) {
  resetCsrf()
  const user = await apiWrite<Identity>('/auth/login', 'POST', {
    username,
    password,
  })
  // The server rotates the Session ID on login. The next write needs a fresh token.
  resetCsrf()
  setIdentity(user)
  sessionExpired.value = false
  void refreshCsrf().catch(() => {
    // An interrupted refresh will be retried when the user next makes a write.
  })
}

export async function signOut() {
  try {
    await apiWrite('/auth/logout', 'POST')
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error
  }
  resetCsrf()
  identity.value = null
  sessionExpired.value = false
}
