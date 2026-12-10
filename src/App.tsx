import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

type Position = {
  latitude: number
  longitude: number
  speed: number
  course: number
  fixTime: string | null
}

type Boat = {
  id: number
  name: string
  uniqueId: string
  status: string
  lastUpdate: string | null
  position: Position | null
}

type EventItem = {
  id: string
  name: string
  start_time: string | null
  end_time: string | null
  status: string
  timingEnabled?: boolean
  trackingMode?: 'normal' | 'long'
  created_at: string
  updated_at: string
}

type CoursePoint = {
  id?: number
  event_id?: string
  point_type: 'buoy' | 'waypoint'
  name: string | null
  latitude: number
  longitude: number
  point_order: number
  rounding_side?: 'port' | 'starboard' | null
}

type CourseLine = {
  id?: number
  event_id?: string
  line_type: 'start' | 'finish'
  a_latitude: number
  a_longitude: number
  b_latitude: number
  b_longitude: number
}

type RaceTimingEntry = {
  deviceId: number
  boatName: string
  skipper: string | null
  handicap: number
  color: string | null
  speed: number | null
  finished: boolean
  finishTime: string | null
  elapsedSeconds: number | null
  correctedSeconds: number | null
}

type RaceTimingData = {
  startUtc: string | null
  finishLineReady: boolean
  entries: RaceTimingEntry[]
}

type LiveResponse = {
  ok: boolean
  updatedAt: string
  boats: Boat[]
  course?: CoursePoint[]
  lines?: CourseLine[]
  raceTiming?: RaceTimingData | null
}

type MapWeather = {
  temperature: number
  windSpeed: number
  windDirection: number
  windGust: number
  latitude: number
  longitude: number
  updatedAt: number
}

type MapWebcam = {
  id: number
  title: string
  latitude: number
  longitude: number
  city: string
  region: string
  imageUrl: string | null
  detailUrl: string | null
  playerUrl: string | null
  lastUpdatedOn: string | null
}

type WindStation = {
  id: string
  name: string
  latitude: number
  longitude: number
  windDirection: number | null
  variableWind: boolean
  windSpeed: number
  windGust: number
  temperature: number | null
  observedAt: string | null
  rawMetar: string
  source?: string
}

type AisVessel = {
  mmsi: string
  name: string
  latitude: number
  longitude: number
  speed: number
  course: number
  heading: number | null
  lastSeen: string
  messageType: string
}

function formatAisAge(
  value: string,
) {
  const ageMs =
    Date.now() -
    new Date(value).getTime()

  if (
    !Number.isFinite(ageMs) ||
    ageMs < 0
  ) {
    return 'agora'
  }

  const minutes =
    Math.floor(
      ageMs / 60_000,
    )

  if (minutes < 1) {
    return 'agora'
  }

  if (minutes === 1) {
    return 'há 1 min'
  }

  return `há ${minutes} min`
}

function formatBoatPositionAge(
  value: string | null,
) {
  if (!value) return 'sem hora'

  const ageMs =
    Date.now() -
    new Date(value).getTime()

  if (
    !Number.isFinite(ageMs) ||
    ageMs < 0
  ) {
    return 'agora'
  }

  const minutes =
    Math.floor(
      ageMs / 60_000,
    )

  if (minutes < 1) {
    return 'agora'
  }

  if (minutes < 60) {
    return `há ${minutes} min`
  }

  const hours =
    Math.floor(
      minutes / 60,
    )

  const remainingMinutes =
    minutes % 60

  if (hours < 24) {
    return remainingMinutes > 0
      ? `há ${hours} h ${remainingMinutes} min`
      : `há ${hours} h`
  }

  const days =
    Math.floor(
      hours / 24,
    )

  const remainingHours =
    hours % 24

  return remainingHours > 0
    ? `há ${days} d ${remainingHours} h`
    : `há ${days} d`
}

function windCardinal(degrees: number) {
  const directions = [
    'N', 'NE', 'E', 'SE',
    'S', 'SW', 'W', 'NW',
  ]

  const normalized =
    ((degrees % 360) + 360) % 360

  return directions[
    Math.round(normalized / 45) % 8
  ]
}

type AdminDevice = {
  id: number
  name: string
  uniqueId: string
  status: string
  lastUpdate: string | null
  color?: string | null
  skipper?: string | null
  timeHandicap?: number | null
}

type LibraryBuoy = {
  id: number
  name: string
  latitude: number
  longitude: number
  created_at?: string
  updated_at?: string
}

type TrackPoint = {
  latitude: number
  longitude: number
  fixTime: string | null
}

type BoatTrack = {
  deviceId: number
  boatName: string
  positions: TrackPoint[]
}


type ReplayPosition = {
  latitude: number
  longitude: number
  speed: number
  course: number
  fixTime: string | null
}

type ReplayTrack = {
  deviceId: number
  boatName: string
  positions: ReplayPosition[]
}

type ReplayEventData = {
  ok: boolean
  event: EventItem & {
    startUtc: string
    endUtc: string
  }
  participants: Array<{
    traccar_device_id: number
    boat_name: string
  }>
  course: CoursePoint[]
  lines: CourseLine[]
  tracks: ReplayTrack[]
}

const BOAT_COLORS = [
  '#e53935',
  '#1e88e5',
  '#43a047',
  '#fb8c00',
  '#8e24aa',
  '#00897b',
  '#3949ab',
  '#f4511e',
  '#6d4c41',
  '#00acc1',
  '#7cb342',
  '#d81b60',
]

const GENERAL_VIEW_BOUNDS = L.latLngBounds(
  [36.75, -29.25],
  [39.35, -24.65],
)

function addNauticalMapLayers(
  map: L.Map,
) {
  L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
      maxZoom: 19,
      attribution:
        '&copy; OpenStreetMap contributors',
    },
  ).addTo(map)

  L.tileLayer(
    'https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png',
    {
      maxZoom: 18,
      opacity: 0.9,
      attribution:
        'Map data &copy; OpenSeaMap contributors',
    },
  ).addTo(map)
}

function App() {
  const path = window.location.pathname

  if (path === '/app' || path === '/app/') {
    return <InstallAppPage />
  }

  if (path.startsWith('/replay')) {
    return <ReplayView />
  }

  if (path.startsWith('/admin/regata')) {
    return <RaceModeView />
  }

  if (path.startsWith('/admin')) {
    return <AdminView />
  }

  return <PublicLiveView />
}

function InstallAppPage() {
  return (
    <main className="install-page">
      <header className="install-header">
        <a href="/" className="install-brand">
          <img src="/pwa-192.png" alt="" />
          <span><small>REGATA LIVE</small><strong>Sailinghorta Live</strong></span>
        </a>
        <a href="/" className="install-back">← Voltar ao mapa</a>
      </header>
      <div className="install-content">
        <div className="install-hero">
          <span className="install-eyebrow">TRANSMISSÃO GPS NAS REGATAS</span>
          <h1>Coloca o teu barco no mapa.</h1>
          <p>Instala a aplicação no telemóvel, indica o nome do barco e transmite a tua posição durante a regata.</p>
        </div>
        <div className="install-platforms">
          <section className="install-card featured">
            <span className="install-platform">ANDROID</span>
            <h2>SailingHorta GPS</h2>
            <p>Aplicação preparada para transmitir a posição do teu barco para o Sailinghorta Live.</p>
            <a className="install-primary" href="/downloads/sailinghorta-live.apk" download="sailinghorta-live.apk">Descarregar aplicação Android ↓</a>
            <p className="install-footnote">Ficheiro APK · Instalação fora da Google Play</p>
          </section>
          <section className="install-card">
            <span className="install-platform">IPHONE / IOS</span>
            <h2>Traccar Client</h2>
            <p>No iPhone, utiliza a aplicação oficial Traccar Client e configura o servidor indicado abaixo.</p>
            <a className="install-secondary" href="https://apps.apple.com/pt/app/traccar-client/id843156974" target="_blank" rel="noopener noreferrer">Abrir na App Store ↗</a>
            <p className="install-footnote"><strong>Nas Definições da app:</strong> Precisão da posição: Máxima · Distância: 5 m · Intervalo: 5 s · Ângulo: 10°</p>
          </section>
        </div>
        <section className="install-steps">
          <h2>Como começar</h2>
          <ol>
            <li><strong>Instala a aplicação.</strong> No Android, abre o APK descarregado. Se o telemóvel pedir autorização para instalar aplicações desta origem, permite-a apenas para esta instalação.</li>
            <li><strong>Indica o nome do barco.</strong> Usa esse nome como identificador e comunica-o ao João Nunes para que o barco seja adicionado ao servidor.</li>
            <li><strong>Confirma o servidor.</strong> No iPhone, coloca <code>https://api.sailinghortalive.com</code> no campo do servidor.</li>
            <li><strong>Autoriza a localização.</strong> Escolhe <strong>Permitir sempre</strong> quando o sistema apresentar essa opção. No Android, coloca a bateria da aplicação em <strong>Sem restrições</strong> ou <strong>Não otimizar</strong>.</li>
            <li><strong>Inicia a transmissão.</strong> Ativa o rastreio contínuo antes da regata. Podes bloquear o ecrã, mas não forces o encerramento da aplicação.</li>
          </ol>
          <div className="install-alert"><strong>Importante:</strong> no final da regata, desativa o rastreio contínuo para deixar de transmitir a localização.</div>
        </section>
        <footer className="install-footer"><a href="/">Voltar ao Sailinghorta Live →</a></footer>
      </div>
    </main>
  )
}

type LiveMeasurementTarget = {
  latitude: number
  longitude: number
  label: string
  boatId?: number
}

function bearingDegrees(
  fromLat: number,
  fromLon: number,
  toLat: number,
  toLon: number,
) {
  const toRad = (value: number) =>
    (value * Math.PI) / 180

  const phi1 = toRad(fromLat)
  const phi2 = toRad(toLat)
  const deltaLon = toRad(toLon - fromLon)

  const y =
    Math.sin(deltaLon) * Math.cos(phi2)

  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) *
      Math.cos(phi2) *
      Math.cos(deltaLon)

  return (
    (Math.atan2(y, x) * 180) / Math.PI +
    360
  ) % 360
}

function formatEtaHours(hours: number) {
  if (
    !Number.isFinite(hours) ||
    hours < 0
  ) {
    return '—'
  }

  const totalMinutes =
    Math.round(hours * 60)

  if (totalMinutes < 60) {
    return `${totalMinutes} min`
  }

  const wholeHours =
    Math.floor(totalMinutes / 60)

  const minutes =
    totalMinutes % 60

  if (minutes === 0) {
    return `${wholeHours} h`
  }

  return `${wholeHours} h ${minutes} min`
}

function formatEstimatedArrival(
  etaHours: number,
) {
  if (
    !Number.isFinite(etaHours) ||
    etaHours < 0
  ) {
    return '—'
  }

  const arrival =
    new Date(
      Date.now() +
        etaHours *
          60 *
          60 *
          1000,
    )

  return new Intl.DateTimeFormat(
    'pt-PT',
    {
      timeZone:
        'Atlantic/Azores',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    },
  ).format(arrival)
}

function formatRaceDuration(
  seconds: number,
) {
  const safeSeconds =
    Math.max(
      0,
      Math.round(
        Number.isFinite(seconds)
          ? seconds
          : 0,
      ),
    )

  const hours =
    Math.floor(
      safeSeconds / 3600,
    )

  const minutes =
    Math.floor(
      (safeSeconds % 3600) /
        60,
    )

  const secs =
    safeSeconds % 60

  return [
    hours,
    minutes,
    secs,
  ]
    .map((value) =>
      String(value).padStart(2, '0'),
    )
    .join(':')
}

function azoresLocalMinute() {
  const parts =
    new Intl.DateTimeFormat(
      'en-CA',
      {
        timeZone: 'Atlantic/Azores',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      },
    ).formatToParts(new Date())

  const values =
    Object.fromEntries(
      parts
        .filter(
          (part) =>
            part.type !== 'literal',
        )
        .map(
          (part) => [
            part.type,
            part.value,
          ],
        ),
    )

  return (
    `${values.year}-${values.month}-${values.day}` +
    `T${values.hour}:${values.minute}`
  )
}

function formatPublicEventDate(
  value: string | null,
) {
  if (!value) return ''

  const datePart = value.slice(0, 10)
  const [year, month, day] =
    datePart.split('-')

  if (!year || !month || !day) {
    return ''
  }

  return `${day}/${month}/${year}`
}

function effectivePublicEventStatus(
  event: EventItem,
) {
  if (event.status === 'completed') {
    return 'completed'
  }

  const now = azoresLocalMinute()
  const start =
    event.start_time?.slice(0, 16) ??
    null
  const end =
    event.end_time?.slice(0, 16) ??
    null

  if (start && now < start) {
    return 'scheduled'
  }

  if (
    start &&
    now >= start &&
    (!end || now < end)
  ) {
    return 'live'
  }

  if (end && now >= end) {
    return 'completed'
  }

  return event.status
}

function PublicLiveView() {
  const mapElementRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const boatMarkersRef = useRef<Map<number, L.Marker>>(new Map())
  const liveBoatCourseRef = useRef<Map<number, number>>(new Map())
  const courseLayerRef = useRef<L.LayerGroup | null>(null)
  const trackLayerRef = useRef<L.LayerGroup | null>(null)
  const measurementLayerRef = useRef<L.LayerGroup | null>(null)
  const webcamLayerRef = useRef<L.LayerGroup | null>(null)
  const windStationLayerRef = useRef<L.LayerGroup | null>(null)
  const aisLayerRef = useRef<L.LayerGroup | null>(null)
  const lastFitKeyRef = useRef('')
  const weatherMoveTimerRef = useRef<number | null>(null)
  const webcamMoveTimerRef = useRef<number | null>(null)
  const webcamLastFetchRef = useRef(0)
  const webcamLastKeyRef = useRef('')
  const windStationMoveTimerRef = useRef<number | null>(null)
  const windStationLastFetchRef = useRef(0)
  const windStationLastKeyRef = useRef('')
  const weatherLastKeyRef = useRef('')
  const weatherLastFetchRef = useRef(0)

  const [boats, setBoats] = useState<Boat[]>([])
  const [events, setEvents] = useState<EventItem[]>([])
  const [selectedEventId, setSelectedEventId] = useState('general')
  const [connected, setConnected] = useState(false)
  const [course, setCourse] = useState<CoursePoint[]>([])
  const [lines, setLines] = useState<CourseLine[]>([])
  const [showCourse, setShowCourse] = useState(true)
  const [showNames, setShowNames] = useState(true)
  const [showBoatSpeeds, setShowBoatSpeeds] = useState(true)
  const [showWind, setShowWind] = useState(false)
  const [showWindStations, setShowWindStations] = useState(false)
  const [windStations, setWindStations] = useState<WindStation[]>([])
  const [windStationsLoading, setWindStationsLoading] = useState(false)
  const [windStationsError, setWindStationsError] = useState<string | null>(null)
  const [showWebcams, setShowWebcams] = useState(false)
  const [webcams, setWebcams] = useState<MapWebcam[]>([])
  const [webcamsLoading, setWebcamsLoading] = useState(false)
  const [webcamsError, setWebcamsError] = useState<string | null>(null)
  const [showAis, setShowAis] = useState(false)
  const [aisVessels, setAisVessels] = useState<AisVessel[]>([])
  const [aisLoading, setAisLoading] = useState(false)
  const [aisError, setAisError] = useState<string | null>(null)
  const [aisSourceOnline, setAisSourceOnline] = useState(false)
  const [windyView, setWindyView] = useState({
    lat: 38.535,
    lon: -28.63,
    zoom: 8,
  })
  const [layersOpen, setLayersOpen] = useState(false)
  const [showTracks, setShowTracks] = useState(false)
  const [tracks, setTracks] = useState<BoatTrack[]>([])
  const [weather, setWeather] = useState<MapWeather | null>(null)
  const [weatherLoading, setWeatherLoading] = useState(false)
  const [selectedBoatId, setSelectedBoatId] = useState<number | null>(null)
  const [measureMode, setMeasureMode] = useState(false)
  const [measurementTarget, setMeasurementTarget] =
    useState<LiveMeasurementTarget | null>(null)
  const [raceTiming, setRaceTiming] =
    useState<RaceTimingData | null>(null)
  const [raceClock, setRaceClock] =
    useState(Date.now())

  const selectedBoat =
    boats.find(
      (boat) =>
        boat.id === selectedBoatId,
    ) ?? null

  const selectedPublicEvent =
    events.find(
      (event) =>
        event.id === selectedEventId,
    ) ?? null

  const raceTimingVisible =
    selectedEventId !== 'general' &&
    selectedPublicEvent?.status === 'live' &&
    raceTiming !== null

  const raceRanking =
    useMemo(() => {
      if (
        !raceTiming ||
        !raceTiming.startUtc
      ) {
        return []
      }

      const startMs =
        new Date(
          raceTiming.startUtc,
        ).getTime()

      if (!Number.isFinite(startMs)) {
        return []
      }

      return raceTiming.entries
        .map((entry) => {
          const runningSeconds =
            Math.max(
              0,
              (
                raceClock -
                startMs
              ) /
                1000,
            )

          const correctedSeconds =
            entry.finished &&
            entry.correctedSeconds !== null
              ? entry.correctedSeconds
              : runningSeconds *
                entry.handicap

          return {
            ...entry,
            displayCorrectedSeconds:
              correctedSeconds,
          }
        })
        .sort((a, b) => {
          const timeDiff =
            a.displayCorrectedSeconds -
            b.displayCorrectedSeconds

          if (Math.abs(timeDiff) > 0.01) {
            return timeDiff
          }

          return a.boatName.localeCompare(
            b.boatName,
            'pt',
            {
              sensitivity: 'base',
            },
          )
        })
    }, [
      raceTiming,
      raceClock,
    ])

  const tracksAvailable =
    selectedEventId === 'general' ||
    events.some(
      (event) =>
        event.id === selectedEventId &&
        event.status === 'live',
    )

  useEffect(() => {
    if (!raceTimingVisible) {
      return
    }

    setRaceClock(Date.now())

    const timer =
      window.setInterval(
        () =>
          setRaceClock(
            Date.now(),
          ),
        1000,
      )

    return () => {
      window.clearInterval(timer)
    }
  }, [
    raceTimingVisible,
    selectedEventId,
  ])

  async function loadWeatherForMap(
    lat: number,
    lon: number,
    force = false,
  ) {
    const key =
      `${lat.toFixed(2)},${lon.toFixed(2)}`

    const now = Date.now()

    if (
      !force &&
      weatherLastKeyRef.current === key &&
      now - weatherLastFetchRef.current <
        10 * 60 * 1000
    ) {
      return
    }

    weatherLastKeyRef.current = key
    weatherLastFetchRef.current = now
    setWeatherLoading(true)

    try {
      const params = new URLSearchParams({
        latitude: lat.toFixed(4),
        longitude: lon.toFixed(4),
        current:
          'temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
        wind_speed_unit: 'kn',
        timezone: 'auto',
      })

      const response = await fetch(
        `https://api.open-meteo.com/v1/forecast?${params.toString()}`,
        { cache: 'no-store' },
      )

      if (!response.ok) {
        throw new Error(
          `Weather HTTP ${response.status}`,
        )
      }

      const data = await response.json() as {
        latitude?: number
        longitude?: number
        current?: {
          temperature_2m?: number
          wind_speed_10m?: number
          wind_direction_10m?: number
          wind_gusts_10m?: number
        }
      }

      const current = data.current

      if (
        !current ||
        !Number.isFinite(
          Number(current.temperature_2m),
        ) ||
        !Number.isFinite(
          Number(current.wind_speed_10m),
        ) ||
        !Number.isFinite(
          Number(current.wind_direction_10m),
        )
      ) {
        throw new Error(
          'Resposta meteorológica inválida',
        )
      }

      setWeather({
        temperature:
          Number(current.temperature_2m),
        windSpeed:
          Number(current.wind_speed_10m),
        windDirection:
          Number(current.wind_direction_10m),
        windGust:
          Number(current.wind_gusts_10m ?? 0),
        latitude:
          Number(data.latitude ?? lat),
        longitude:
          Number(data.longitude ?? lon),
        updatedAt: Date.now(),
      })
    } catch {
      // Mantém a última leitura válida.
    } finally {
      setWeatherLoading(false)
    }
  }

  useEffect(() => {
    let active = true

    const loadColors = async () => {
      await refreshBoatColors()

      if (active) {
        setBoats((current) => [...current])
        setTracks((current) => [...current])
      }
    }

    loadColors()

    const timer = window.setInterval(
      loadColors,
      60 * 1000,
    )

    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  async function loadWindStationsForMap(
    force = false,
  ) {
    const map = mapRef.current
    if (!map || !showWindStations) return

    const bounds = map.getBounds()
    const key = [
      bounds.getNorth().toFixed(2),
      bounds.getEast().toFixed(2),
      bounds.getSouth().toFixed(2),
      bounds.getWest().toFixed(2),
      Math.round(map.getZoom()),
    ].join(':')

    const now = Date.now()

    if (
      !force &&
      windStationLastKeyRef.current === key &&
      now - windStationLastFetchRef.current < 5 * 60 * 1000
    ) {
      return
    }

    windStationLastKeyRef.current = key
    windStationLastFetchRef.current = now
    setWindStationsLoading(true)
    setWindStationsError(null)

    try {
      const response = await fetch('/api/wind-stations', {
        cache: 'no-store',
      })

      const data = await response.json() as {
        ok?: boolean
        error?: string
        stations?: WindStation[]
      }

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error || 'Não foi possível carregar as estações.',
        )
      }

      setWindStations(
        (data.stations ?? [])
          .filter((station) =>
            bounds.contains(
              L.latLng(station.latitude, station.longitude),
            ),
          )
          .slice(0, 60),
      )
    } catch (error) {
      setWindStations([])
      setWindStationsError(
        error instanceof Error
          ? error.message
          : 'Erro ao carregar estações.',
      )
    } finally {
      setWindStationsLoading(false)
    }
  }

  async function loadWebcamsForMap(
    force = false,
  ) {
    const map = mapRef.current

    if (!map || !showWebcams) {
      return
    }

    const bounds = map.getBounds()
    const center = map.getCenter()
    const zoom = map.getZoom()

    const key = [
      bounds.getNorth().toFixed(2),
      bounds.getEast().toFixed(2),
      bounds.getSouth().toFixed(2),
      bounds.getWest().toFixed(2),
      Math.round(zoom),
    ].join(':')

    const now = Date.now()

    if (
      !force &&
      webcamLastKeyRef.current === key &&
      now - webcamLastFetchRef.current <
        15 * 1000
    ) {
      return
    }

    webcamLastKeyRef.current = key
    webcamLastFetchRef.current = now
    setWebcamsLoading(true)
    setWebcamsError(null)

    try {
      const params = new URLSearchParams({
        north:
          bounds.getNorth().toString(),
        east:
          bounds.getEast().toString(),
        south:
          bounds.getSouth().toString(),
        west:
          bounds.getWest().toString(),
      })

      const response = await fetch(
        `/api/webcams?${params.toString()}`,
        {
          cache: 'no-store',
        },
      )

      const data =
        await response.json() as {
          ok?: boolean
          error?: string
          webcams?: MapWebcam[]
        }

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error ||
            'Não foi possível carregar webcams.',
        )
      }

      const nearest =
        (data.webcams ?? [])
          .map((webcam) => ({
            webcam,
            distance:
              L.latLng(
                center.lat,
                center.lng,
              ).distanceTo(
                L.latLng(
                  webcam.latitude,
                  webcam.longitude,
                ),
              ),
          }))
          .sort(
            (a, b) =>
              a.distance - b.distance,
          )
          .slice(0, 5)
          .map((item) => item.webcam)

      setWebcams(nearest)
    } catch (error) {
      setWebcams([])
      setWebcamsError(
        error instanceof Error
          ? error.message
          : 'Erro ao carregar webcams.',
      )
    } finally {
      setWebcamsLoading(false)
    }
  }

  useEffect(() => {
    if (!mapElementRef.current || mapRef.current) return

    const map = L.map(mapElementRef.current)

    addNauticalMapLayers(map)

    map.fitBounds(GENERAL_VIEW_BOUNDS, {
      padding: [20, 20],
    })

    mapRef.current = map
    courseLayerRef.current = L.layerGroup().addTo(map)
    trackLayerRef.current = L.layerGroup().addTo(map)
    measurementLayerRef.current =
      L.layerGroup().addTo(map)
    webcamLayerRef.current =
      L.layerGroup().addTo(map)
    windStationLayerRef.current =
      L.layerGroup().addTo(map)
    aisLayerRef.current =
      L.layerGroup().addTo(map)

    const initialCenter =
      map.getCenter()

    loadWeatherForMap(
      initialCenter.lat,
      initialCenter.lng,
      true,
    )

    const handleWeatherMove = () => {
      if (
        weatherMoveTimerRef.current !==
        null
      ) {
        window.clearTimeout(
          weatherMoveTimerRef.current,
        )
      }

      weatherMoveTimerRef.current =
        window.setTimeout(() => {
          const center =
            map.getCenter()

          loadWeatherForMap(
            center.lat,
            center.lng,
          )
        }, 800)
    }

    const handleWindStationMove = () => {
      if (!showWindStations) return

      if (windStationMoveTimerRef.current !== null) {
        window.clearTimeout(windStationMoveTimerRef.current)
      }

      windStationMoveTimerRef.current =
        window.setTimeout(() => {
          loadWindStationsForMap()
        }, 1500)
    }

    const handleWebcamMove = () => {
      if (!showWebcams) {
        return
      }

      if (
        webcamMoveTimerRef.current !==
        null
      ) {
        window.clearTimeout(
          webcamMoveTimerRef.current,
        )
      }

      webcamMoveTimerRef.current =
        window.setTimeout(() => {
          loadWebcamsForMap()
        }, 1500)
    }

    map.on(
      'moveend',
      handleWeatherMove,
    )
    map.on(
      'moveend',
      handleWindStationMove,
    )
    map.on(
      'moveend',
      handleWebcamMove,
    )

    const weatherTimer =
      window.setInterval(() => {
        const center =
          map.getCenter()

        loadWeatherForMap(
          center.lat,
          center.lng,
          true,
        )
      }, 10 * 60 * 1000)

    return () => {
      map.off(
        'moveend',
        handleWeatherMove,
      )
      map.off(
        'moveend',
        handleWindStationMove,
      )
      map.off(
        'moveend',
        handleWebcamMove,
      )

      if (windStationMoveTimerRef.current !== null) {
        window.clearTimeout(windStationMoveTimerRef.current)
      }

      if (
        webcamMoveTimerRef.current !==
        null
      ) {
        window.clearTimeout(
          webcamMoveTimerRef.current,
        )
      }

      window.clearInterval(
        weatherTimer,
      )

      if (
        weatherMoveTimerRef.current !==
        null
      ) {
        window.clearTimeout(
          weatherMoveTimerRef.current,
        )
      }

      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!showWindStations) {
      setWindStations([])
      setWindStationsError(null)
      windStationLayerRef.current?.clearLayers()
      return
    }

    loadWindStationsForMap(true)
  }, [showWindStations])

  useEffect(() => {
    if (!showWebcams) {
      setWebcams([])
      setWebcamsError(null)
      webcamLayerRef.current?.clearLayers()
      return
    }

    loadWebcamsForMap(true)
  }, [showWebcams])

  useEffect(() => {
    if (!showAis) {
      setAisVessels([])
      setAisError(null)
      setAisSourceOnline(false)
      aisLayerRef.current?.clearLayers()
      return
    }

    let active = true

    const loadAis = async () => {
      setAisLoading(true)

      try {
        const response =
          await fetch(
            '/api/ais',
            {
              cache: 'no-store',
            },
          )

        const data =
          await response.json() as {
            ok?: boolean
            error?: string
            sourceOnline?: boolean
            vessels?: AisVessel[]
          }

        if (
          !response.ok ||
          !data.ok
        ) {
          throw new Error(
            data.error ||
              'Não foi possível carregar AIS.',
          )
        }

        if (!active) return

        setAisVessels(
          data.vessels ?? [],
        )
        setAisSourceOnline(
          Boolean(
            data.sourceOnline,
          ),
        )
        setAisError(
          data.sourceOnline === false
            ? 'Fonte AIS sem atualização recente.'
            : null,
        )
      } catch (error) {
        if (!active) return

        setAisVessels([])
        setAisSourceOnline(false)
        setAisError(
          error instanceof Error
            ? error.message
            : 'Erro ao carregar AIS.',
        )
      } finally {
        if (active) {
          setAisLoading(false)
        }
      }
    }

    loadAis()

    const timer =
      window.setInterval(
        loadAis,
        60_000,
      )

    return () => {
      active = false
      window.clearInterval(
        timer,
      )
    }
  }, [showAis])

  useEffect(() => {
    const layer =
      aisLayerRef.current

    if (!layer) return

    layer.clearLayers()

    if (!showAis) {
      return
    }

    for (
      const vessel
      of aisVessels
    ) {
      const course =
        Number.isFinite(
          vessel.course,
        )
          ? vessel.course
          : 0

      const icon =
        L.divIcon({
          className:
            'ais-vessel-marker-wrapper',
          html: `
            <div
              class="ais-vessel-marker"
              style="transform: rotate(${course}deg)"
            >
              <svg
                viewBox="0 0 24 32"
                aria-hidden="true"
              >
                <path
                  d="M12 1 L22 28 L12 23 L2 28 Z"
                />
              </svg>
            </div>
          `,
          iconSize: [26, 34],
          iconAnchor: [13, 17],
        })

      const marker =
        L.marker(
          [
            vessel.latitude,
            vessel.longitude,
          ],
          {
            icon,
            riseOnHover: true,
          },
        ).addTo(layer)

      const displayName =
        vessel.name?.trim() ||
        'Embarcação AIS'

      marker.bindPopup(`
        <div class="ais-popup">
          <strong>${escapeHtml(displayName)}</strong>
          <div>MMSI: ${escapeHtml(vessel.mmsi)}</div>
          <div>Velocidade: ${Number(vessel.speed ?? 0).toFixed(1)} kn</div>
          <div>Rumo: ${Math.round(Number(vessel.course ?? 0)).toString().padStart(3, '0')}°</div>
          <div class="ais-popup-age">Atualizado ${escapeHtml(formatAisAge(vessel.lastSeen))}</div>
          <div class="ais-popup-credit">AIS · AISStream.io</div>
        </div>
      `)
    }
  }, [
    aisVessels,
    showAis,
  ])

  useEffect(() => {
    fetch('/api/events', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        const loadedEvents =
          ((data.events ?? []) as EventItem[])
            .map((event) => ({
              ...event,
              status:
                effectivePublicEventStatus(
                  event,
                ),
            }))

        const visibleEvents = loadedEvents.filter(
          (event) =>
            event.status !== 'completed',
        )

        setEvents(visibleEvents)

      })
      .catch(() => setEvents([]))
  }, [])

  useEffect(() => {
    const refreshStatuses = () => {
      setEvents((current) =>
        current
          .map((event) => ({
            ...event,
            status:
              effectivePublicEventStatus(
                event,
              ),
          }))
          .filter(
            (event) =>
              event.status !==
              'completed',
          ),
      )
    }

    const timer =
      window.setInterval(
        refreshStatuses,
        5000,
      )

    return () => {
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (
      selectedEventId !== 'general' &&
      !events.some((event) => event.id === selectedEventId)
    ) {
      setSelectedEventId('general')
      setCourse([])
      setLines([])
      setBoats([])
      lastFitKeyRef.current = ''
    }
  }, [events, selectedEventId])

  useEffect(() => {
    if (
      selectedEventId !== 'general' ||
      !mapRef.current
    ) {
      return
    }

    mapRef.current.fitBounds(
      GENERAL_VIEW_BOUNDS,
      {
        padding: [20, 20],
      },
    )
  }, [selectedEventId])

  useEffect(() => {
    const map = mapRef.current

    if (
      !map ||
      !measureMode ||
      !selectedBoat?.position
    ) {
      return
    }

    const onMeasureClick = (
      event: L.LeafletMouseEvent,
    ) => {
      setMeasurementTarget({
        latitude: event.latlng.lat,
        longitude: event.latlng.lng,
        label: 'Ponto escolhido',
      })
      setMeasureMode(false)
    }

    map.on('click', onMeasureClick)

    return () => {
      map.off('click', onMeasureClick)
    }
  }, [
    measureMode,
    selectedBoatId,
    selectedBoat?.position?.latitude,
    selectedBoat?.position?.longitude,
  ])

  useEffect(() => {
    let active = true

    async function loadLive() {
      try {
        const endpoint =
          selectedEventId === 'general'
            ? '/api/live'
            : `/api/events/${encodeURIComponent(selectedEventId)}/live`

        const response = await fetch(endpoint, { cache: 'no-store' })
        if (!response.ok) throw new Error()

        const data = (await response.json()) as LiveResponse
        if (!active) return

        setBoats(data.boats ?? [])
        setCourse(data.course ?? [])
        setLines(data.lines ?? [])
        setRaceTiming(
          data.raceTiming ?? null,
        )
        setConnected(data.ok === true)
      } catch {
        if (active) {
          setConnected(false)
          setBoats([])
          setCourse([])
          setLines([])
          setRaceTiming(null)
        }
      }
    }

    loadLive()

    const liveEvents =
      events.filter(
        (event) =>
          event.status === 'live',
      )

    const hasAnyLiveEvent =
      liveEvents.length > 0

    const hasNormalLiveEvent =
      liveEvents.some(
        (event) =>
          event.trackingMode !== 'long',
      )

    const selectedIsLongCourse =
      selectedEventId !== 'general' &&
      selectedPublicEvent?.trackingMode ===
        'long'

    const liveRefreshMs =
      selectedEventId === 'general'
        ? !hasAnyLiveEvent
          ? 10000
          : hasNormalLiveEvent
            ? 2000
            : 30000
        : selectedIsLongCourse
          ? 30000
          : 2000

    const timer =
      window.setInterval(
        loadLive,
        liveRefreshMs,
      )

    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [selectedEventId, events])

  useEffect(() => {
    if (
      !tracksAvailable ||
      !showTracks
    ) {
      setTracks([])
      return
    }

    let active = true

    async function loadTracks() {
      try {
        const trackUrl =
          selectedEventId === 'general'
            ? '/api/live/tracks?minutes=20'
            : `/api/events/${encodeURIComponent(selectedEventId)}/tracks?distance=2`

        const response = await fetch(
          trackUrl,
          { cache: 'no-store' },
        )

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        const data = await response.json() as {
          ok?: boolean
          tracks?: BoatTrack[]
        }

        if (active) {
          setTracks(data.tracks ?? [])
        }
      } catch {
        if (active) setTracks([])
      }
    }

    loadTracks()
    const trackRefreshMs =
      selectedEventId === 'general'
        ? 15000
        : selectedPublicEvent?.trackingMode ===
            'long'
          ? 5 * 60 * 1000
          : 5000

    const timer = window.setInterval(
      loadTracks,
      trackRefreshMs,
    )

    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [
    selectedEventId,
    tracksAvailable,
    showTracks,
    selectedPublicEvent?.trackingMode,
  ])

  useEffect(() => {
    if (!tracksAvailable) {
      setShowTracks(false)
      setTracks([])
    }
  }, [tracksAvailable])

  useEffect(() => {
    if (
      selectedBoatId !== null &&
      !boats.some(
        (boat) =>
          boat.id === selectedBoatId,
      )
    ) {
      setSelectedBoatId(null)
      setMeasureMode(false)
      setMeasurementTarget(null)
    }
  }, [boats, selectedBoatId])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const activeIds = new Set(boats.map((boat) => boat.id))

    for (const [id, marker] of boatMarkersRef.current.entries()) {
      if (!activeIds.has(id)) {
        marker.removeFrom(map)
        boatMarkersRef.current.delete(id)
        liveBoatCourseRef.current.delete(id)
      }
    }

    for (const boat of boats) {
      if (!boat.position) continue

      const color = boatColor(boat.id)

      const previousCourse =
        liveBoatCourseRef.current.get(boat.id)

      const displayCourse =
        smoothDisplayCourse(
          previousCourse,
          boat.position.course,
          boat.position.speed,
        )

      liveBoatCourseRef.current.set(
        boat.id,
        displayCourse,
      )

      const marker =
        boatMarkersRef.current.get(boat.id)

      const positionAgeMs =
        boat.position.fixTime
          ? Date.now() -
            new Date(
              boat.position.fixTime,
            ).getTime()
          : 0

      const stalePosition =
        selectedPublicEvent?.trackingMode ===
          'long' &&
        Number.isFinite(
          positionAgeMs,
        ) &&
        positionAgeMs >
          10 * 60 * 1000

      const speedLabel = formatBoatSpeedLabel(
        boat.position.fixTime && Number.isFinite(positionAgeMs) && positionAgeMs <= 10 * 60 * 1000
          ? boat.position.speed
          : null,
      )

      const icon = makeBoatIcon(
        boat.name,
        displayCourse,
        color,
        showNames,
        speedLabel,
      )

      const popup = `
        <strong>${escapeHtml(boat.name)}</strong><br>
        Velocidade: ${Number(boat.position.speed ?? 0).toFixed(1)} kn<br>
        Rumo GPS: ${Math.round(boat.position.course ?? 0)}°<br>
        ${selectedPublicEvent?.trackingMode === 'long'
          ? `Última posição: ${escapeHtml(
              formatBoatPositionAge(
                boat.position.fixTime,
              ),
            )}`
          : ''}
      `

      if (marker) {
        marker.setLatLng([
          boat.position.latitude,
          boat.position.longitude,
        ])
        marker.setOpacity(
          stalePosition
            ? 0.45
            : 1,
        )

        const markerWithState =
          marker as L.Marker & {
            __showNames?: boolean
          }

        if (
          markerWithState.__showNames !==
          showNames
        ) {
          marker.setIcon(icon)
          markerWithState.__showNames =
            showNames
        } else {
          const element =
            marker.getElement()

          const boatWrap =
            element?.querySelector(
              '.boat-svg-wrap',
            ) as HTMLElement | null

          if (boatWrap) {
            boatWrap.style.transform =
              `rotate(${displayCourse}deg)`
          }
        }

        updateBoatSpeedLabel(marker, speedLabel)

        marker.off('click')
        marker.on('click', (event) => {
          L.DomEvent.stopPropagation(event)

          if (
            measureMode &&
            selectedBoatId !== null &&
            selectedBoatId !== boat.id
          ) {
            setMeasurementTarget({
              latitude:
                boat.position!.latitude,
              longitude:
                boat.position!.longitude,
              label: boat.name,
              boatId: boat.id,
            })
            setMeasureMode(false)
            return
          }

          setSelectedBoatId(boat.id)
          setMeasurementTarget(null)
          setMeasureMode(false)
        })

        marker.setPopupContent(popup)
      } else {
        const newMarker = L.marker(
          [
            boat.position.latitude,
            boat.position.longitude,
          ],
          {
            icon,
            riseOnHover: true,
          },
        )
          .addTo(map)
          .bindPopup(popup)

        newMarker.setOpacity(
          stalePosition
            ? 0.45
            : 1,
        )

        ;(
          newMarker as L.Marker & {
            __showNames?: boolean
          }
        ).__showNames = showNames

        newMarker.on('click', (event) => {
          L.DomEvent.stopPropagation(event)

          if (
            measureMode &&
            selectedBoatId !== null &&
            selectedBoatId !== boat.id
          ) {
            setMeasurementTarget({
              latitude:
                boat.position!.latitude,
              longitude:
                boat.position!.longitude,
              label: boat.name,
              boatId: boat.id,
            })
            setMeasureMode(false)
            return
          }

          setSelectedBoatId(boat.id)
          setMeasurementTarget(null)
          setMeasureMode(false)
        })

        boatMarkersRef.current.set(
          boat.id,
          newMarker,
        )
      }
    }

    const layer = courseLayerRef.current
    if (layer) {
      layer.clearLayers()

      if (showCourse) {
        const startLine = lines.find((line) => line.line_type === 'start')
        const finishLine = lines.find((line) => line.line_type === 'finish')

        for (const line of lines) {
          L.polyline(
            [
              [line.a_latitude, line.a_longitude],
              [line.b_latitude, line.b_longitude],
            ],
            {
              color:
                line.line_type === 'start'
                  ? '#16a34a'
                  : '#dc2626',
              weight: 5,
              opacity: 0.95,
              dashArray:
                line.line_type === 'start'
                  ? '10 5'
                  : undefined,
            },
          )
            .addTo(layer)
            .bindTooltip(
              line.line_type === 'start' ? 'Linha de largada' : 'Linha de chegada',
            )
        }

        const routeLatLngs: [number, number][] = []

        if (startLine) routeLatLngs.push(lineMidpoint(startLine))

        routeLatLngs.push(
          ...course.map(
            (point) => [point.latitude, point.longitude] as [number, number],
          ),
        )

        if (finishLine) routeLatLngs.push(lineMidpoint(finishLine))

        if (routeLatLngs.length > 1) {
          L.polyline(routeLatLngs, {
            weight: 3,
            opacity: 0.75,
            dashArray: '8 8',
          }).addTo(layer)

          addCourseDirectionArrows(
            layer,
            routeLatLngs,
          )
        }

        for (const point of course) {
          L.circleMarker([point.latitude, point.longitude], {
            radius: point.point_type === 'waypoint' ? 5 : 8,
            weight: 2,
            fillOpacity: 1,
          })
            .addTo(layer)
            .bindTooltip(point.name || labelPointType(point.point_type), {
              permanent: false,
              direction: 'top',
            })

          if (
            point.point_type === 'buoy' &&
            point.rounding_side
          ) {
            L.marker(
              [point.latitude, point.longitude],
              {
                interactive: false,
                keyboard: false,
                zIndexOffset: 500,
                icon: makeRoundingArrowIcon(
                  point.rounding_side,
                ),
              },
            ).addTo(layer)
          }
        }
      }
    }

    const trackLayer = trackLayerRef.current
    if (trackLayer) {
      trackLayer.clearLayers()

      if (showTracks) {
        for (const track of tracks) {
          if (track.positions.length < 2) continue

          L.polyline(
            track.positions.map(
              (position) => [
                position.latitude,
                position.longitude,
              ] as [number, number],
            ),
            {
              weight: 3,
              opacity: 0.62,
              color: boatColor(track.deviceId),
            },
          ).addTo(trackLayer)
        }
      }
    }

    const fitKey = `${selectedEventId}:${boats.map((b) => b.id).sort().join(',')}:${course.length}:${lines.length}`

    if (
      selectedEventId !== 'general' &&
      lastFitKeyRef.current !== fitKey
    ) {
      const points: L.LatLngExpression[] = []

      for (const boat of boats) {
        if (boat.position) points.push([boat.position.latitude, boat.position.longitude])
      }

      for (const point of course) {
        points.push([point.latitude, point.longitude])
      }

      for (const line of lines) {
        points.push([line.a_latitude, line.a_longitude])
        points.push([line.b_latitude, line.b_longitude])
      }

      if (points.length === 1) {
        map.setView(points[0], 13)
      } else if (points.length > 1) {
        map.fitBounds(L.latLngBounds(points), {
          padding: [50, 50],
          maxZoom: 13,
        })
      }

      lastFitKeyRef.current = fitKey
    }
  }, [
    boats,
    course,
    lines,
    selectedEventId,
    showCourse,
    showNames,
    showTracks,
    tracks,
    measureMode,
    selectedBoatId,
    selectedPublicEvent?.trackingMode,
  ])

  useEffect(() => {
    const layer =
      measurementLayerRef.current

    if (!layer) return

    layer.clearLayers()

    if (
      !selectedBoat?.position ||
      !measurementTarget
    ) {
      return
    }

    const targetBoat =
      measurementTarget.boatId !==
      undefined
        ? boats.find(
            (boat) =>
              boat.id ===
              measurementTarget.boatId,
          )
        : null

    const targetLat =
      targetBoat?.position?.latitude ??
      measurementTarget.latitude

    const targetLon =
      targetBoat?.position?.longitude ??
      measurementTarget.longitude

    const from: [number, number] = [
      selectedBoat.position.latitude,
      selectedBoat.position.longitude,
    ]

    const to: [number, number] = [
      targetLat,
      targetLon,
    ]

    L.polyline(
      [from, to],
      {
        weight: 3,
        opacity: 0.9,
        dashArray: '8 7',
      },
    ).addTo(layer)

    L.circleMarker(
      to,
      {
        radius: 6,
        weight: 2,
        fillOpacity: 0.85,
      },
    )
      .addTo(layer)
      .bindTooltip(
        measurementTarget.label,
        {
          direction: 'top',
        },
      )
  }, [
    boats,
    selectedBoatId,
    measurementTarget,
  ])

  useEffect(() => {
    const layer = windStationLayerRef.current
    if (!layer) return

    layer.clearLayers()
    if (!showWindStations) return

    for (const station of windStations) {
      const directionLabel =
        station.variableWind
          ? 'VRB'
          : station.windDirection !== null
            ? `${Math.round(station.windDirection).toString().padStart(3, '0')}°`
            : '—'

      const icon = L.divIcon({
        className: 'wind-station-marker-wrapper',
        html: `
          <div class="wind-station-marker">
            <div
              class="wind-station-arrow"
              style="transform: rotate(${((station.windDirection ?? 0) + 180) % 360}deg)"
            >↑</div>
            <div class="wind-station-speed">
              ${Math.round(station.windSpeed)}
            </div>
            <div class="wind-station-code">
              ${escapeHtml(station.id)}
            </div>
          </div>
        `,
        iconSize: [42, 42],
        iconAnchor: [21, 21],
      })

      const marker = L.marker(
        [station.latitude, station.longitude],
        { icon, riseOnHover: true },
      ).addTo(layer)

      const observed =
        station.observedAt
          ? new Date(station.observedAt).toLocaleString(
              'pt-PT',
              {
                timeZone: 'Atlantic/Azores',
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              },
            )
          : '—'

      marker.bindPopup(`
        <div class="wind-station-popup">
          <strong>${escapeHtml(station.name)} · ${escapeHtml(station.id)}</strong>
          <div>Vento de: ${escapeHtml(directionLabel)} · ${station.windSpeed.toFixed(0)} kn</div>
          <div>Rajada: ${
            station.windGust > 0
              ? `${station.windGust.toFixed(0)} kn`
              : '—'
          }</div>
          <div>Observação: ${escapeHtml(observed)}</div>
          ${
            station.temperature !== null
              ? `<div>Temperatura: ${station.temperature.toFixed(0)} °C</div>`
              : ''
          }
          ${
            station.rawMetar
              ? `<div class="wind-station-metar">${escapeHtml(station.rawMetar)}</div>`
              : ''
          }
          <div class="wind-station-credit">
            ${escapeHtml(station.source ?? 'METAR · AviationWeather.gov')}
          </div>
        </div>
      `)
    }
  }, [windStations, showWindStations])

  useEffect(() => {
    const layer = webcamLayerRef.current

    if (!layer) return

    layer.clearLayers()

    if (!showWebcams) {
      return
    }

    for (const webcam of webcams) {
      const icon = L.divIcon({
        className:
          'webcam-marker-wrapper',
        html:
          '<div class="webcam-marker">📷</div>',
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      })

      const marker =
        L.marker(
          [
            webcam.latitude,
            webcam.longitude,
          ],
          {
            icon,
            riseOnHover: true,
          },
        ).addTo(layer)

      const place =
        [
          webcam.city,
          webcam.region,
        ]
          .filter(Boolean)
          .join(' · ')

      const image =
        webcam.imageUrl
          ? `<img class="webcam-popup-image" src="${escapeHtml(webcam.imageUrl)}" alt="${escapeHtml(webcam.title)}">`
          : ''

      const detail =
        webcam.detailUrl
          ? `<a href="${escapeHtml(webcam.detailUrl)}" target="_blank" rel="noopener noreferrer">Abrir webcam</a>`
          : ''

      marker.bindPopup(`
        <div class="webcam-popup">
          <strong>${escapeHtml(webcam.title)}</strong>
          ${
            place
              ? `<div class="webcam-popup-place">${escapeHtml(place)}</div>`
              : ''
          }
          ${image}
          ${detail}
          <div class="webcam-popup-credit">
            Webcams provided by Windy.com
          </div>
        </div>
      `)
    }
  }, [
    webcams,
    showWebcams,
  ])

  function showAll() {
    const map = mapRef.current
    if (!map) return

    const points: L.LatLngExpression[] = []

    for (const boat of boats) {
      if (boat.position) points.push([boat.position.latitude, boat.position.longitude])
    }

    for (const point of course) {
      points.push([point.latitude, point.longitude])
    }

    for (const line of lines) {
      points.push([line.a_latitude, line.a_longitude])
      points.push([line.b_latitude, line.b_longitude])
    }

    if (points.length === 1) map.setView(points[0], 13)
    else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [50, 50], maxZoom: 13 })
  }

  function setWindyVisible(
    visible: boolean,
  ) {
    if (visible) {
      const map = mapRef.current

      if (map) {
        const center = map.getCenter()

        // O zoom do Windy não corresponde exatamente ao Leaflet.
        // Mantemos uma aproximação confortável para a área visível.
        const zoom = Math.max(
          3,
          Math.min(
            12,
            Math.round(map.getZoom() - 1),
          ),
        )

        setWindyView({
          lat: center.lat,
          lon: center.lng,
          zoom,
        })
      }
    }

    setShowWind(visible)
  }


  const liveMeasurement =
    selectedBoat?.position &&
    measurementTarget
      ? (() => {
          const targetBoat =
            measurementTarget.boatId !==
            undefined
              ? boats.find(
                  (boat) =>
                    boat.id ===
                    measurementTarget.boatId,
                )
              : null

          const targetLat =
            targetBoat?.position?.latitude ??
            measurementTarget.latitude

          const targetLon =
            targetBoat?.position?.longitude ??
            measurementTarget.longitude

          const distanceMeters =
            L.latLng(
              selectedBoat.position.latitude,
              selectedBoat.position.longitude,
            ).distanceTo(
              L.latLng(
                targetLat,
                targetLon,
              ),
            )

          const distanceNm =
            distanceMeters / 1852

          const bearing =
            bearingDegrees(
              selectedBoat.position.latitude,
              selectedBoat.position.longitude,
              targetLat,
              targetLon,
            )

          const speed =
            Number(
              selectedBoat.position.speed ?? 0,
            )

          const etaHours =
            speed >= 0.5
              ? distanceNm / speed
              : Number.NaN

          const eta =
            Number.isFinite(
              etaHours,
            )
              ? formatEtaHours(
                  etaHours,
                )
              : '—'

          const arrivalTime =
            Number.isFinite(
              etaHours,
            )
              ? formatEstimatedArrival(
                  etaHours,
                )
              : '—'

          return {
            distanceNm,
            bearing,
            speed,
            eta,
            arrivalTime,
            label:
              targetBoat?.name ??
              measurementTarget.label,
          }
        })()
      : null

  return (
    <main className="live-app">
      <header className="top-bar">
        <div className="brand-block">
          <div className="brand-small">REGATA LIVE</div>
          <div className="brand-title">Sailinghorta Live</div>
        </div>

        <div className="event-controls">
          <select
            className="event-select"
            value={selectedEventId}
            onChange={(event) => {
              setSelectedEventId(event.target.value)
              lastFitKeyRef.current = ''
            }}
          >
            <option value="general">Vista Geral</option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.status === 'live'
                  ? `● EM DIRETO — ${event.name}`
                  : event.status === 'scheduled' &&
                      event.start_time
                    ? `${event.name} — ${formatPublicEventDate(
                        event.start_time,
                      )}`
                    : event.name}
              </option>
            ))}
          </select>
        </div>

        <div className="top-actions">
          <div
            className={
              weather
                ? 'weather-pill'
                : 'weather-pill loading'
            }
            title="Meteorologia no centro da área do mapa · Open-Meteo"
          >
            {weather ? (
              <>
                <span className="weather-temp">
                  {Math.round(
                    weather.temperature,
                  )}
                  °C
                </span>

                <span className="weather-separator">
                  ·
                </span>

                <span className="weather-wind">
                  💨{' '}
                  {Math.round(
                    weather.windSpeed,
                  )}
                  {' '}
                  kn{' '}
                  {windCardinal(
                    weather.windDirection,
                  )}
                </span>

                <span className="weather-gust">
                  · Raj.{' '}
                  {Math.round(
                    weather.windGust,
                  )}
                  {' '}
                  kn
                </span>
              </>
            ) : (
              <span>
                {weatherLoading
                  ? 'Meteo…'
                  : 'Meteo —'}
              </span>
            )}
          </div>

          <div className={connected ? 'connection online' : 'connection offline'}>
            <span className="status-dot" />
            {connected ? 'Traccar online' : 'Traccar offline'}
          </div>

          <a
            href="/replay"
            className="replay-link-button"
          >
            Replay
          </a>

          <a href="/app" className="replay-link-button" title="Instalar aplicação de transmissão GPS">
            Instalar app
          </a>

          <button
            className="layers-button"
            onClick={() => setLayersOpen((value) => !value)}
          >
            Camadas
          </button>

          <button className="show-all-button" onClick={showAll}>
            Mostrar todos
          </button>
        </div>
      </header>

      <section className={`map-container${showBoatSpeeds ? '' : ' hide-boat-speeds'}`}>
        <div ref={mapElementRef} className="map" />

        {raceTimingVisible && raceTiming && (
          <aside
            className={
              layersOpen
                ? 'race-timing-panel layers-open'
                : 'race-timing-panel'
            }
          >
            <div className="race-timing-header">
              <div>
                <span>TEMPOS COMPENSADOS</span>
                <strong>
                  {selectedPublicEvent?.name}
                </strong>
              </div>

              <div className="race-timing-live">
                AO VIVO
              </div>
            </div>

            {!raceTiming.finishLineReady && (
              <div className="race-timing-warning">
                Linha de chegada ainda não definida.
                Os tempos correm, mas não podem ser
                congelados automaticamente.
              </div>
            )}

            {raceRanking.length === 0 ? (
              <div className="race-timing-empty">
                Ainda não existem barcos inscritos
                nesta regata.
              </div>
            ) : (
              <div className="race-timing-list">
                {raceRanking.map(
                  (entry, index) => (
                    <div
                      key={entry.deviceId}
                      className={
                        entry.finished
                          ? 'race-timing-row finished'
                          : 'race-timing-row'
                      }
                    >
                      <div className="race-timing-rank">
                        {index + 1}
                      </div>

                      <span
                        className="race-timing-color"
                        style={{
                          backgroundColor:
                            entry.color ??
                            boatColor(
                              entry.deviceId,
                            ),
                        }}
                      />

                      <div className="race-timing-boat">
                        <strong>
                          {entry.boatName}
                        </strong>

                        <span>
                          {entry.skipper
                            ? entry.skipper
                            : 'Skipper —'}
                        </span>

                        <small>
                          {entry.speed !== null
                            ? entry.speed.toFixed(1) + ' kn'
                            : '— kn'}
                          {' · HC '}
                          {entry.handicap.toFixed(3)}
                        </small>
                      </div>

                      <div className="race-timing-time">
                        <strong>
                          {formatRaceDuration(
                            entry.displayCorrectedSeconds,
                          )}
                        </strong>

                        <span>
                          {entry.finished
                            ? '✓ Chegou'
                            : 'Em prova'}
                        </span>
                      </div>
                    </div>
                  ),
                )}
              </div>
            )}
          </aside>
        )}

        {selectedBoat?.position && (
          <div className="live-measure-panel">
            <div className="live-measure-header">
              <div>
                <strong>
                  {selectedBoat.name}
                </strong>
                <span>
                  {Number(
                    selectedBoat.position.speed ??
                      0,
                  ).toFixed(1)}
                  {' '}kn
                </span>
              </div>

              <button
                type="button"
                className="live-measure-close"
                onClick={() => {
                  setSelectedBoatId(null)
                  setMeasureMode(false)
                  setMeasurementTarget(null)
                }}
                aria-label="Fechar"
              >
                ×
              </button>
            </div>

            {!liveMeasurement ? (
              <>
                <button
                  type="button"
                  className={
                    measureMode
                      ? 'live-measure-button active'
                      : 'live-measure-button'
                  }
                  onClick={() => {
                    setMeasurementTarget(null)
                    setMeasureMode(
                      (current) => !current,
                    )
                  }}
                >
                  {measureMode
                    ? 'Clica no destino…'
                    : 'Medir distância'}
                </button>

                {measureMode && (
                  <div className="live-measure-hint">
                    Clica num ponto do mapa ou
                    noutro barco.
                  </div>
                )}
              </>
            ) : (
              <div className="live-measure-results">
                <div className="live-measure-destination">
                  até {liveMeasurement.label}
                </div>

                <div className="live-measure-grid">
                  <span>Distância</span>
                  <strong>
                    {liveMeasurement.distanceNm.toFixed(
                      liveMeasurement.distanceNm <
                        10
                        ? 2
                        : 1,
                    )}
                    {' '}NM
                  </strong>

                  <span>Rumo</span>
                  <strong>
                    {Math.round(
                      liveMeasurement.bearing,
                    )
                      .toString()
                      .padStart(3, '0')}
                    °
                  </strong>

                  <span>Velocidade atual</span>
                  <strong>
                    {liveMeasurement.speed.toFixed(
                      1,
                    )}
                    {' '}kn
                  </strong>

                  <span>ETA à velocidade atual</span>
                  <strong>
                    {liveMeasurement.eta}
                  </strong>

                  <span>Chegada estimada</span>
                  <strong>
                    {liveMeasurement.arrivalTime}
                  </strong>
                </div>

                <div className="live-measure-actions">
                  <button
                    type="button"
                    onClick={() => {
                      setMeasurementTarget(null)
                      setMeasureMode(true)
                    }}
                  >
                    Novo destino
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMeasurementTarget(null)
                      setMeasureMode(false)
                    }}
                  >
                    Limpar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {layersOpen && (
          <div className="layers-panel">
            <div className="layers-title">Camadas</div>

            <label className="layer-row">
              <span>Percurso</span>
              <input
                type="checkbox"
                checked={showCourse}
                onChange={(event) => setShowCourse(event.target.checked)}
              />
            </label>

            <label className="layer-row">
              <span>Nomes dos barcos</span>
              <input
                type="checkbox"
                checked={showNames}
                onChange={(event) => setShowNames(event.target.checked)}
              />
            </label>

            <label className={showNames ? 'layer-row' : 'layer-row disabled'}>
              <span>Velocidade dos barcos</span>
              <input
                type="checkbox"
                checked={showNames && showBoatSpeeds}
                disabled={!showNames}
                onChange={(event) => setShowBoatSpeeds(event.target.checked)}
              />
            </label>

            <label
              className={
                tracksAvailable
                  ? 'layer-row'
                  : 'layer-row disabled'
              }
              title={
                tracksAvailable
                  ? selectedEventId === 'general'
                    ? 'Mostrar os últimos 20 minutos de rasto dos barcos ativos'
                    : 'Mostrar os últimos 2 NM de rasto dos barcos'
                  : 'Disponível na Vista Geral ou quando estiver selecionada uma regata em direto'
              }
            >
              <span>
                {selectedEventId === 'general'
                  ? 'Rasto dos barcos (20 min)'
                  : 'Rasto dos barcos'}
              </span>
              <input
                type="checkbox"
                checked={
                  tracksAvailable &&
                  showTracks
                }
                disabled={!tracksAvailable}
                onChange={(event) =>
                  setShowTracks(
                    event.target.checked,
                  )
                }
              />
            </label>

            <label className="layer-row">
              <span>Previsão de vento</span>
              <input
                type="checkbox"
                checked={showWind}
                onChange={(event) =>
                  setWindyVisible(
                    event.target.checked,
                  )
                }
              />
            </label>

            <label className="layer-row">
              <span>
                Estações de vento
                {windStationsLoading
                  ? ' · a carregar…'
                  : ''}
              </span>
              <input
                type="checkbox"
                checked={showWindStations}
                onChange={(event) =>
                  setShowWindStations(
                    event.target.checked,
                  )
                }
              />
            </label>

            {showWindStations &&
              windStationsError && (
                <div className="webcams-layer-error">
                  {windStationsError}
                </div>
              )}

            <label className="layer-row">
              <span>
                AIS — Navios
                {aisLoading
                  ? ' · a carregar…'
                  : showAis &&
                      aisVessels.length > 0
                    ? ` · ${aisVessels.length}`
                    : ''}
              </span>
              <input
                type="checkbox"
                checked={showAis}
                onChange={(event) =>
                  setShowAis(
                    event.target.checked,
                  )
                }
              />
            </label>

            {showAis &&
              aisError && (
                <div className="ais-layer-status">
                  {aisError}
                </div>
              )}

            {showAis &&
              !aisError &&
              aisSourceOnline && (
                <div className="ais-layer-status">
                  AIS em direto · atualização a cada 60 s
                </div>
              )}

            <label className="layer-row">
              <span>
                Webcams (Windy)
                {webcamsLoading
                  ? ' · a carregar…'
                  : ''}
              </span>
              <input
                type="checkbox"
                checked={showWebcams}
                onChange={(event) =>
                  setShowWebcams(
                    event.target.checked,
                  )
                }
              />
            </label>

            {showWebcams &&
              webcamsError && (
                <div className="webcams-layer-error">
                  {webcamsError}
                </div>
              )}
          </div>
        )}

        {showWind && (
          <div className="windy-panel">
            <div className="windy-header">
              <strong>Vento</strong>
              <button
                type="button"
                className="windy-close"
                onClick={() =>
                  setWindyVisible(false)
                }
              >
                ×
              </button>
            </div>

            <iframe
              title="Windy"
              className="windy-frame"
              src={
                `https://embed.windy.com/embed2.html?lat=${windyView.lat.toFixed(4)}` +
                `&lon=${windyView.lon.toFixed(4)}` +
                `&detailLat=${windyView.lat.toFixed(4)}` +
                `&detailLon=${windyView.lon.toFixed(4)}` +
                `&width=650&height=450&zoom=${windyView.zoom}` +
                '&level=surface&overlay=wind&product=ecmwf' +
                '&menu=&message=&marker=&calendar=now&pressure=' +
                '&type=map&location=coordinates&detail=' +
                '&metricWind=kt&metricTemp=%C2%B0C&radarRange=-1'
              }
              loading="lazy"
            />
          </div>
        )}

        <div className="boat-counter">
          {boats.length}{' '}
          {selectedPublicEvent?.trackingMode === 'long'
            ? 'barcos no acompanhamento'
            : 'barcos ativos'}
        </div>
      </section>
    </main>
  )
}


function formatEventDateForReplay(
  value: string,
) {
  const parts =
    value.match(
      /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/,
    )

  if (!parts) {
    return value
  }

  const [
    ,
    year,
    month,
    day,
    hour,
    minute,
  ] = parts

  return `${day}/${month}/${year} · ${hour}:${minute}`
}

function ReplayView() {
  const mapElementRef =
    useRef<HTMLDivElement | null>(null)

  const mapRef =
    useRef<L.Map | null>(null)

  const courseLayerRef =
    useRef<L.LayerGroup | null>(null)

  const boatsLayerRef =
    useRef<L.LayerGroup | null>(null)

  const replayTrailLayerRef =
    useRef<L.LayerGroup | null>(null)

  const replayBoatMarkersRef =
    useRef<Map<number, L.Marker>>(
      new Map(),
    )

  const replayBoatCourseRef =
    useRef<Map<number, number>>(
      new Map(),
    )

  const [events, setEvents] =
    useState<EventItem[]>([])

  const [
    selectedEventId,
    setSelectedEventId,
  ] = useState('')

  const [replayData, setReplayData] =
    useState<ReplayEventData | null>(null)

  const [loading, setLoading] =
    useState(false)

  const [error, setError] =
    useState<string | null>(null)

  const [currentTimeMs, setCurrentTimeMs] =
    useState(0)

  const [playing, setPlaying] =
    useState(false)

  const [speed, setSpeed] =
    useState(5)

  const [showReplayNames, setShowReplayNames] =
    useState(true)

  const [showReplayBoatSpeeds, setShowReplayBoatSpeeds] =
    useState(true)

  const [showReplayTrails, setShowReplayTrails] =
    useState(true)

  const [
    selectedReplayBoatId,
    setSelectedReplayBoatId,
  ] = useState<number | null>(null)

  const animationRef =
    useRef<number | null>(null)

  const lastAnimationTsRef =
    useRef<number | null>(null)

  useEffect(() => {
    refreshBoatColors()
  }, [selectedEventId])

  useEffect(() => {
    fetch('/api/events', {
      cache: 'no-store',
    })
      .then((response) => response.json())
      .then((data) => {
        const completed =
          (data.events ?? []).filter(
            (event: EventItem) =>
              event.status === 'completed',
          )

        setEvents(completed)
      })
      .catch(() => {
        setEvents([])
      })
  }, [])

  useEffect(() => {
    if (!selectedEventId) {
      return
    }

    if (
      !mapElementRef.current ||
      mapRef.current
    ) {
      return
    }

    const map =
      L.map(mapElementRef.current)
        .setView(
          [38.535, -28.63],
          10,
        )

    addNauticalMapLayers(map)

    mapRef.current = map
    courseLayerRef.current =
      L.layerGroup().addTo(map)

    boatsLayerRef.current =
      L.layerGroup().addTo(map)

    replayTrailLayerRef.current =
      L.layerGroup().addTo(map)

    requestAnimationFrame(() => {
      map.invalidateSize()
    })

    return () => {
      map.remove()
      mapRef.current = null
      courseLayerRef.current = null
      boatsLayerRef.current = null
      replayTrailLayerRef.current = null
    }
  }, [selectedEventId])

  useEffect(() => {
    if (!selectedEventId) {
      setReplayData(null)
      setPlaying(false)
      setSelectedReplayBoatId(null)

      courseLayerRef.current?.clearLayers()
      boatsLayerRef.current?.clearLayers()
      replayTrailLayerRef.current?.clearLayers()
      replayBoatMarkersRef.current.clear()
      replayBoatCourseRef.current.clear()

      return
    }

    loadReplay(selectedEventId)
  }, [selectedEventId])

  async function loadReplay(
    eventId: string,
  ) {
    setLoading(true)
    setError(null)
    setPlaying(false)
    setSelectedReplayBoatId(null)

    try {
      const response = await fetch(
        `/api/replay/events/${encodeURIComponent(eventId)}`,
        {
          cache: 'no-store',
        },
      )

      const data =
        await response.json() as
          ReplayEventData & {
            error?: string
          }

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error ||
            'Erro ao carregar Replay',
        )
      }

      setReplayData(data)

      const startMs =
        new Date(
          data.event.startUtc,
        ).getTime()

      setCurrentTimeMs(startMs)

      requestAnimationFrame(() => {
        drawReplayBase(data)
      })
    } catch (error) {
      setReplayData(null)
      setError(
        error instanceof Error
          ? error.message
          : 'Erro ao carregar Replay',
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (
      !selectedEventId ||
      !replayData ||
      !mapRef.current
    ) {
      return
    }

    requestAnimationFrame(() => {
      mapRef.current?.invalidateSize()
      drawReplayBase(replayData)
    })
  }, [selectedEventId, replayData])

  function drawReplayBase(
    data: ReplayEventData,
  ) {
    const map = mapRef.current
    const courseLayer =
      courseLayerRef.current

    if (!map || !courseLayer) return

    courseLayer.clearLayers()

    for (const line of data.lines ?? []) {
      L.polyline(
        [
          [
            line.a_latitude,
            line.a_longitude,
          ],
          [
            line.b_latitude,
            line.b_longitude,
          ],
        ],
        {
          color:
            line.line_type === 'start'
              ? '#16a34a'
              : '#dc2626',
          weight: 5,
          opacity: 0.95,
          dashArray:
            line.line_type === 'start'
              ? '10 5'
              : undefined,
        },
      )
        .addTo(courseLayer)
        .bindTooltip(
          line.line_type === 'start'
            ? 'Linha de largada'
            : 'Linha de chegada',
        )
    }

    const startLine =
      data.lines?.find(
        (line) =>
          line.line_type === 'start',
      )

    const finishLine =
      data.lines?.find(
        (line) =>
          line.line_type === 'finish',
      )

    const route:
      [number, number][] = []

    if (startLine) {
      route.push(
        lineMidpoint(startLine),
      )
    }

    route.push(
      ...(data.course ?? []).map(
        (point) =>
          [
            point.latitude,
            point.longitude,
          ] as [number, number],
      ),
    )

    if (finishLine) {
      route.push(
        lineMidpoint(finishLine),
      )
    }

    if (route.length > 1) {
      L.polyline(route, {
        weight: 3,
        opacity: 0.7,
        dashArray: '8 8',
      }).addTo(courseLayer)

      addCourseDirectionArrows(
        courseLayer,
        route,
      )
    }

    for (
      const point
      of data.course ?? []
    ) {
      L.circleMarker(
        [
          point.latitude,
          point.longitude,
        ],
        {
          radius:
            point.point_type ===
            'waypoint'
              ? 5
              : 8,
          weight: 2,
          fillOpacity: 1,
        },
      )
        .addTo(courseLayer)
        .bindTooltip(
          point.name ||
            labelPointType(
              point.point_type,
            ),
        )

      if (
        point.point_type === 'buoy' &&
        point.rounding_side
      ) {
        L.marker(
          [
            point.latitude,
            point.longitude,
          ],
          {
            interactive: false,
            keyboard: false,
            zIndexOffset: 500,
            icon: makeRoundingArrowIcon(
              point.rounding_side,
            ),
          },
        ).addTo(courseLayer)
      }
    }

    const allPoints:
      [number, number][] = []

    for (
      const track
      of data.tracks ?? []
    ) {
      for (
        const position
        of track.positions
      ) {
        allPoints.push([
          position.latitude,
          position.longitude,
        ])
      }
    }

    for (
      const point
      of data.course ?? []
    ) {
      allPoints.push([
        point.latitude,
        point.longitude,
      ])
    }

    for (
      const line
      of data.lines ?? []
    ) {
      allPoints.push([
        line.a_latitude,
        line.a_longitude,
      ])

      allPoints.push([
        line.b_latitude,
        line.b_longitude,
      ])
    }

    if (allPoints.length === 1) {
      map.setView(
        allPoints[0],
        13,
      )
    } else if (
      allPoints.length > 1
    ) {
      map.fitBounds(
        L.latLngBounds(allPoints),
        {
          padding: [45, 45],
          maxZoom: 13,
        },
      )
    }
  }

  useEffect(() => {
    const map = mapRef.current
    const boatsLayer =
      boatsLayerRef.current
    const trailLayer =
      replayTrailLayerRef.current

    if (
      !map ||
      !boatsLayer ||
      !trailLayer
    ) {
      return
    }

    trailLayer.clearLayers()

    if (!replayData) {
      for (
        const marker
        of replayBoatMarkersRef.current.values()
      ) {
        marker.removeFrom(boatsLayer)
      }

      replayBoatMarkersRef.current.clear()
      replayBoatCourseRef.current.clear()
      return
    }

    const activeIds =
      new Set<number>()

    for (
      const track
      of replayData.tracks
    ) {
      const position =
        replayPositionAtTime(
          track.positions,
          currentTimeMs,
        )

      if (!position) {
        continue
      }

      activeIds.add(track.deviceId)

      if (showReplayTrails) {
        const elapsedTrack =
          replayTrackUntilTime(
            track.positions,
            currentTimeMs,
          )

        if (elapsedTrack.length > 1) {
          L.polyline(
            elapsedTrack.map(
              (trackPoint) => [
                trackPoint.latitude,
                trackPoint.longitude,
              ] as [number, number],
            ),
            {
              color:
                boatColor(
                  track.deviceId,
                ),
              weight: 3,
              opacity: 0.62,
            },
          ).addTo(trailLayer)
        }
      }

      const previousCourse =
        replayBoatCourseRef.current.get(
          track.deviceId,
        )

      const displayCourse =
        smoothDisplayCourse(
          previousCourse,
          position.course,
          position.speed,
        )

      replayBoatCourseRef.current.set(
        track.deviceId,
        displayCourse,
      )

      const speedLabel = formatBoatSpeedLabel(position.speed)

      const icon = makeBoatIcon(
        track.boatName,
        displayCourse,
        boatColor(
          track.deviceId,
        ),
        showReplayNames,
        speedLabel,
      )

      const existingMarker =
        replayBoatMarkersRef.current.get(
          track.deviceId,
        )

      if (existingMarker) {
        existingMarker.setLatLng([
          position.latitude,
          position.longitude,
        ])

        const markerWithState =
          existingMarker as L.Marker & {
            __showReplayNames?: boolean
          }

        if (
          markerWithState.__showReplayNames !==
          showReplayNames
        ) {
          existingMarker.setIcon(icon)
          markerWithState.__showReplayNames =
            showReplayNames
        } else {
          const element =
            existingMarker.getElement()

          const boatWrap =
            element?.querySelector(
              '.boat-svg-wrap',
            ) as HTMLElement | null

          if (boatWrap) {
            boatWrap.style.transform =
              `rotate(${displayCourse}deg)`
          }
        }
        updateBoatSpeedLabel(existingMarker, speedLabel)
      } else {
        const marker = L.marker(
          [
            position.latitude,
            position.longitude,
          ],
          {
            icon,
            riseOnHover: true,
          },
        ).addTo(boatsLayer)

        ;(
          marker as L.Marker & {
            __showReplayNames?: boolean
          }
        ).__showReplayNames =
          showReplayNames

        marker.on('click', () => {
          setSelectedReplayBoatId(
            track.deviceId,
          )
        })

        replayBoatMarkersRef.current.set(
          track.deviceId,
          marker,
        )
      }
    }

    for (
      const [deviceId, marker]
      of replayBoatMarkersRef.current.entries()
    ) {
      if (!activeIds.has(deviceId)) {
        marker.removeFrom(boatsLayer)

        replayBoatMarkersRef.current.delete(
          deviceId,
        )

        replayBoatCourseRef.current.delete(
          deviceId,
        )
      }
    }
  }, [
    replayData,
    currentTimeMs,
    showReplayNames,
    showReplayTrails,
  ])

  useEffect(() => {
    if (!playing || !replayData) {
      if (
        animationRef.current !== null
      ) {
        cancelAnimationFrame(
          animationRef.current,
        )
        animationRef.current = null
      }

      lastAnimationTsRef.current = null
      return
    }

    const endMs =
      new Date(
        replayData.event.endUtc,
      ).getTime()

    function tick(
      timestamp: number,
    ) {
      if (
        lastAnimationTsRef.current ===
        null
      ) {
        lastAnimationTsRef.current =
          timestamp
      }

      const deltaReal =
        timestamp -
        lastAnimationTsRef.current

      lastAnimationTsRef.current =
        timestamp

      setCurrentTimeMs(
        (current) => {
          const next =
            current +
            deltaReal * speed

          if (next >= endMs) {
            setPlaying(false)
            return endMs
          }

          return next
        },
      )

      animationRef.current =
        requestAnimationFrame(tick)
    }

    animationRef.current =
      requestAnimationFrame(tick)

    return () => {
      if (
        animationRef.current !== null
      ) {
        cancelAnimationFrame(
          animationRef.current,
        )
      }

      animationRef.current = null
      lastAnimationTsRef.current = null
    }
  }, [
    playing,
    replayData,
    speed,
  ])

  const selectedReplayTrack =
    replayData?.tracks.find(
      (track) =>
        track.deviceId ===
        selectedReplayBoatId,
    ) ?? null

  const selectedReplayPosition =
    selectedReplayTrack
      ? replayPositionAtTime(
          selectedReplayTrack.positions,
          currentTimeMs,
        )
      : null

  const startMs =
    replayData
      ? new Date(
          replayData.event.startUtc,
        ).getTime()
      : 0

  const endMs =
    replayData
      ? new Date(
          replayData.event.endUtc,
        ).getTime()
      : 0

  return (
    <main className="replay-page">
      <header className="replay-header">
        <div>
          <div className="brand-small">
            REGATA LIVE
          </div>

          <h1>Histórico / Replay</h1>
        </div>

        <a
          href="/"
          className="replay-back-link"
        >
          ← Live
        </a>
      </header>

      <div className="replay-toolbar">
        {selectedEventId ? (
          <>
            <button
              type="button"
              className="replay-event-list-button"
              onClick={() =>
                setSelectedEventId('')
              }
            >
              ← Escolher outra regata
            </button>

            <div className="replay-selected-event">
              {
                events.find(
                  (event) =>
                    event.id ===
                    selectedEventId,
                )?.name
              }
            </div>
          </>
        ) : (
          <div className="replay-toolbar-title">
            Escolhe uma regata para ver o Replay
          </div>
        )}

        {replayData && (
          <div className="replay-summary">
            {
              replayData.tracks.filter(
                (track) =>
                  track.positions.length >
                  0,
              ).length
            }
            {' '}
            barcos com histórico
          </div>
        )}
      </div>

      {!selectedEventId ? (
        <section className="replay-event-picker">
          {events.length === 0 ? (
            <div className="replay-event-empty">
              Ainda não existem regatas terminadas no Histórico.
            </div>
          ) : (
            <div className="replay-event-list">
              {events.map((event) => (
                <button
                  key={event.id}
                  type="button"
                  className="replay-event-card"
                  onClick={() =>
                    setSelectedEventId(
                      event.id,
                    )
                  }
                >
                  <span className="replay-event-card-name">
                    {event.name}
                  </span>

                  <span className="replay-event-card-date">
                    {event.start_time
                      ? formatEventDateForReplay(
                          event.start_time,
                        )
                      : 'Data não definida'}
                  </span>

                  <span className="replay-event-card-open">
                    Abrir Replay →
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      ) : (
      <section className={`replay-map-container${showReplayBoatSpeeds ? '' : ' hide-boat-speeds'}`}>
        <div
          ref={mapElementRef}
          className="replay-map"
        />

        {loading && (
          <div className="replay-overlay-message">
            A carregar histórico do Traccar...
          </div>
        )}

        {error && (
          <div className="replay-overlay-error">
            {error}
          </div>
        )}

        {selectedReplayTrack &&
          selectedReplayPosition && (
            <div className="replay-boat-panel">
              <button
                type="button"
                className="replay-boat-panel-close"
                onClick={() =>
                  setSelectedReplayBoatId(null)
                }
                aria-label="Fechar"
              >
                ×
              </button>

              <div className="replay-boat-panel-name">
                <span
                  className="replay-boat-color"
                  style={{
                    background:
                      boatColor(
                        selectedReplayTrack.deviceId,
                      ),
                  }}
                />

                {selectedReplayTrack.boatName}
              </div>

              <div className="replay-boat-data">
                <div>
                  <span>Velocidade</span>
                  <strong>
                    {Number(
                      selectedReplayPosition.speed ??
                      0,
                    ).toFixed(1)}
                    {' '}
                    kn
                  </strong>
                </div>

                <div>
                  <span>Rumo</span>
                  <strong>
                    {Math.round(
                      selectedReplayPosition.course ??
                      0,
                    )}
                    °
                  </strong>
                </div>

                <div>
                  <span>Hora</span>
                  <strong>
                    {formatReplayClock(
                      currentTimeMs,
                    )}
                  </strong>
                </div>
              </div>
            </div>
          )}
      </section>
      )}

      {replayData && (
        <section className="replay-player">
          <div className="replay-player-top">
            <button
              type="button"
              className="replay-skip-button"
              onClick={() => {
                setPlaying(false)
                setCurrentTimeMs(startMs)
              }}
              title="Ir para o início"
            >
              |◀
            </button>

            <button
              type="button"
              className="replay-play-button"
              onClick={() =>
                setPlaying(
                  (value) => !value,
                )
              }
            >
              {playing
                ? 'Pausa'
                : 'Play'}
            </button>

            <div className="replay-time">
              {formatReplayClock(
                currentTimeMs,
              )}
            </div>

            <select
              className="replay-speed"
              value={speed}
              onChange={(event) =>
                setSpeed(
                  Number(
                    event.target.value,
                  ),
                )
              }
            >
              <option value={1}>1×</option>
              <option value={5}>5×</option>
              <option value={10}>10×</option>
              <option value={30}>30×</option>
              <option value={60}>60×</option>
            </select>

            <button
              type="button"
              className="replay-skip-button"
              onClick={() => {
                setPlaying(false)
                setCurrentTimeMs(endMs)
              }}
              title="Ir para o fim"
            >
              ▶|
            </button>
          </div>

          <div className="replay-options">
            <label>
              <input
                type="checkbox"
                checked={showReplayTrails}
                onChange={(event) =>
                  setShowReplayTrails(
                    event.target.checked,
                  )
                }
              />
              Rastos (10 min)
            </label>

            <label>
              <input
                type="checkbox"
                checked={showReplayNames}
                onChange={(event) =>
                  setShowReplayNames(
                    event.target.checked,
                  )
                }
              />
              Nomes
            </label>

            <label>
              <input
                type="checkbox"
                checked={showReplayNames && showReplayBoatSpeeds}
                disabled={!showReplayNames}
                onChange={(event) => setShowReplayBoatSpeeds(event.target.checked)}
              />
              Velocidades
            </label>
          </div>

          <input
            className="replay-slider"
            type="range"
            min={startMs}
            max={endMs}
            step={1000}
            value={Math.min(
              endMs,
              Math.max(
                startMs,
                currentTimeMs,
              ),
            )}
            onChange={(event) => {
              setPlaying(false)
              setCurrentTimeMs(
                Number(
                  event.target.value,
                ),
              )
            }}
          />

          <div className="replay-range-labels">
            <span>
              {formatReplayClock(
                startMs,
              )}
            </span>

            <span>
              {formatReplayClock(
                endMs,
              )}
            </span>
          </div>
        </section>
      )}

      <section className="replay-help">
        Para uma regata antiga basta criar o evento com
        início/fim, associar os participantes e desenhar o
        percurso no Admin. O Replay vai buscar as posições
        históricas ao Traccar para esse intervalo.
      </section>
    </main>
  )
}

const REPLAY_TRAIL_MINUTES = 10

function replayTrackUntilTime(
  positions: ReplayPosition[],
  timeMs: number,
) {
  if (positions.length === 0) {
    return []
  }

  const windowStartMs =
    timeMs -
    REPLAY_TRAIL_MINUTES *
      60 *
      1000

  const elapsed =
    positions.filter(
      (position) => {
        const positionTime =
          new Date(
            position.fixTime ?? 0,
          ).getTime()

        return (
          Number.isFinite(positionTime) &&
          positionTime >= windowStartMs &&
          positionTime <= timeMs
        )
      },
    )

  const interpolated =
    replayPositionAtTime(
      positions,
      timeMs,
    )

  if (!interpolated) {
    return elapsed
  }

  const last =
    elapsed[
      elapsed.length - 1
    ]

  if (
    !last ||
    last.latitude !==
      interpolated.latitude ||
    last.longitude !==
      interpolated.longitude
  ) {
    return [
      ...elapsed,
      interpolated,
    ]
  }

  return elapsed
}

function replayPositionAtTime(
  positions: ReplayPosition[],
  timeMs: number,
): ReplayPosition | null {
  if (positions.length === 0) {
    return null
  }

  const firstTime =
    new Date(
      positions[0].fixTime ?? 0,
    ).getTime()

  const lastTime =
    new Date(
      positions[
        positions.length - 1
      ].fixTime ?? 0,
    ).getTime()

  if (
    !Number.isFinite(firstTime) ||
    !Number.isFinite(lastTime)
  ) {
    return null
  }

  if (timeMs < firstTime) {
    return null
  }

  if (timeMs >= lastTime) {
    return positions[
      positions.length - 1
    ]
  }

  let low = 0
  let high =
    positions.length - 1

  while (low <= high) {
    const mid =
      Math.floor(
        (low + high) / 2,
      )

    const midTime =
      new Date(
        positions[mid].fixTime ??
        0,
      ).getTime()

    if (midTime <= timeMs) {
      low = mid + 1
    } else {
      high = mid - 1
    }
  }

  const beforeIndex =
    Math.max(0, high)

  const afterIndex =
    Math.min(
      positions.length - 1,
      beforeIndex + 1,
    )

  const before =
    positions[beforeIndex]

  const after =
    positions[afterIndex]

  const beforeTime =
    new Date(
      before.fixTime ?? 0,
    ).getTime()

  const afterTime =
    new Date(
      after.fixTime ?? 0,
    ).getTime()

  if (
    afterTime <= beforeTime
  ) {
    return before
  }

  const fraction =
    Math.max(
      0,
      Math.min(
        1,
        (timeMs - beforeTime) /
          (afterTime - beforeTime),
      ),
    )

  return {
    latitude:
      before.latitude +
      (
        after.latitude -
        before.latitude
      ) * fraction,

    longitude:
      before.longitude +
      (
        after.longitude -
        before.longitude
      ) * fraction,

    speed:
      before.speed +
      (
        after.speed -
        before.speed
      ) * fraction,

    course:
      interpolateCourse(
        before.course,
        after.course,
        fraction,
      ),

    fixTime:
      new Date(timeMs)
        .toISOString(),
  }
}

function interpolateCourse(
  from: number,
  to: number,
  fraction: number,
) {
  const delta =
    ((to - from + 540) % 360) -
    180

  return (
    from + delta * fraction + 360
  ) % 360
}

function formatReplayClock(
  value: number,
) {
  if (
    !Number.isFinite(value) ||
    value <= 0
  ) {
    return '--:--:--'
  }

  return new Intl.DateTimeFormat(
    'pt-PT',
    {
      timeZone:
        'Atlantic/Azores',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    },
  ).format(new Date(value))
}

function AdminView() {
  const [events, setEvents] = useState<EventItem[]>([])
  const [eventName, setEventName] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [trackingMode, setTrackingMode] =
    useState<'normal' | 'long'>('normal')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null)

  useEffect(() => {
    loadEvents()
  }, [])

  async function loadEvents() {
    try {
      const response = await fetch('/api/events', { cache: 'no-store' })
      const data = await response.json()
      setEvents(data.events ?? [])
    } catch {
      setEvents([])
    }
  }

  async function createEvent(event: React.FormEvent) {
    event.preventDefault()
    if (!eventName.trim()) return setError('Indica o nome da regata.')

    setSaving(true)
    setError(null)

    try {
      const response = await adminFetch('/admin/api/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: eventName.trim(),
          startTime: startTime || null,
          endTime: endTime || null,
          trackingMode,
        }),
      })

      const data = await readJsonResponse(response)

      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Erro ao criar regata')
      }

      setEventName('')
      setStartTime('')
      setEndTime('')
      setTrackingMode('normal')
      await loadEvents()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Erro ao criar regata')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <div className="brand-small">REGATA LIVE</div>
          <h1>Administração</h1>
        </div>

        <div className="admin-header-actions">
          <a href="/admin/regata" className="race-mode-link">
            Modo Regata
          </a>

          <a href="/" className="back-live-link">
            ← Voltar ao Live
          </a>
        </div>
      </header>

      <div className="admin-content">
        <section className="admin-card">
          <h2>Nova regata</h2>

          <form onSubmit={createEvent} className="admin-form">
            <label>
              Nome
              <input
                type="text"
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
                placeholder="Ex.: Regata Horta - Madalena"
              />
            </label>

            <label>
              Início
              <input
                type="datetime-local"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </label>

            <label>
              Fim / hora limite
              <input
                type="datetime-local"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </label>

            <label>
              Modo de acompanhamento
              <select
                value={trackingMode}
                onChange={(e) =>
                  setTrackingMode(
                    e.target.value === 'long'
                      ? 'long'
                      : 'normal',
                  )
                }
              >
                <option value="normal">
                  Normal
                </option>
                <option value="long">
                  Longo curso
                </option>
              </select>
              <small className="tracking-mode-help">
                Longo curso reduz as atualizações do site,
                mantém a última posição durante a regata e
                otimiza o rasto. A configuração da app não muda.
              </small>
            </label>

            {error && <div className="form-error">{error}</div>}

            <button type="submit" className="save-button" disabled={saving}>
              {saving ? 'A guardar...' : 'Criar regata'}
            </button>
          </form>
        </section>

        <section className="admin-card">
          <h2>Regatas</h2>

          <div className="event-list">
            {events.map((event) => (
              <div key={event.id} className="event-row">
                <div>
                  <strong>{event.name}</strong>
                  <div className={`event-meta status-${event.status}`}>
                    {event.status === 'live'
                      ? 'Em direto'
                      : event.status === 'completed'
                        ? 'Terminada'
                        : 'Agendada'}
                    {event.trackingMode === 'long'
                      ? ' · Longo curso'
                      : ''}
                  </div>
                </div>

                <button
                  type="button"
                  className="edit-event-button"
                  onClick={() => setEditingEvent(event)}
                >
                  Editar
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="admin-card boat-settings-card">
          <h2>Barcos · configuração</h2>
          <BoatSettingsAdmin />
        </section>

        <section className="admin-card">
          <h2>Monitor Traccar</h2>
          <UnknownDevicesAdmin />
        </section>
      </div>

      {editingEvent && (
        <EventEditor
          event={editingEvent}
          onClose={() => setEditingEvent(null)}
          onChanged={loadEvents}
        />
      )}
    </main>
  )
}


function RaceModeView() {
  const [events, setEvents] = useState<EventItem[]>([])
  const [selectedEventId, setSelectedEventId] = useState('')
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [timingSaving, setTimingSaving] =
    useState(false)
  const [quickEditor, setQuickEditor] = useState<
    'participants' | 'course' | null
  >(null)

  useEffect(() => {
    loadEvents()
  }, [])

  async function loadEvents() {
    setLoading(true)
    setMessage(null)

    try {
      const response = await fetch('/api/events', {
        cache: 'no-store',
      })

      const data = await readJsonResponse(response)

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error || 'Erro ao carregar regatas',
        )
      }

      const loaded = (data.events ?? []) as EventItem[]
      setEvents(loaded)

      const liveEvents = loaded.filter(
        (event) => event.status === 'live',
      )

      const scheduledEvents = loaded.filter(
        (event) => event.status === 'scheduled',
      )

      if (!selectedEventId) {
        if (liveEvents.length > 0) {
          setSelectedEventId(liveEvents[0].id)
        } else if (scheduledEvents.length > 0) {
          setSelectedEventId(scheduledEvents[0].id)
        } else if (loaded.length > 0) {
          setSelectedEventId(loaded[0].id)
        }
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Erro ao carregar regatas',
      )
    } finally {
      setLoading(false)
    }
  }

  const selectedEvent =
    events.find(
      (event) => event.id === selectedEventId,
    ) ?? null

  async function setTimingEnabled(
    enabled: boolean,
  ) {
    if (!selectedEvent) return

    setTimingSaving(true)
    setMessage(null)

    try {
      const response = await adminFetch(
        `/admin/api/events/${encodeURIComponent(selectedEvent.id)}/timing`,
        {
          method: 'PUT',
          headers: {
            'content-type':
              'application/json',
          },
          body: JSON.stringify({
            enabled,
          }),
        },
      )

      const data =
        await readJsonResponse(response)

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error ||
            'Erro ao alterar os tempos compensados',
        )
      }

      setEvents((current) =>
        current.map((event) =>
          event.id === selectedEvent.id
            ? {
                ...event,
                timingEnabled:
                  enabled,
              }
            : event,
        ),
      )

      setMessage(
        enabled
          ? 'Tempos compensados ativados no Live.'
          : 'Tempos compensados desativados no Live.',
      )
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Erro ao alterar os tempos compensados',
      )
    } finally {
      setTimingSaving(false)
    }
  }

  async function finishNow() {
    if (!selectedEvent) return

    const confirmed = window.confirm(
      `Terminar agora a regata "${selectedEvent.name}"?\n\nA hora de fim será atualizada para este momento.`,
    )

    if (!confirmed) return

    setSaving(true)
    setMessage(null)

    try {
      const response = await adminFetch(
        `/admin/api/events/${encodeURIComponent(selectedEvent.id)}/finish`,
        {
          method: 'POST',
        },
      )

      const data = await readJsonResponse(response)

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error || 'Erro ao terminar regata',
        )
      }

      setMessage('Regata terminada.')
      await loadEvents()
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Erro ao terminar regata',
      )
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <main className="race-mode-page">
        <div className="race-mode-loading">
          A carregar Modo Regata...
        </div>
      </main>
    )
  }

  return (
    <main className="race-mode-page">
      <header className="race-mode-header">
        <div>
          <div className="brand-small">
            REGATA LIVE
          </div>

          <h1>Modo Regata</h1>
        </div>

        <div className="race-mode-header-actions">
          <a href="/admin" className="secondary-link-button">
            Admin completo
          </a>

          <a href="/" className="live-link-button">
            Live
          </a>
        </div>
      </header>

      <div className="race-mode-content">
        <section className="race-mode-card event-picker-card">
          <label className="race-mode-label">
            Regata
          </label>

          <select
            className="race-mode-select"
            value={selectedEventId}
            onChange={(event) => {
              setSelectedEventId(event.target.value)
              setMessage(null)
              setQuickEditor(null)
            }}
          >
            {events.length === 0 && (
              <option value="">
                Sem regatas
              </option>
            )}

            {events.map((event) => (
              <option
                key={event.id}
                value={event.id}
              >
                {event.status === 'live'
                  ? `● EM DIRETO — ${event.name}`
                  : event.status === 'completed'
                    ? `Terminada — ${event.name}`
                    : `Agendada — ${event.name}`}
              </option>
            ))}
          </select>
        </section>

        {selectedEvent ? (
          <>
            <section className="race-mode-card race-status-card">
              <div className="race-status-top">
                <div>
                  <div className="race-mode-kicker">
                    REGATA SELECIONADA
                  </div>

                  <h2>{selectedEvent.name}</h2>
                </div>

                <div
                  className={`race-status-pill ${selectedEvent.status}`}
                >
                  {selectedEvent.status === 'live'
                    ? 'EM DIRETO'
                    : selectedEvent.status === 'completed'
                      ? 'TERMINADA'
                      : 'AGENDADA'}
                </div>
              </div>

              <div className="race-time-grid">
                <div className="race-time-box">
                  <span>Início</span>
                  <strong>
                    {formatRaceDateTime(
                      selectedEvent.start_time,
                    )}
                  </strong>
                </div>

                <div className="race-time-box">
                  <span>Hora limite</span>
                  <strong>
                    {formatRaceDateTime(
                      selectedEvent.end_time,
                    )}
                  </strong>
                </div>
              </div>

              <div className="race-timing-toggle">
                <div>
                  <strong>
                    Tempos compensados em direto
                  </strong>
                  <span>
                    {selectedEvent.timingEnabled
                      ? 'Visíveis e a calcular no Live'
                      : 'Desativados para esta regata'}
                  </span>
                </div>

                <button
                  type="button"
                  className={
                    selectedEvent.timingEnabled
                      ? 'timing-toggle-button enabled'
                      : 'timing-toggle-button'
                  }
                  onClick={() =>
                    setTimingEnabled(
                      !selectedEvent.timingEnabled,
                    )
                  }
                  disabled={
                    timingSaving ||
                    selectedEvent.status ===
                      'completed'
                  }
                >
                  {timingSaving
                    ? 'A guardar...'
                    : selectedEvent.timingEnabled
                      ? 'Ativados'
                      : 'Desativados'}
                </button>
              </div>

              {selectedEvent.status !== 'completed' && (
                <button
                  type="button"
                  className="finish-race-big-button"
                  onClick={finishNow}
                  disabled={saving}
                >
                  {saving
                    ? 'A terminar...'
                    : 'Terminar regata agora'}
                </button>
              )}
            </section>

            <section className="race-mode-actions-grid">
              <button
                type="button"
                className={
                  quickEditor === 'participants'
                    ? 'race-action-card active'
                    : 'race-action-card'
                }
                onClick={() =>
                  setQuickEditor(
                    quickEditor === 'participants'
                      ? null
                      : 'participants',
                  )
                }
              >
                <span className="race-action-icon">👥</span>
                <strong>Participantes</strong>
                <small>
                  Adicionar ou retirar barcos
                </small>
              </button>

              <button
                type="button"
                className={
                  quickEditor === 'course'
                    ? 'race-action-card active'
                    : 'race-action-card'
                }
                onClick={() =>
                  setQuickEditor(
                    quickEditor === 'course'
                      ? null
                      : 'course',
                  )
                }
              >
                <span className="race-action-icon">⚓</span>
                <strong>Percurso</strong>
                <small>
                  Bóias, waypoints e linhas
                </small>
              </button>

              <a
                href="/"
                className="race-action-card race-action-link"
              >
                <span className="race-action-icon">🗺️</span>
                <strong>Abrir Live</strong>
                <small>
                  Ver a regata no mapa
                </small>
              </a>
            </section>

            {message && (
              <div className="race-mode-message">
                {message}
              </div>
            )}

            {quickEditor === 'participants' && (
              <section className="race-mode-editor-card">
                <div className="race-mode-section-title">
                  Participantes
                </div>

                <ParticipantsEditor
                  event={selectedEvent}
                />
              </section>
            )}

            {quickEditor === 'course' && (
              <section className="race-mode-editor-card">
                <div className="race-mode-section-title">
                  Percurso
                </div>

                <CourseEditor
                  event={selectedEvent}
                />
              </section>
            )}
          </>
        ) : (
          <section className="race-mode-card">
            Não existem regatas para editar.
          </section>
        )}
      </div>
    </main>
  )
}

function formatRaceDateTime(
  value: string | null,
) {
  if (!value) return '—'

  const normalized = value.slice(0, 16)
  const [datePart, timePart] =
    normalized.split('T')

  if (!datePart || !timePart) {
    return value
  }

  const [year, month, day] =
    datePart.split('-')

  return `${day}/${month}/${year} ${timePart}`
}

function EventEditor({
  event,
  onClose,
  onChanged,
}: {
  event: EventItem
  onClose: () => void
  onChanged: () => Promise<void>
}) {
  const [tab, setTab] = useState<'general' | 'participants' | 'course'>('general')

  return (
    <div className="modal-backdrop">
      <div className="event-editor-modal">
        <div className="participants-header">
          <div>
            <div className="modal-small">EDITAR REGATA</div>
            <h2>{event.name}</h2>
          </div>

          <button type="button" className="modal-close" onClick={onClose}>×</button>
        </div>

        <div className="tabs">
          <button className={tab === 'general' ? 'tab active' : 'tab'} onClick={() => setTab('general')}>Geral</button>
          <button className={tab === 'participants' ? 'tab active' : 'tab'} onClick={() => setTab('participants')}>Participantes</button>
          <button className={tab === 'course' ? 'tab active' : 'tab'} onClick={() => setTab('course')}>Percurso</button>
        </div>

        <div className="editor-body">
          {tab === 'general' && (
            <GeneralEditor event={event} onClose={onClose} onChanged={onChanged} />
          )}

          {tab === 'participants' && (
            <ParticipantsEditor event={event} />
          )}

          {tab === 'course' && (
            <CourseEditor event={event} />
          )}
        </div>
      </div>
    </div>
  )
}

function GeneralEditor({
  event,
  onClose,
  onChanged,
}: {
  event: EventItem
  onClose: () => void
  onChanged: () => Promise<void>
}) {
  const [name, setName] = useState(event.name)
  const [startTime, setStartTime] = useState(toLocalInput(event.start_time))
  const [endTime, setEndTime] = useState(toLocalInput(event.end_time))
  const [trackingMode, setTrackingMode] =
    useState<'normal' | 'long'>(
      event.trackingMode === 'long'
        ? 'long'
        : 'normal',
    )
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true)
    setError(null)

    try {
      const response = await adminFetch(
        `/admin/api/events/${encodeURIComponent(event.id)}`,
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          startTime: startTime || null,
          endTime: endTime || null,
          trackingMode,
        }),
        },
      )

      const data = await readJsonResponse(response)

      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Erro ao guardar')
      }

      await onChanged()
      onClose()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Erro ao guardar')
    } finally {
      setSaving(false)
    }
  }

  async function finishNow() {
    const confirmed = window.confirm(
      `Terminar agora a regata "${event.name}"?\n\nA hora de fim será atualizada para este momento. Participantes, percurso e bóias não serão apagados.`,
    )

    if (!confirmed) return

    setSaving(true)
    setError(null)

    try {
      const response = await adminFetch(
        `/admin/api/events/${encodeURIComponent(event.id)}/finish`,
        {
          method: 'POST',
        },
      )

      const data = await readJsonResponse(response)

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error || 'Erro ao terminar regata',
        )
      }

      await onChanged()
      onClose()
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : 'Erro ao terminar regata',
      )
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    const confirmed = window.confirm(
      `Eliminar a regata "${event.name}"?\n\nSerão eliminados também os participantes e o percurso desta regata. Esta ação não afeta outras regatas.`,
    )

    if (!confirmed) return

    const secondConfirm = window.confirm('Confirmar eliminação definitiva?')
    if (!secondConfirm) return

    setSaving(true)
    setError(null)

    try {
      const response = await adminFetch(
        `/admin/api/events/${encodeURIComponent(event.id)}`,
        {
          method: 'DELETE',
        },
      )

      const data = await readJsonResponse(response)

      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Erro ao eliminar')
      }

      await onChanged()
      onClose()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Erro ao eliminar')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="general-editor">
      <label>
        Nome
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>

      <label>
        Início
        <input type="datetime-local" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
      </label>

      <label>
        Fim / hora limite
        <input type="datetime-local" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
      </label>

      <label>
        Modo de acompanhamento
        <select
          value={trackingMode}
          onChange={(e) =>
            setTrackingMode(
              e.target.value === 'long'
                ? 'long'
                : 'normal',
            )
          }
        >
          <option value="normal">
            Normal
          </option>
          <option value="long">
            Longo curso
          </option>
        </select>
        <small className="tracking-mode-help">
          Longo curso: Live 30 s · rasto 5 min ·
          última posição mantida durante a regata.
          Não altera o Traccar Client.
        </small>
      </label>

      {error && <div className="form-error">{error}</div>}

      <div className="general-actions">
        <button
          className="danger-button"
          onClick={remove}
          disabled={saving}
        >
          Eliminar regata
        </button>

        {event.status !== 'completed' && (
          <button
            className="finish-button"
            onClick={finishNow}
            disabled={saving}
          >
            Terminar regata agora
          </button>
        )}

        <button
          className="save-button"
          onClick={save}
          disabled={saving}
        >
          {saving ? 'A guardar...' : 'Guardar alterações'}
        </button>
      </div>
    </div>
  )
}

function ParticipantsEditor({ event }: { event: EventItem }) {
  const [devices, setDevices] = useState<AdminDevice[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [participantNames, setParticipantNames] =
    useState<Record<number, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    load()
  }, [event.id])

  async function load() {
    setLoading(true)
    setLoadError(null)
    setMessage(null)

    try {
      const [devicesResponse, participantsResponse] = await Promise.all([
        adminFetch('/admin/api/devices', {
          cache: 'no-store',
        }),
        adminFetch(
          `/admin/api/events/${encodeURIComponent(event.id)}/participants`,
          {
            cache: 'no-store',
          },
        ),
      ])

      const devicesData = await readJsonResponse(devicesResponse)
      const participantsData = await readJsonResponse(participantsResponse)

      if (!devicesResponse.ok || !devicesData.ok) {
        throw new Error(
          devicesData.error ||
            `Não foi possível carregar os barcos (${devicesResponse.status}).`,
        )
      }

      if (!participantsResponse.ok || !participantsData.ok) {
        throw new Error(
          participantsData.error ||
            `Não foi possível carregar os participantes (${participantsResponse.status}).`,
        )
      }

      const loadedDevices =
        (devicesData.devices ?? []) as AdminDevice[]

      const loadedParticipants =
        (participantsData.participants ?? []) as Array<{
          traccar_device_id: number
          boat_name: string
        }>

      const selected =
        new Set(
          loadedParticipants.map(
            (participant) =>
              Number(
                participant.traccar_device_id,
              ),
          ),
        )

      const names: Record<number, string> = {}

      for (const device of loadedDevices) {
        names[device.id] =
          device.name
      }

      for (const participant of loadedParticipants) {
        const deviceId =
          Number(
            participant.traccar_device_id,
          )

        names[deviceId] =
          String(
            participant.boat_name ?? '',
          ).trim()
      }

      setDevices(loadedDevices)
      setSelectedIds(selected)
      setParticipantNames(names)
    } catch (error) {
      setDevices([])
      setSelectedIds(new Set())
      setParticipantNames({})
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Erro ao carregar participantes.',
      )
    } finally {
      setLoading(false)
    }
  }

  function toggleDevice(
    device: AdminDevice,
  ) {
    setSelectedIds((current) => {
      const next = new Set(current)

      if (next.has(device.id)) {
        next.delete(device.id)
      } else {
        next.add(device.id)

        setParticipantNames((names) => ({
          ...names,
          [device.id]:
            names[device.id]?.trim() ||
            device.name,
        }))
      }

      return next
    })
  }

  async function save() {
    setSaving(true)
    setMessage(null)

    try {
      const participants = devices
        .filter(
          (device) =>
            selectedIds.has(device.id),
        )
        .map((device) => ({
          traccarDeviceId:
            device.id,
          boatName:
            (
              participantNames[
                device.id
              ] ??
              device.name
            ).trim(),
        }))

      const missingName =
        participants.some(
          (participant) =>
            !participant.boatName,
        )

      if (missingName) {
        throw new Error(
          'Todos os participantes selecionados precisam de um nome nesta regata.',
        )
      }

      const response = await adminFetch(
        `/admin/api/events/${encodeURIComponent(event.id)}/participants`,
        {
          method: 'PUT',
          headers: {
            'content-type':
              'application/json',
          },
          body: JSON.stringify({
            participants,
          }),
        },
      )

      const data =
        await readJsonResponse(response)

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error ||
            'Erro ao guardar participantes',
        )
      }

      setMessage(
        'Participantes e nomes da regata guardados.',
      )
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Erro ao guardar participantes',
      )
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="modal-message">
        A carregar barcos...
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="admin-load-error">
        <strong>
          Não foi possível carregar os participantes.
        </strong>
        <div>{loadError}</div>

        <div className="access-help">
          Se estiveres no telemóvel, isto pode indicar que o Cloudflare Access
          está a proteger /admin e /admin/* como aplicações diferentes.
        </div>

        <button
          type="button"
          className="secondary-button"
          onClick={load}
        >
          Tentar novamente
        </button>
      </div>
    )
  }

  return (
    <>
      <div className="participants-toolbar">
        <span>
          {selectedIds.size} selecionados
        </span>

        <button
          type="button"
          className="secondary-button"
          onClick={() =>
            setSelectedIds(
              new Set(
                devices.map(
                  (device) =>
                    device.id,
                ),
              ),
            )
          }
        >
          Selecionar todos
        </button>

        <button
          type="button"
          className="secondary-button"
          onClick={() =>
            setSelectedIds(
              new Set(),
            )
          }
        >
          Limpar
        </button>
      </div>

      <div className="participants-name-help">
        O ID/dispositivo identifica o telemóvel. O
        “Nome nesta regata” é o nome que aparece no
        Live e fica guardado no Replay desta prova.
      </div>

      <div className="devices-list">
        {devices.length === 0 ? (
          <div className="empty-state">
            Nenhum barco recebido do Traccar.
          </div>
        ) : (
          devices.map((device) => {
            const selected =
              selectedIds.has(
                device.id,
              )

            return (
              <div
                key={device.id}
                className={
                  selected
                    ? 'device-row participant-device-row selected'
                    : 'device-row participant-device-row'
                }
              >
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={() =>
                    toggleDevice(device)
                  }
                  aria-label={
                    `Selecionar ${device.name}`
                  }
                />

                <div className="device-info">
                  <strong>
                    {device.name}
                  </strong>
                  <span>
                    ID Traccar: {device.id}
                  </span>
                </div>

                <label className="participant-race-name">
                  <span>
                    Nome nesta regata
                  </span>
                  <input
                    type="text"
                    value={
                      participantNames[
                        device.id
                      ] ??
                      device.name
                    }
                    disabled={!selected}
                    onChange={(event) =>
                      setParticipantNames(
                        (current) => ({
                          ...current,
                          [device.id]:
                            event.target.value,
                        }),
                      )
                    }
                    placeholder="Nome do barco nesta prova"
                  />
                </label>
              </div>
            )
          })
        )}
      </div>

      {message && (
        <div className="inline-message">
          {message}
        </div>
      )}

      <div className="participants-actions">
        <button
          className="save-button"
          onClick={save}
          disabled={saving}
        >
          {saving
            ? 'A guardar...'
            : 'Guardar participantes'}
        </button>
      </div>
    </>
  )
}

function BoatSettingsAdmin() {
  const [devices, setDevices] =
    useState<AdminDevice[]>([])
  const [loading, setLoading] =
    useState(false)
  const [savingId, setSavingId] =
    useState<number | null>(null)
  const [message, setMessage] =
    useState<string | null>(null)
  const [open, setOpen] =
    useState(false)
  const [loaded, setLoaded] =
    useState(false)

  async function load() {
    if (loaded) return

    setLoading(true)
    setMessage(null)

    try {
      const response = await adminFetch(
        '/admin/api/devices',
        { cache: 'no-store' },
      )

      const data =
        await readJsonResponse(
          response,
        )

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error ||
            'Não foi possível carregar os barcos.',
        )
      }

      setDevices(
        (data.devices ?? []).map(
          (device: AdminDevice) => ({
            ...device,
            skipper:
              device.skipper ?? '',
            timeHandicap:
              Number.isFinite(
                Number(
                  device.timeHandicap,
                ),
              )
                ? Number(
                    device.timeHandicap,
                  )
                : 1,
          }),
        ),
      )
      setLoaded(true)
    } catch (error) {
      setDevices([])
      setMessage(
        error instanceof Error
          ? error.message
          : 'Erro ao carregar barcos.',
      )
    } finally {
      setLoading(false)
    }
  }

  async function toggleOpen() {
    const next = !open
    setOpen(next)

    if (next && !loaded) {
      await load()
    }
  }

  function updateDevice(
    deviceId: number,
    patch: Partial<AdminDevice>,
  ) {
    setDevices((current) =>
      current.map((device) =>
        device.id === deviceId
          ? {
              ...device,
              ...patch,
            }
          : device,
      ),
    )
  }

  async function saveSettings(
    device: AdminDevice,
  ) {
    const handicap =
      Number(
        device.timeHandicap ?? 1,
      )

    if (
      !Number.isFinite(handicap) ||
      handicap < 0.1 ||
      handicap > 3
    ) {
      setMessage(
        'O handicap deve estar entre 0,100 e 3,000.',
      )
      return
    }

    setSavingId(device.id)
    setMessage(null)

    try {
      const response = await adminFetch(
        '/admin/api/devices/' +
          device.id +
          '/settings',
        {
          method: 'PUT',
          headers: {
            'content-type':
              'application/json',
          },
          body: JSON.stringify({
            color:
              device.color ?? null,
            skipper:
              device.skipper ?? null,
            timeHandicap:
              handicap,
          }),
        },
      )

      const data =
        await readJsonResponse(
          response,
        )

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error ||
            'Erro ao guardar a configuração.',
        )
      }

      updateDevice(
        device.id,
        {
          color:
            data.color ?? null,
          skipper:
            data.skipper ?? '',
          timeHandicap:
            Number(
              data.timeHandicap ??
                1,
            ),
        },
      )

      await refreshBoatColors()

      setMessage(
        'Configuração de ' +
          device.name +
          ' guardada.',
      )
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Erro ao guardar a configuração.',
      )
    } finally {
      setSavingId(null)
    }
  }

  return (
    <>
      <button
        type="button"
        className="boat-colors-toggle"
        onClick={toggleOpen}
        aria-expanded={open}
      >
        <span>
          {open
            ? 'Ocultar configuração dos barcos'
            : 'Gerir barcos'}
        </span>

        <span
          className={
            open
              ? 'boat-colors-chevron open'
              : 'boat-colors-chevron'
          }
          aria-hidden="true"
        >
          ▾
        </span>
      </button>

      {open && (
        <div className="boat-colors-panel">
          <div className="boat-colors-help">
            Configuração global de cada ID Traccar.
            A cor é usada em todo o site; o skipper
            e o handicap são usados no painel de
            tempos compensados das regatas.
            Um handicap 1,000 mantém o tempo real.
          </div>

          {loading ? (
            <div className="modal-message">
              A carregar barcos...
            </div>
          ) : (
            <>
              <div className="boat-color-list">
                {devices.length === 0 ? (
                  <div className="empty-state">
                    Nenhum barco recebido do Traccar.
                  </div>
                ) : (
                  devices.map((device) => {
                    const effectiveColor =
                      device.color ??
                      boatColor(device.id)

                    return (
                      <div
                        key={device.id}
                        className="boat-color-row boat-settings-row"
                      >
                        <div className="boat-color-device">
                          <span
                            className="boat-color-dot"
                            style={{
                              backgroundColor:
                                effectiveColor,
                            }}
                          />

                          <div className="device-info">
                            <strong>
                              {device.name}
                            </strong>
                            <span>
                              ID Traccar: {device.id}
                            </span>
                          </div>
                        </div>

                        <div className="boat-settings-fields">
                          <label>
                            <span>Skipper</span>
                            <input
                              type="text"
                              value={
                                device.skipper ??
                                ''
                              }
                              placeholder="Nome do skipper"
                              disabled={
                                savingId ===
                                device.id
                              }
                              onChange={(event) =>
                                updateDevice(
                                  device.id,
                                  {
                                    skipper:
                                      event.target.value,
                                  },
                                )
                              }
                            />
                          </label>

                          <label>
                            <span>
                              Handicap de tempo
                            </span>
                            <input
                              type="number"
                              min="0.100"
                              max="3.000"
                              step="0.001"
                              inputMode="decimal"
                              value={
                                device.timeHandicap ??
                                1
                              }
                              disabled={
                                savingId ===
                                device.id
                              }
                              onChange={(event) =>
                                updateDevice(
                                  device.id,
                                  {
                                    timeHandicap:
                                      Number(
                                        event.target.value,
                                      ),
                                  },
                                )
                              }
                            />
                          </label>
                        </div>

                        <div className="boat-color-actions boat-settings-actions">
                          <div className="boat-settings-color">
                            <span>Cor</span>

                            <input
                              type="color"
                              className="boat-color-picker"
                              value={effectiveColor}
                              disabled={
                                savingId ===
                                device.id
                              }
                              aria-label={
                                'Cor de ' +
                                device.name
                              }
                              onChange={(event) =>
                                updateDevice(
                                  device.id,
                                  {
                                    color:
                                      event.target.value,
                                  },
                                )
                              }
                            />

                            <button
                              type="button"
                              className="secondary-button boat-auto-color-button"
                              disabled={
                                savingId ===
                                  device.id ||
                                !device.color
                              }
                              onClick={() =>
                                updateDevice(
                                  device.id,
                                  {
                                    color: null,
                                  },
                                )
                              }
                            >
                              Automática
                            </button>
                          </div>

                          <button
                            type="button"
                            className="save-button boat-settings-save"
                            disabled={
                              savingId ===
                              device.id
                            }
                            onClick={() =>
                              saveSettings(
                                device,
                              )
                            }
                          >
                            {savingId ===
                            device.id
                              ? 'A guardar...'
                              : 'Guardar'}
                          </button>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>

              {message && (
                <div className="inline-message">
                  {message}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  )
}


type UnknownDeviceRecord = {
  identifier: string
  firstSeen: string
  lastSeen: string
  attempts: number
  lastSourceIp?: string
}

function UnknownDevicesAdmin() {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [items, setItems] = useState<UnknownDeviceRecord[]>([])
  const [loadedOnce, setLoadedOnce] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function loadUnknownDevices() {
    setLoading(true)
    setMessage(null)

    try {
      const response = await adminFetch(
        '/admin/api/unknown-devices',
        { cache: 'no-store' },
      )

      const data = await readJsonResponse(response)

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error ||
            'Não foi possível consultar o monitor local.',
        )
      }

      setItems(
        Array.isArray(data.devices)
          ? data.devices
          : [],
      )
      setLoadedOnce(true)

      setMessage(
        `Lista atualizada: ${
          Array.isArray(data.devices)
            ? data.devices.length
            : 0
        } dispositivo(s) desconhecido(s).`,
      )
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Erro ao consultar dispositivos desconhecidos.',
      )
    } finally {
      setLoading(false)
    }
  }

  async function copyId(identifier: string) {
    try {
      await navigator.clipboard.writeText(identifier)
      setMessage(`Identificador ${identifier} copiado.`)
    } catch {
      setMessage(`Identificador: ${identifier}`)
    }
  }

  async function removeDevice(
    identifier: string,
  ) {
    const confirmed = window.confirm(
      `Remover "${identifier}" da lista de desconhecidos?`,
    )

    if (!confirmed) return

    setLoading(true)
    setMessage(null)

    try {
      const response = await adminFetch(
        '/admin/api/unknown-devices',
        {
          method: 'DELETE',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({ identifier }),
        },
      )

      const data = await readJsonResponse(response)

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error ||
            'Não foi possível remover o dispositivo.',
        )
      }

      setItems((current) =>
        current.filter(
          (item) =>
            item.identifier !== identifier,
        ),
      )

      setMessage(
        `Identificador ${identifier} removido da lista.`,
      )
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Erro ao remover dispositivo.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className="unknown-devices-toggle"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
      >
        <span>Dispositivos desconhecidos</span>
        <span
          className={
            open
              ? 'unknown-devices-chevron open'
              : 'unknown-devices-chevron'
          }
          aria-hidden="true"
        >
          ▾
        </span>
      </button>

      {open && (
        <div className="unknown-devices-panel">
          <p className="unknown-devices-help">
            Esta lista vem do monitor instalado no PC do
            Traccar. O site só faz a consulta quando
            carregas no botão abaixo.
          </p>

          <button
            type="button"
            className="save-button"
            disabled={loading}
            onClick={loadUnknownDevices}
          >
            {loading
              ? 'A consultar...'
              : 'Atualizar lista'}
          </button>

          {loadedOnce && !loading && items.length === 0 && (
            <div className="unknown-empty">
              Não há dispositivos desconhecidos registados
              pelo monitor.
            </div>
          )}

          {items.length > 0 && (
            <div className="unknown-device-list">
              {items.map((item) => (
                <div
                  key={item.identifier}
                  className="unknown-device-row"
                >
                  <div className="unknown-device-info">
                    <strong>{item.identifier}</strong>
                    <span>
                      Primeira: {item.firstSeen || '—'}
                    </span>
                    <span>
                      Última: {item.lastSeen || '—'}
                    </span>
                    <span>
                      Tentativas: {Number(item.attempts || 0)}
                    </span>
                  </div>

                  <div className="unknown-device-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => copyId(item.identifier)}
                    >
                      Copiar ID
                    </button>

                    <button
                      type="button"
                      className="secondary-button danger-button"
                      disabled={loading}
                      onClick={() =>
                        removeDevice(item.identifier)
                      }
                    >
                      Remover da lista
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {message && (
            <div className="inline-message">
              {message}
            </div>
          )}
        </div>
      )}
    </>
  )
}

function CourseEditor({ event }: { event: EventItem }) {
  const mapElRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)
  const historyLayerRef = useRef<L.LayerGroup | null>(null)

  const [points, setPoints] = useState<CoursePoint[]>([])
  const [lines, setLines] = useState<CourseLine[]>([])
  const [library, setLibrary] = useState<LibraryBuoy[]>([])
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [editingPointIndex, setEditingPointIndex] = useState<number | null>(null)
  const [editingPointLat, setEditingPointLat] = useState('')
  const [editingPointLon, setEditingPointLon] = useState('')
  const [savingPointCoordinates, setSavingPointCoordinates] = useState(false)
  const [showHistoryTracks, setShowHistoryTracks] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyData, setHistoryData] = useState<ReplayEventData | null>(null)

  const [newType, setNewType] = useState<CoursePoint['point_type']>('buoy')
  const [newRoundingSide, setNewRoundingSide] = useState<
    'port' | 'starboard' | ''
  >('')

  const [lineTool, setLineTool] = useState<'start' | 'finish' | null>(null)
  const [pendingLineA, setPendingLineA] = useState<L.LatLng | null>(null)

  const [coordName, setCoordName] = useState('')
  const [coordLat, setCoordLat] = useState('')
  const [coordLon, setCoordLon] = useState('')

  const [libraryName, setLibraryName] = useState('')
  const [libraryLat, setLibraryLat] = useState('')
  const [libraryLon, setLibraryLon] = useState('')

  useEffect(() => {
    refreshBoatColors()
    setEditingPointIndex(null)
    setEditingPointLat('')
    setEditingPointLon('')
  }, [event.id])

  useEffect(() => {
    Promise.all([
      adminFetch(
        `/admin/api/events/${encodeURIComponent(event.id)}/course`,
        { cache: 'no-store' },
      ),
      adminFetch(
        `/admin/api/events/${encodeURIComponent(event.id)}/course-lines`,
        { cache: 'no-store' },
      ),
      adminFetch(
        '/admin/api/buoy-library',
        { cache: 'no-store' },
      ),
    ])
      .then(async ([courseResponse, linesResponse, libraryResponse]) => {
        const courseData = await readJsonResponse(courseResponse)
        const linesData = await readJsonResponse(linesResponse)
        const libraryData = await readJsonResponse(libraryResponse)

        if (!courseResponse.ok || !courseData.ok) {
          throw new Error(
            courseData.error ||
              `Erro ao carregar percurso (${courseResponse.status}).`,
          )
        }

        if (!linesResponse.ok || !linesData.ok) {
          throw new Error(
            linesData.error ||
              `Erro ao carregar linhas (${linesResponse.status}).`,
          )
        }

        if (!libraryResponse.ok || !libraryData.ok) {
          throw new Error(
            libraryData.error ||
              `Erro ao carregar biblioteca de bóias (${libraryResponse.status}).`,
          )
        }

        setPoints(
          (courseData.points ?? [])
            .filter(
              (point: any) =>
                point.point_type === 'buoy' ||
                point.point_type === 'waypoint',
            )
            .map(normalizeCoursePoint),
        )

        setLines(
          (linesData.lines ?? []).map(normalizeCourseLine),
        )

        setLibrary(libraryData.buoys ?? [])
      })
      .catch((error) => {
        setMessage(
          error instanceof Error
            ? error.message
            : 'Erro ao carregar percurso.',
        )
      })
  }, [event.id])

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return

    const map = L.map(mapElRef.current).setView([38.535, -28.63], 11)

    addNauticalMapLayers(map)

    layerRef.current = L.layerGroup().addTo(map)
    historyLayerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const onClick = (e: L.LeafletMouseEvent) => {
      if (lineTool) {
        if (!pendingLineA) {
          setPendingLineA(e.latlng)
          setMessage(
            lineTool === 'start'
              ? 'Primeiro extremo da linha de largada definido. Clica no segundo extremo.'
              : 'Primeiro extremo da linha de chegada definido. Clica no segundo extremo.',
          )
          return
        }

        const newLine: CourseLine = {
          line_type: lineTool,
          a_latitude: pendingLineA.lat,
          a_longitude: pendingLineA.lng,
          b_latitude: e.latlng.lat,
          b_longitude: e.latlng.lng,
        }

        setLines((current) => [
          ...current.filter((line) => line.line_type !== lineTool),
          newLine,
        ])

        setPendingLineA(null)
        setLineTool(null)
        setMessage('Linha definida. Podes arrastar os dois extremos para ajustar.')
        return
      }

      setPoints((current) => [
        ...current,
        {
          point_type: newType,
          name: defaultPointName(newType, current.length + 1),
          latitude: e.latlng.lat,
          longitude: e.latlng.lng,
          point_order: current.length,
          rounding_side:
            newType === 'buoy'
              ? newRoundingSide || null
              : null,
        },
      ])
    }

    map.on('click', onClick)
    return () => {
      map.off('click', onClick)
    }
  }, [newType, newRoundingSide, lineTool, pendingLineA])

  useEffect(() => {
    const map = mapRef.current
    const layer = layerRef.current
    if (!map || !layer) return

    layer.clearLayers()

    const startLine = lines.find((line) => line.line_type === 'start')
    const finishLine = lines.find((line) => line.line_type === 'finish')

    for (const line of lines) {
      L.polyline(
        [
          [line.a_latitude, line.a_longitude],
          [line.b_latitude, line.b_longitude],
        ],
        {
          color:
            line.line_type === 'start'
              ? '#16a34a'
              : '#dc2626',
          weight: 5,
          opacity: 0.95,
          dashArray:
            line.line_type === 'start'
              ? '10 5'
              : undefined,
        },
      )
        .addTo(layer)
        .bindTooltip(
          line.line_type === 'start'
            ? 'Linha de largada'
            : 'Linha de chegada',
        )

      const endpointA = L.marker(
        [line.a_latitude, line.a_longitude],
        {
          draggable: true,
          icon: makeLineEndpointIcon(line.line_type, 'A'),
        },
      ).addTo(layer)

      const endpointB = L.marker(
        [line.b_latitude, line.b_longitude],
        {
          draggable: true,
          icon: makeLineEndpointIcon(line.line_type, 'B'),
        },
      ).addTo(layer)

      endpointA.on('dragend', () => {
        const p = endpointA.getLatLng()
        setLines((current) =>
          current.map((item) =>
            item.line_type === line.line_type
              ? { ...item, a_latitude: p.lat, a_longitude: p.lng }
              : item,
          ),
        )
      })

      endpointB.on('dragend', () => {
        const p = endpointB.getLatLng()
        setLines((current) =>
          current.map((item) =>
            item.line_type === line.line_type
              ? { ...item, b_latitude: p.lat, b_longitude: p.lng }
              : item,
          ),
        )
      })
    }

    const route: [number, number][] = []

    if (startLine) route.push(lineMidpoint(startLine))
    route.push(...points.map((p) => [p.latitude, p.longitude] as [number, number]))
    if (finishLine) route.push(lineMidpoint(finishLine))

    if (route.length > 1) {
      L.polyline(route, {
        weight: 3,
        dashArray: '8 8',
        opacity: 0.75,
      }).addTo(layer)
    }

    points.forEach((point, index) => {
      const marker = L.marker([point.latitude, point.longitude], {
        draggable: true,
        icon: makeCourseIcon(point, index),
      }).addTo(layer)

      if (
        point.point_type === 'buoy' &&
        point.rounding_side
      ) {
        L.marker(
          [point.latitude, point.longitude],
          {
            interactive: false,
            keyboard: false,
            zIndexOffset: 500,
            icon: makeRoundingArrowIcon(
              point.rounding_side,
            ),
          },
        ).addTo(layer)
      }

      marker.on('dragend', () => {
        const latlng = marker.getLatLng()

        setPoints((current) =>
          current.map((p, i) =>
            i === index
              ? { ...p, latitude: latlng.lat, longitude: latlng.lng }
              : p,
          ),
        )
      })
    })

    if (pendingLineA) {
      L.circleMarker([pendingLineA.lat, pendingLineA.lng], {
        radius: 7,
        weight: 3,
        fillOpacity: 1,
      }).addTo(layer)
    }

    const boundsPoints: [number, number][] = []

    for (const point of points) {
      boundsPoints.push([point.latitude, point.longitude])
    }

    for (const line of lines) {
      boundsPoints.push([line.a_latitude, line.a_longitude])
      boundsPoints.push([line.b_latitude, line.b_longitude])
    }

    if (
      showHistoryTracks &&
      historyData
    ) {
      for (const track of historyData.tracks) {
        for (const position of track.positions) {
          if (
            Number.isFinite(position.latitude) &&
            Number.isFinite(position.longitude)
          ) {
            boundsPoints.push([
              position.latitude,
              position.longitude,
            ])
          }
        }
      }
    }

    if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 14)
    } else if (boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), {
        padding: [40, 40],
        maxZoom: 14,
      })
    }
  }, [
    points,
    lines,
    pendingLineA,
    showHistoryTracks,
    historyData,
  ])


  useEffect(() => {
    const layer = historyLayerRef.current
    if (!layer) return

    layer.clearLayers()

    if (
      !showHistoryTracks ||
      !historyData
    ) {
      return
    }

    for (const track of historyData.tracks) {
      const latlngs = track.positions
        .filter(
          (position) =>
            Number.isFinite(position.latitude) &&
            Number.isFinite(position.longitude),
        )
        .map(
          (position) =>
            [
              position.latitude,
              position.longitude,
            ] as [number, number],
        )

      if (latlngs.length < 2) continue

      L.polyline(latlngs, {
        color: boatColor(track.deviceId),
        weight: 3,
        opacity: 0.72,
      }).addTo(layer)
    }
  }, [showHistoryTracks, historyData])

  async function toggleHistoryTracks() {
    if (showHistoryTracks) {
      setShowHistoryTracks(false)
      return
    }

    if (historyData) {
      setShowHistoryTracks(true)
      return
    }

    setHistoryLoading(true)
    setMessage(null)

    try {
      const response = await adminFetch(
        `/api/replay/events/${encodeURIComponent(event.id)}`,
        { cache: 'no-store' },
      )

      const data =
        await readJsonResponse(response)

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error ||
            'Não foi possível carregar o histórico desta regata.',
        )
      }

      setHistoryData(
        data as ReplayEventData,
      )
      setShowHistoryTracks(true)

      const boatsWithHistory =
        (data.tracks ?? []).filter(
          (track: ReplayTrack) =>
            track.positions.length > 1,
        ).length

      setMessage(
        `${boatsWithHistory} barco(s) com rasto histórico carregado(s). Arrasta as bóias para ajustar e depois guarda o percurso.`,
      )
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Erro ao carregar rastos históricos.',
      )
    } finally {
      setHistoryLoading(false)
    }
  }

  function startLineDrawing(type: 'start' | 'finish') {
    setLineTool(type)
    setPendingLineA(null)
    setMessage(
      type === 'start'
        ? 'Clica no primeiro extremo da linha de largada.'
        : 'Clica no primeiro extremo da linha de chegada.',
    )
  }

  function addByCoordinates() {
    const lat = parseBoatingCoordinate(coordLat, 'lat')
    const lon = parseBoatingCoordinate(coordLon, 'lon')

    if (lat === null || lon === null) {
      setMessage(
        "Coordenadas inválidas. Exemplo: 38º33.457'N e 028º37.123'W.",
      )
      return
    }

    setPoints((current) => [
      ...current,
      {
        point_type: newType,
        name: coordName.trim() || defaultPointName(newType, current.length + 1),
        latitude: lat,
        longitude: lon,
        point_order: current.length,
        rounding_side:
          newType === 'buoy'
            ? newRoundingSide || null
            : null,
      },
    ])

    setCoordName('')
    setCoordLat('')
    setCoordLon('')
    setMessage(null)
  }

  function addFromLibrary(buoy: LibraryBuoy) {
    setPoints((current) => [
      ...current,
      {
        point_type: 'buoy',
        name: buoy.name,
        latitude: buoy.latitude,
        longitude: buoy.longitude,
        point_order: current.length,
        rounding_side:
          newRoundingSide || null,
      },
    ])
  }


  function beginEditingPointCoordinates(index: number) {
    const point = points[index]
    if (!point) return

    setEditingPointIndex(index)
    setEditingPointLat(formatBoatingCoordinate(point.latitude, 'lat'))
    setEditingPointLon(formatBoatingCoordinate(point.longitude, 'lon'))
    setMessage(null)
  }

  function cancelEditingPointCoordinates() {
    if (savingPointCoordinates) return
    setEditingPointIndex(null)
    setEditingPointLat('')
    setEditingPointLon('')
  }

  async function saveEditedPointCoordinates() {
    const index = editingPointIndex
    if (index === null || savingPointCoordinates) return

    const point = points[index]
    if (!point) {
      setMessage('A marca deixou de estar disponível. Reabre a edição.')
      cancelEditingPointCoordinates()
      return
    }

    const latitude = parseBoatingCoordinate(editingPointLat, 'lat')
    const longitude = parseBoatingCoordinate(editingPointLon, 'lon')
    if (latitude === null || longitude === null) {
      setMessage("Coordenadas inválidas. Exemplo: 38º33.457'N e 028º37.123'W.")
      return
    }

    const pointName = point.name || labelPointType(point.point_type)

    if (point.id == null) {
      // Marca ainda não gravada: atualiza apenas o editor.
      setPoints((current) =>
        current.map((item, i) =>
          i === index ? { ...item, latitude, longitude } : item,
        ),
      )
      setMessage(
        `Coordenadas de "${pointName}" atualizadas no editor. Carrega em "Guardar percurso" para as gravar.`,
      )
      cancelEditingPointCoordinates()
      return
    }

    // Numa regata em curso, altera apenas esta marca na BD.
    // Não regrava as outras marcas, as linhas ou os participantes.
    const pointId = point.id
    setSavingPointCoordinates(true)
    setMessage(null)

    try {
      const response = await adminFetch(
        `/admin/api/events/${encodeURIComponent(event.id)}/course-points/${pointId}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ latitude, longitude }),
        },
      )
      const data = await readJsonResponse(response)
      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Erro ao guardar coordenadas.')
      }

      setPoints((current) =>
        current.map((item) =>
          item.id === pointId ? { ...item, latitude, longitude } : item,
        ),
      )
      setEditingPointIndex(null)
      setEditingPointLat('')
      setEditingPointLon('')
      setMessage(
        `Coordenadas de "${pointName}" guardadas. O mapa Live recebe-as na próxima atualização.`,
      )
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Erro ao guardar coordenadas.',
      )
    } finally {
      setSavingPointCoordinates(false)
    }
  }

  async function saveCourse() {
    setSaving(true)
    setMessage(null)

    try {
      const pointPayload = points.map((point, index) => ({
        pointType: point.point_type,
        name: point.name,
        latitude: point.latitude,
        longitude: point.longitude,
        pointOrder: index,
        roundingSide:
          point.point_type === 'buoy'
            ? point.rounding_side ?? null
            : null,
      }))

      const linePayload = lines.map((line) => ({
        lineType: line.line_type,
        aLatitude: line.a_latitude,
        aLongitude: line.a_longitude,
        bLatitude: line.b_latitude,
        bLongitude: line.b_longitude,
      }))

      const [pointsResponse, linesResponse] = await Promise.all([
        adminFetch(
          `/admin/api/events/${encodeURIComponent(event.id)}/course`,
          {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ points: pointPayload }),
          },
        ),
        adminFetch(
          `/admin/api/events/${encodeURIComponent(event.id)}/course-lines`,
          {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ lines: linePayload }),
          },
        ),
      ])

      const pointsData = await readJsonResponse(pointsResponse)
      const linesData = await readJsonResponse(linesResponse)

      if (!pointsResponse.ok || !pointsData.ok) {
        throw new Error(pointsData.error || 'Erro ao guardar percurso')
      }

      if (!linesResponse.ok || !linesData.ok) {
        throw new Error(linesData.error || 'Erro ao guardar linhas')
      }

      // Recarrega os IDs que a gravação completa acabou de criar.
      // Assim, correções posteriores podem atualizar só uma marca.
      if (Array.isArray(pointsData.points) && pointsData.points.length === points.length) {
        setPoints(pointsData.points.map(normalizeCoursePoint))
      } else {
        // Evita usar IDs antigos após a substituição do percurso.
        setPoints((current) =>
          current.map((point, index) => ({ ...point, id: undefined, point_order: index })),
        )
      }

      setMessage('Percurso e linhas guardados.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Erro ao guardar percurso')
    } finally {
      setSaving(false)
    }
  }

  async function createLibraryBuoy() {
    const lat = parseBoatingCoordinate(libraryLat, 'lat')
    const lon = parseBoatingCoordinate(libraryLon, 'lon')

    if (!libraryName.trim() || lat === null || lon === null) {
      setMessage(
        "Preenche o nome e coordenadas válidas. Exemplo: 38º33.457'N e 028º37.123'W.",
      )
      return
    }

    const response = await adminFetch('/admin/api/buoy-library', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: libraryName.trim(),
        latitude: lat,
        longitude: lon,
      }),
    })

    const data = await readJsonResponse(response)

    if (!response.ok || !data.ok) {
      setMessage(data.error || 'Erro ao criar bóia na biblioteca')
      return
    }

    const refreshedResponse = await adminFetch(
      '/admin/api/buoy-library',
      { cache: 'no-store' },
    )

    const refreshed = await readJsonResponse(refreshedResponse)

    setLibrary(refreshed.buoys ?? [])
    setLibraryName('')
    setLibraryLat('')
    setLibraryLon('')
    setMessage('Bóia guardada na biblioteca.')
  }

  async function deleteLibraryBuoy(id: number) {
    if (!window.confirm('Eliminar esta bóia da biblioteca? Percursos já criados não serão alterados.')) return

    const response = await adminFetch(
      `/admin/api/buoy-library/${id}`,
      {
        method: 'DELETE',
      },
    )

    const data = await readJsonResponse(response)

    if (!response.ok || !data.ok) {
      setMessage(data.error || 'Erro ao eliminar bóia da biblioteca.')
      return
    }

    setLibrary((current) => current.filter((b) => b.id !== id))
  }

  function movePoint(index: number, direction: -1 | 1) {
    setPoints((current) => {
      const target = index + direction
      if (target < 0 || target >= current.length) return current

      const copy = [...current]
      const [item] = copy.splice(index, 1)
      copy.splice(target, 0, item)

      return copy.map((point, i) => ({
        ...point,
        point_order: i,
      }))
    })
  }

  return (
    <div className="course-editor">
      <section className="course-panel line-builder-panel">
        <h3>Linhas de largada e chegada</h3>

        <p className="panel-note">
          Cada linha é definida por dois extremos. Clica no primeiro ponto e depois no segundo.
          Depois podes arrastar cada extremo.
        </p>

        <div className="line-buttons">
          <button
            className={lineTool === 'start' ? 'line-tool active' : 'line-tool'}
            onClick={() => startLineDrawing('start')}
          >
            Definir linha de largada
          </button>

          <button
            className={lineTool === 'finish' ? 'line-tool active' : 'line-tool'}
            onClick={() => startLineDrawing('finish')}
          >
            Definir linha de chegada
          </button>

          {lines.some((line) => line.line_type === 'start') && (
            <button
              className="secondary-button"
              onClick={() =>
                setLines((current) =>
                  current.filter((line) => line.line_type !== 'start'),
                )
              }
            >
              Remover largada
            </button>
          )}

          {lines.some((line) => line.line_type === 'finish') && (
            <button
              className="secondary-button"
              onClick={() =>
                setLines((current) =>
                  current.filter((line) => line.line_type !== 'finish'),
                )
              }
            >
              Remover chegada
            </button>
          )}
        </div>
      </section>

      <div className="course-toolbar">
        <div>
          <label>Adicionar marca</label>
          <select
            value={newType}
            onChange={(e) =>
              setNewType(e.target.value as CoursePoint['point_type'])
            }
            disabled={lineTool !== null}
          >
            <option value="buoy">Bóia</option>
            <option value="waypoint">Waypoint</option>
          </select>
        </div>

        {newType === 'buoy' && (
          <div>
            <label>Rondagem da nova bóia</label>
            <select
              value={newRoundingSide}
              onChange={(e) =>
                setNewRoundingSide(
                  e.target.value as
                    | 'port'
                    | 'starboard'
                    | '',
                )
              }
              disabled={lineTool !== null}
            >
              <option value="">Sem indicação</option>
              <option value="port">
                Bombordo · vermelho
              </option>
              <option value="starboard">
                Estibordo · verde
              </option>
            </select>
          </div>
        )}

        <div className="course-help">
          Fora do modo de criação de linha, clica no mapa para adicionar a marca selecionada.
        </div>
      </div>

      <div className="course-history-tools">
        <button
          className={
            showHistoryTracks
              ? 'secondary-button active'
              : 'secondary-button'
          }
          onClick={toggleHistoryTracks}
          disabled={historyLoading}
        >
          {historyLoading
            ? 'A carregar histórico...'
            : showHistoryTracks
              ? 'Ocultar rastos históricos'
              : 'Mostrar rastos históricos'}
        </button>

        <span>
          Usa os rastos gravados no Traccar como referência para ajustar bóias,
          waypoints e linhas desta regata.
        </span>
      </div>

      <div className="course-map" ref={mapElRef} />

      <div className="course-grid">
        <section className="course-panel">
          <h3>Adicionar marca por coordenadas</h3>

          <input
            placeholder="Nome"
            value={coordName}
            onChange={(e) => setCoordName(e.target.value)}
          />

          <div className="coordinate-row">
            <input
              placeholder="38º33.457'N"
              value={coordLat}
              onChange={(e) => setCoordLat(e.target.value)}
            />
            <input
              placeholder="028º37.123'W"
              value={coordLon}
              onChange={(e) => setCoordLon(e.target.value)}
            />
          </div>

          <button className="secondary-button" onClick={addByCoordinates}>
            Adicionar ao percurso
          </button>
        </section>

        <section className="course-panel">
          <h3>Biblioteca de bóias</h3>

          <div className="library-list">
            {library.length === 0 && (
              <div className="empty-state compact">
                Sem bóias na biblioteca.
              </div>
            )}

            {library.map((buoy) => (
              <div className="library-row" key={buoy.id}>
                <div>
                  <strong>{buoy.name}</strong>
                  <span>
                    {formatBoatingCoordinate(buoy.latitude, 'lat')},{' '}
                    {formatBoatingCoordinate(buoy.longitude, 'lon')}
                  </span>
                </div>

                <div className="library-actions">
                  <button
                    className="secondary-button"
                    onClick={() => addFromLibrary(buoy)}
                  >
                    Copiar para percurso
                  </button>

                  <button
                    className="icon-danger"
                    onClick={() => deleteLibraryBuoy(buoy.id)}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="library-create">
            <input
              placeholder="Nome da bóia"
              value={libraryName}
              onChange={(e) => setLibraryName(e.target.value)}
            />

            <div className="coordinate-row">
              <input
                placeholder="38º33.457'N"
                value={libraryLat}
                onChange={(e) => setLibraryLat(e.target.value)}
              />
              <input
                placeholder="028º37.123'W"
                value={libraryLon}
                onChange={(e) => setLibraryLon(e.target.value)}
              />
            </div>

            <button
              className="secondary-button"
              onClick={createLibraryBuoy}
            >
              Guardar na biblioteca
            </button>
          </div>
        </section>
      </div>

      <section className="course-panel course-points-panel">
        <h3>Marcas do percurso</h3>

        {points.length === 0 ? (
          <div className="empty-state">Ainda não existem bóias ou waypoints.</div>
        ) : (
          <div className="course-points-list">
            {points.map((point, index) => (
              <div
                className="course-point-row"
                key={`${index}-${point.latitude}-${point.longitude}`}
              >
                <div className="point-order">{index + 1}</div>

                <div className="point-info">
                  <strong>
                    {point.name || labelPointType(point.point_type)}
                  </strong>
                  <span>
                    {labelPointType(point.point_type)} ·{' '}
                    {formatBoatingCoordinate(point.latitude, 'lat')},{' '}
                    {formatBoatingCoordinate(point.longitude, 'lon')}
                  </span>

                  {point.point_type === 'buoy' && (
                    <label className="rounding-editor">
                      <span>Rondagem</span>
                      <select
                        value={point.rounding_side ?? ''}
                        onChange={(e) => {
                          const value =
                            e.target.value as
                              | 'port'
                              | 'starboard'
                              | ''

                          setPoints((current) =>
                            current.map((item, i) =>
                              i === index
                                ? {
                                    ...item,
                                    rounding_side:
                                      value || null,
                                  }
                                : item,
                            ),
                          )
                        }}
                      >
                        <option value="">
                          Sem indicação
                        </option>
                        <option value="port">
                          Bombordo · vermelho
                        </option>
                        <option value="starboard">
                          Estibordo · verde
                        </option>
                      </select>
                    </label>
                  )}
                </div>

                <div className="point-actions">
                  <button
                    type="button"
                    className="tiny-button point-edit-trigger"
                    onClick={() => beginEditingPointCoordinates(index)}
                    disabled={editingPointIndex !== null || savingPointCoordinates}
                    title="Editar coordenadas"
                    aria-label={`Editar coordenadas de ${point.name || labelPointType(point.point_type)}`}
                  >
                    ✎
                  </button>

                  <button
                    type="button"
                    className="tiny-button"
                    onClick={() => movePoint(index, -1)}
                    disabled={editingPointIndex !== null || savingPointCoordinates}
                    aria-label="Mover marca para cima"
                  >
                    ↑
                  </button>

                  <button
                    type="button"
                    className="tiny-button"
                    onClick={() => movePoint(index, 1)}
                    disabled={editingPointIndex !== null || savingPointCoordinates}
                    aria-label="Mover marca para baixo"
                  >
                    ↓
                  </button>

                  <button
                    type="button"
                    className="tiny-button danger"
                    disabled={editingPointIndex !== null || savingPointCoordinates}
                    aria-label="Remover marca do percurso"
                    onClick={() =>
                      setPoints((current) =>
                        current.filter((_, i) => i !== index),
                      )
                    }
                  >
                    ×
                  </button>
                </div>

                {editingPointIndex === index && (
                  <div className="course-point-coordinate-editor">
                    <div className="coordinate-row">
                      <label>
                        Latitude
                        <input
                          type="text"
                          value={editingPointLat}
                          onChange={(e) => setEditingPointLat(e.target.value)}
                          placeholder="38º33.457'N"
                          disabled={savingPointCoordinates}
                        />
                      </label>
                      <label>
                        Longitude
                        <input
                          type="text"
                          value={editingPointLon}
                          onChange={(e) => setEditingPointLon(e.target.value)}
                          placeholder="028º37.123'W"
                          disabled={savingPointCoordinates}
                        />
                      </label>
                    </div>

                    <div className="course-point-coordinate-actions">
                      <button
                        type="button"
                        className="save-button"
                        disabled={savingPointCoordinates}
                        onClick={saveEditedPointCoordinates}
                      >
                        {savingPointCoordinates
                          ? 'A guardar...'
                          : point.id == null
                            ? 'Aplicar coordenadas'
                            : 'Guardar coordenadas'}
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={savingPointCoordinates}
                        onClick={cancelEditingPointCoordinates}
                      >
                        Cancelar
                      </button>
                    </div>

                    <p className="course-point-coordinate-hint">
                      {point.id == null
                        ? 'Esta marca ainda não foi gravada. Guarda o percurso depois de aplicar.'
                        : 'Guarda só esta marca, mesmo com a regata em curso.'}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {message && <div className="inline-message">{message}</div>}

      <div className="participants-actions">
        <button
          className="save-button"
          onClick={saveCourse}
          disabled={saving || savingPointCoordinates || editingPointIndex !== null}
        >
          {saving ? 'A guardar...' : 'Guardar percurso'}
        </button>
      </div>
    </div>
  )
}


const MIN_COURSE_SPEED_KN = 0.3
const COURSE_SMOOTHING_ALPHA = 0.65

function normalizeAngle(angle: number) {
  return ((angle % 360) + 360) % 360
}

function shortestAngleDelta(from: number, to: number) {
  let delta = normalizeAngle(to) - normalizeAngle(from)
  if (delta > 180) delta -= 360
  if (delta < -180) delta += 360
  return delta
}

function smoothDisplayCourse(
  previous: number | undefined,
  incoming: number | undefined,
  speed: number | undefined,
) {
  const validIncoming =
    Number.isFinite(Number(incoming))
      ? normalizeAngle(Number(incoming))
      : undefined

  if (previous === undefined || !Number.isFinite(previous)) {
    return validIncoming ?? 0
  }

  const validSpeed =
    Number.isFinite(Number(speed))
      ? Number(speed)
      : 0

  if (validSpeed < MIN_COURSE_SPEED_KN) {
    return normalizeAngle(previous)
  }

  if (validIncoming === undefined) {
    return normalizeAngle(previous)
  }

  const delta = shortestAngleDelta(previous, validIncoming)

  return normalizeAngle(
    previous + delta * COURSE_SMOOTHING_ALPHA,
  )
}

function formatBoatSpeedLabel(speed: number | null | undefined) {
  return typeof speed === 'number' && Number.isFinite(speed) && speed >= 0
    ? `${speed.toFixed(1)} kn`
    : '— kn'
}

function updateBoatSpeedLabel(marker: L.Marker, label: string) {
  const element = marker.getElement()?.querySelector('.boat-speed')
  if (element && element.textContent !== label) {
    element.textContent = label
  }
}

function makeBoatIcon(
  name: string,
  course: number,
  color: string,
  showName: boolean,
  speedLabel: string,
) {
  return L.divIcon({
    className: 'boat-marker-wrapper',
    html: `
      <div class="boat-marker">
        <div
          class="boat-svg-wrap"
          style="transform: rotate(${course || 0}deg)"
        >
          <svg
            width="34"
            height="47"
            viewBox="0 0 42 58"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <!-- casco -->
            <path
              d="M21 3
                 C16 10 14 19 13 31
                 L14 46
                 Q14.5 52 21 55
                 Q27.5 52 28 46
                 L29 31
                 C28 19 26 10 21 3 Z"
              fill="${color}"
              stroke="white"
              stroke-width="2.2"
              stroke-linejoin="round"
            />

            <!-- linha central muito discreta -->
            <line
              x1="21"
              y1="7"
              x2="21"
              y2="49"
              stroke="rgba(255,255,255,.58)"
              stroke-width="1.2"
              stroke-linecap="round"
            />

            <!-- vela curvada vista de cima -->
            <path
              d="M21 12
                 C27 19 29 28 28 35
                 C27 41 24 45 21.5 47"
              fill="none"
              stroke="white"
              stroke-width="2.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </div>

        ${showName
          ? `<div class="boat-labels"><div class="boat-name">${escapeHtml(name)}</div><div class="boat-speed">${escapeHtml(speedLabel)}</div></div>`
          : ''}
      </div>
    `,
    iconSize: [118, 68],
    iconAnchor: [59, 23.5],
  })
}

function makeCourseIcon(point: CoursePoint, index: number) {
  const label = escapeHtml(point.name || labelPointType(point.point_type))

  return L.divIcon({
    className: 'course-marker-wrapper',
    html: `
      <div class="course-marker ${point.point_type}">
        <span>${index + 1}</span>
      </div>
      <div class="course-marker-label">${label}</div>
    `,
    iconSize: [130, 48],
    iconAnchor: [18, 18],
  })
}

function makeRoundingArrowIcon(
  side: 'port' | 'starboard',
) {
  const isPort = side === 'port'
  const symbol = isPort ? '↺' : '↻'
  const label = isPort
    ? 'Rondar por bombordo'
    : 'Rondar por estibordo'

  return L.divIcon({
    className: 'rounding-arrow-wrapper',
    html: `
      <div
        class="rounding-arrow ${side}"
        title="${label}"
        aria-label="${label}"
      >
        ${symbol}
      </div>
    `,
    iconSize: [52, 52],
    iconAnchor: [26, 26],
  })
}

let BOAT_COLOR_OVERRIDES: Record<number, string> = {}

function boatColor(id: number) {
  return (
    BOAT_COLOR_OVERRIDES[id] ??
    BOAT_COLORS[Math.abs(id) % BOAT_COLORS.length]
  )
}

async function refreshBoatColors() {
  try {
    const response = await fetch('/api/boat-colors', {
      cache: 'no-store',
    })

    if (!response.ok) return

    const data = await response.json() as {
      colors?: Array<{
        deviceId: number
        color: string
      }>
    }

    const next: Record<number, string> = {}

    for (const item of data.colors ?? []) {
      const deviceId = Number(item.deviceId)
      const color = String(item.color ?? '')

      if (
        Number.isFinite(deviceId) &&
        /^#[0-9a-fA-F]{6}$/.test(color)
      ) {
        next[deviceId] = color
      }
    }

    BOAT_COLOR_OVERRIDES = next
  } catch {
    // Mantém as cores já carregadas / automáticas.
  }
}

function makeLineEndpointIcon(
  type: 'start' | 'finish',
  endpoint: 'A' | 'B',
) {
  return L.divIcon({
    className: 'line-endpoint-wrapper',
    html: `
      <div class="line-endpoint ${type}">
        ${endpoint}
      </div>
    `,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  })
}

function lineMidpoint(line: CourseLine): [number, number] {
  return [
    (line.a_latitude + line.b_latitude) / 2,
    (line.a_longitude + line.b_longitude) / 2,
  ]
}

function courseSegmentBearing(
  from: [number, number],
  to: [number, number],
) {
  const toRad = (value: number) =>
    value * Math.PI / 180

  const lat1 = toRad(from[0])
  const lat2 = toRad(to[0])
  const deltaLon =
    toRad(to[1] - from[1])

  const y =
    Math.sin(deltaLon) *
    Math.cos(lat2)

  const x =
    Math.cos(lat1) *
      Math.sin(lat2) -
    Math.sin(lat1) *
      Math.cos(lat2) *
      Math.cos(deltaLon)

  return (
    Math.atan2(y, x) *
      180 /
      Math.PI +
    360
  ) % 360
}

function makeCourseDirectionArrowIcon(
  bearing: number,
) {
  return L.divIcon({
    className:
      'course-direction-arrow-wrapper',
    html: `
      <div
        class="course-direction-arrow"
        style="transform: rotate(${bearing}deg)"
        aria-hidden="true"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 18 18"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M9 2 L14 11 L9 8.6 L4 11 Z"
            fill="currentColor"
          />
        </svg>
      </div>
    `,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  })
}

function addCourseDirectionArrows(
  layer: L.LayerGroup,
  route: [number, number][],
) {
  for (
    let index = 0;
    index < route.length - 1;
    index++
  ) {
    const from = route[index]
    const to = route[index + 1]

    const midpoint:
      [number, number] = [
        (from[0] + to[0]) / 2,
        (from[1] + to[1]) / 2,
      ]

    L.marker(
      midpoint,
      {
        interactive: false,
        keyboard: false,
        zIndexOffset: 350,
        icon:
          makeCourseDirectionArrowIcon(
            courseSegmentBearing(
              from,
              to,
            ),
          ),
      },
    ).addTo(layer)
  }
}

function normalizeCourseLine(line: any): CourseLine {
  return {
    id: line.id,
    event_id: line.event_id,
    line_type: line.line_type,
    a_latitude: Number(line.a_latitude),
    a_longitude: Number(line.a_longitude),
    b_latitude: Number(line.b_latitude),
    b_longitude: Number(line.b_longitude),
  }
}

function normalizeCoursePoint(point: any): CoursePoint {
  return {
    id: point.id,
    event_id: point.event_id,
    point_type: point.point_type,
    name: point.name,
    latitude: Number(point.latitude),
    longitude: Number(point.longitude),
    point_order: Number(point.point_order),
    rounding_side:
      point.rounding_side === 'port' ||
      point.rounding_side === 'starboard'
        ? point.rounding_side
        : null,
  }
}

function labelPointType(type: CoursePoint['point_type']) {
  if (type === 'waypoint') return 'Waypoint'
  return 'Bóia'
}

function defaultPointName(type: CoursePoint['point_type'], index: number) {
  if (type === 'waypoint') return `Waypoint ${index}`
  return `Bóia ${index}`
}

function parseBoatingCoordinate(
  rawValue: string,
  axis: 'lat' | 'lon',
): number | null {
  const value = rawValue.trim().toUpperCase()

  if (!value) return null

  // Mantém compatibilidade com coordenadas decimais.
  const decimal = Number(value.replace(',', '.'))
  if (Number.isFinite(decimal)) {
    const max = axis === 'lat' ? 90 : 180
    return Math.abs(decimal) <= max ? decimal : null
  }

  // Formato de graus e minutos decimais usado no Boating:
  // 38º33.457'N   /   028º37.123'W
  const match = value.match(
    /^\s*(\d{1,3})\s*[º°]\s*(\d{1,2}(?:[.,]\d+)?)\s*['’′]?\s*([NSEW])\s*$/,
  )

  if (!match) return null

  const degrees = Number(match[1])
  const minutes = Number(match[2].replace(',', '.'))
  const hemisphere = match[3]

  if (!Number.isFinite(degrees) || !Number.isFinite(minutes)) return null
  if (minutes < 0 || minutes >= 60) return null

  if (axis === 'lat') {
    if (hemisphere !== 'N' && hemisphere !== 'S') return null
    if (degrees > 90) return null
  } else {
    if (hemisphere !== 'E' && hemisphere !== 'W') return null
    if (degrees > 180) return null
  }

  let decimalDegrees = degrees + minutes / 60

  if (hemisphere === 'S' || hemisphere === 'W') {
    decimalDegrees *= -1
  }

  return decimalDegrees
}

function formatBoatingCoordinate(
  value: number,
  axis: 'lat' | 'lon',
) {
  const absolute = Math.abs(value)
  const degrees = Math.floor(absolute)
  const minutes = (absolute - degrees) * 60

  const hemisphere =
    axis === 'lat'
      ? value >= 0 ? 'N' : 'S'
      : value >= 0 ? 'E' : 'W'

  const degreeWidth = axis === 'lat' ? 2 : 3
  const degreesText = String(degrees).padStart(degreeWidth, '0')
  const minutesText = minutes.toFixed(3).padStart(6, '0')

  return `${degreesText}º${minutesText}'${hemisphere}`
}

async function adminFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
) {
  const response = await fetch(input, {
    ...init,
    credentials: 'include',
    cache: init.cache ?? 'no-store',
    headers: {
      Accept: 'application/json',
      ...(init.headers ?? {}),
    },
  })

  const contentType =
    response.headers.get('content-type') ?? ''

  if (
    response.redirected ||
    contentType.includes('text/html')
  ) {
    const responseUrl = response.url || ''

    if (
      responseUrl.includes('/cdn-cgi/access') ||
      contentType.includes('text/html')
    ) {
      throw new Error(
        'A autenticação do Cloudflare Access não foi aceite para esta operação. A configuração do Access deve proteger /admin e /admin/* na mesma aplicação.',
      )
    }
  }

  return response
}

async function readJsonResponse(
  response: Response,
): Promise<any> {
  const text = await response.text()

  try {
    return JSON.parse(text)
  } catch {
    throw new Error(
      `O servidor devolveu uma resposta inesperada (${response.status}).`,
    )
  }
}

function toLocalInput(value: string | null) {
  if (!value) return ''
  return value.length >= 16 ? value.slice(0, 16) : value
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

export default App
