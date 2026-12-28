import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Cover as CoverImage } from '../../../ui/primitives'
import { BigReel, Box, Cassette, CoverShape, Disc, Layer, Meters, Record, Speaker, Spin, Turntable } from './PlayerSkin'
import { Info, Knob, Modes, NextKey, PlayKey, PreviousKey, SeekBar, SeekRing, Stage, Times, Transport, VolumeBar, VolumeFader, Wheel, Panel, type FaceProps, type P } from './parts'
import { DiscmanLabels, DiscmanLcd } from './DiscmanLcd'
import { DjFace } from './DjDeck'
import { playedRatio, type SkinId } from './skins'
import '@fontsource/vt323/latin-400.css'
import '@fontsource/vt323/latin-ext-400.css'
import './faces.css'

export type DeviceId = Exclude<SkinId, 'cover'>

function Cover({ p, className = '' }: P & { className?: string }) {
  return (
    <div className={`bg-surface2 overflow-hidden flex items-center justify-center ${className}`}>
      <CoverImage src={p.cover} size={720} rounded="rounded-none" priority className="w-full h-full" />
    </div>
  )
}

function Progress({ p }: P) {
  return (
    <div className="face-extra">
      <SeekBar p={p} />
      <Times p={p} />
    </div>
  )
}

function TurntableFace({ p }: P) {
  return (
    <>
      <Stage p={p}>
        <Turntable cover={p.cover} isPlaying={p.isPlaying} position={p.position} duration={p.duration} bare />
        <VolumeFader p={p} />
      </Stage>
      <div className="face-plate">
        <Info p={p} />
        <Progress p={p} />
      </div>
      <Transport p={p} />
    </>
  )
}

function SleeveFace({ p }: P) {
  return (
    <>
      <Stage p={p} ratio={0.86}>
        <div className="absolute inset-x-[4%] aspect-square skin-rise" style={{ top: p.isPlaying ? '0%' : '12%' }}>
          <Record cover={p.cover} on={p.isPlaying} />
        </div>
        <Cover p={p} className="absolute inset-x-0 bottom-0 aspect-square shadow-2xl" />
      </Stage>
      <Info p={p} />
      <Progress p={p} />
      <Transport p={p} />
      <div className="face-extra">
        <VolumeBar p={p} />
      </div>
    </>
  )
}

function DiscFace({ p, children, hub }: P & { children: ReactNode; hub: number }) {
  return (
    <>
      <Stage p={p}>
        <Box cx={50} cy={50} width={89}>
          {children}
        </Box>
        <SeekRing p={p} />
        <Box cx={50} cy={50} width={hub}>
          <PlayKey p={p} className="face-hub" />
        </Box>
      </Stage>
      <div className="face-booklet">
        <Info p={p} align="center" />
        <div className="face-extra">
          <Times p={p} />
        </div>
      </div>
      <Transport p={p} play={!!p.panel || !!p.video} />
      <div className="face-extra">
        <VolumeBar p={p} />
      </div>
    </>
  )
}

function DiscmanFace({ p }: P) {
  return (
    <>
      <Stage p={p}>
        <Disc cover={p.cover} on={p.isPlaying} played={playedRatio(p.position, p.duration)} />
      </Stage>
      <DiscmanLabels p={p} />
      <DiscmanLcd p={p} />
      <Transport p={p} />
      <div className="face-extra discman-volume">
        <VolumeBar p={p} />
      </div>
    </>
  )
}

function CassetteFace({ p }: P) {
  return (
    <>
      <Stage p={p} ratio={392 / 252} className={p.panel ? '' : 'deck-window'}>
        <div className="absolute aspect-square pointer-events-none" style={{ width: '102.04%', left: '-1.02%', top: '-29.4%' }}>
          <Cassette {...p} artist={p.artistText} />
        </div>
      </Stage>
      <Info p={p} />
      <Progress p={p} />
      <Transport p={p} />
      <div className="face-extra">
        <VolumeBar p={p} />
      </div>
    </>
  )
}

function BoomboxFace({ p }: P) {
  return (
    <>
      <div className="face-extra boombox-dial">
        <div className="flex justify-between text-[10px] font-bold px-2" aria-hidden>
          {[88, 92, 96, 100, 104, 108].map((mhz) => (
            <span key={mhz}>{mhz}</span>
          ))}
        </div>
        <SeekBar p={p} />
        <div className="px-2">
          <Times p={p} />
        </div>
      </div>
      <Stage p={p}>
        <Speaker cx={25} cy={75} width={48} on={p.isPlaying} />
        <Speaker cx={75} cy={75} width={48} on={p.isPlaying} />
        <Speaker cx={12} cy={24} width={20} on={p.isPlaying} />
        <Speaker cx={88} cy={24} width={20} on={p.isPlaying} />
        <Cover p={p} className="boombox-door absolute left-[26%] top-0 w-[48%] aspect-square" />
      </Stage>
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <Info p={p} />
        </div>
        <Knob p={p} />
      </div>
      <Transport p={p} />
    </>
  )
}

function ReelFace({ p }: P) {
  const played = playedRatio(p.position, p.duration)
  return (
    <>
      <Stage p={p} ratio={400 / 420}>
        <div className="absolute inset-x-0 top-0 aspect-square">
          <Layer>
            <path d="M6 110 L52 238 H348 L394 110" fill="none" stroke="#6d4a33" strokeWidth={3} />
            <rect x={130} y={218} width={140} height={38} rx={6} fill="#b4bac4" />
            <rect x={142} y={230} width={116} height={14} rx={3} fill="#374151" />
            {[52, 348].map((x) => (
              <circle key={x} cx={x} cy={232} r={11} fill="#b4bac4" />
            ))}
          </Layer>
          <BigReel cx={25} cy={25} width={49} on={p.isPlaying} share={1 - played} />
          <BigReel cx={75} cy={25} width={49} on={p.isPlaying} share={played} />
        </div>
        <div className="absolute inset-x-0 bottom-0">
          <Meters active={p.isPlaying} />
        </div>
      </Stage>
      <div data-part="panel" className="face-lcd">
        <Info p={p} />
        <Progress p={p} />
      </div>
      <Transport p={p} />
      <div className="face-extra">
        <VolumeBar p={p} />
      </div>
    </>
  )
}

function MiniDiscFace({ p }: P) {
  return (
    <>
      <Stage p={p}>
        <div className="minidisc-well absolute inset-0 rounded-full" />
        <Box cx={50} cy={50} width={94}>
          <Disc cover={p.cover} on={p.isPlaying} played={playedRatio(p.position, p.duration)} />
        </Box>
        <div className="minidisc-shutter absolute top-[31%] -right-5 w-[24%] h-[38%]">
          <i />
        </div>
      </Stage>
      <div className="face-sticker">
        <Info p={p} />
        <Progress p={p} />
      </div>
      <Transport p={p} />
      <div className="face-extra">
        <VolumeBar p={p} />
      </div>
    </>
  )
}

function HiFiFace({ p }: P) {
  return (
    <>
      <div className="face-extra w-full max-w-sm mx-auto">
        <Meters active={p.isPlaying} />
      </div>
      <Stage p={p}>
        <Cover p={p} className="absolute inset-0 rounded" />
      </Stage>
      <div data-part="panel" className="face-lcd">
        <Info p={p} />
        <Progress p={p} />
      </div>
      <div className="flex items-center gap-4">
        <div className="flex-1 min-w-0 space-y-2">
          <div data-part="controls" className="face-row">
            <PreviousKey p={p} />
            <PlayKey p={p} />
            <NextKey p={p} />
          </div>
          <Modes p={p} />
        </div>
        <Knob p={p} />
      </div>
    </>
  )
}

function PocketFace({ p }: P) {
  return (
    <>
      <div data-part="panel" className="pocket-lcd">
        {p.bar}
        {p.panel || (
          <div className="flex-1 min-h-0 flex flex-col gap-2 p-3">
            <div className="flex-1 min-h-0 flex items-center gap-3">
              <div className="flex-[0_1_45%] self-stretch flex min-h-0">
                <Stage p={p}>
                  <Cover p={p} className="absolute inset-0 shadow-lg" />
                </Stage>
              </div>
              <div className="flex-1 min-w-0">
                <Info p={p} />
              </div>
            </div>
            <Progress p={p} />
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <Modes p={p} />
              </div>
              <div className="flex-1 min-w-0">
                <VolumeBar p={p} />
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="face-stage pocket-body">
        <Wheel p={p} />
      </div>
    </>
  )
}

function PolaroidFace({ p }: P) {
  return (
    <div data-part="panel" className="photo-paper">
      <Stage p={p}>
        <Cover p={p} className="absolute inset-0 photo-print" />
      </Stage>
      <Info p={p} align="center" />
      <Progress p={p} />
      <Transport p={p} />
      <div className="face-extra">
        <VolumeBar p={p} />
      </div>
    </div>
  )
}

function VideoFace({ p }: P) {
  return (
    <>
      {!p.panel && (
        <div className="video-screen">
          {p.video || (
            <div ref={p.swipeRef} onClick={p.togglePlay} className="absolute inset-0 cursor-pointer select-none touch-pan-y">
              <div className="video-backdrop" aria-hidden>
                <Cover p={p} className="w-full h-full" />
              </div>
              <Cover p={p} className="absolute inset-y-0 left-1/2 -translate-x-1/2 aspect-square" />
            </div>
          )}
        </div>
      )}
      <div className="face-extra video-progress">
        <SeekBar p={p} />
        <Times p={p} />
      </div>
      <Info p={p} />
      <Transport p={p} />
      {p.panel ? <Panel p={p} /> : p.queue ? <div className="video-next">{p.queue}</div> : <VolumeBar p={p} />}
    </>
  )
}

function StreamFace({ p }: P) {
  return (
    <>
      <Stage p={p}>
        <Cover p={p} className="absolute inset-0 rounded-lg shadow-2xl" />
      </Stage>
      <Info p={p} />
      <Progress p={p} />
      <Transport p={p} />
      <div className="face-extra">
        <VolumeBar p={p} />
      </div>
    </>
  )
}

const FACES: Record<DeviceId, (props: P) => ReactNode> = {
  video: VideoFace,
  stream: StreamFace,
  turntable: TurntableFace,
  sleeve: SleeveFace,
  picture: ({ p }) => (
    <DiscFace p={p} hub={22}>
      <Record cover={p.cover} on={p.isPlaying} picture />
    </DiscFace>
  ),
  cd: ({ p }) => (
    <DiscFace p={p} hub={25}>
      <Disc cover={p.cover} on={p.isPlaying} played={playedRatio(p.position, p.duration)} />
    </DiscFace>
  ),
  discman: DiscmanFace,
  cassette: CassetteFace,
  boombox: BoomboxFace,
  reel: ReelFace,
  minidisc: MiniDiscFace,
  hifi: HiFiFace,
  pocket: PocketFace,
  polaroid: PolaroidFace,
  halo: ({ p }) => (
    <DiscFace p={p} hub={26}>
      <div className="skin-pulse absolute inset-0 rounded-full skin-glow" data-on={p.isPlaying} />
      <div className="absolute inset-0 rounded-full overflow-hidden">
        <Spin on={p.isPlaying} seconds={30}>
          <Layer size={200}>
            <CoverShape cover={p.cover} x={0} y={0} width={200} shape={<rect width={200} height={200} />} />
          </Layer>
        </Spin>
      </div>
    </DiscFace>
  ),
  deckblue: ({ p }) => <DjFace p={p} model="deckblue" />,
  deckgreen: ({ p }) => <DjFace p={p} model="deckgreen" />
}

export function DeviceFace({ skin, ...p }: FaceProps & { skin: DeviceId }) {
  const { t } = useTranslation('player')
  const Face = FACES[skin]
  return (
    <section className="face" data-open={!!p.panel} aria-label={t('nowPlaying.title')}>
      {skin !== 'pocket' && p.bar}
      <Face p={p} />
      {p.tools}
    </section>
  )
}
