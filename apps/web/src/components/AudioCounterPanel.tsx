import { useAudioCounter } from '@gojuggle/audio-tracker-react'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { useAudioPracticeLog } from '../hooks/useAudioPracticeLog'
import { AudioCounterView } from './AudioCounterView'

/**
 * Times juggling runs from the microphone. Grant mic access and start
 * juggling: a small on-device model hears when a run starts and stops, and
 * the run's tempo gives an estimate of its catches. A recording can also be
 * uploaded for the same analysis. Logged in, completed runs can be logged to
 * the user's practice as they finish (see AudioPracticeMode).
 */
export default function AudioCounterPanel() {
  const loggedIn = Boolean(useCurrentUser().data)
  const practice = useAudioPracticeLog(loggedIn)
  const counter = useAudioCounter({ onRun: practice.onRun })
  return <AudioCounterView counter={counter} loggedIn={loggedIn} practice={practice} />
}
