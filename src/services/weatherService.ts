import { Airport, AppLanguage, WeatherData, WeatherPreset } from '../types/aviation';

function describeWmoCode(code: number, lang: AppLanguage): string {
  if (lang === 'en') {
    if (code === 0) return 'Clear Sky';
    if (code <= 3) return 'Scattered Clouds';
    if (code === 45 || code === 48) return 'Dense Fog';
    if (code >= 51 && code <= 67) return 'Light to Moderate Rain';
    if (code >= 71 && code <= 77) return 'Snowfall';
    if (code >= 80 && code <= 82) return 'Rain Showers';
    if (code >= 95) return 'Thunderstorm';
    return 'Cloudy';
  }
  if (code === 0) return 'Trời quang đãng';
  if (code <= 3) return 'Mây rải rác';
  if (code === 45 || code === 48) return 'Sương mù dày';
  if (code >= 51 && code <= 67) return 'Mưa nhẹ đến vừa';
  if (code >= 71 && code <= 77) return 'Tuyết rơi';
  if (code >= 80 && code <= 82) return 'Mưa rào';
  if (code >= 95) return 'Dông bão & Sấm sét';
  return 'Có mây';
}

function buildMetarString(
  icao: string,
  windDir: number,
  windKts: number,
  visKm: number,
  cloudPct: number,
  precipMm: number,
  tempC: number,
  qnhHpa: number,
): string {
  const dirStr = String(Math.round(windDir / 10) * 10 || 360).padStart(3, '0');
  const spdStr = String(Math.round(windKts)).padStart(2, '0');
  const visStr = visKm >= 10 ? '9999' : String(Math.max(400, Math.round(visKm * 1000))).padStart(4, '0');
  const cloudTag =
    cloudPct < 15
      ? 'CAVOK'
      : cloudPct < 45
        ? 'FEW025'
        : cloudPct < 75
          ? 'SCT022 BKN045'
          : 'OVC015';
  const wxTag = precipMm > 5 ? '+TSRA ' : precipMm > 0.2 ? '-RA ' : visKm < 2 ? 'FG ' : '';
  const tStr = tempC < 0 ? `M${String(Math.abs(Math.round(tempC))).padStart(2, '0')}` : String(Math.round(tempC)).padStart(2, '0');
  const dewStr = String(Math.max(0, Math.round(tempC - 4))).padStart(2, '0');
  const qnhStr = `Q${Math.round(qnhHpa)}`;
  return `${icao} AUTO ${dirStr}${spdStr}KT ${visStr} ${wxTag}${cloudTag} ${tStr}/${dewStr} ${qnhStr}`;
}

export interface CustomWeatherParams {
  timeOfDayHours: number; // 0 to 24
  windSpeedKts: number; // 0 to 60
  windDirectionDeg: number; // 0 to 360
  cloudCoverPct: number; // 0 to 100
  precipitationMm: number; // 0 to 20
  visibilityKm: number; // 0.4 to 40
  turbulencePct: number; // 0 to 100
  temperatureC: number; // -20 to 45
  pressureHpa: number; // 975 to 1040
  thunderstorm: boolean;
}

export function extractCustomParams(weather: WeatherData): CustomWeatherParams {
  return {
    timeOfDayHours: weather.timeOfDayHours,
    windSpeedKts: Math.round(weather.windSpeedKts),
    windDirectionDeg: Math.round(((weather.windDirectionDeg % 360) + 360) % 360),
    cloudCoverPct: Math.round(weather.cloudCoverPct),
    precipitationMm: Number(weather.precipitationMm.toFixed(1)),
    visibilityKm: Number(Math.max(0.4, Math.min(40, weather.visibilityKm)).toFixed(1)),
    turbulencePct: Math.round(Math.max(0, Math.min(1, weather.turbulenceLevel)) * 100),
    temperatureC: Math.round(weather.temperatureC),
    pressureHpa: Math.round(weather.pressureHpa),
    thunderstorm: weather.weatherCode >= 95,
  };
}

export function buildCustomWeather(
  params: CustomWeatherParams,
  airport: Airport,
  lang: AppLanguage = 'vi',
): WeatherData {
  const windDir = ((Math.round(params.windDirectionDeg) % 360) + 360) % 360;
  const windKts = Math.max(0, Math.min(60, Math.round(params.windSpeedKts)));
  const cloudPct = Math.max(0, Math.min(100, Math.round(params.cloudCoverPct)));
  const precipMm = Math.max(0, Math.min(20, Number(params.precipitationMm.toFixed(1))));
  const visKm = Math.max(0.4, Math.min(40, Number(params.visibilityKm.toFixed(1))));
  const tempC = Math.max(-20, Math.min(45, Math.round(params.temperatureC)));
  const qnhHpa = Math.max(975, Math.min(1040, Math.round(params.pressureHpa)));
  const timeOfDayHours = Math.max(0, Math.min(24, Number(params.timeOfDayHours.toFixed(2))));
  const turbulenceLevel = Math.max(0, Math.min(1, params.turbulencePct / 100));

  const weatherCode = params.thunderstorm
    ? 95
    : precipMm > 5
      ? 65
      : precipMm > 0.2
        ? 61
        : visKm < 2.2
          ? 45
          : cloudPct >= 70
            ? 3
            : cloudPct >= 25
              ? 2
              : 0;

  const customLabel = lang === 'en' ? 'Custom' : 'Tùy chỉnh';
  const desc = describeWmoCode(weatherCode, lang);

  return {
    preset: WeatherPreset.CUSTOM,
    source: 'preset',
    stationLabel: `${airport.icao} · ${customLabel}`,
    temperatureC: tempC,
    windSpeedKts: windKts,
    windDirectionDeg: windDir,
    pressureHpa: qnhHpa,
    cloudCoverPct: cloudPct,
    precipitationMm: precipMm,
    visibilityKm: visKm,
    turbulenceLevel,
    timeOfDayHours,
    weatherCode,
    conditionText: `${customLabel} · ${desc}`,
    metarRaw: buildMetarString(
      airport.icao,
      windDir,
      windKts,
      visKm,
      cloudPct,
      params.thunderstorm ? Math.max(6, precipMm) : precipMm,
      tempC,
      qnhHpa,
    ),
  };
}

export function getPresetWeather(
  preset: WeatherPreset,
  airport: Airport,
  lang: AppLanguage = 'vi',
): WeatherData {
  switch (preset) {
    case WeatherPreset.CLEAR:
      return {
        preset,
        source: 'preset',
        stationLabel: `${airport.icao} · Preset`,
        temperatureC: 27,
        windSpeedKts: 6,
        windDirectionDeg: (airport.runwayHeadingDeg + 15) % 360,
        pressureHpa: 1015,
        cloudCoverPct: 12,
        precipitationMm: 0,
        visibilityKm: 35,
        turbulenceLevel: 0.05,
        timeOfDayHours: 10.5,
        weatherCode: 0,
        conditionText:
          lang === 'en'
            ? 'Clear Sky · Excellent Visibility'
            : 'Trời quang đãng · Tầm nhìn tuyệt vời',
        metarRaw: buildMetarString(airport.icao, airport.runwayHeadingDeg + 15, 6, 35, 12, 0, 27, 1015),
      };
    case WeatherPreset.SCATTERED:
      return {
        preset,
        source: 'preset',
        stationLabel: `${airport.icao} · Preset`,
        temperatureC: 25,
        windSpeedKts: 12,
        windDirectionDeg: (airport.runwayHeadingDeg + 30) % 360,
        pressureHpa: 1012,
        cloudCoverPct: 52,
        precipitationMm: 0,
        visibilityKm: 22,
        turbulenceLevel: 0.22,
        timeOfDayHours: 14.0,
        weatherCode: 2,
        conditionText:
          lang === 'en' ? 'Scattered Low Cumulus Clouds' : 'Mây tích tầng thấp rải rác',
        metarRaw: buildMetarString(airport.icao, airport.runwayHeadingDeg + 30, 12, 22, 52, 0, 25, 1012),
      };
    case WeatherPreset.RAIN:
      return {
        preset,
        source: 'preset',
        stationLabel: `${airport.icao} · Preset`,
        temperatureC: 21,
        windSpeedKts: 18,
        windDirectionDeg: (airport.runwayHeadingDeg - 25 + 360) % 360,
        pressureHpa: 1006,
        cloudCoverPct: 88,
        precipitationMm: 4.5,
        visibilityKm: 6.5,
        turbulenceLevel: 0.45,
        timeOfDayHours: 15.5,
        weatherCode: 63,
        conditionText:
          lang === 'en' ? 'Moderate Rain & Crosswind' : 'Mưa vừa & Gió cạnh',
        metarRaw: buildMetarString(airport.icao, airport.runwayHeadingDeg - 25, 18, 6.5, 88, 4.5, 21, 1006),
      };
    case WeatherPreset.STORM:
      return {
        preset,
        source: 'preset',
        stationLabel: `${airport.icao} · Preset`,
        temperatureC: 23,
        windSpeedKts: 28,
        windDirectionDeg: (airport.runwayHeadingDeg + 45) % 360,
        pressureHpa: 998,
        cloudCoverPct: 98,
        precipitationMm: 14.0,
        visibilityKm: 3.2,
        turbulenceLevel: 0.85,
        timeOfDayHours: 16.5,
        weatherCode: 95,
        conditionText:
          lang === 'en'
            ? 'Severe Thunderstorm · Gusts & Turbulence'
            : 'Dông bão mạnh · Gió giật & Nhiễu động',
        metarRaw: buildMetarString(airport.icao, airport.runwayHeadingDeg + 45, 28, 3.2, 98, 14, 23, 998),
      };
    case WeatherPreset.FOG:
      return {
        preset,
        source: 'preset',
        stationLabel: `${airport.icao} · Preset`,
        temperatureC: 16,
        windSpeedKts: 4,
        windDirectionDeg: airport.runwayHeadingDeg,
        pressureHpa: 1018,
        cloudCoverPct: 90,
        precipitationMm: 0,
        visibilityKm: 1.1,
        turbulenceLevel: 0.08,
        timeOfDayHours: 6.5,
        weatherCode: 45,
        conditionText:
          lang === 'en'
            ? 'Dense Fog · ILS CAT II Approach'
            : 'Sương mù dày đặc · Tiếp cận ILS CAT II',
        metarRaw: buildMetarString(airport.icao, airport.runwayHeadingDeg, 4, 1.1, 90, 0, 16, 1018),
      };
    case WeatherPreset.SUNSET:
      return {
        preset,
        source: 'preset',
        stationLabel: `${airport.icao} · Preset`,
        temperatureC: 24,
        windSpeedKts: 9,
        windDirectionDeg: (airport.runwayHeadingDeg + 10) % 360,
        pressureHpa: 1014,
        cloudCoverPct: 36,
        precipitationMm: 0,
        visibilityKm: 28,
        turbulenceLevel: 0.14,
        timeOfDayHours: 17.85,
        weatherCode: 1,
        conditionText:
          lang === 'en' ? 'Golden Hour Sunset · Light Wind' : 'Hoàng hôn giờ vàng · Gió nhẹ',
        metarRaw: buildMetarString(airport.icao, airport.runwayHeadingDeg + 10, 9, 28, 36, 0, 24, 1014),
      };
    case WeatherPreset.NIGHT:
      return {
        preset,
        source: 'preset',
        stationLabel: `${airport.icao} · Preset`,
        temperatureC: 20,
        windSpeedKts: 7,
        windDirectionDeg: airport.runwayHeadingDeg,
        pressureHpa: 1016,
        cloudCoverPct: 20,
        precipitationMm: 0,
        visibilityKm: 30,
        turbulenceLevel: 0.06,
        timeOfDayHours: 22.0,
        weatherCode: 0,
        conditionText:
          lang === 'en'
            ? 'Night Flight · Runway & City Lights'
            : 'Bay đêm · Đèn đường băng & Đô thị',
        metarRaw: buildMetarString(airport.icao, airport.runwayHeadingDeg, 7, 30, 20, 0, 20, 1016),
      };
    case WeatherPreset.CUSTOM:
      return buildCustomWeather(
        {
          timeOfDayHours: 15.0,
          windSpeedKts: 14,
          windDirectionDeg: (airport.runwayHeadingDeg + 25) % 360,
          cloudCoverPct: 45,
          precipitationMm: 0,
          visibilityKm: 18,
          turbulencePct: 20,
          temperatureC: 24,
          pressureHpa: 1013,
          thunderstorm: false,
        },
        airport,
        lang,
      );
    case WeatherPreset.LIVE:
    default:
      return getPresetWeather(WeatherPreset.SCATTERED, airport, lang);
  }
}

export async function fetchLiveWeather(
  airport: Airport,
  lang: AppLanguage = 'vi',
): Promise<WeatherData> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${airport.lat.toFixed(4)}` +
      `&longitude=${airport.lon.toFixed(4)}` +
      `&current=temperature_2m,precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m` +
      `&wind_speed_unit=kn&timezone=auto`;

    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const cur = data.current;
    if (!cur) throw new Error('Missing current block');

    const tempC = Number(cur.temperature_2m ?? 25);
    const windSpeedKts = Number(cur.wind_speed_10m ?? 8);
    const windDirDeg = Number(cur.wind_direction_10m ?? airport.runwayHeadingDeg);
    const pressureHpa = Number(cur.surface_pressure ?? 1013);
    const cloudCoverPct = Number(cur.cloud_cover ?? 30);
    const precipMm = Number(cur.precipitation ?? 0);
    const wmo = Number(cur.weather_code ?? 0);

    // Estimate local time of day from returned ISO time
    let timeHours = 12;
    if (typeof cur.time === 'string' && cur.time.includes('T')) {
      const timePart = cur.time.split('T')[1];
      const [hh, mm] = timePart.split(':').map(Number);
      if (!Number.isNaN(hh)) timeHours = hh + (mm || 0) / 60;
    }

    const visKm =
      wmo === 45 || wmo === 48
        ? 1.4
        : precipMm > 5
          ? 4.0
          : precipMm > 0.2
            ? 8.0
            : cloudCoverPct > 80
              ? 14
              : 28;

    const turbulenceLevel = Math.min(
      1,
      Math.max(0.05, windSpeedKts / 45 + (wmo >= 95 ? 0.5 : precipMm > 1 ? 0.25 : 0)),
    );

    return {
      preset: WeatherPreset.LIVE,
      source: 'open-meteo',
      stationLabel: `${airport.icao} · Open-Meteo Live`,
      temperatureC: tempC,
      windSpeedKts,
      windDirectionDeg: windDirDeg,
      pressureHpa,
      cloudCoverPct,
      precipitationMm: precipMm,
      visibilityKm: visKm,
      turbulenceLevel,
      timeOfDayHours: timeHours,
      weatherCode: wmo,
      conditionText:
        lang === 'en'
          ? `${describeWmoCode(wmo, lang)} (Live)`
          : `${describeWmoCode(wmo, lang)} (Thời gian thực)`,
      metarRaw: buildMetarString(
        airport.icao,
        windDirDeg,
        windSpeedKts,
        visKm,
        cloudCoverPct,
        precipMm,
        tempC,
        pressureHpa,
      ),
      fetchedAt: new Date().toLocaleTimeString(lang === 'en' ? 'en-US' : 'vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
  } catch {
    // Graceful fallback if offline/blocked
    const fallback = getPresetWeather(WeatherPreset.SCATTERED, airport, lang);
    return {
      ...fallback,
      preset: WeatherPreset.LIVE,
      stationLabel: `${airport.icao} · Standard Atmosphere`,
      conditionText:
        lang === 'en'
          ? 'Standard Simulated Weather (Offline Fallback)'
          : 'Thời tiết mô phỏng chuẩn (Không có kết nối API)',
    };
  } finally {
    window.clearTimeout(timeout);
  }
}
