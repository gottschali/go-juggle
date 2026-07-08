// Orbit colours sourced from the Mantine theme so they follow light/dark mode.
// Shared by every component that colours throws by ball orbit (ladder diagram,
// orbit circle, arc timeline) so the same orbit index reads the same everywhere.
export const ORBIT_COLORS = [
  'var(--mantine-color-blue-5)',
  'var(--mantine-color-red-5)',
  'var(--mantine-color-green-6)',
  'var(--mantine-color-orange-5)',
  'var(--mantine-color-grape-5)',
  'var(--mantine-color-teal-5)',
  'var(--mantine-color-yellow-5)',
  'var(--mantine-color-pink-5)',
  'var(--mantine-color-cyan-5)',
  'var(--mantine-color-lime-6)',
  'var(--mantine-color-indigo-5)',
  'var(--mantine-color-violet-5)',
]

export function orbitColor(orbitIndex: number): string {
  return ORBIT_COLORS[orbitIndex % ORBIT_COLORS.length]
}
