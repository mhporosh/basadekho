/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The backend's address in production (Render). Leave unset in development. */
  readonly VITE_API_URL?: string;
  /** "true" once an SMS gateway sends OTP codes; shows phone verification on the profile. */
  readonly VITE_PHONE_OTP?: string;
}
