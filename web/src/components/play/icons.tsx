const PATHS = {
  call: "M6.5 3 9 8 6.8 9.8a12 12 0 0 0 7.4 7.4L16 15l5 2.5-.6 3.2c-.1.7-.7 1.2-1.4 1.2C10.400 21.500 2.500 13.600 2.100 5c0-.7.5-1.300 1.200-1.400z",
  siren: "M3 10v4h3l7 5V5L6 10zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11",
  runner: "M14 4.500a1.700 1.700 0 1 0 .1 0M5 11l4-3 4 1-2 5 3 3-1 5M11 14l-2 4-5 1M13 9l2 3h4",
  gauge: "M12 3v18M8 21h8M12 6h4M12 10h3M12 14h4M4 17c1.500-1.500 3-1.500 4 0M16 18c1.500-1.500 3-1.500 4 0",
  sky: "m9 9 6 6M7 5 3.500 8.500 7 12l3.500-3.500zM17 12l-3.500 3.500L17 19l3.500-3.500zM13 5a6 6 0 0 1 6 6",
  lookout: "M9 7.500a2.500 2.500 0 1 0 .1 0M5 21c0-5 1-8 4-8s4 3 4 8M17 21V7a2.500 2.500 0 0 1 5 0",
  bridge: "M2 15h20M5 19V6M19 19V6M5 7c2 6 12 6 14 0M9 15v-3M12 15v-2.500M15 15v-3",
  pause: "M8 5v14M16 5v14",
  play: "M7 4v16l13-8z",
  sound: "M4 10v4h3l5 4V6l-5 4zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11",
  silent: "M4 10v4h3l5 4V6l-5 4zM16 10l5 5M21 10l-5 5",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
