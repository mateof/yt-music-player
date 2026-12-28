import { usePlayer, usePlayerTime } from '../../../player/PlayerContext'
import type { QueueItem } from '../../../player/queue'
import * as Q from '../../../player/queue'
import { LikeButton } from '../controls'
import { DeviceFace, type DeviceId } from './DeviceFace'
import type { FaceProps } from './parts'
import { useSeekDrag } from './useSeekDrag'

type Slots = Pick<FaceProps, 'artist' | 'place' | 'details' | 'tech' | 'bar' | 'tools' | 'panel' | 'queue' | 'video' | 'swipeRef' | 'showQueue' | 'showInfo'>

function knownDuration(cur: QueueItem): number {
  return (cur.kind === 'remote' ? cur.song.durationSeconds : cur.track.durationSeconds) || 0
}

function cueIdOf(cur: QueueItem): string {
  return cur.kind === 'remote' ? cur.song.videoId : cur.track.videoId || `${cur.playlist}/${cur.track.filename}`
}

export function SkinnedPlayer({ skin, cur, cover, ...slots }: Slots & { skin: DeviceId; cur: QueueItem; cover: string | null }) {
  const p = usePlayer()
  const { currentTime, buffered } = usePlayerTime()
  const { isPlaying, isLoading, duration: loaded, volume, muted } = p.playback
  const duration = isFinite(loaded) && loaded > 0 ? loaded : knownDuration(cur)
  const seekInput = useSeekDrag(duration ? Math.min(currentTime, duration) : currentTime, p.seek)
  return (
    <DeviceFace
      {...slots}
      skin={skin}
      cueId={cueIdOf(cur)}
      cover={cover}
      title={Q.itemTitle(cur)}
      artistText={cur.kind === 'remote' ? cur.song.artist : cur.track.artist || cur.playlist}
      index={p.queue.pos}
      total={p.queue.items.length}
      isPlaying={isPlaying}
      isLoading={isLoading && isPlaying}
      hasPrevious={p.hasPrevious}
      hasNext={p.hasNext}
      position={seekInput.value}
      duration={duration}
      buffered={buffered}
      seekInput={seekInput}
      seek={p.seek}
      volume={muted ? 0 : volume}
      setVolume={p.setVolume}
      toggleMute={p.toggleMute}
      shuffle={p.queue.shuffle}
      toggleShuffle={p.toggleShuffle}
      repeat={p.queue.repeat}
      cycleRepeat={p.cycleRepeat}
      previous={p.previous}
      next={p.next}
      togglePlay={p.togglePlay}
      like={<LikeButton className="icon-btn" />}
    />
  )
}
