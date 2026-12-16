import { useState } from 'react'
import { Indicator, Tabs } from '@mantine/core'
import { AnalyseIcon, LoopIcon } from '../icons'
import { accentColor } from '../colors'
import type { PracticeClip } from '../lib/practice/usePractice'
import VideoTrackerPanel from './VideoTrackerPanel'
import { VideoPracticePanel } from './VideoPracticePanel'
import { useTranslation } from 'react-i18next'

/**
 * The Video app: Practice, the camera shown a few seconds late with a
 * replay of the last stretch, and Analyse a video, the ball tracker. A
 * clip from a replay is handed from the first to the second. Both tabs
 * stay mounted, so the camera keeps recording and the replay is still
 * there when the user comes back from the analysis.
 */
export default function VideoPage() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<string | null>('practice')
  const [clip, setClip] = useState<PracticeClip & { url: string }>()
  // The clip's address outlives the analysis panel, which is why it is made and revoked here.
  const handOff = (next?: PracticeClip) => {
    if (clip) URL.revokeObjectURL(clip.url)
    setClip(next && { ...next, url: URL.createObjectURL(next.blob) })
  }
  return (
    <Tabs value={tab} onChange={setTab} keepMounted>
      <Tabs.List mb="md">
        <Tabs.Tab value="practice" leftSection={<LoopIcon size={16} />}>
          {t('shared.practice', 'Practice')}
        </Tabs.Tab>
        <Tabs.Tab value="analyse" leftSection={<AnalyseIcon size={16} />}>
          <Indicator
            inline
            size={7}
            color={accentColor}
            disabled={!clip}
            offset={-6}
            position="middle-end"
          >
            {t('video.analyseAVideo', 'Analyse a video')}
          </Indicator>
        </Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="practice">
        <VideoPracticePanel
          active={tab === 'practice'}
          onAnalyse={(next) => {
            handOff(next)
            setTab('analyse')
          }}
        />
      </Tabs.Panel>
      <Tabs.Panel value="analyse">
        <VideoTrackerPanel
          key={clip?.url}
          active={tab === 'analyse'}
          clip={clip}
          onBackToReplay={() => setTab('practice')}
          onRemoveClip={() => handOff()}
        />
      </Tabs.Panel>
    </Tabs>
  )
}
