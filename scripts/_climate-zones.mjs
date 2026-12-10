export const CLIMATE_ZONES = [
  { name: 'Ukraine', lat: 48.4, lon: 31.2 },
  { name: 'Europe', lat: 51.0, lon: 10.0 },
  { name: 'East Asia', lat: 39.0, lon: 127.0 },
  { name: 'Middle East', lat: 33.0, lon: 44.0 },
  { name: 'Sahel', lat: 14.0, lon: 0.0 },
  { name: 'Horn of Africa', lat: 8.0, lon: 42.0 },
  { name: 'South Asia', lat: 25.0, lon: 78.0 },
  { name: 'California', lat: 36.8, lon: -119.4 },
  { name: 'Amazon', lat: -3.4, lon: -60.0 },
  { name: 'Australia', lat: -25.0, lon: 134.0 },
  { name: 'Mediterranean', lat: 38.0, lon: 20.0 },
  { name: 'Taiwan Strait', lat: 24.0, lon: 120.0 },
  { name: 'Myanmar', lat: 19.8, lon: 96.7 },
  { name: 'Central Africa', lat: 4.0, lon: 22.0 },
  { name: 'Southern Africa', lat: -25.0, lon: 28.0 },
  { name: 'Central Asia', lat: 42.0, lon: 65.0 },
  { name: 'Latin America', lat: 7.0, lon: -66.0 },
  { name: 'Caribbean', lat: 19.0, lon: -72.0 },
  { name: 'Arctic', lat: 70.0, lon: 0.0 },
  { name: 'Greenland', lat: 72.0, lon: -42.0 },
  { name: 'Western Antarctic Ice Sheet', lat: -78.0, lon: -100.0 },
  { name: 'Tibetan Plateau', lat: 31.0, lon: 91.0 },
  { name: 'Congo Basin', lat: -1.0, lon: 24.0 },
  { name: 'Coral Triangle', lat: -5.0, lon: 128.0 },
  { name: 'North Atlantic', lat: 55.0, lon: -30.0 },
  // Critical-node ERA5 coverage (#148, #139): ensures every thesis node lies within 300 km of a zone.
  { name: 'Suez Canal', lat: 30.6, lon: 32.33 },
  { name: 'Bab el-Mandeb', lat: 12.6, lon: 43.33 },
  { name: 'Strait of Hormuz', lat: 26.57, lon: 56.25 },
  { name: 'Strait of Malacca', lat: 2.5, lon: 101.4 },
  { name: 'Panama Canal', lat: 9.08, lon: -79.68 },
  { name: 'Strait of Gibraltar', lat: 35.95, lon: -5.6 },
  { name: 'Antofagasta', lat: -23.3, lon: -69.0 },
  { name: 'Morowali', lat: -2.83, lon: 122.16 },
  { name: 'Weda Bay', lat: 0.47, lon: 127.94 },
];

export const REQUIRED_CLIMATE_ZONE_NAMES = [
  'Arctic',
  'Greenland',
  'Western Antarctic Ice Sheet',
  'Tibetan Plateau',
  'Congo Basin',
  'Coral Triangle',
  'North Atlantic',
];

export const MIN_CLIMATE_ZONE_COUNT = Math.ceil(CLIMATE_ZONES.length * 2 / 3);

export function hasRequiredClimateZones(items, getName = (item) => item?.zone ?? item?.name) {
  const present = new Set(items.map((item) => getName(item)).filter(Boolean));
  return REQUIRED_CLIMATE_ZONE_NAMES.every((name) => present.has(name));
}
