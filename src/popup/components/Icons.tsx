export function BrandMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="1.5" y="1.5" width="21" height="21" rx="5.5" fill="#171a1d" stroke="rgba(255,255,255,0.14)" />
      <path
        d="M 12 6.1 A 5.9 5.9 0 1 1 6.9 9.1"
        stroke="#8fbcaa"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <path d="M 10.3 9.7 H 13.7 V 15.1 L 12 13.7 L 10.3 15.1 Z" fill="#e7e5e0" />
    </svg>
  );
}

export function HighlightIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M9.75 2.75L13.25 6.25L6.75 12.75H3.25V9.25L9.75 2.75Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path d="M2.5 14.25H13.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}

export function CodePreviewIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M5.5 4.25L2.25 8L5.5 11.75M10.5 4.25L13.75 8L10.5 11.75M8.75 3.25L7.25 12.75"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SettingsIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.5 4.5H13.5M2.5 8H13.5M2.5 11.5H13.5"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <circle cx="5.5" cy="4.5" r="1.5" fill="var(--surface-canvas)" stroke="currentColor" strokeWidth="1.35" />
      <circle cx="10.5" cy="8" r="1.5" fill="var(--surface-canvas)" stroke="currentColor" strokeWidth="1.35" />
      <circle cx="6.5" cy="11.5" r="1.5" fill="var(--surface-canvas)" stroke="currentColor" strokeWidth="1.35" />
    </svg>
  );
}

export function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="5.25" y="5.25" width="8" height="8" rx="1.75" stroke="currentColor" strokeWidth="1.35" />
      <path
        d="M10.75 5.25V3.75C10.75 3.19772 10.3023 2.75 9.75 2.75H3.75C3.19772 2.75 2.75 3.19772 2.75 3.75V9.75C2.75 10.3023 3.19772 10.75 3.75 10.75H5.25"
        stroke="currentColor"
        strokeWidth="1.35"
      />
    </svg>
  );
}

export function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 2.75V10.25M8 10.25L5.25 7.5M8 10.25L10.75 7.5M2.75 12.75H13.25"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ClockIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="5.75" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 4.75V8.25L10.5 9.75" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function CloseIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4.25 4.25L11.75 11.75M11.75 4.25L4.25 11.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.25 8.5L6.5 11.75L12.75 4.75" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ChevronLeftIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M9.75 3.75L5.5 8L9.75 12.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
