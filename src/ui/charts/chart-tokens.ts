export const CHART_COLORS = {
  up: '#1d6b34',
  down: '#a3261b',
  upTint: '#c2e2c9',
  downTint: '#f2c6c0',
  ink: '#1c1b19',
  muted: '#55524b',
  axis: '#8f8a7e',
  paper: '#ffffff',
  band: '#f3efe6',
  hairline: '#d9d3c5',
  grid: '#ebe6da',
  track: '#ece7da',
  noteBlue: '#1f5fbf',
} as const;

export const TONE_COLORS = {
  up: CHART_COLORS.up,
  down: CHART_COLORS.down,
  flat: CHART_COLORS.muted,
} as const;
