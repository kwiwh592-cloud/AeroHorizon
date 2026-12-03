import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  CloudSun,
  Compass,
  Gauge,
  Home,
  Maximize2,
  Minimize2,
  RotateCcw,
  Scaling,
  Settings,
  Smartphone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { FlightAudioEngine } from '../audio/FlightAudioEngine';
import { AIRCRAFT_FLEET, AIRPORT_MAP, AIRPORTS } from '../data/aviationData';
import { getTranslations } from '../i18n/translations';
import { getPresetWeather } from '../services/weatherService';
import { buildAircraftModel } from '../sim/AircraftModelBuilder';
import {
  createAvionicsTextures,
  renderB787OutboardMfd,
  renderECAM,
  renderEfbChart,
  renderFcuGlareshield,
  renderMcduMiniScreen,
  renderND,
  renderOverheadPanelMap,
  renderPFD,
  renderStandbyISFD,
  renderTcpPanel,
} from '../sim/cockpit/AvionicsDisplayRenderer';
import {
  buildInteractiveCockpit,
  getCockpitOrigin,
} from '../sim/cockpit/InteractiveCockpitBuilder';
import {
  createInitialFlightState,
  stepFlightPhysics,
} from '../sim/FlightPhysicsEngine';
import { createWeatherVisuals } from '../sim/WeatherVisualsSystem';
import { createWorldTerrain } from '../sim/WorldTerrainBuilder';
import {
  AircraftId,
  CameraMode,
  CockpitControlId,
  CockpitSubView,
  FlightState,
  SimulatorSettings,
  WeatherData,
  WeatherPreset,
} from '../types/aviation';
import { FlightLaunchConfig } from './FlightSetupScreen';
import { FlightMinimap } from './FlightMinimap';
import { FmsMcduModal } from './FmsMcduModal';
import { RudderControlBar } from './RudderControlBar';
import { TechnicalCockpitModal } from './TechnicalCockpitModal';
import { TouchFlightControls } from './TouchFlightControls';

interface FlightSimulatorViewProps {
  config: FlightLaunchConfig;
  settings: SimulatorSettings;
  onChangeSettings?: (next: SimulatorSettings) => void;
  onOpenSettings: () => void;
  onExitToMenu: () => void;
}

const _camPosTarget = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _acEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _acQuat = new THREE.Quaternion();
const _localOffset = new THREE.Vector3();
const _localLook = new THREE.Vector3();

export function FlightSimulatorView({
  config,
  settings,
  onChangeSettings,
  onOpenSettings,
  onExitToMenu,
}: FlightSimulatorViewProps) {
  const t = getTranslations(settings.language).sim;
  const mountRef = useRef<HTMLDivElement>(null);

  const aircraftSpec = AIRCRAFT_FLEET[config.aircraftId];
  const livery = aircraftSpec.liveries[config.liveryIndex % aircraftSpec.liveries.length];
  const depAirport = AIRPORT_MAP[config.departureIcao] ?? AIRPORTS[0];
  const arrAirport = AIRPORT_MAP[config.arrivalIcao] ?? AIRPORTS[1];

  const stateRef = useRef<FlightState>(
    createInitialFlightState(
      aircraftSpec,
      depAirport,
      arrAirport,
      config.schedule,
      config.phase,
      config.weather,
    ),
  );
  const weatherRef = useRef<WeatherData>(config.weather);
  const settingsRef = useRef<SimulatorSettings>(settings);
  settingsRef.current = settings;

  const [cameraMode, setCameraMode] = useState<CameraMode>(CameraMode.COCKPIT);
  const cameraModeRef = useRef<CameraMode>(CameraMode.COCKPIT);
  cameraModeRef.current = cameraMode;

  const [cockpitSubView, setCockpitSubView] = useState<CockpitSubView>(CockpitSubView.MAIN);
  const cockpitSubViewRef = useRef<CockpitSubView>(CockpitSubView.MAIN);
  cockpitSubViewRef.current = cockpitSubView;

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [techModalOpen, setTechModalOpen] = useState(false);
  const [mcduModalOpen, setMcduModalOpen] = useState(false);
  const mcduModalOpenRef = useRef(false);
  mcduModalOpenRef.current = mcduModalOpen;
  const [hoveredControlLabel, setHoveredControlLabel] = useState<string | null>(null);
  const [activeWeatherPreset, setActiveWeatherPreset] = useState<WeatherPreset>(config.weather.preset);
  const [contextLost, setContextLost] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [touchMode, setTouchMode] = useState(() =>
    typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0),
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [uiScaleOpen, setUiScaleOpen] = useState(false);

  // HUD snapshot state synced at 12Hz so React UI stays crisp without 60Hz re-render overhead
  const [hud, setHud] = useState(() => ({
    iasKts: stateRef.current.iasKts,
    altitudeFt: stateRef.current.altitudeFt,
    headingDeg: (stateRef.current.heading * 180) / Math.PI,
    vsFpm: stateRef.current.verticalSpeedFpm,
    pitchDeg: (stateRef.current.pitch * 180) / Math.PI,
    rollDeg: (stateRef.current.roll * 180) / Math.PI,
    aoaDeg: stateRef.current.aoaDeg,
    throttle: stateRef.current.throttle,
    rudder: stateRef.current.rudderInput,
    flapsDetent: stateRef.current.flapsDetent,
    gearDown: stateRef.current.gearDown,
    parkingBrake: stateRef.current.parkingBrake,
    reverseThrust: stateRef.current.reverseThrust,
    spoilersDetent: stateRef.current.spoilersDetent,
    apMaster: stateRef.current.apMaster,
    apFlightDirector: stateRef.current.apFlightDirector,
    apLnav: stateRef.current.apLnav,
    apVnav: stateRef.current.apVnav,
    apFlc: stateRef.current.apFlc,
    apApproach: stateRef.current.apApproach,
    autolandPhase: stateRef.current.autolandPhase,
    fmaThrustMode: stateRef.current.fmaThrustMode,
    fmaVertMode: stateRef.current.fmaVertMode,
    fmaLatMode: stateRef.current.fmaLatMode,
    fdPitchCmdDeg: stateRef.current.fdPitchCmdDeg,
    fdRollCmdDeg: stateRef.current.fdRollCmdDeg,
    stallWarning: stateRef.current.stallWarning,
    overspeedWarning: stateRef.current.overspeedWarning,
    onGround: stateRef.current.onGround,
    distanceToDestNm: stateRef.current.distanceToDestNm,
    lastTouchdownFpm: stateRef.current.lastTouchdownFpm,
    batteryOn: stateRef.current.batteryOn,
    eng1Running: stateRef.current.eng1Running,
    eng2Running: stateRef.current.eng2Running,
    flightNumber: stateRef.current.fms.flightNumber,
    arrivalIcao: stateRef.current.fms.arrivalIcao,
    execPending: stateRef.current.fms.execPending,
  }));

  const audioRef = useRef<FlightAudioEngine | null>(null);
  const touchStickRef = useRef({ pitch: 0, roll: 0 });
  const touchRudderRef = useRef(0);
  const dockRudderRef = useRef(0);
  const gyroStickRef = useRef({ pitch: 0, roll: 0 });
  const lookOffsetsRef = useRef({ yaw: 0, pitch: 0 });

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if host iframe blocks Fullscreen API
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const ensureAudioStarted = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new FlightAudioEngine();
    }
    audioRef.current.init();
  }, []);

  const mutateFlightState = useCallback(
    (mutator: (s: FlightState) => void) => {
      ensureAudioStarted();
      mutator(stateRef.current);
      audioRef.current?.playSwitchClick(settingsRef.current.alertsVolume);
    },
    [ensureAudioStarted],
  );

  const handleCockpitControlAction = useCallback(
    (id: CockpitControlId) => {
      ensureAudioStarted();
      const s = stateRef.current;
      switch (id) {
        case 'BAT_MASTER':
          s.batteryOn = !s.batteryOn;
          break;
        case 'AVIONICS_MASTER':
          s.avionicsOn = !s.avionicsOn;
          break;
        case 'ENG1_MASTER':
          s.eng1Running = !s.eng1Running;
          break;
        case 'ENG2_MASTER':
          s.eng2Running = !s.eng2Running;
          break;
        case 'GEAR_LEVER':
          if (!s.onGround || !s.gearDown) s.gearDown = !s.gearDown;
          break;
        case 'FLAPS_LEVER':
          s.flapsDetent = (s.flapsDetent + 1) % 5;
          break;
        case 'SPOILER_LEVER':
          s.spoilersDetent = s.spoilersDetent < 0.25 ? 0.5 : s.spoilersDetent < 0.75 ? 1 : 0;
          break;
        case 'THROTTLE_LEVER':
          s.reverseThrust = false;
          s.throttle = s.throttle < 0.3 ? 0.75 : s.throttle < 0.9 ? 1.0 : 0;
          break;
        case 'REV_THRUST':
          s.reverseThrust = !s.reverseThrust;
          break;
        case 'PARKING_BRAKE':
          s.parkingBrake = !s.parkingBrake;
          break;
        case 'AP_MASTER':
          s.apMaster = !s.apMaster;
          if (!s.apMaster) audioRef.current?.playApDisconnectChime(settingsRef.current.alertsVolume);
          break;
        case 'AP_FD':
          s.apFlightDirector = !s.apFlightDirector;
          break;
        case 'A_THR':
          s.autoThrottle = !s.autoThrottle;
          break;
        case 'AP_HDG':
          s.apHeadingHold = !s.apHeadingHold;
          if (s.apHeadingHold) {
            s.apLnav = false;
            s.apApproach = false;
            s.targetHeadingDeg = Math.round((s.heading * 180) / Math.PI);
          }
          break;
        case 'AP_LNAV':
          s.apLnav = !s.apLnav;
          if (s.apLnav) {
            s.apHeadingHold = false;
            s.apApproach = false;
          }
          break;
        case 'AP_VNAV':
          s.apVnav = !s.apVnav;
          if (s.apVnav) {
            s.apVsHold = false;
            s.apFlc = false;
            s.apAltHold = false;
          }
          break;
        case 'AP_FLC':
          s.apFlc = !s.apFlc;
          if (s.apFlc) {
            s.apVsHold = false;
            s.apVnav = false;
            s.apAltHold = false;
          }
          break;
        case 'AP_ALT':
          s.apAltHold = !s.apAltHold;
          if (s.apAltHold) {
            s.apVsHold = false;
            s.apFlc = false;
            s.apVnav = false;
            s.targetAltitudeFt = Math.max(500, Math.round(s.altitudeFt / 100) * 100);
          }
          break;
        case 'AP_VS':
          s.apVsHold = !s.apVsHold;
          if (s.apVsHold) {
            s.apAltHold = false;
            s.apFlc = false;
            s.apVnav = false;
          }
          break;
        case 'AP_APP':
          s.apApproach = !s.apApproach;
          if (s.apApproach) {
            s.apLnav = false;
            s.apHeadingHold = false;
            s.apVnav = false;
            s.apAltHold = false;
            s.apVsHold = false;
            s.apFlc = false;
            if (s.autobrakeMode === 'OFF') s.autobrakeMode = 'MED';
          } else {
            s.autolandPhase = 'NONE';
          }
          break;
        case 'LDG_LIGHTS':
          s.landingLights = !s.landingLights;
          break;
        case 'STRB_LIGHTS':
          s.strobeLights = !s.strobeLights;
          break;
        case 'TAXI_LIGHTS':
          s.taxiLights = !s.taxiLights;
          break;
        case 'OPEN_MCDU':
          setMcduModalOpen(true);
          break;
      }
      audioRef.current?.playSwitchClick(settingsRef.current.alertsVolume);
    },
    [ensureAudioStarted],
  );

  // Switch live weather preset mid-flight
  const handleChangeWeatherPreset = (preset: WeatherPreset) => {
    setActiveWeatherPreset(preset);
    if (preset === WeatherPreset.LIVE) {
      weatherRef.current = config.weather;
    } else {
      weatherRef.current = getPresetWeather(preset, depAirport, settings.language);
    }
  };

  // Optional DeviceOrientation Gyroscope for mobile
  useEffect(() => {
    if (!settings.gyroEnabled) {
      gyroStickRef.current = { pitch: 0, roll: 0 };
      return;
    }
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      // Beta ~40 deg comfortable holding angle
      const pitch = THREE.MathUtils.clamp((e.beta - 40) / 35, -1, 1);
      const roll = THREE.MathUtils.clamp(e.gamma / 40, -1, 1);
      gyroStickRef.current = { pitch, roll };
    };
    window.addEventListener('deviceorientation', onOrient);
    return () => window.removeEventListener('deviceorientation', onOrient);
  }, [settings.gyroEnabled]);

  // Main Three.js Simulation Lifecycle
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(62, width / height, 0.08, 65000);

    // OrbitControls strictly for FREE_EXTERIOR camera mode
    const orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = !isSoftwareGl;
    orbitControls.dampingFactor = 0.06;
    orbitControls.minDistance = 12;
    orbitControls.maxDistance = 260;
    orbitControls.enabled = false;

    // 1. World Real-Time Satellite Terrain + Airports
    const isNightInit = weatherRef.current.timeOfDayHours < 5.5 || weatherRef.current.timeOfDayHours > 19.5;
    const terrain = createWorldTerrain(
      depAirport,
      arrAirport,
      renderer.capabilities.getMaxAnisotropy(),
      isNightInit,
    );
    scene.add(terrain.group);

    // 2. Dynamic Weather Sky, Lighting, Clouds & Rain
    const weatherVisuals = createWeatherVisuals(scene, isSoftwareGl, settingsRef.current.cloudDensity);

    // 3. Aircraft Exterior + High-Res Interactive 3D Cockpit
    const aircraftModel = buildAircraftModel(
      aircraftSpec,
      livery,
      renderer.capabilities.getMaxAnisotropy(),
    );
    scene.add(aircraftModel.root);

    const avionics = createAvionicsTextures(renderer.capabilities.getMaxAnisotropy());
    const cockpit = buildInteractiveCockpit(aircraftSpec, avionics);
    aircraftModel.root.add(cockpit.group);

    // Keyboard Input State
    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      if (mcduModalOpenRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      ensureAudioStarted();
      keys[e.code] = true;
      const s = stateRef.current;

      if (e.code === 'KeyG') {
        if (!s.onGround || !s.gearDown) {
          s.gearDown = !s.gearDown;
          audioRef.current?.playSwitchClick(settingsRef.current.alertsVolume);
        }
      } else if (e.code === 'BracketRight' || e.code === 'F2') {
        s.flapsDetent = Math.min(4, s.flapsDetent + 1);
        audioRef.current?.playSwitchClick(settingsRef.current.alertsVolume);
      } else if (e.code === 'BracketLeft' || e.code === 'F1') {
        s.flapsDetent = Math.max(0, s.flapsDetent - 1);
        audioRef.current?.playSwitchClick(settingsRef.current.alertsVolume);
      } else if (e.code === 'Space') {
        if (s.onGround && s.groundSpeedKts < 12) {
          s.parkingBrake = !s.parkingBrake;
          audioRef.current?.playSwitchClick(settingsRef.current.alertsVolume);
        }
      } else if (e.code === 'KeyX') {
        s.reverseThrust = !s.reverseThrust;
        audioRef.current?.playSwitchClick(settingsRef.current.alertsVolume);
      } else if (e.code === 'Slash') {
        s.spoilersDetent = s.spoilersDetent > 0.2 ? 0 : 1;
        audioRef.current?.playSwitchClick(settingsRef.current.alertsVolume);
      } else if (e.code === 'KeyC') {
        const order = [
          CameraMode.COCKPIT,
          CameraMode.FIRST_PERSON,
          CameraMode.THIRD_PERSON,
          CameraMode.FREE_EXTERIOR,
        ];
        const next = order[(order.indexOf(cameraModeRef.current) + 1) % order.length];
        setCameraMode(next);
      } else if (e.code === 'Digit1') {
        lookOffsetsRef.current = { yaw: 0, pitch: 0 };
        setCameraMode(CameraMode.COCKPIT);
        setCockpitSubView(CockpitSubView.MAIN);
      } else if (e.code === 'Digit2') setCameraMode(CameraMode.FIRST_PERSON);
      else if (e.code === 'Digit3') setCameraMode(CameraMode.THIRD_PERSON);
      else if (e.code === 'Digit4') setCameraMode(CameraMode.FREE_EXTERIOR);
      else if (e.code === 'Digit5') {
        lookOffsetsRef.current = { yaw: 0, pitch: 0 };
        setCameraMode(CameraMode.COCKPIT);
        setCockpitSubView(CockpitSubView.FIRST_OFFICER);
      } else if (e.code === 'KeyR') lookOffsetsRef.current = { yaw: 0, pitch: 0 };
      else if (e.code === 'KeyH') setDockCollapsed((prev) => !prev);
      else if (e.code === 'KeyP') setTechModalOpen((prev) => !prev);
      else if (e.code === 'KeyM') setMcduModalOpen((prev) => !prev);
      else if (e.code === 'KeyF') void toggleFullscreen();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // Raycaster & Cockpit Look/Click Interaction
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let lastPointerPos = { x: 0, y: 0 };
    let isDraggingLook = false;
    let lastRaycastMs = 0;

    const updatePointerNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      ensureAudioStarted();
      pointerDownPos = { x: e.clientX, y: e.clientY };
      lastPointerPos = { x: e.clientX, y: e.clientY };
      if (cameraModeRef.current !== CameraMode.FREE_EXTERIOR) {
        isDraggingLook = true;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isDraggingLook && cameraModeRef.current !== CameraMode.FREE_EXTERIOR) {
        const dx = e.clientX - lastPointerPos.x;
        const dy = e.clientY - lastPointerPos.y;
        lastPointerPos = { x: e.clientX, y: e.clientY };
        lookOffsetsRef.current.yaw = THREE.MathUtils.clamp(
          lookOffsetsRef.current.yaw - dx * 0.0032,
          -1.6,
          1.6,
        );
        lookOffsetsRef.current.pitch = THREE.MathUtils.clamp(
          lookOffsetsRef.current.pitch - dy * 0.0032,
          -0.95,
          0.75,
        );
      }

      // Throttled 3D cockpit raycasting
      if (cameraModeRef.current === CameraMode.COCKPIT) {
        const now = performance.now();
        if (now - lastRaycastMs < 40) return;
        lastRaycastMs = now;
        updatePointerNdc(e.clientX, e.clientY);
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(cockpit.raycastTargets, true);
        if (hits.length > 0) {
          const id = hits[0].object.userData.controlId as CockpitControlId | undefined;
          const label = hits[0].object.userData.controlLabel as string | undefined;
          cockpit.setHoveredControl(id ?? null);
          setHoveredControlLabel(label ?? null);
          renderer.domElement.style.cursor = 'pointer';
        } else {
          cockpit.setHoveredControl(null);
          setHoveredControlLabel(null);
          renderer.domElement.style.cursor = isDraggingLook ? 'grabbing' : 'grab';
        }
      } else {
        renderer.domElement.style.cursor = 'default';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      isDraggingLook = false;
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist < 7 && cameraModeRef.current === CameraMode.COCKPIT) {
        updatePointerNdc(e.clientX, e.clientY);
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(cockpit.raycastTargets, true);
        if (hits.length > 0) {
          const id = hits[0].object.userData.controlId as CockpitControlId | undefined;
          if (id) handleCockpitControlAction(id);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let lastHudSync = 0;
    let lastAvionicsRedraw = 0;
    let prevAircraftPos = new THREE.Vector3(stateRef.current.x, stateRef.current.y, stateRef.current.z);
    const clock = new THREE.Clock();

    // Place camera initially
    camera.position.set(stateRef.current.x, stateRef.current.y + 4, stateRef.current.z + 25);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, clock.getDelta()));
      const elapsed = clock.elapsedTime;
      const s = stateRef.current;
      const sens = settingsRef.current.controlSensitivity;

      // Combine Keyboard + Touch Stick + Gyro Inputs
      const keyPitch =
        (keys['ArrowDown'] || keys['KeyS'] ? 1 : 0) -
        (keys['ArrowUp'] || keys['KeyW'] ? 1 : 0);
      const keyRoll =
        (keys['ArrowRight'] || keys['KeyD'] ? 1 : 0) -
        (keys['ArrowLeft'] || keys['KeyA'] ? 1 : 0);
      const keyYaw = (keys['KeyQ'] ? -1 : 0) + (keys['KeyE'] ? 1 : 0);

      const rawPitch = THREE.MathUtils.clamp(
        keyPitch + touchStickRef.current.pitch + gyroStickRef.current.pitch,
        -1,
        1,
      );
      const rawRoll = THREE.MathUtils.clamp(
        keyRoll + touchStickRef.current.roll + gyroStickRef.current.roll,
        -1,
        1,
      );
      const rawYaw = THREE.MathUtils.clamp(
        keyYaw + touchRudderRef.current + dockRudderRef.current,
        -1,
        1,
      );

      s.elevatorInput += (rawPitch * sens - s.elevatorInput) * Math.min(1, dt * 10);
      s.aileronInput += (rawRoll * sens - s.aileronInput) * Math.min(1, dt * 10);
      if (rawYaw === 0) {
        s.rudderInput += (0 - s.rudderInput) * Math.min(1, dt * 24);
        if (Math.abs(s.rudderInput) < 0.01) s.rudderInput = 0;
      } else {
        s.rudderInput += (rawYaw * sens - s.rudderInput) * Math.min(1, dt * 14);
      }
      s.wheelBrake = keys['Space'] || keys['KeyB'] ? 1 : 0;

      if (keys['ShiftLeft'] || keys['ShiftRight'] || keys['Equal']) {
        s.throttle = Math.min(1, s.throttle + 0.45 * dt);
      }
      if (keys['ControlLeft'] || keys['ControlRight'] || keys['Minus']) {
        s.throttle = Math.max(0, s.throttle - 0.45 * dt);
      }

      // Step Aerodynamics & Autopilot
      stepFlightPhysics(
        s,
        aircraftSpec,
        weatherRef.current,
        depAirport,
        arrAirport,
        config.schedule,
        terrain.getGroundHeightM,
        dt,
      );

      // Update Terrain Satellite Tiles around live lat/lon
      terrain.updateTerrainAroundAircraft(s.lat, s.lon, settingsRef.current.terrainTilesEnabled);

      // Update Aircraft Transform & Animations
      aircraftModel.root.position.set(s.x, s.y, s.z);
      _acEuler.set(s.pitch, -s.heading, -s.roll, 'YXZ');
      _acQuat.setFromEuler(_acEuler);
      aircraftModel.root.quaternion.copy(_acQuat);

      aircraftModel.updateAnimations(s, dt, elapsed);
      cockpit.updateVisuals(s, dt);

      // Redraw 3D Cockpit Avionics Canvases (~24fps is crisp & fast)
      if (elapsed - lastAvionicsRedraw > 0.04) {
        lastAvionicsRedraw = elapsed;
        renderPFD(avionics.pfdCtx, s, aircraftSpec, weatherRef.current, arrAirport, depAirport, config.schedule);
        avionics.pfdTexture.needsUpdate = true;
        renderND(avionics.ndCtx, s, config.schedule, depAirport, arrAirport, weatherRef.current, aircraftSpec);
        avionics.ndTexture.needsUpdate = true;
        renderECAM(avionics.ecamCtx, s, aircraftSpec, config.schedule, depAirport, arrAirport);
        avionics.ecamTexture.needsUpdate = true;
        renderFcuGlareshield(avionics.fcuCtx, s, aircraftSpec);
        avionics.fcuTexture.needsUpdate = true;
        renderMcduMiniScreen(avionics.mcduCtx, s, aircraftSpec);
        avionics.mcduTexture.needsUpdate = true;
        renderStandbyISFD(avionics.standbyCtx, s);
        avionics.standbyTexture.needsUpdate = true;
        if (aircraftSpec.id === AircraftId.B787) {
          renderB787OutboardMfd(
            avionics.pfdFoCtx,
            s,
            aircraftSpec,
            weatherRef.current,
            'FO',
            depAirport,
            arrAirport,
            config.schedule,
          );
          avionics.pfdFoTexture.needsUpdate = true;
          renderEfbChart(avionics.efbCtx, s, aircraftSpec, depAirport, arrAirport);
          avionics.efbTexture.needsUpdate = true;
          renderOverheadPanelMap(avionics.overheadCtx, s);
          avionics.overheadTexture.needsUpdate = true;
          renderTcpPanel(avionics.tcpCtx, s, arrAirport);
          avionics.tcpTexture.needsUpdate = true;
        }
      }

      // Update Weather Sky, Clouds, Rain & Lighting
      weatherVisuals.update(weatherRef.current, s.x, s.y, s.z, dt, elapsed);

      // Camera Choreography
      const mode = cameraModeRef.current;
      const origin = getCockpitOrigin(aircraftSpec);
      const cockpitZ = origin.z;
      const cockpitY = origin.y;
      const sw = origin.scaleW;
      const isB787 = aircraftSpec.id === AircraftId.B787;

      // Toggle exterior shell visibility inside cockpit vs exterior
      aircraftModel.exteriorGroup.visible = mode !== CameraMode.FIRST_PERSON;
      cockpit.group.visible = mode === CameraMode.COCKPIT || mode === CameraMode.FREE_EXTERIOR || mode === CameraMode.THIRD_PERSON;

      if (mode === CameraMode.FREE_EXTERIOR) {
        orbitControls.enabled = true;
        const deltaX = s.x - prevAircraftPos.x;
        const deltaY = s.y - prevAircraftPos.y;
        const deltaZ = s.z - prevAircraftPos.z;
        camera.position.x += deltaX;
        camera.position.y += deltaY;
        camera.position.z += deltaZ;
        orbitControls.target.set(s.x, s.y + cockpitY, s.z);
        orbitControls.update();
      } else {
        orbitControls.enabled = false;
        const look = lookOffsetsRef.current;

        if (mode === CameraMode.COCKPIT) {
          const sub = cockpitSubViewRef.current;
          const seatX = isB787 ? 0.49 * sw : 0.465 * sw;
          if (sub === CockpitSubView.PEDESTAL) {
            _localOffset.set(0.0, cockpitY + (isB787 ? 0.34 : 0.32), cockpitZ + (isB787 ? 0.14 : 0.1));
            _localLook.set(
              Math.sin(look.yaw) * 0.4,
              cockpitY - 0.18 + Math.sin(look.pitch) * 0.3,
              cockpitZ - (isB787 ? 0.32 : 0.36),
            );
          } else if (sub === CockpitSubView.OVERHEAD) {
            _localOffset.set(isB787 ? 0.0 : -0.18 * sw, cockpitY + 0.1, cockpitZ + (isB787 ? 0.18 : 0.14));
            _localLook.set(
              Math.sin(look.yaw) * 0.4,
              cockpitY + 0.82 + Math.sin(look.pitch) * 0.3,
              cockpitZ - 0.16,
            );
          } else if (sub === CockpitSubView.WING_LEFT) {
            _localOffset.set(-aircraftSpec.fuselageRadiusM * 0.9 - 0.2, cockpitY + 0.15, 2.2);
            _localLook.set(-aircraftSpec.wingspanM * 0.36, cockpitY - 0.5, 3.5);
          } else if (sub === CockpitSubView.FIRST_OFFICER) {
            // First Officer's Eye View looking over FO PFD/ND & FO HUD combiner through right windshield
            _localOffset.set(seatX, cockpitY + (isB787 ? 0.27 : 0.24), cockpitZ + (isB787 ? 0.19 : 0.15));
            _localLook.set(
              seatX + Math.sin(look.yaw) * 6,
              cockpitY + 0.03 + Math.sin(look.pitch) * 6,
              cockpitZ - Math.cos(look.yaw) * 6,
            );
          } else {
            // Captain's Eye View looking over PFD/ND & HUD combiner through panoramic windshield
            _localOffset.set(-seatX, cockpitY + (isB787 ? 0.27 : 0.24), cockpitZ + (isB787 ? 0.19 : 0.15));
            _localLook.set(
              -seatX + Math.sin(look.yaw) * 6,
              cockpitY + 0.03 + Math.sin(look.pitch) * 6,
              cockpitZ - Math.cos(look.yaw) * 6,
            );
          }

          _camPosTarget.copy(_localOffset).applyQuaternion(_acQuat).add(aircraftModel.root.position);
          _camLookTarget.copy(_localLook).applyQuaternion(_acQuat).add(aircraftModel.root.position);
          camera.position.copy(_camPosTarget);
          camera.up.set(0, 1, 0).applyQuaternion(_acQuat);
          camera.lookAt(_camLookTarget);
          camera.fov = THREE.MathUtils.damp(camera.fov, isB787 ? 68 : 64, 6, dt);
          camera.updateProjectionMatrix();
        } else if (mode === CameraMode.FIRST_PERSON) {
          _localOffset.set(0, cockpitY + 0.28, -aircraftSpec.lengthM * 0.5 - 0.5);
          _localLook.set(
            Math.sin(look.yaw) * 18,
            cockpitY + 0.28 + Math.sin(look.pitch) * 18,
            -aircraftSpec.lengthM * 0.5 - 20 * Math.cos(look.yaw),
          );
          camera.position.copy(_localOffset).applyQuaternion(_acQuat).add(aircraftModel.root.position);
          _camLookTarget.copy(_localLook).applyQuaternion(_acQuat).add(aircraftModel.root.position);
          camera.up.set(0, 1, 0).applyQuaternion(_acQuat);
          camera.lookAt(_camLookTarget);
          camera.fov = THREE.MathUtils.damp(camera.fov, 68, 6, dt);
          camera.updateProjectionMatrix();
        } else {
          // THIRD_PERSON Chase Cam
          _localOffset.set(0, 8.8 + Math.max(0, aircraftSpec.fuselageRadiusM - 2) * 2.5, aircraftSpec.lengthM * 0.85 + 20);
          _camPosTarget.copy(_localOffset).applyQuaternion(_acQuat).add(aircraftModel.root.position);
          const minCamY = terrain.getGroundHeightM(_camPosTarget.x, _camPosTarget.z) + 2.2;
          if (_camPosTarget.y < minCamY) _camPosTarget.y = minCamY;

          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camPosTarget.x, 7.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camPosTarget.y, 7.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camPosTarget.z, 7.5, dt);

          _localLook.set(0, 2.8, -14);
          _camLookTarget.copy(_localLook).applyQuaternion(_acQuat).add(aircraftModel.root.position);
          camera.up.set(0, 1, 0);
          camera.lookAt(_camLookTarget);

          const speedFov = 54 + THREE.MathUtils.clamp((s.iasKts - 100) / 240, 0, 1) * 12;
          camera.fov = THREE.MathUtils.damp(camera.fov, speedFov, 4, dt);
          camera.updateProjectionMatrix();
        }
      }

      prevAircraftPos.set(s.x, s.y, s.z);

      // Update Procedural Web Audio
      const isInterior = mode === CameraMode.COCKPIT;
      audioRef.current?.update(
        s,
        audioMuted ? { ...settingsRef.current, masterVolume: 0 } : settingsRef.current,
        isInterior,
        elapsed,
      );

      // Sync React HUD at ~12Hz
      if (elapsed - lastHudSync > 0.08) {
        lastHudSync = elapsed;
        setHud({
          iasKts: s.iasKts,
          altitudeFt: s.altitudeFt,
          headingDeg: ((s.heading * 180) / Math.PI + 360) % 360,
          vsFpm: s.verticalSpeedFpm,
          pitchDeg: (s.pitch * 180) / Math.PI,
          rollDeg: (s.roll * 180) / Math.PI,
          aoaDeg: s.aoaDeg,
          throttle: s.throttle,
          rudder: s.rudderInput,
          flapsDetent: s.flapsDetent,
          gearDown: s.gearDown,
          parkingBrake: s.parkingBrake,
          reverseThrust: s.reverseThrust,
          spoilersDetent: s.spoilersDetent,
          apMaster: s.apMaster,
          apFlightDirector: s.apFlightDirector,
          apLnav: s.apLnav,
          apVnav: s.apVnav,
          apFlc: s.apFlc,
          apApproach: s.apApproach,
          autolandPhase: s.autolandPhase,
          fmaThrustMode: s.fmaThrustMode,
          fmaVertMode: s.fmaVertMode,
          fmaLatMode: s.fmaLatMode,
          fdPitchCmdDeg: s.fdPitchCmdDeg,
          fdRollCmdDeg: s.fdRollCmdDeg,
          stallWarning: s.stallWarning,
          overspeedWarning: s.overspeedWarning,
          onGround: s.onGround,
          distanceToDestNm: s.distanceToDestNm,
          lastTouchdownFpm: s.lastTouchdownFpm,
          batteryOn: s.batteryOn,
          eng1Running: s.eng1Running,
          eng2Running: s.eng2Running,
          flightNumber: s.fms.flightNumber,
          arrivalIcao: s.fms.arrivalIcao,
          execPending: s.fms.execPending,
        });
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };
    tick();

    const onResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      orbitControls.dispose();
      avionics.dispose();
      aircraftModel.dispose();
      terrain.dispose();
      weatherVisuals.dispose();
      envTex.dispose();
      audioRef.current?.dispose();
      audioRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [aircraftSpec, livery, depAirport, arrAirport, config.schedule, ensureAudioStarted, handleCockpitControlAction, audioMuted]);

  const isMetric = settings.units === 'metric';
  const speedDisp = isMetric ? `${Math.round(hud.iasKts * 1.852)} KM/H` : `${Math.round(hud.iasKts)} KTS`;
  const altDisp = isMetric ? `${Math.round(hud.altitudeFt * 0.3048)} M` : `${Math.round(hud.altitudeFt)} FT`;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#070b14] select-none">
      {/* Isolated WebGL Viewport Container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#090d16] text-center p-6">
          <div className="space-y-2 max-w-md">
            <h2 className="font-display text-xl font-bold text-white">{t.webglRecoverTitle}</h2>
            <p className="text-sm text-slate-400">
              {t.webglRecoverBody}
            </p>
          </div>
        </div>
      )}

      {/* First-Person Aviation HUD Overlay */}
      {cameraMode === CameraMode.FIRST_PERSON && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <svg viewBox="0 0 600 400" className="w-full max-w-2xl h-auto opacity-90">
            {/* Artificial Horizon Center */}
            <g transform={`translate(300, 200) rotate(${-hud.rollDeg}) translate(0, ${hud.pitchDeg * 4})`}>
              <line x1="-110" y1="0" x2="-30" y2="0" stroke="#34d399" strokeWidth="2" />
              <line x1="30" y1="0" x2="110" y2="0" stroke="#34d399" strokeWidth="2" />
              <line x1="-60" y1="-40" x2="60" y2="-40" stroke="#34d399" strokeWidth="1.2" strokeDasharray="6 4" />
              <line x1="-60" y1="40" x2="60" y2="40" stroke="#34d399" strokeWidth="1.2" strokeDasharray="6 4" />
            </g>
            {/* Fixed Bore Sight */}
            <path d="M 284 200 L 296 200 M 304 200 L 316 200 M 300 192 L 300 200" stroke="#34d399" strokeWidth="2" fill="none" />
            {/* Flight Director Crossbars */}
            {(hud.apFlightDirector || hud.apMaster) && (
              <g>
                <line
                  x1="262"
                  y1={200 + Math.max(-50, Math.min(50, (hud.pitchDeg - hud.fdPitchCmdDeg) * 4))}
                  x2="338"
                  y2={200 + Math.max(-50, Math.min(50, (hud.pitchDeg - hud.fdPitchCmdDeg) * 4))}
                  stroke="#38bdf8"
                  strokeWidth="2"
                />
                <line
                  x1={300 + Math.max(-50, Math.min(50, (hud.fdRollCmdDeg - hud.rollDeg) * 2.2))}
                  y1="162"
                  x2={300 + Math.max(-50, Math.min(50, (hud.fdRollCmdDeg - hud.rollDeg) * 2.2))}
                  y2="238"
                  stroke="#38bdf8"
                  strokeWidth="2"
                />
              </g>
            )}
            {/* Speed & Alt Boxes */}
            <rect x="65" y="182" width="76" height="34" rx="4" fill="rgba(6, 12, 20, 0.55)" stroke="#34d399" strokeWidth="1.5" />
            <text x="103" y="204" textAnchor="middle" fill="#34d399" fontSize="15" fontFamily="JetBrains Mono, monospace" fontWeight="700">
              {Math.round(hud.iasKts)} KT
            </text>
            <rect x="459" y="182" width="84" height="34" rx="4" fill="rgba(6, 12, 20, 0.55)" stroke="#34d399" strokeWidth="1.5" />
            <text x="501" y="204" textAnchor="middle" fill="#34d399" fontSize="15" fontFamily="JetBrains Mono, monospace" fontWeight="700">
              {Math.round(hud.altitudeFt)} FT
            </text>
            <text x="501" y="232" textAnchor="middle" fill="#34d399" fontSize="11" fontFamily="JetBrains Mono, monospace" fontWeight="600">
              V/S {hud.vsFpm >= 0 ? '+' : ''}{Math.round(hud.vsFpm / 50) * 50}
            </text>
            <text x="300" y="340" textAnchor="middle" fill="#34d399" fontSize="14" fontFamily="JetBrains Mono, monospace" fontWeight="700">
              HDG {String(Math.round(hud.headingDeg) % 360).padStart(3, '0')}° · AOA {hud.aoaDeg.toFixed(1)}°
            </text>
          </svg>
        </div>
      )}

      {/* Minimal Top Bar: Flight Strip + Left-Top Minimap + Menu/Weather/Audio Actions */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col items-start gap-2 min-w-0 max-w-full">
          {/* Telemetry Pill-Free Strip */}
          <div
            className="pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-white/12 px-3.5 py-2 text-xs font-mono-tabular max-w-full"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.86)' }}
          >
            <span className="font-display font-bold text-white whitespace-nowrap">
              {hud.flightNumber} · {aircraftSpec.id}
            </span>
            <span className="text-sky-400 font-semibold whitespace-nowrap">IAS {speedDisp}</span>
            <span className="text-emerald-400 font-semibold whitespace-nowrap">ALT {altDisp}</span>
            <span className="text-slate-200 whitespace-nowrap">
              HDG {String(Math.round(hud.headingDeg) % 360).padStart(3, '0')}°
            </span>
            <span className="hidden sm:inline text-slate-300 whitespace-nowrap">
              V/S {hud.vsFpm >= 0 ? '+' : ''}{Math.round(hud.vsFpm)}
            </span>
            <span className="hidden md:inline text-slate-400 whitespace-nowrap">
              {hud.arrivalIcao} {hud.distanceToDestNm.toFixed(1)} NM
            </span>
            <span className="hidden lg:inline text-amber-300 whitespace-nowrap border-l border-white/15 pl-3">
              {hud.fmaThrustMode} · {hud.fmaVertMode} · {hud.fmaLatMode}
            </span>
          </div>

          {/* Top-Left 2D Minimap Overlay */}
          <FlightMinimap
            stateRef={stateRef}
            depAirport={depAirport}
            arrAirport={arrAirport}
            schedule={config.schedule}
            tilesEnabled={settings.terrainTilesEnabled}
            uiScale={settings.uiScale}
            language={settings.language}
          />
        </div>

        {/* Top-Right Compact Actions */}
        <div
          className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 rounded-lg border border-white/12 p-1 max-w-full"
          style={{ backgroundColor: 'rgba(9, 13, 22, 0.86)' }}
        >
          {/* Quick Weather Cycle */}
          <div className="flex items-center gap-1 px-1.5">
            <CloudSun className="h-3.5 w-3.5 text-sky-400 shrink-0" />
            <select
              value={activeWeatherPreset}
              onChange={(e) => handleChangeWeatherPreset(e.target.value as WeatherPreset)}
              aria-label={t.weatherSelectAria}
              className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value={WeatherPreset.LIVE} className="bg-slate-900">{t.weatherShort[WeatherPreset.LIVE]}</option>
              <option value={WeatherPreset.CLEAR} className="bg-slate-900">{t.weatherShort[WeatherPreset.CLEAR]}</option>
              <option value={WeatherPreset.SCATTERED} className="bg-slate-900">{t.weatherShort[WeatherPreset.SCATTERED]}</option>
              <option value={WeatherPreset.RAIN} className="bg-slate-900">{t.weatherShort[WeatherPreset.RAIN]}</option>
              <option value={WeatherPreset.STORM} className="bg-slate-900">{t.weatherShort[WeatherPreset.STORM]}</option>
              <option value={WeatherPreset.FOG} className="bg-slate-900">{t.weatherShort[WeatherPreset.FOG]}</option>
              <option value={WeatherPreset.SUNSET} className="bg-slate-900">{t.weatherShort[WeatherPreset.SUNSET]}</option>
              <option value={WeatherPreset.NIGHT} className="bg-slate-900">{t.weatherShort[WeatherPreset.NIGHT]}</option>
            </select>
          </div>

          <button
            onClick={() => {
              ensureAudioStarted();
              setAudioMuted((m) => !m);
            }}
            title={t.toggleAudio}
            className="flex h-8 w-8 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            {audioMuted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            onClick={() => setTouchMode((tm) => !tm)}
            title={t.toggleTouch}
            className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${
              touchMode ? 'bg-sky-500/20 text-sky-400' : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Smartphone className="h-4 w-4" />
          </button>

          <button
            onClick={() => void toggleFullscreen()}
            title={isFullscreen ? t.exitFullscreenHint : t.fullscreenHint}
            className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${
              isFullscreen ? 'bg-sky-500/20 text-sky-400' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>

          {onChangeSettings && (
            <div className="relative">
              <button
                onClick={() => setUiScaleOpen((o) => !o)}
                title={t.uiScaleTitle}
                className={`flex h-8 items-center gap-1 rounded px-1.5 text-[11px] font-mono-tabular cursor-pointer ${
                  uiScaleOpen
                    ? 'bg-sky-500/20 text-sky-400'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Scaling className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{Math.round(settings.uiScale * 100)}%</span>
              </button>

              {uiScaleOpen && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute right-0 top-10 z-30 w-56 rounded-xl border border-white/15 p-3 shadow-2xl space-y-2.5"
                  style={{ backgroundColor: 'rgba(9, 13, 22, 0.96)' }}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">{t.uiScaleLabel}</span>
                    <span className="font-mono-tabular text-sky-400 font-semibold">
                      {Math.round(settings.uiScale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1.3}
                    step={0.05}
                    value={Math.min(1.3, settings.uiScale)}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, uiScale: Number(e.target.value) })
                    }
                    aria-label={t.uiScaleLabel}
                    className="w-full accent-sky-500 cursor-pointer"
                  />
                  <div className="grid grid-cols-4 gap-1">
                    {[0.8, 1.0, 1.15, 1.3].map((val) => (
                      <button
                        key={val}
                        onClick={() => onChangeSettings({ ...settings, uiScale: val })}
                        className={`rounded py-1 text-[10px] font-mono-tabular font-semibold cursor-pointer ${
                          Math.abs(settings.uiScale - val) < 0.025
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        {Math.round(val * 100)}%
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            onClick={onOpenSettings}
            title={t.settingsTitle}
            className="flex h-8 w-8 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            onClick={onExitToMenu}
            title={t.menuTitle}
            className="flex h-8 items-center gap-1.5 rounded px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <Home className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t.menuBtn}</span>
          </button>
        </div>
      </div>

      {/* Warning Alerts & Cockpit Hover Tooltip */}
      <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5">
        {hud.stallWarning && (
          <div className="rounded bg-rose-600/95 px-3 py-1 text-xs font-mono-tabular font-bold text-white">
            {t.stallAlert}
          </div>
        )}
        {hud.overspeedWarning && (
          <div className="rounded bg-amber-600/95 px-3 py-1 text-xs font-mono-tabular font-bold text-white">
            {t.overspeedAlert}
          </div>
        )}
        {hud.autolandPhase !== 'NONE' && (
          <div
            className="rounded border border-amber-400/50 px-3 py-1 text-xs font-mono-tabular font-bold text-amber-300"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.9)' }}
          >
            AUTOLAND CAT III · {hud.autolandPhase === 'LOC_GS' ? 'LOC + G/S LOCKED' : hud.autolandPhase}
          </div>
        )}
        {hud.lastTouchdownFpm !== null && hud.onGround && (
          <div
            className="rounded border border-white/15 px-3 py-1 text-xs font-mono-tabular text-emerald-300"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.88)' }}
          >
            {t.landingFpm} {hud.lastTouchdownFpm} fpm
          </div>
        )}
        {hoveredControlLabel && cameraMode === CameraMode.COCKPIT && (
          <div
            className="rounded border border-sky-400/50 px-3 py-1 text-xs font-medium text-sky-200"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.92)' }}
          >
            {t.clickHint} {hoveredControlLabel}
          </div>
        )}
      </div>

      {/* Mobile / Touch Virtual Flight Stick, Rudder & Throttle */}
      {touchMode && (
        <TouchFlightControls
          throttle={hud.throttle}
          rudder={hud.rudder}
          language={settings.language}
          onStickChange={(pitch, roll) => {
            touchStickRef.current = { pitch, roll };
          }}
          onThrottleChange={(val) => {
            ensureAudioStarted();
            stateRef.current.throttle = val;
          }}
          onRudderChange={(val) => {
            touchRudderRef.current = val;
            if (val === 0) stateRef.current.rudderInput = 0;
          }}
        />
      )}

      {/* Collapsible Bottom Control Dock (Zero Center Occlusion) */}
      <div
        className="fixed bottom-3 left-1/2 z-20 flex flex-col items-center transition-transform duration-200"
        style={{
          transform: dockCollapsed
            ? 'translate(-50%, calc(100% - 1.875rem))'
            : 'translate(-50%, 0)',
          maxWidth: 'min(960px, 95vw)',
        }}
      >
        <button
          onClick={() => setDockCollapsed((c) => !c)}
          className="flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/15 px-3.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
          style={{ backgroundColor: 'rgba(9, 13, 22, 0.9)' }}
        >
          {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          <span>{dockCollapsed ? t.showDock : t.collapseDock}</span>
        </button>

        <div
          className="w-full max-h-[42vh] overflow-y-auto custom-scroll rounded-xl border border-white/15 px-3 py-2.5 flex flex-wrap items-center justify-center gap-2 sm:gap-3 shadow-2xl"
          style={{ backgroundColor: 'rgba(9, 13, 22, 0.92)' }}
        >
          {/* Camera Mode Switcher */}
          <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-1 border border-slate-800">
            <Camera className="h-3.5 w-3.5 text-sky-400 mx-1 hidden sm:block" />
            {(
              [
                [CameraMode.COCKPIT, t.camCockpit],
                [CameraMode.FIRST_PERSON, t.camFirstPerson],
                [CameraMode.THIRD_PERSON, t.camThirdPerson],
                [CameraMode.FREE_EXTERIOR, t.camFree],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                onClick={() => {
                  lookOffsetsRef.current = { yaw: 0, pitch: 0 };
                  setCameraMode(m);
                }}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer min-h-[34px] ${
                  cameraMode === m ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Cockpit Sub-views when in Cockpit mode */}
          {cameraMode === CameraMode.COCKPIT && (
            <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-1 border border-slate-800">
              {(
                [
                  [CockpitSubView.MAIN, t.subMain],
                  [CockpitSubView.FIRST_OFFICER, t.subFirstOfficer],
                  [CockpitSubView.PEDESTAL, t.subPedestal],
                  [CockpitSubView.OVERHEAD, t.subOverhead],
                  [CockpitSubView.WING_LEFT, t.subWing],
                ] as const
              ).map(([sv, label]) => (
                <button
                  key={sv}
                  onClick={() => {
                    lookOffsetsRef.current = { yaw: 0, pitch: 0 };
                    setCockpitSubView(sv);
                  }}
                  className={`rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                    cockpitSubView === sv
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                onClick={() => (lookOffsetsRef.current = { yaw: 0, pitch: 0 })}
                title={t.resetView}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Quick Flight Systems Controls */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <div className="flex items-center gap-1.5 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1">
              <span className="text-[11px] font-mono-tabular text-slate-400">THR</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={hud.throttle}
                onChange={(e) => {
                  ensureAudioStarted();
                  stateRef.current.throttle = Number(e.target.value);
                }}
                className="w-16 sm:w-20 accent-sky-500 cursor-pointer"
              />
              <span className="text-[11px] font-mono-tabular text-sky-400 w-8 text-right">
                {Math.round(hud.throttle * 100)}%
              </span>
            </div>

            <RudderControlBar
              compact
              value={hud.rudder}
              language={settings.language}
              onChange={(val) => {
                dockRudderRef.current = val;
                if (val === 0) stateRef.current.rudderInput = 0;
              }}
            />

            <button
              onClick={() => handleCockpitControlAction('GEAR_LEVER')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular font-semibold cursor-pointer min-h-[34px] ${
                hud.gearDown
                  ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-300'
                  : 'bg-slate-800 text-slate-300 border border-slate-700'
              }`}
            >
              GEAR {hud.gearDown ? 'DN' : 'UP'}
            </button>

            <button
              onClick={() => handleCockpitControlAction('FLAPS_LEVER')}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-mono-tabular font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer min-h-[34px]"
            >
              FLAPS {['0', '1', '2', '3', 'FULL'][hud.flapsDetent]}
            </button>

            <button
              onClick={() => handleCockpitControlAction('PARKING_BRAKE')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular font-semibold cursor-pointer min-h-[34px] ${
                hud.parkingBrake
                  ? 'bg-amber-500/20 border border-amber-500/50 text-amber-300'
                  : 'bg-slate-800 text-slate-300 border border-slate-700'
              }`}
            >
              BRK
            </button>

            <button
              onClick={() => handleCockpitControlAction('AP_MASTER')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular font-semibold cursor-pointer min-h-[34px] ${
                hud.apMaster
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 border border-slate-700'
              }`}
            >
              AP1
            </button>

            <button
              onClick={() => handleCockpitControlAction('AP_LNAV')}
              className={`rounded-lg px-2 py-1.5 text-xs font-mono-tabular font-semibold cursor-pointer min-h-[34px] ${
                hud.apLnav
                  ? 'bg-fuchsia-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 border border-slate-700'
              }`}
            >
              LNAV
            </button>

            <button
              onClick={() => handleCockpitControlAction('AP_VNAV')}
              className={`rounded-lg px-2 py-1.5 text-xs font-mono-tabular font-semibold cursor-pointer min-h-[34px] ${
                hud.apVnav
                  ? 'bg-fuchsia-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 border border-slate-700'
              }`}
            >
              VNAV
            </button>

            <button
              onClick={() => handleCockpitControlAction('AP_APP')}
              className={`rounded-lg px-2 py-1.5 text-xs font-mono-tabular font-semibold cursor-pointer min-h-[34px] ${
                hud.apApproach
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300 border border-slate-700'
              }`}
            >
              APP
            </button>

            <button
              onClick={() => setMcduModalOpen(true)}
              title={t.mcduTitle}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer min-h-[34px] whitespace-nowrap ${
                hud.execPending
                  ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  : 'bg-slate-800 border border-cyan-500/40 text-cyan-300 hover:bg-slate-700'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              <span>{aircraftSpec.manufacturer === 'Boeing' ? 'FMC CDU' : 'MCDU'}</span>
            </button>

            <button
              onClick={() => setTechModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer min-h-[34px] whitespace-nowrap"
            >
              <Gauge className="h-3.5 w-3.5" />
              <span>PFD / ND</span>
            </button>
          </div>
        </div>
      </div>

      {/* Enlarged Technical Panels & FCU Autopilot Modal */}
      {techModalOpen && (
        <TechnicalCockpitModal
          stateRef={stateRef}
          aircraft={aircraftSpec}
          depAirport={depAirport}
          arrAirport={arrAirport}
          schedule={config.schedule}
          weather={weatherRef.current}
          language={settings.language}
          onUpdateState={mutateFlightState}
          onOpenMcdu={() => {
            setTechModalOpen(false);
            setMcduModalOpen(true);
          }}
          onClose={() => setTechModalOpen(false)}
        />
      )}

      {/* Flight Management System (MCDU / FMC CDU) Modal */}
      {mcduModalOpen && (
        <FmsMcduModal
          stateRef={stateRef}
          aircraft={aircraftSpec}
          weather={weatherRef.current}
          language={settings.language}
          onUpdateState={mutateFlightState}
          onClose={() => setMcduModalOpen(false)}
        />
      )}
    </div>
  );
}
