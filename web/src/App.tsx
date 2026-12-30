import { Bloom, EffectComposer, ToneMapping, Vignette } from '@react-three/postprocessing'
import { Canvas } from '@react-three/fiber'
import { ToneMappingMode } from 'postprocessing'
import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { DIORAMA_FOV } from './CameraRig'
import { Intro } from './components/Intro'
import { LoadBoundary } from './components/LoadBoundary'
import { PhoneGuide } from './components/PhoneGuide'
import { SiteLink } from './components/SiteLink'
import { Placard } from './components/Placard'
import { PHONE_WIDTH, Room, type View } from './Room'

const VIEWS: { name: View; label: string }[] = [
  { name: 'ROOM', label: 'Room' },
  { name: 'DESK', label: 'Desk' },
  { name: 'COMPUTER', label: 'Projects' },
  { name: 'PHONE', label: 'Fitness' },
]

// Required by the models' CC-BY licenses. See assets/ASSET_MANIFEST.csv.
const CREDITS: { href: string; text: string; modified?: boolean }[] = [
  { href: 'https://www.weather.gov/', text: 'Weather: National Weather Service (NOAA)' },
  { href: 'https://poly.pizza/m/heqgJSXzOX', text: 'smoothie by rafag2789 [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/w9sWcWlV9i', text: 'Protein Powder by Zsky [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/6Xu7mttjodo', text: 'Trophy by Casey Tumbers [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/bfLOqIV5uP', text: 'Houseplant by Quaternius', modified: true },
  { href: 'https://poly.pizza/m/Kgt363WkKd', text: 'Flower Pot by Zsky [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/44XK5UHTd4Q', text: 'Bonsai by Don Carson [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/cQ3DYD9qBVf', text: 'boooks by Jie gu [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/aiBozYlPe--', text: 'Small Stack of Paper by Jarlan Perez [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/1WggoIFq8tx', text: 'Book Stack by Danni Bittman [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/3oFfQCSsUmQ', text: 'Keyboard by Poly by Google [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/hW11P9DDXa', text: 'Executive Chair by Zsky [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/1gB0ED5l7yy', text: 'Scented candle by Poly by Google [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/cs7k_ENAZjQ', text: 'Trainer by jeremy [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/PW9q10xh5g', text: 'Dumbbell by CreativeTrio [public domain] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/fIuM_PW5prV', text: 'Coffee cup by Poly by Google [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/95I4gsdmurO', text: 'ski poles by apelab [CC-BY] via Poly Pizza', modified: true },
  { href: 'https://poly.pizza/m/V2Ebx3pvo4', text: 'Computer Mouse by CreativeTrio', modified: true },
  { href: 'https://poly.pizza/m/1A07aI9j2d', text: 'Open Book by Quaternius', modified: true },
  { href: 'https://poly.pizza/m/gKLBoRsyKe', text: 'Hoodie Character by Quaternius', modified: true },
]

// Touch screens are usually phones and tablets: fewer multisampled samples keep the effects pass affordable.
const COARSE = window.matchMedia('(pointer: coarse)').matches

// The same width at which styles.css moves "Put phone down" to the bottom.
const NARROW = window.matchMedia(`(max-width: ${PHONE_WIDTH - 1}px)`)
const watchNarrow = (changed: () => void) => {
  NARROW.addEventListener('change', changed)
  return () => NARROW.removeEventListener('change', changed)
}

// What a screen reader hears when the view changes. The computer's line stands in for the monitor's sticky note.
const ANNOUNCE: Record<View | 'BOARD', string> = {
  ROOM: 'Room view.',
  DESK: 'Desk view. Choose the computer for projects, or the phone.',
  COMPUTER: 'The computer screen shows the live website. Scroll and click it, or choose Full screen.',
  PHONE: 'Phone view: two Instagram notifications.',
  BOARD: 'Pinboard view: the photos are spread out.',
}
// Phones (narrower than PHONE_WIDTH) have no Full screen: the site fills the window and has its own way back.
const ANNOUNCE_PHONE_COMPUTER = 'The website fills the screen. Choose Back to the room to leave.'

export function App() {
  const [view, setView] = useState<View>('ROOM')
  // Entered as the room starts to appear; the intro's layer goes once the light has filled the screen.
  const [entered, setEntered] = useState(false)
  const [introGone, setIntroGone] = useState(false)
  // Once the visitor has reached the desk, the computer or the phone, the room stops pointing at the computer.
  const [seenDesk, setSeenDesk] = useState(false)
  // The pinboard's prints have separated and the camera has come close: the nearest the photos get.
  // Keyboard users reach it from the Photos button.
  const [board, setBoard] = useState(false)
  const handleEnter = useCallback(() => setEntered(true), [])
  const handleIntroDone = useCallback(() => setIntroGone(true), [])
  const nav = useRef<HTMLElement>(null)
  const narrow = useSyncExternalStore(watchNarrow, () => NARROW.matches)
  const show = useCallback((next: View) => {
    setView(next)
    setBoard(false)
    if (next !== 'ROOM') setSeenDesk(true)
  }, [])
  const handleSelectDesk = useCallback(() => show('DESK'), [show])
  const handleProjects = useCallback(() => show('COMPUTER'), [show])
  const handleOpenBoard = useCallback(() => setBoard(true), [])

  // Leaving unmounts the computer or phone controls as it's pressed, which would drop keyboard focus to the page. Hand it to the Desk button.
  const leave = useCallback(() => {
    show('DESK')
    requestAnimationFrame(() => nav.current?.querySelector<HTMLButtonElement>('[aria-current]')?.focus({ preventScroll: true }))
  }, [show])

  // One level back: the board or the desk to the room, the computer or phone to the desk. Escape leaves the
  // computer or phone the way their buttons do, so the keyboard's focus goes with it; a click has none to keep.
  const stepBack = useCallback(
    (byKeyboard = false) => {
      if (board) setBoard(false)
      else if ((view === 'COMPUTER' || view === 'PHONE') && byKeyboard) leave()
      else if (view === 'COMPUTER' || view === 'PHONE') show('DESK')
      else if (view === 'DESK') show('ROOM')
    },
    [board, view, show, leave],
  )

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') stepBack(true)
    }
    // The embedded site asks to leave. Only the site this page framed, from this origin, may.
    const message = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.data?.type !== 'portfolio:exit' || event.data?.version !== 1) return
      const frame = document.querySelector<HTMLIFrameElement>('iframe.screen-live')
      if (event.source === frame?.contentWindow) leave()
    }
    window.addEventListener('keydown', key)
    window.addEventListener('message', message)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('message', message)
    }
  }, [stepBack, leave])

  const putDown = view === 'PHONE' && (
    <div className="leave leave-phone panel-cast">
      <button className="panel leave-button" onClick={leave}>
        Put phone down
      </button>
    </div>
  )

  return (
    <LoadBoundary>
      {/* The menu and the leave buttons run along the top of a wide screen, so they come first: Tab follows this order. */}
      {/* Inert until the room shows, so keyboard focus can't land on controls behind the intro. */}
      <nav ref={nav} className={`views${entered ? ' controls-in' : ''}`} aria-label="Camera view" inert={!entered}>
        {VIEWS.map(({ name, label }) => (
          <button key={name} aria-current={!board && view === name ? 'location' : undefined} onClick={() => show(name)}>
            {label}
          </button>
        ))}
        <button
          aria-current={board ? 'location' : undefined}
          onClick={() => {
            setView('ROOM')
            setBoard(true)
          }}
        >
          Pinboard
        </button>
      </nav>
      {view === 'COMPUTER' && (
        <div className="leave leave-computer">
          <SiteLink expand />
          <span className="panel-cast">
            <button className="panel leave-button" onClick={leave}>
              Leave computer
            </button>
          </span>
        </div>
      )}
      {!narrow && putDown}
      <main className="stage">
        {/* Not role="img" on the canvas: drei mounts the desk bubbles and the live site inside its wrapper. */}
        <p className="sr-only">
          A cozy 3D room: a developer at a corner desk with two monitors, a pinboard of photos, shelves, and a window
          showing the live sky over the New Jersey coast. The menu below reaches every view.
        </p>
        <Canvas
          // CameraRig places this every frame. The narrow lens keeps the room's diorama look.
          camera={{ fov: DIORAMA_FOV, near: 1, far: 1000, position: [0, 0, 100] }}
          // The effects pass draws the final image, so the canvas's own antialiasing would be wasted, and a dense
          // phone screen needn't render every device pixel.
          dpr={[1, 1.5]}
          gl={{ antialias: false }}
          shadows="percentage"
          // A click off the object steps back. In the computer view the page takes the clicks that matter.
          onPointerMissed={() => {
            if (view !== 'COMPUTER') stepBack()
          }}
          // Lets a test read draw calls and sample motion. Stripped from production builds.
          onCreated={({ gl, scene, camera }) => {
            if (import.meta.env.DEV) Object.assign(window, { __renderer: gl, __scene: scene, __camera: camera })
          }}
        >
          <color attach="background" args={['#0b0717']} />
          <Suspense fallback={null}>
            <Room view={view} board={board} guide={entered && !seenDesk} onSelectDesk={handleSelectDesk} onOpenBoard={handleOpenBoard} onSelectComputer={handleProjects} onSelectPhone={() => show('PHONE')} />
          </Suspense>
          <EffectComposer multisampling={COARSE ? 2 : 4}>
            {/* Only values above the threshold glow: candle flames and bright highlights. */}
            <Bloom mipmapBlur intensity={0.35} luminanceThreshold={1} luminanceSmoothing={0.2} />
            <ToneMapping mode={ToneMappingMode.AGX} />
            <Vignette offset={0.35} darkness={0.55} />
          </EffectComposer>
        </Canvas>
        <Placard visible={entered && view === 'ROOM' && !board} onProjects={handleProjects} />
      </main>
      {/* At the bottom of a narrow screen, so after the notifications above it. */}
      {narrow && putDown}
      <PhoneGuide visible={view === 'PHONE'} />
      <p className="sr-only" role="status">
        {entered ? (view === 'COMPUTER' && !board && window.innerWidth < PHONE_WIDTH ? ANNOUNCE_PHONE_COMPUTER : ANNOUNCE[board ? 'BOARD' : view]) : ''}
      </p>
      <details className={`credits${entered ? ' controls-in' : ''}`} inert={!entered}>
        <summary>Credits</summary>
        <div className="panel-cast">
          <ul className="panel">
            {CREDITS.map(({ href, text, modified }) => (
              <li key={href}>
                <a href={href}>{text}</a>
                {modified && ', modified'}
              </li>
            ))}
          </ul>
        </div>
      </details>
      {/* The key restarts its fade on each view change, which is how reduced motion changes views. */}
      <div key={`${view}:${board}`} className="curtain" aria-hidden="true" />
      {!introGone && <Intro onEnter={handleEnter} onDone={handleIntroDone} />}
    </LoadBoundary>
  )
}
