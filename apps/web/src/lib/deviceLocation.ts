import type { PracticeMapPoint } from '../api/profile'
import i18next from 'i18next'

export async function deviceLocationPermission(): Promise<PermissionState | undefined> {
  try {
    return (await navigator.permissions?.query({ name: 'geolocation' }))?.state
  } catch {
    return undefined
  }
}

/** Trigger the browser prompt without requiring a position to enable the setting. */
export async function requestDeviceLocationAccess(): Promise<void> {
  if ((await deviceLocationPermission()) === 'granted') return
  try {
    await deviceLocation()
  } catch (error) {
    if ((await deviceLocationPermission()) !== 'granted') throw error
  }
}

export function deviceLocation(): Promise<PracticeMapPoint> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Location is unavailable in this browser.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      (error) => {
        const message =
          error.code === error.TIMEOUT
            ? i18next.t(
                'shared.yourBrowserCouldNotFindYourLocationIn',
                'Your browser could not find your location in time. Try again or place a pin manually.',
              )
            : error.message ||
              i18next.t(
                'shared.theBrowserCouldNotDetermineYourLocation',
                'The browser could not determine your location.',
              )
        reject(new Error(message))
      },
      { timeout: 10_000 },
    )
  })
}
