import { useCallback, useEffect, useState } from 'react';
import { AboutModal } from './components/AboutModal';
import { FlightLaunchConfig, FlightSetupScreen } from './components/FlightSetupScreen';
import { FlightSimulatorView } from './components/FlightSimulatorView';
import { MainMenu } from './components/MainMenu';
import { SettingsModal } from './components/SettingsModal';
import { SimulatorSettings } from './types/aviation';

type Screen = 'menu' | 'setup' | 'flight';

const SETTINGS_STORAGE_KEY = 'aerohorizon_settings_v1';

const DEFAULT_SETTINGS: SimulatorSettings = {
  language: 'vi',
  units: 'aviation',
  graphicsQuality: 'high',
  terrainTilesEnabled: true,
  cloudDensity: 'high',
  uiScale: 1.0,
  controlSensitivity: 1.0,
  masterVolume: 0.65,
  engineVolume: 0.7,
  alertsVolume: 0.8,
  gyroEnabled: false,
  showControlHints: true,
};

function loadInitialSettings(): SimulatorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SimulatorSettings>;
    const uiScale =
      typeof parsed.uiScale === 'number' && Number.isFinite(parsed.uiScale)
        ? Math.min(1.3, Math.max(0.75, parsed.uiScale))
        : DEFAULT_SETTINGS.uiScale;
    const language = parsed.language === 'en' ? 'en' : 'vi';
    return { ...DEFAULT_SETTINGS, ...parsed, uiScale, language };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('menu');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [settings, setSettings] = useState<SimulatorSettings>(loadInitialSettings);
  const [launchConfig, setLaunchConfig] = useState<FlightLaunchConfig | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Apply root UI scale cleanly via rem root font-size without affecting full-viewport 3D WebGL resolution
  useEffect(() => {
    const scale = Math.min(1.3, Math.max(0.75, settings.uiScale || 1));
    document.documentElement.style.fontSize = `${(16 * scale).toFixed(2)}px`;
    document.documentElement.lang = settings.language;
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
    return () => {
      document.documentElement.style.fontSize = '';
    };
  }, [settings]);

  useEffect(() => {
    const syncFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void>;
      };
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } else {
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      }
    } catch {
      // Ignore browser/iframe permission errors silently
    }
  }, []);

  const toggleLanguage = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      language: prev.language === 'vi' ? 'en' : 'vi',
    }));
  }, []);

  return (
    <main className="h-full w-full overflow-hidden bg-[#090d16]">
      {screen === 'menu' && (
        <MainMenu
          language={settings.language}
          onToggleLanguage={toggleLanguage}
          onStart={() => setScreen('setup')}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenAbout={() => setAboutOpen(true)}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
        />
      )}

      {screen === 'setup' && (
        <FlightSetupScreen
          language={settings.language}
          onBack={() => setScreen('menu')}
          onOpenSettings={() => setSettingsOpen(true)}
          onLaunch={(cfg) => {
            setLaunchConfig(cfg);
            setScreen('flight');
          }}
        />
      )}

      {screen === 'flight' && launchConfig && (
        <FlightSimulatorView
          config={launchConfig}
          settings={settings}
          onChangeSettings={setSettings}
          onOpenSettings={() => setSettingsOpen(true)}
          onExitToMenu={() => setScreen('menu')}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {aboutOpen && <AboutModal language={settings.language} onClose={() => setAboutOpen(false)} />}
    </main>
  );
}
