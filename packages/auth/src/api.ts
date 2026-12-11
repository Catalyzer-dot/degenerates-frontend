import { normalizeApiBaseUrl } from './url.ts'

const rawApiUrl =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_API_URL : undefined

const API_BASE_URL = normalizeApiBaseUrl(rawApiUrl)

const AUTH_LOGIN_API = `${API_BASE_URL}/api/auth/login/password`
const AUTH_REGISTER_API = `${API_BASE_URL}/api/auth/register`
const AUTH_INVITE_CODES_API = `${API_BASE_URL}/api/auth/invite-codes`
const AUTH_LOGOUT_API = `${API_BASE_URL}/api/auth/logout`
const AUTH_ME_API = `${API_BASE_URL}/api/users/me`

export {
  API_BASE_URL,
  AUTH_LOGIN_API,
  AUTH_REGISTER_API,
  AUTH_INVITE_CODES_API,
  AUTH_LOGOUT_API,
  AUTH_ME_API,
}
