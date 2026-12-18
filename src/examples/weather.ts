// A fictional coastal town. The sample uses the same clock as the greeting.
export const sampleForecast = {
  place: "Port Azure",
  label: "Partly cloudy",
  high: 21,
  low: 12,
  rain: 30,
} as const;

export function sampleWeather(now: number) {
  const hour = new Date(now).getHours();
  const day = hour >= 7 && hour < 19;
  const temp = day ? (hour < 12 ? 18 : 20) : 14;
  return { ...sampleForecast, temp, day };
}
