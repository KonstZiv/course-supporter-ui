import { useWatched } from '../hooks/useWatched'

/** A video or a recording the browser plays itself; it goes on from where the student stopped. */
export function MediaFile({
  kind,
  src,
  materialId,
  onBroken,
  className,
}: {
  kind: 'video' | 'audio'
  src: string
  materialId: string
  /** It has not come, or has broken off in the middle. */
  onBroken?: (broken: boolean) => void
  className: string
}) {
  const watched = useWatched(materialId)
  const Player = kind
  return (
    <Player
      controls
      src={src}
      className={className}
      onError={() => onBroken?.(true)}
      onLoadedMetadata={({ currentTarget: player }) => {
        const from = watched.from(player.duration)
        if (from !== null) player.currentTime = from
      }}
      onTimeUpdate={({ currentTarget: player }) => watched.at(player.currentTime, player.duration)}
      onPause={watched.keep}
    />
  )
}
