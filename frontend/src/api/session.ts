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
}

interface Identity {
  accountId: string
  displayName: string
  hospitalRoles?: HospitalRole[]
}

export const identity = shallowRef<Identity | null>(null)
export const writableHospitals = computed(() => {
  const hospitals = (identity.value?.hospitalRoles ?? []).filter(({ role }) =>
    ['DOCTOR', 'STAFF'].includes(role),
  )
  return [
    ...new Map(
      hospitals.map((hospital) => [hospital.hospitalId, hospital]),
    ).values(),
  ]
})

export async function restoreSession() {
  try {
    identity.value = await apiGet<Identity>('/auth/me')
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
  identity.value = user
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
