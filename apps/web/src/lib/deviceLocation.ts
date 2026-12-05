import type { PracticeMapPoint } from '../api/profile'

export function deviceLocation(): Promise<PracticeMapPoint> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Location is unavailable in this browser.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      (error) =>
        reject(new Error(error.message || 'The browser could not determine your location.')),
      { timeout: 10_000 },
    )
  })
}
