// The 3D view (W2-3): every floor's walls with their openings cut, and the slabs under the rooms,
// stacked at their elevations. Orbit with a drag, zoom with the wheel or a pinch.
import { useEffect, useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { DoubleSide, type BufferGeometry } from 'three'
import { buildingModel, type Project } from '@designi/shared'
import { slabGeometry, wallGeometry } from './meshes'

/** Scene scale: the model is in mm, the camera works in metres. */
const MM = 0.001

type Built = { walls: { key: string; geometry: BufferGeometry; floor: number }[]; slabs: { key: string; geometry: BufferGeometry }[] }

function useGeometry(project: Project) {
  const model = useMemo(() => buildingModel(project), [project])
  const built: Built = useMemo(
    () => ({
      walls: model.floors.flatMap((f, fi) => f.walls.map((w) => ({ key: `${f.floorId}:${w.wallId}`, geometry: wallGeometry(w), floor: fi }))),
      slabs: model.floors.flatMap((f) => f.slabs.map((s) => ({ key: `${f.floorId}:${s.roomId}`, geometry: slabGeometry(s) }))),
    }),
    [model],
  )
  // geometry lives on the GPU: free it when the model changes
  useEffect(() => () => [...built.walls, ...built.slabs].forEach((m) => m.geometry.dispose()), [built])
  return { model, built }
}

function framing(project: Project) {
  const pts = project.floors.flatMap((f) => f.corners)
  if (pts.length === 0) return { centre: [0, 0, 0] as const, size: 8 }
  const xs = pts.map((c) => c.x)
  const ys = pts.map((c) => c.y)
  const top = Math.max(...project.floors.map((f) => f.elevation + f.wallHeight))
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), top) * MM
  return { centre: [((Math.min(...xs) + Math.max(...xs)) / 2) * MM, (top / 2) * MM, ((Math.min(...ys) + Math.max(...ys)) / 2) * MM] as const, size }
}

/** The grid sits under the lowest slab, in scene metres. */
function ground(project: Project): number {
  return (Math.min(...project.floors.map((f) => f.elevation - f.slabThickness)) - 1) * MM
}

export function ModelView({ project }: { project: Project }) {
  const { model, built } = useGeometry(project)
  const { centre, size } = useMemo(() => framing(project), [project])
  const holes = model.floors.reduce((n, f) => n + f.walls.reduce((k, w) => k + w.holes.length, 0), 0)
  const tallest = Math.max(0, ...model.floors.flatMap((f) => f.walls.map((w) => w.baseZ + w.height)))
  return (
    <div
      className="model-3d"
      data-testid="model-3d"
      data-floors={model.floors.length}
      data-walls={built.walls.length}
      data-openings={holes}
      data-top={Math.round(tallest)}
      aria-label={`3D view: ${model.floors.length} floors, ${built.walls.length} walls, ${holes} doors and windows`}
      role="img"
    >
      <Canvas frameloop="demand" camera={{ position: [centre[0] + size * 1.4, centre[1] + size * 1.3, centre[2] + size * 1.9], fov: 40, near: 0.05, far: 500 }}>
        <color attach="background" args={['#F6F8F4']} />
        <hemisphereLight args={['#ffffff', '#c9d2c6', 1.6]} />
        <directionalLight position={[10, 18, 8]} intensity={1.4} />
        <group scale={MM}>
          {built.slabs.map((s) => (
            <mesh key={s.key} geometry={s.geometry}>
              <meshStandardMaterial color="#E4E1D8" side={DoubleSide} />
            </mesh>
          ))}
          {built.walls.map((w) => (
            <mesh key={w.key} geometry={w.geometry}>
              <meshStandardMaterial color={w.floor % 2 === 0 ? '#FBFBF8' : '#F1F4EE'} />
            </mesh>
          ))}
        </group>
        <gridHelper args={[Math.ceil(size * 3), Math.ceil(size * 3), '#C9D2C6', '#E1E6DF']} position={[centre[0], ground(project), centre[2]]} />
        <OrbitControls makeDefault target={[centre[0], centre[1], centre[2]]} />
      </Canvas>
    </div>
  )
}
