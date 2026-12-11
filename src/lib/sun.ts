const rad = (d: number) => (d * Math.PI) / 180, deg = (r: number) => (r * 180) / Math.PI;

export interface SunPosition { /** Degrees clockwise from true north. */ azimuth: number; /** Degrees above the horizon; negative = below. */ elevation: number }

/** Sun position from latitude, day of year (1-365) and local solar time in hours (12 = solar noon). */
export function solarPosition(latitude: number, dayOfYear: number, hour: number): SunPosition {
  const phi = rad(latitude), decl = rad(23.44) * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365), H = rad(15 * (hour - 12));
  const elevation = Math.asin(Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H));
  const fromSouth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi));
  return { azimuth: (deg(fromSouth) + 180 + 360) % 360, elevation: deg(elevation) };
}

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
/** Day of year for the 21st of a month (0 = January). */
export const midMonthDay = (month: number) => Math.round(month * 30.44) + 21;

export const CITIES: { name: string; latitude: number }[] = [
  { name: "Kota", latitude: 25.2 }, { name: "Jaipur", latitude: 26.9 }, { name: "Delhi", latitude: 28.6 }, { name: "Lucknow", latitude: 26.8 },
  { name: "Ahmedabad", latitude: 23.0 }, { name: "Mumbai", latitude: 19.1 }, { name: "Pune", latitude: 18.5 }, { name: "Hyderabad", latitude: 17.4 },
  { name: "Bengaluru", latitude: 13.0 }, { name: "Chennai", latitude: 13.1 }, { name: "Kolkata", latitude: 22.6 },
];
