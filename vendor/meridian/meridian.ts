// Shelter Island Meridian (SIMT; Peter, 2026-11-30, specs/meridian.md): a place on Earth as a sound. Shelter Island,
// NY is a pure sine; every other place is measured from it, as every clock is from Greenwich. Pure math (no map data):
// the distance from Shelter Island sets how rich the sound is, the compass direction which colour, the latitude its
// brightness, and a smooth field over the globe gives neighbouring towns their own small differences. Pitch never
// changes, and every place plays at the same loudness. The prototype these numbers come from: approved 30 Nov.

/** Shelter Island, NY: the sound's zero. */
export const SHELTER_ISLAND = { lat: 41.0682, lon: -72.339 } as const;
const EARTH_KM = 6371;
/** The far side of the globe from Shelter Island (km). */
export const FAR_KM = Math.PI * EARTH_KM;
/** The distance curve's knee (km): ln(1 + d / D0) / ln(1 + FAR / D0). */
const D0 = 200;

export interface LatLon { lat: number; lon: number }

/** Everything a place does to the sound (specs/meridian.md "The ten settings"). */
export interface PlaceSound {
  /** Distance from Shelter Island (km) and the compass bearing to the place (degrees from north). */
  km: number; bearing: number;
  /** The bearing from the place back to Shelter Island. */
  home: number;
  /** 0 at Shelter Island … 1 on the far side (times the Place amount). */
  u: number;
  /** Partial k at k^−slope (15: a sine; 1: a saw). */
  slope: number;
  /** Even partials' share (west full, east hollow). */
  even: number;
  /** The two vowel peaks (Hz) and their strength (dB). */
  f1: number; f2: number; formant: number;
  /** Brightness: a gentle roll-off above this (Hz), from the latitude. */
  cutoff: number;
  /** Drift: depth (cents) and rate (Hz). */
  vibCents: number; vibHz: number;
  /** The strike: level (0…) and its pitch ratio over the note. */
  strike: number; strikeRatio: number;
  /** Space: reverb level and the first echo (ms). */
  room: number; early: number;
  /** Where home sits in stereo, −1 left … 1 right (the dry sound leans toward Shelter Island). */
  homePan: number;
}

const rad = (d: number) => (d * Math.PI) / 180;

/** Distance (km) and bearing (degrees from north) from a to b on the sphere. */
export function geo(a: LatLon, b: LatLon): { km: number; bearing: number } {
  const p1 = rad(a.lat), l1 = rad(a.lon), p2 = rad(b.lat), l2 = rad(b.lon);
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2;
  const km = 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
  const y = Math.sin(l2 - l1) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(l2 - l1);
  return { km, bearing: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360 };
}

/** The local-character field on the sphere, −1…1, seeded by Shelter Island's own coordinates (smooth: towns a few
 * km apart differ by very little). */
export function field(p: LatLon, seed: number): number {
  const v = [Math.cos(rad(p.lat)) * Math.cos(rad(p.lon)), Math.cos(rad(p.lat)) * Math.sin(rad(p.lon)), Math.sin(rad(p.lat))];
  let s = 0, x = Math.abs(Math.sin(seed * 41.0682 + 72.339)) * 1e4;
  const rnd = () => (x = (x * 9301 + 49297) % 233280) / 233280;
  for (let k = 0; k < 5; k++) {
    const kv = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1], m = 2 + rnd() * 3, ph = rnd() * 6.283;
    s += Math.sin(m * (kv[0]! * v[0]! + kv[1]! * v[1]! + kv[2]! * v[2]!) * 3 + ph);
  }
  return s / 5;
}

/** A valid latitude and longitude (degrees), or null. */
export function readLatLon(raw: unknown): LatLon | null {
  if (!raw || typeof raw !== 'object') return null;
  const { lat, lon } = raw as Record<string, unknown>;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

/**
 * The place's sound at `amount` (0…1, the Place amount): 0 is Shelter Island wherever you are; 1 the place itself.
 * Distance-driven settings scale with the amount; the direction's colour fades with them (it shows only with distance).
 */
export function placeSound(p: LatLon, amount = 1): PlaceSound {
  const a = Math.min(1, Math.max(0, Number.isFinite(amount) ? amount : 0));
  const { km, bearing } = geo(SHELTER_ISLAND, p);
  const home = km < 1e-6 ? 0 : geo(p, SHELTER_ISLAND).bearing;
  const u = (Math.log1p(km / D0) / Math.log1p(FAR_KM / D0)) * a;
  const th = rad(bearing);
  const c1 = field(p, 1), c2 = field(p, 2);
  const siCutoff = brightness(SHELTER_ISLAND.lat);
  return {
    km, bearing, home, u,
    slope: 1.15 + 13.85 * (1 - u) ** 2 + 0.25 * u * c1,
    even: 0.5 + 0.5 * Math.cos(th - rad(270)),
    f1: 600 * 2 ** (Math.cos(th) + 0.2 * c2 * u),
    f2: 1500 * 2 ** Math.sin(th),
    formant: 9 * u,
    cutoff: siCutoff + (brightness(p.lat) - siCutoff) * a,
    vibCents: 7 * u * u, vibHz: 0.12 + 0.45 * (bearing / 360),
    strike: 0.22 * u ** 1.2, strikeRatio: 2.4 + 1.6 * Math.sin(th) + 0.4 * c1,
    room: 0.06 + 0.28 * u, early: 4 + 22 * u,
    homePan: 0.45 * Math.sin(rad(home)) * Math.min(1, km / 400) * a,
  };
}
/** The climate's brightness: the equator brighter, the poles darker (Hz). */
const brightness = (lat: number) => 9000 * 2 ** (-1.6 * (Math.abs(lat) / 90) ** 1.2);

/** Shelter Island's own sound (the Place oscillator with Place off). */
export const SHELTER_ISLAND_SOUND: PlaceSound = placeSound(SHELTER_ISLAND, 1);

/**
 * The Place oscillator's partials for a note at `f0` Hz (up to `nyquist`): amplitude per harmonic k ≥ 1, scaled so the
 * wave's RMS is a unit sine's (every place as loud as Shelter Island's sine). Index 0 is the fundamental.
 */
export function placePartials(s: PlaceSound, f0: number, nyquist: number): Float32Array {
  const n = Math.max(1, Math.min(256, Math.floor((nyquist * 0.95) / Math.max(1, f0))));
  const amps = new Float32Array(n);
  let sum = 0;
  for (let k = 1; k <= n; k++) {
    const fk = k * f0;
    let a = k ** -s.slope * (k % 2 === 0 ? s.even * 0.9 + 0.1 : 1);
    const bell = (F: number) => Math.exp(-(Math.log2(fk / F) ** 2) / (2 * 0.35 ** 2));
    a *= 10 ** ((s.formant * Math.max(bell(s.f1), bell(s.f2))) / 20);
    a /= 1 + (fk / s.cutoff) ** 4;
    if (a < 1e-6) a = 0;
    amps[k - 1] = a;
    sum += a * a;
  }
  const norm = sum > 0 ? 1 / Math.sqrt(sum) : 0;
  for (let k = 0; k < n; k++) amps[k] = amps[k]! * norm;
  return amps;
}

/** The PeriodicWave coefficients (real, imag) for `amps`, phases k²·0.7 rad (a low crest factor). */
export function placeWaveCoefficients(amps: Float32Array): { real: Float32Array; imag: Float32Array } {
  const real = new Float32Array(amps.length + 1), imag = new Float32Array(amps.length + 1);
  for (let k = 1; k <= amps.length; k++) {
    const a = amps[k - 1]!, ph = ((k - 1) * (k - 1) * 0.7) % (2 * Math.PI);
    // sin(ωt + φ) = sin φ · cos ωt + cos φ · sin ωt: real (cos) and imag (sin) terms.
    real[k] = a * Math.sin(ph);
    imag[k] = a * Math.cos(ph);
  }
  return { real, imag };
}

/** "SI +4,095 km · 274°": the place's offset from Shelter Island, as a time zone reads "UTC−8". */
export function placeOffsetText(s: Pick<PlaceSound, 'km' | 'bearing'>): string {
  const km = Math.round(s.km);
  return km === 0 ? 'SI 0 km' : `SI +${km.toLocaleString('en-US')} km · ${Math.round(s.bearing)}°`;
}
const POINTS = ['north', 'north-northeast', 'northeast', 'east-northeast', 'east', 'east-southeast', 'southeast', 'south-southeast',
  'south', 'south-southwest', 'southwest', 'west-southwest', 'west', 'west-northwest', 'northwest', 'north-northwest'];
/** "east-northeast": a bearing as a compass point. */
export const compassPoint = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16]!;
/** "33.86° N, 118.40° W". */
export const latLonText = (p: LatLon) =>
  `${Math.abs(p.lat).toFixed(2)}° ${p.lat >= 0 ? 'N' : 'S'}, ${Math.abs(p.lon).toFixed(2)}° ${p.lon >= 0 ? 'E' : 'W'}`;
