import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  CloudSun,
  Compass,
  Gauge,
  Home,
  Maximize2,
  Minimize2,
  Monitor,
  RotateCcw,
  Scaling,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { FlightAudioEngine } from '../audio/FlightAudioEngine';
import {
  AIRCRAFT_FLEET,
  AIRPORT_MAP,
  AIRPORTS,
  resolveAirportWithRunway,
} from '../data/aviationData';
import { getTranslations } from '../i18n/translations';
import {
  buildCustomWeather,
  CustomWeatherParams,
  extractCustomParams,
  getPresetWeather,
} from '../services/weatherService';
import { buildAircraftModel } from '../sim/AircraftModelBuilder';
import {
  createAvionicsTextures,
  renderB787OutboardMfd,
  renderECAM,
  renderEcamControlPanelTexture,
  renderEfbChart,
  renderFcuGlareshield,
  renderLowerECAM,
  renderMcduMiniScreen,
  renderND,
  renderOverheadPanelMap,
  renderPFD,
  renderStandbyISFD,
  renderTcpPanel,
  triggerEcamButton,
} from '../sim/cockpit/AvionicsDisplayRenderer';
import {
  buildInteractiveCockpit,
  getCockpitOrigin,
} from '../sim/cockpit/InteractiveCockpitBuilder';
import {
  createFixedPhysicsAccumulator,
  detectSimulationPerformanceProfile,
} from '../sim/AerodynamicsSystem';
import {
  computePneumaticDuctPsi,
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
  FlightPhaseStart,
  FlightState,
  SimulatorSettings,
  WeatherData,
  WeatherPreset,
} from '../types/aviation';
import { CustomWeatherModal } from './CustomWeatherPanel';
import { EcamPanelModal } from './EcamPanelModal';
import { FlightLaunchConfig } from './FlightSetupScreen';
import { FlightMinimap } from './FlightMinimap';
import { FmsMcduModal } from './FmsMcduModal';
import { RudderControlBar } from './RudderControlBar';
import { ScreenshotEditorModal, ScreenshotSnapshot } from './ScreenshotEditorModal';
import { TechnicalCockpitModal } from './TechnicalCockpitModal';
import { TouchFlightControls } from './TouchFlightControls';

interface FlightSimulatorViewProps {
  config: FlightLaunchConfig;
  settings: SimulatorSettings;
  onChangeSettings?: (next: SimulatorSettings) => void;
  onOpenSettings: () => void;
  onExitToMenu: () => void;
}

const STARTUP_DISMISSED_STORAGE_KEY = 'aerohorizon_startup_guide_dismissed_v1';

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
  const isAirbusEcam = aircraftSpec.id === AircraftId.A320 || aircraftSpec.id === AircraftId.A321;
  const defaultCockpitFov = 68;
  const livery = aircraftSpec.liveries[config.liveryIndex % aircraftSpec.liveries.length];
  const depAirport = resolveAirportWithRunway(
    AIRPORT_MAP[config.departureIcao] ?? AIRPORTS[0],
    config.departureRunway ?? config.schedule.departureRunway,
  );
  const arrAirport = resolveAirportWithRunway(
    AIRPORT_MAP[config.arrivalIcao] ?? AIRPORTS[1],
    config.arrivalRunway ?? config.schedule.arrivalRunway,
  );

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

  const [cockpitSubView, setCockpitSubView] = useState<CockpitSubView>(() =>
    config.phase === FlightPhaseStart.COLD_DARK ? CockpitSubView.OVERHEAD : CockpitSubView.MAIN,
  );
  const cockpitSubViewRef = useRef<CockpitSubView>(cockpitSubView);
  cockpitSubViewRef.current = cockpitSubView;

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [techModalOpen, setTechModalOpen] = useState(false);
  const [mcduModalOpen, setMcduModalOpen] = useState(false);
  const mcduModalOpenRef = useRef(false);
  mcduModalOpenRef.current = mcduModalOpen;
  const [ecamModalOpen, setEcamModalOpen] = useState(false);
  const ecamModalOpenRef = useRef(false);
  ecamModalOpenRef.current = ecamModalOpen;
  const [capturedSnapshot, setCapturedSnapshot] = useState<ScreenshotSnapshot | null>(null);
  const screenshotOpenRef = useRef(false);
  screenshotOpenRef.current = capturedSnapshot !== null;
  const [shutterFlash, setShutterFlash] = useState(false);
  const pendingScreenshotRef = useRef<(() => void) | null>(null);
  const [hoveredControlLabel, setHoveredControlLabel] = useState<string | null>(null);
  const [activeWeatherPreset, setActiveWeatherPreset] = useState<WeatherPreset>(config.weather.preset);
  const [customWeatherModalOpen, setCustomWeatherModalOpen] = useState(false);
  const customWeatherModalOpenRef = useRef(false);
  customWeatherModalOpenRef.current = customWeatherModalOpen;
  const [customWeatherParams, setCustomWeatherParams] = useState<CustomWeatherParams>(() =>
    extractCustomParams(config.weather),
  );
  const [contextLost, setContextLost] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [touchMode, setTouchMode] = useState(() =>
    typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0),
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [uiScaleOpen, setUiScaleOpen] = useState(false);
  const [startupGuideDismissed, setStartupGuideDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STARTUP_DISMISSED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [startedFromColdDark] = useState(() => config.phase === FlightPhaseStart.COLD_DARK);
  const [startupGuideOpen, setStartupGuideOpen] = useState(
    () => config.phase === FlightPhaseStart.COLD_DARK,
  );
  const [startupNotice, setStartupNotice] = useState<{
    kind: 'warn' | 'info';
    message: string;
  } | null>(null);
  const startupNoticeTimerRef = useRef<number | null>(null);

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
    avionicsOn: stateRef.current.avionicsOn,
    apuMasterOn: stateRef.current.apuMasterOn,
    apuStartSwitch: stateRef.current.apuStartSwitch,
    apuAvail: stateRef.current.apuAvail,
    apuN1: stateRef.current.apuN1,
    apuBleedOn: stateRef.current.apuBleedOn,
    crossBleedOpen: stateRef.current.crossBleedOpen,
    packsOn: stateRef.current.packsOn,
    fuelPumpsOn: stateRef.current.fuelPumpsOn,
    eng1StarterOn: stateRef.current.eng1StarterOn,
    eng2StarterOn: stateRef.current.eng2StarterOn,
    eng1FuelOpen: stateRef.current.eng1FuelOpen,
    eng2FuelOpen: stateRef.current.eng2FuelOpen,
    eng1N2: stateRef.current.eng1N2,
    eng2N2: stateRef.current.eng2N2,
    ductPressurePsi: stateRef.current.ductPressurePsi,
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
  const cockpitZoomFovRef = useRef<number>(defaultCockpitFov);
  cockpitZoomFovRef.current = cockpitZoomFovRef.current || defaultCockpitFov;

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
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      if (startupNoticeTimerRef.current !== null) {
        window.clearTimeout(startupNoticeTimerRef.current);
      }
    };
  }, []);

  const showStartupNotice = useCallback((kind: 'warn' | 'info', message: string) => {
    setStartupNotice({ kind, message });
    if (startupNoticeTimerRef.current !== null) {
      window.clearTimeout(startupNoticeTimerRef.current);
    }
    startupNoticeTimerRef.current = window.setTimeout(() => {
      setStartupNotice(null);
      startupNoticeTimerRef.current = null;
    }, 4500);
  }, []);

  const ensureAudioStarted = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new FlightAudioEngine();
    }
    audioRef.current.init();
  }, []);

  const handleDismissStartupPermanently = useCallback(() => {
    try {
      localStorage.setItem(STARTUP_DISMISSED_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
    setStartupGuideDismissed(true);
    setStartupGuideOpen(false);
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
      const st = getTranslations(settingsRef.current.language).sim.startup;

      switch (id) {
        case 'BAT_MASTER':
          s.batteryOn = !s.batteryOn;
          if (!s.batteryOn) {
            s.apuStartSwitch = false;
            s.apuMasterOn = false;
            if (!s.eng1Running && !s.eng2Running) s.avionicsOn = false;
          }
          break;
        case 'AVIONICS_MASTER':
          if (!s.batteryOn && !s.eng1Running && !s.eng2Running) {
            showStartupNotice('warn', st.needBattery);
            return;
          }
          s.avionicsOn = !s.avionicsOn;
          break;
        case 'FUEL_PUMPS':
          if (!s.batteryOn) {
            showStartupNotice('warn', st.needBattery);
            return;
          }
          s.fuelPumpsOn = !s.fuelPumpsOn;
          break;
        case 'APU_MASTER':
          if (!s.batteryOn) {
            showStartupNotice('warn', st.needBatteryForApu);
            return;
          }
          s.apuMasterOn = !s.apuMasterOn;
          if (!s.apuMasterOn) {
            s.apuStartSwitch = false;
          }
          break;
        case 'APU_START':
          if (!s.batteryOn || !s.apuMasterOn) {
            showStartupNotice('warn', st.needApuMasterForStart);
            return;
          }
          s.apuStartSwitch = !s.apuStartSwitch;
          if (s.apuStartSwitch && !s.apuAvail) {
            showStartupNotice('info', st.apuStarting);
          }
          break;
        case 'APU_BLEED':
          if (!s.batteryOn) {
            showStartupNotice('warn', st.needBattery);
            return;
          }
          s.apuBleedOn = !s.apuBleedOn;
          if (s.apuBleedOn && !s.apuAvail) {
            showStartupNotice('info', st.waitApuAvail);
          }
          break;
        case 'CROSS_BLEED':
          if (!s.batteryOn) {
            showStartupNotice('warn', st.needBattery);
            return;
          }
          s.crossBleedOpen = !s.crossBleedOpen;
          break;
        case 'PACKS_MASTER':
          if (!s.batteryOn) {
            showStartupNotice('warn', st.needBattery);
            return;
          }
          s.packsOn = !s.packsOn;
          break;
        case 'ENG1_START': {
          if (s.eng1StarterOn) {
            s.eng1StarterOn = false;
            break;
          }
          if (s.eng1Running) {
            showStartupNotice('info', st.engAlreadyRunning(1));
            return;
          }
          if (!s.batteryOn) {
            showStartupNotice('warn', st.needBattery);
            return;
          }
          const duct = computePneumaticDuctPsi(s);
          if (duct.leftPsi < 24) {
            if (!s.apuAvail && !s.eng2Running) {
              showStartupNotice('warn', st.needBleedSource);
            } else if (s.apuAvail && !s.apuBleedOn && !s.eng2Running) {
              showStartupNotice('warn', st.needApuBleed);
            } else if (s.eng2Running && !s.apuBleedOn && !s.crossBleedOpen) {
              showStartupNotice('warn', st.needCrossBleed);
            } else if (s.packsOn) {
              showStartupNotice('warn', st.needPacksOff);
            } else {
              showStartupNotice('warn', st.needBleedSource);
            }
            return;
          }
          s.eng1StarterOn = true;
          showStartupNotice('info', st.crankingEng(1));
          break;
        }
        case 'ENG2_START': {
          if (s.eng2StarterOn) {
            s.eng2StarterOn = false;
            break;
          }
          if (s.eng2Running) {
            showStartupNotice('info', st.engAlreadyRunning(2));
            return;
          }
          if (!s.batteryOn) {
            showStartupNotice('warn', st.needBattery);
            return;
          }
          const duct = computePneumaticDuctPsi(s);
          if (duct.rightPsi < 24) {
            if (!s.apuAvail && !s.eng1Running) {
              showStartupNotice('warn', st.needBleedSource);
            } else if (s.apuAvail && !s.apuBleedOn) {
              showStartupNotice('warn', st.needApuBleed);
            } else if (!s.crossBleedOpen) {
              showStartupNotice('warn', st.needCrossBleed);
            } else if (s.packsOn) {
              showStartupNotice('warn', st.needPacksOff);
            } else {
              showStartupNotice('warn', st.needBleedSource);
            }
            return;
          }
          s.eng2StarterOn = true;
          showStartupNotice('info', st.crankingEng(2));
          break;
        }
        case 'ENG1_MASTER':
          if (s.eng1FuelOpen) {
            s.eng1FuelOpen = false;
            s.eng1Running = false;
          } else {
            if (!s.fuelPumpsOn) {
              showStartupNotice('warn', st.needFuelPumps);
              return;
            }
            if (!s.eng1StarterOn || s.eng1N2 < 18) {
              showStartupNotice('warn', st.needStarterAndN2(1, Math.round(s.eng1N2)));
              return;
            }
            s.eng1FuelOpen = true;
            showStartupNotice('info', st.ignitingEng(1));
          }
          break;
        case 'ENG2_MASTER':
          if (s.eng2FuelOpen) {
            s.eng2FuelOpen = false;
            s.eng2Running = false;
          } else {
            if (!s.fuelPumpsOn) {
              showStartupNotice('warn', st.needFuelPumps);
              return;
            }
            if (!s.eng2StarterOn || s.eng2N2 < 18) {
              showStartupNotice('warn', st.needStarterAndN2(2, Math.round(s.eng2N2)));
              return;
            }
            s.eng2FuelOpen = true;
            showStartupNotice('info', st.ignitingEng(2));
          }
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
        case 'OPEN_ECAM':
          if (isAirbusEcam) setEcamModalOpen(true);
          break;
        case 'ECAM_TO_CONFIG':
          triggerEcamButton(s, 'TO_CONFIG');
          break;
        case 'ECAM_EMER_CANC':
          triggerEcamButton(s, 'EMER_CANC');
          break;
        case 'ECAM_ENG':
          triggerEcamButton(s, 'ENG');
          break;
        case 'ECAM_BLEED':
          triggerEcamButton(s, 'BLEED');
          break;
        case 'ECAM_PRESS':
          triggerEcamButton(s, 'PRESS');
          break;
        case 'ECAM_ELEC':
          triggerEcamButton(s, 'ELEC');
          break;
        case 'ECAM_HYD':
          triggerEcamButton(s, 'HYD');
          break;
        case 'ECAM_FUEL':
          triggerEcamButton(s, 'FUEL');
          break;
        case 'ECAM_APU':
          triggerEcamButton(s, 'APU');
          break;
        case 'ECAM_COND':
          triggerEcamButton(s, 'COND');
          break;
        case 'ECAM_DOOR':
          triggerEcamButton(s, 'DOOR');
          break;
        case 'ECAM_WHEEL':
          triggerEcamButton(s, 'WHEEL');
          break;
        case 'ECAM_F_CTL':
          triggerEcamButton(s, 'F_CTL');
          break;
        case 'ECAM_ALL':
          triggerEcamButton(s, 'ALL');
          break;
        case 'ECAM_STS':
          triggerEcamButton(s, 'STS');
          break;
        case 'ECAM_RCL':
          triggerEcamButton(s, 'RCL');
          break;
        case 'ECAM_CLR':
          triggerEcamButton(s, 'CLR');
          break;
        case 'ECAM_UPPER_BRT':
          triggerEcamButton(s, 'UPPER_BRT');
          break;
        case 'ECAM_LOWER_BRT':
          triggerEcamButton(s, 'LOWER_BRT');
          break;
      }
      audioRef.current?.playSwitchClick(settingsRef.current.alertsVolume);
    },
    [ensureAudioStarted, isAirbusEcam, showStartupNotice],
  );

  // Switch live weather preset mid-flight
  const handleChangeWeatherPreset = (preset: WeatherPreset) => {
    if (preset === WeatherPreset.CUSTOM) {
      const nextParams =
        activeWeatherPreset === WeatherPreset.CUSTOM
          ? customWeatherParams
          : extractCustomParams(weatherRef.current);
      setCustomWeatherParams(nextParams);
      setActiveWeatherPreset(WeatherPreset.CUSTOM);
      weatherRef.current = buildCustomWeather(nextParams, depAirport, settings.language);
      setCustomWeatherModalOpen(true);
      return;
    }
    setActiveWeatherPreset(preset);
    if (preset === WeatherPreset.LIVE) {
      weatherRef.current = config.weather;
    } else {
      weatherRef.current = getPresetWeather(preset, depAirport, settings.language);
    }
  };

  const handleOpenCustomWeather = () => {
    const nextParams =
      activeWeatherPreset === WeatherPreset.CUSTOM
        ? customWeatherParams
        : extractCustomParams(weatherRef.current);
    setCustomWeatherParams(nextParams);
    setActiveWeatherPreset(WeatherPreset.CUSTOM);
    weatherRef.current = buildCustomWeather(nextParams, depAirport, settings.language);
    setCustomWeatherModalOpen(true);
  };

  const handleUpdateCustomWeather = (next: CustomWeatherParams) => {
    setCustomWeatherParams(next);
    setActiveWeatherPreset(WeatherPreset.CUSTOM);
    weatherRef.current = buildCustomWeather(next, depAirport, settings.language);
  };

  const handleResetCustomWeather = () => {
    const base = extractCustomParams(getPresetWeather(WeatherPreset.CUSTOM, depAirport, settings.language));
    setCustomWeatherParams(base);
    setActiveWeatherPreset(WeatherPreset.CUSTOM);
    weatherRef.current = buildCustomWeather(base, depAirport, settings.language);
  };

  const handleCaptureScreenshot = useCallback(() => {
    ensureAudioStarted();
    audioRef.current?.playSwitchClick(settingsRef.current.alertsVolume);
    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 160);
    pendingScreenshotRef.current = () => {
      const canvasEl = mountRef.current?.querySelector('canvas');
      if (!canvasEl) return;
      const s = stateRef.current;
      const now = new Date();
      const hh = String(now.getUTCHours()).padStart(2, '0');
      const mm = String(now.getUTCMinutes()).padStart(2, '0');
      setCapturedSnapshot({
        dataUrl: canvasEl.toDataURL('image/png'),
        width: canvasEl.width || window.innerWidth,
        height: canvasEl.height || window.innerHeight,
        flightNumber: s.fms.flightNumber || config.schedule.callsign,
        aircraftLabel: aircraftSpec.name,
        aircraftId: aircraftSpec.id,
        depIcao: s.fms.departureIcao || depAirport.icao,
        arrIcao: s.fms.arrivalIcao || arrAirport.icao,
        altitudeFt: s.altitudeFt,
        iasKts: s.iasKts,
        headingDeg: (((s.heading * 180) / Math.PI) % 360 + 360) % 360,
        capturedAt: `${hh}:${mm}Z`,
      });
    };
  }, [aircraftSpec.id, aircraftSpec.name, arrAirport.icao, config.schedule.callsign, depAirport.icao, ensureAudioStarted]);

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
    const perfProfile = detectSimulationPerformanceProfile(
      isSoftwareGl,
      settingsRef.current.graphicsQuality,
    );

    const renderer = new THREE.WebGLRenderer({
      antialias: perfProfile.tier === 'desktop_high',
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, perfProfile.maxPixelRatio));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = perfProfile.tier !== 'software_fallback';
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
    const weatherVisuals = createWeatherVisuals(
      scene,
      isSoftwareGl,
      settingsRef.current.cloudDensity,
      perfProfile.shadowMapSize,
    );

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
      if (
        mcduModalOpenRef.current ||
        ecamModalOpenRef.current ||
        screenshotOpenRef.current ||
        customWeatherModalOpenRef.current
      ) {
        return;
      }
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
        cockpitZoomFovRef.current = defaultCockpitFov;
        setCameraMode(CameraMode.COCKPIT);
        setCockpitSubView(CockpitSubView.MAIN);
      } else if (e.code === 'Digit2') setCameraMode(CameraMode.FIRST_PERSON);
      else if (e.code === 'Digit3') setCameraMode(CameraMode.THIRD_PERSON);
      else if (e.code === 'Digit4') setCameraMode(CameraMode.FREE_EXTERIOR);
      else if (e.code === 'Digit5') {
        lookOffsetsRef.current = { yaw: 0, pitch: 0 };
        cockpitZoomFovRef.current = defaultCockpitFov;
        setCameraMode(CameraMode.COCKPIT);
        setCockpitSubView(CockpitSubView.FIRST_OFFICER);
      } else if (e.code === 'KeyR') {
        lookOffsetsRef.current = { yaw: 0, pitch: 0 };
        cockpitZoomFovRef.current = defaultCockpitFov;
      }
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
    const activePointerIds = new Set<number>();
    let pinchLastDist: number | null = null;

    const updatePointerNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      ensureAudioStarted();
      activePointerIds.add(e.pointerId);
      pointerDownPos = { x: e.clientX, y: e.clientY };
      lastPointerPos = { x: e.clientX, y: e.clientY };
      if (activePointerIds.size >= 2) {
        isDraggingLook = false;
        return;
      }
      if (cameraModeRef.current !== CameraMode.FREE_EXTERIOR) {
        isDraggingLook = true;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activePointerIds.size >= 2) {
        isDraggingLook = false;
        return;
      }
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
      const wasMultiTouch = activePointerIds.size >= 2;
      activePointerIds.delete(e.pointerId);
      isDraggingLook = false;
      if (wasMultiTouch) return;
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

    const onPointerCancel = (e: PointerEvent) => {
      activePointerIds.delete(e.pointerId);
      if (activePointerIds.size === 0) isDraggingLook = false;
    };

    const onWheel = (e: WheelEvent) => {
      if (cameraModeRef.current !== CameraMode.COCKPIT) return;
      e.preventDefault();
      const clampedDelta = Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120);
      cockpitZoomFovRef.current = THREE.MathUtils.clamp(
        cockpitZoomFovRef.current + clampedDelta * 0.045,
        18,
        88,
      );
    };

    const getTouchPinchDist = (touches: TouchList) =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (cameraModeRef.current === CameraMode.COCKPIT && e.touches.length === 2) {
        e.preventDefault();
        pinchLastDist = getTouchPinchDist(e.touches);
        isDraggingLook = false;
      } else if (e.touches.length < 2) {
        pinchLastDist = null;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (cameraModeRef.current === CameraMode.COCKPIT && e.touches.length === 2) {
        e.preventDefault();
        isDraggingLook = false;
        const dist = getTouchPinchDist(e.touches);
        if (pinchLastDist !== null) {
          const delta = dist - pinchLastDist;
          cockpitZoomFovRef.current = THREE.MathUtils.clamp(
            cockpitZoomFovRef.current - delta * 0.16,
            18,
            88,
          );
        }
        pinchLastDist = dist;
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchLastDist = null;
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('touchstart', onTouchStart, { passive: false });
    renderer.domElement.addEventListener('touchmove', onTouchMove, { passive: false });
    renderer.domElement.addEventListener('touchend', onTouchEnd);
    renderer.domElement.addEventListener('touchcancel', onTouchEnd);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let simElapsed = 0;
    let lastHudSync = 0;
    let lastAvionicsRedraw = 0;
    let prevAircraftPos = new THREE.Vector3(stateRef.current.x, stateRef.current.y, stateRef.current.z);
    const clock = new THREE.Clock();
    const physicsAccumulator = createFixedPhysicsAccumulator(
      perfProfile.fixedStepSec,
      perfProfile.maxSubStepsPerFrame,
    );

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
      const rawDt = clock.getDelta();
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      const isPaused = screenshotOpenRef.current || pendingScreenshotRef.current !== null;
      const s = stateRef.current;
      const mode = cameraModeRef.current;

      if (isPaused) {
        physicsAccumulator.reset();
        orbitControls.enabled = false;
        for (const code in keys) {
          keys[code] = false;
        }
        audioRef.current?.update(
          s,
          { ...settingsRef.current, masterVolume: 0, alertsVolume: 0 },
          mode === CameraMode.COCKPIT,
          simElapsed,
        );
      } else {
        simElapsed += dt;
        const elapsed = simElapsed;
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

        // Step Aerodynamics & Autopilot with deterministic fixed-timestep substeps
        physicsAccumulator.step(rawDt, (fixedDt) => {
          stepFlightPhysics(
            s,
            aircraftSpec,
            weatherRef.current,
            depAirport,
            arrAirport,
            config.schedule,
            terrain.getGroundHeightM,
            fixedDt,
          );
        });

        // Update Terrain Satellite Tiles around live lat/lon
        terrain.updateTerrainAroundAircraft(s.lat, s.lon, settingsRef.current.terrainTilesEnabled);

        // Update Aircraft Transform & Animations
        aircraftModel.root.position.set(s.x, s.y, s.z);
        _acEuler.set(s.pitch, -s.heading, -s.roll, 'YXZ');
        _acQuat.setFromEuler(_acEuler);
        aircraftModel.root.quaternion.copy(_acQuat);

        aircraftModel.updateAnimations(s, dt, elapsed);
        cockpit.updateVisuals(s, dt);

        // Redraw 3D Cockpit Avionics Canvases at device-optimal cadence (~15Hz mobile / ~25Hz desktop)
        if (elapsed - lastAvionicsRedraw > perfProfile.avionicsIntervalSec) {
          lastAvionicsRedraw = elapsed;
          renderPFD(avionics.pfdCtx, s, aircraftSpec, weatherRef.current, arrAirport, depAirport, config.schedule);
          avionics.pfdTexture.needsUpdate = true;
          renderND(avionics.ndCtx, s, config.schedule, depAirport, arrAirport, weatherRef.current, aircraftSpec);
          avionics.ndTexture.needsUpdate = true;
          renderECAM(avionics.ecamCtx, s, aircraftSpec, config.schedule, depAirport, arrAirport, weatherRef.current);
          avionics.ecamTexture.needsUpdate = true;
          if (isAirbusEcam) {
            renderLowerECAM(avionics.ecamLowerCtx, s, aircraftSpec, weatherRef.current);
            avionics.ecamLowerTexture.needsUpdate = true;
            renderEcamControlPanelTexture(avionics.ecpCtx, s);
            avionics.ecpTexture.needsUpdate = true;
          }
          renderFcuGlareshield(avionics.fcuCtx, s, aircraftSpec);
          avionics.fcuTexture.needsUpdate = true;
          renderMcduMiniScreen(avionics.mcduCtx, s, aircraftSpec);
          avionics.mcduTexture.needsUpdate = true;
          renderStandbyISFD(avionics.standbyCtx, s);
          avionics.standbyTexture.needsUpdate = true;
          renderOverheadPanelMap(avionics.overheadCtx, s, aircraftSpec);
          avionics.overheadTexture.needsUpdate = true;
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
            renderTcpPanel(avionics.tcpCtx, s, arrAirport);
            avionics.tcpTexture.needsUpdate = true;
          }
        }

        // Update Weather Sky, Clouds, Rain, Lighting & Night Darkness
        weatherVisuals.update(weatherRef.current, s.x, s.y, s.z, dt, elapsed);
        terrain.setNightFactor(weatherVisuals.getNightFactor());

        // Camera Choreography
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
            const seatX = isB787 ? 0.49 * sw : 0.485 * sw;
            if (sub === CockpitSubView.PEDESTAL) {
              _localOffset.set(0.0, cockpitY + (isB787 ? 0.34 : 0.30), cockpitZ + (isB787 ? 0.14 : 0.12));
              _localLook.set(
                Math.sin(look.yaw) * 0.4,
                cockpitY - 0.22 + Math.sin(look.pitch) * 0.3,
                cockpitZ - (isB787 ? 0.32 : 0.34),
              );
            } else if (sub === CockpitSubView.OVERHEAD) {
              _localOffset.set(0.0, cockpitY + 0.08, cockpitZ + 0.24);
              _localLook.set(
                Math.sin(look.yaw) * 0.4,
                cockpitY + 0.84 + Math.sin(look.pitch) * 0.3,
                cockpitZ - 0.15,
              );
            } else if (sub === CockpitSubView.WING_LEFT) {
              _localOffset.set(-aircraftSpec.fuselageRadiusM * 0.9 - 0.2, cockpitY + 0.15, 2.2);
              _localLook.set(-aircraftSpec.wingspanM * 0.36, cockpitY - 0.5, 3.5);
            } else if (sub === CockpitSubView.FIRST_OFFICER) {
              // First Officer's Eye View seated above glareshield looking out over runway & FO displays
              _localOffset.set(seatX, cockpitY + (isB787 ? 0.47 : 0.49), cockpitZ + (isB787 ? 0.15 : 0.12));
              _localLook.set(
                seatX + Math.sin(look.yaw) * 6,
                cockpitY + (isB787 ? 0.24 : 0.22) + Math.sin(look.pitch) * 6,
                cockpitZ - Math.cos(look.yaw) * 6,
              );
            } else {
              // Captain's Eye View seated above glareshield looking out over runway & PFD/ND/ECAM displays
              _localOffset.set(-seatX, cockpitY + (isB787 ? 0.47 : 0.49), cockpitZ + (isB787 ? 0.15 : 0.12));
              _localLook.set(
                -seatX + Math.sin(look.yaw) * 6,
                cockpitY + (isB787 ? 0.24 : 0.22) + Math.sin(look.pitch) * 6,
                cockpitZ - Math.cos(look.yaw) * 6,
              );
            }

            _camPosTarget.copy(_localOffset).applyQuaternion(_acQuat).add(aircraftModel.root.position);
            _camLookTarget.copy(_localLook).applyQuaternion(_acQuat).add(aircraftModel.root.position);
            camera.position.copy(_camPosTarget);
            camera.up.set(0, 1, 0).applyQuaternion(_acQuat);
            camera.lookAt(_camLookTarget);
            camera.fov = THREE.MathUtils.damp(camera.fov, cockpitZoomFovRef.current, 12, dt);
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

        // Update Runway Edge, Centerline, TDZL, ALSF-2 Rabbit Strobes, Beacon & Live PAPI
        const curW = weatherRef.current;
        const visBoost = THREE.MathUtils.clamp((6 - curW.visibilityKm) / 4.5, 0, 1);
        const cloudBoost = THREE.MathUtils.clamp((curW.cloudCoverPct - 55) / 45, 0, 0.55);
        const rainBoost = curW.precipitationMm > 0.2 ? 0.35 : 0;
        terrain.updateRunwayLighting(
          weatherVisuals.getNightFactor(),
          Math.max(visBoost, cloudBoost, rainBoost),
          elapsed,
          camera.position,
        );

        // Update Procedural Web Audio
        const isInterior = mode === CameraMode.COCKPIT;
        audioRef.current?.update(
          s,
          audioMuted ? { ...settingsRef.current, masterVolume: 0 } : settingsRef.current,
          isInterior,
          elapsed,
        );

        // Sync React HUD at adaptive ~11-12Hz
        if (elapsed - lastHudSync > perfProfile.hudSyncIntervalSec) {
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
            avionicsOn: s.avionicsOn,
            apuMasterOn: s.apuMasterOn,
            apuStartSwitch: s.apuStartSwitch,
            apuAvail: s.apuAvail,
            apuN1: s.apuN1,
            apuBleedOn: s.apuBleedOn,
            crossBleedOpen: s.crossBleedOpen,
            packsOn: s.packsOn,
            fuelPumpsOn: s.fuelPumpsOn,
            eng1StarterOn: s.eng1StarterOn,
            eng2StarterOn: s.eng2StarterOn,
            eng1FuelOpen: s.eng1FuelOpen,
            eng2FuelOpen: s.eng2FuelOpen,
            eng1N2: s.eng1N2,
            eng2N2: s.eng2N2,
            ductPressurePsi: s.ductPressurePsi,
            eng1Running: s.eng1Running,
            eng2Running: s.eng2Running,
            flightNumber: s.fms.flightNumber,
            arrivalIcao: s.fms.arrivalIcao,
            execPending: s.fms.execPending,
          });
        }
      }

      renderer.render(scene, camera);
      if (pendingScreenshotRef.current) {
        const captureCb = pendingScreenshotRef.current;
        pendingScreenshotRef.current = null;
        captureCb();
      }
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
      window.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('touchstart', onTouchStart);
      renderer.domElement.removeEventListener('touchmove', onTouchMove);
      renderer.domElement.removeEventListener('touchend', onTouchEnd);
      renderer.domElement.removeEventListener('touchcancel', onTouchEnd);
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
  }, [aircraftSpec, isAirbusEcam, defaultCockpitFov, livery, depAirport, arrAirport, config.schedule, ensureAudioStarted, handleCockpitControlAction, audioMuted]);

  const isMetric = settings.units === 'metric';
  const speedDisp = isMetric ? `${Math.round(hud.iasKts * 1.852)} KM/H` : `${Math.round(hud.iasKts)} KTS`;
  const altDisp = isMetric ? `${Math.round(hud.altitudeFt * 0.3048)} M` : `${Math.round(hud.altitudeFt)} FT`;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#070b14] select-none">
      {/* Isolated WebGL Viewport Container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full touch-none" />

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
        {/* Telemetry Pill-Free Strip */}
        <div className="order-1 basis-full xl:basis-auto flex items-start min-w-0 max-w-full">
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
        </div>

        {/* Row 2 on <xl: 2D Minimap + Actions Bar side-by-side (dissolved on xl+) */}
        <div className="order-2 xl:contents w-full flex flex-wrap items-start justify-between gap-2">
          {/* Top-Left 2D Minimap Overlay */}
          <div className="order-2 xl:order-3 xl:basis-full shrink-0 flex items-start max-w-full">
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

          {/* Compact Actions Bar (Beside 2D Map on <xl, Top-Right on xl+) */}
          <div className="order-3 xl:order-2 flex-1 xl:flex-none min-w-[136px] xl:ml-auto flex justify-end">
            <div
              className="pointer-events-auto inline-flex flex-wrap items-center justify-end gap-0.5 sm:gap-1 rounded-lg border border-white/12 p-1 max-w-full"
              style={{ backgroundColor: 'rgba(9, 13, 22, 0.86)' }}
            >
              {/* Quick Weather Cycle */}
              <div className="flex items-center gap-1 px-1 sm:px-1.5 min-w-0 max-w-full">
                <CloudSun className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                <select
                  value={activeWeatherPreset}
                  onChange={(e) => handleChangeWeatherPreset(e.target.value as WeatherPreset)}
                  aria-label={t.weatherSelectAria}
                  className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer max-w-[125px] sm:max-w-none truncate"
                >
                  <option value={WeatherPreset.LIVE} className="bg-slate-900">{t.weatherShort[WeatherPreset.LIVE]}</option>
                  <option value={WeatherPreset.CLEAR} className="bg-slate-900">{t.weatherShort[WeatherPreset.CLEAR]}</option>
                  <option value={WeatherPreset.SCATTERED} className="bg-slate-900">{t.weatherShort[WeatherPreset.SCATTERED]}</option>
                  <option value={WeatherPreset.RAIN} className="bg-slate-900">{t.weatherShort[WeatherPreset.RAIN]}</option>
                  <option value={WeatherPreset.STORM} className="bg-slate-900">{t.weatherShort[WeatherPreset.STORM]}</option>
                  <option value={WeatherPreset.FOG} className="bg-slate-900">{t.weatherShort[WeatherPreset.FOG]}</option>
                  <option value={WeatherPreset.SUNSET} className="bg-slate-900">{t.weatherShort[WeatherPreset.SUNSET]}</option>
                  <option value={WeatherPreset.NIGHT} className="bg-slate-900">{t.weatherShort[WeatherPreset.NIGHT]}</option>
                  <option value={WeatherPreset.CUSTOM} className="bg-slate-900">{t.weatherShort[WeatherPreset.CUSTOM]}</option>
                </select>
                <button
                  type="button"
                  onClick={handleOpenCustomWeather}
                  title={t.customWeatherTitle}
                  className={`flex h-6 w-6 items-center justify-center rounded transition-colors cursor-pointer shrink-0 ${
                    activeWeatherPreset === WeatherPreset.CUSTOM || customWeatherModalOpen
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                onClick={handleCaptureScreenshot}
                title={t.captureTitle}
                className="flex h-7 sm:h-8 items-center gap-1 rounded px-1.5 sm:px-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/20 hover:text-white cursor-pointer whitespace-nowrap"
              >
                <Camera className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                <span className="hidden md:inline">{t.captureBtn}</span>
              </button>

              <button
                onClick={() => {
                  ensureAudioStarted();
                  setAudioMuted((m) => !m);
                }}
                title={t.toggleAudio}
                className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                {audioMuted ? <VolumeX className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-rose-400" /> : <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
              </button>

              <button
                onClick={() => setTouchMode((tm) => !tm)}
                title={t.toggleTouch}
                className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded cursor-pointer ${
                  touchMode ? 'bg-sky-500/20 text-sky-400' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>

              <button
                onClick={() => void toggleFullscreen()}
                title={isFullscreen ? t.exitFullscreenHint : t.fullscreenHint}
                className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded cursor-pointer ${
                  isFullscreen ? 'bg-sky-500/20 text-sky-400' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {isFullscreen ? <Minimize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <Maximize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
              </button>

              {onChangeSettings && (
                <div className="relative">
                  <button
                    onClick={() => setUiScaleOpen((o) => !o)}
                    title={t.uiScaleTitle}
                    className={`flex h-7 sm:h-8 items-center gap-1 rounded px-1.5 text-[11px] font-mono-tabular cursor-pointer ${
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
                className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>

              <button
                onClick={onExitToMenu}
                title={t.menuTitle}
                className="flex h-7 sm:h-8 items-center gap-1.5 rounded px-1.5 sm:px-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <Home className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.menuBtn}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Compact Interactive Engine Startup Sequence Strip (Cold & Dark / Engines Stopped) */}
        {!startupGuideDismissed &&
          hud.onGround &&
          (!hud.eng1Running || !hud.eng2Running || hud.apuN1 > 1 || startedFromColdDark) && (
          <div className="order-4 basis-full flex items-start">
            <div className="pointer-events-auto">
              {startupGuideOpen ? (
                <div
                  className="w-64 rounded-lg border border-white/15 p-2.5 text-[11px] font-mono-tabular shadow-xl space-y-2"
                  style={{ backgroundColor: 'rgba(9, 13, 22, 0.9)' }}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
                    <span className="font-display font-bold text-amber-300 text-xs">
                      {t.startup.guideTitle}
                    </span>
                    <button
                      onClick={() => setStartupGuideOpen(false)}
                      className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
                    >
                      {t.startup.hideGuide}
                    </button>
                  </div>

                  <div className="space-y-1">
                    {[
                      {
                        done: hud.batteryOn && hud.avionicsOn,
                        label: t.startup.stepElec,
                      },
                      {
                        done: hud.fuelPumpsOn,
                        label: t.startup.stepFuel,
                      },
                      {
                        done: hud.apuAvail || (hud.eng1Running && hud.eng2Running),
                        label: `${t.startup.stepApu} (${Math.round(hud.apuN1)}%)`,
                      },
                      {
                        done:
                          (hud.apuBleedOn && hud.crossBleedOpen && !hud.packsOn) ||
                          (hud.eng1Running && hud.eng2Running),
                        label: `${t.startup.stepBleed} (${Math.round(hud.ductPressurePsi)} PSI)`,
                      },
                      {
                        done:
                          hud.eng1Running ||
                          hud.eng2Running ||
                          (hud.eng1StarterOn && hud.eng1N2 >= 18) ||
                          (hud.eng2StarterOn && hud.eng2N2 >= 18),
                        label: `${t.startup.stepStarter} (${Math.round(hud.eng1N2)}%/${Math.round(hud.eng2N2)}%)`,
                      },
                      {
                        done: hud.eng1Running && hud.eng2Running,
                        label: t.startup.stepFuelValve,
                      },
                    ].map((step, i) => (
                      <div
                        key={i}
                        className={`flex items-center gap-1.5 ${
                          step.done ? 'text-emerald-400' : 'text-slate-300'
                        }`}
                      >
                        <span
                          className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                            step.done
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                              : 'border-slate-600 text-transparent'
                          }`}
                        >
                          <Check className="h-2.5 w-2.5" />
                        </span>
                        <span className="truncate">{step.label}</span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      onClick={() => {
                        lookOffsetsRef.current = { yaw: 0, pitch: 0 };
                        setCameraMode(CameraMode.COCKPIT);
                        setCockpitSubView(CockpitSubView.OVERHEAD);
                      }}
                      className={`rounded px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                        cameraMode === CameraMode.COCKPIT && cockpitSubView === CockpitSubView.OVERHEAD
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {t.startup.goOverhead}
                    </button>
                    <button
                      onClick={() => {
                        lookOffsetsRef.current = { yaw: 0, pitch: 0 };
                        setCameraMode(CameraMode.COCKPIT);
                        setCockpitSubView(CockpitSubView.PEDESTAL);
                      }}
                      className={`rounded px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                        cameraMode === CameraMode.COCKPIT && cockpitSubView === CockpitSubView.PEDESTAL
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {t.startup.goPedestal}
                    </button>
                  </div>

                  {hud.eng1Running && hud.eng2Running && (
                    <button
                      onClick={handleDismissStartupPermanently}
                      className="w-full flex items-center justify-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-md hover:bg-emerald-400 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{t.startup.doneBtn}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setStartupGuideOpen(true)}
                    className="rounded-lg border border-amber-400/40 px-2.5 py-1 text-[11px] font-mono-tabular font-semibold text-amber-300 hover:bg-slate-800 cursor-pointer"
                    style={{ backgroundColor: 'rgba(9, 13, 22, 0.86)' }}
                  >
                    {t.startup.showGuide}
                  </button>
                  {hud.eng1Running && hud.eng2Running && (
                    <button
                      onClick={handleDismissStartupPermanently}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer shadow"
                    >
                      <Check className="h-3 w-3" />
                      <span>{t.startup.doneBtn}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Warning Alerts & Cockpit Hover Tooltip */}
      <div className="pointer-events-none absolute top-36 sm:top-28 xl:top-16 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5">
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
        {startupNotice && (
          <div
            className={`rounded border px-3.5 py-1.5 text-xs font-semibold shadow-lg text-center max-w-md ${
              startupNotice.kind === 'warn'
                ? 'border-amber-400/70 text-amber-200'
                : 'border-emerald-400/60 text-emerald-200'
            }`}
            style={{
              backgroundColor:
                startupNotice.kind === 'warn'
                  ? 'rgba(120, 53, 15, 0.92)'
                  : 'rgba(6, 78, 59, 0.92)',
            }}
          >
            {startupNotice.message}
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
                    cockpitZoomFovRef.current = defaultCockpitFov;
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
                onClick={() => {
                  lookOffsetsRef.current = { yaw: 0, pitch: 0 };
                  cockpitZoomFovRef.current = defaultCockpitFov;
                }}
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

            {isAirbusEcam && (
              <button
                onClick={() => setEcamModalOpen(true)}
                title={t.ecamTitle}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-slate-700 cursor-pointer min-h-[34px] whitespace-nowrap"
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>{t.ecamBtn}</span>
              </button>
            )}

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

      {/* ECAM Dual Displays & ECAM Control Panel Modal (Airbus A320 / A321) */}
      {isAirbusEcam && ecamModalOpen && (
        <EcamPanelModal
          stateRef={stateRef}
          aircraft={aircraftSpec}
          depAirport={depAirport}
          arrAirport={arrAirport}
          schedule={config.schedule}
          weather={weatherRef.current}
          language={settings.language}
          onUpdateState={mutateFlightState}
          onClose={() => setEcamModalOpen(false)}
        />
      )}

      {/* Brief Camera Shutter Flash */}
      {shutterFlash && (
        <div className="pointer-events-none fixed inset-0 z-50 bg-white/65" />
      )}

      {/* Screenshot Photo Studio & Watermark Editor Modal */}
      {capturedSnapshot && (
        <ScreenshotEditorModal
          snapshot={capturedSnapshot}
          language={settings.language}
          onRetake={() => {
            setCapturedSnapshot(null);
            handleCaptureScreenshot();
          }}
          onClose={() => setCapturedSnapshot(null)}
        />
      )}
      {/* Live Custom Weather Editor Modal */}
      {customWeatherModalOpen && (
        <CustomWeatherModal
          params={customWeatherParams}
          metarRaw={weatherRef.current.metarRaw}
          conditionText={weatherRef.current.conditionText}
          runwayHeadingDeg={depAirport.runwayHeadingDeg}
          language={settings.language}
          onChange={handleUpdateCustomWeather}
          onReset={handleResetCustomWeather}
          onClose={() => setCustomWeatherModalOpen(false)}
        />
      )}
    </div>
  );
}
