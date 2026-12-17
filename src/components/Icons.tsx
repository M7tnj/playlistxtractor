/** Inline SVG icon set (license-clean: hand-drawn, no third-party assets). */
import type { ReactNode } from 'react';

interface P {
  size?: number;
}

const S = ({ size = 18, children, vb = 24 }: { size?: number; children: ReactNode; vb?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox={`0 0 ${vb} ${vb}`}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

export const IconUpload = ({ size }: P) => (
  <S size={size}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1="12" y1="3" x2="12" y2="15" />
  </S>
);

export const IconSearch = ({ size }: P) => (
  <S size={size}>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </S>
);

export const IconPlay = ({ size }: P) => (
  <S size={size} vb={24}>
    <polygon points="6 4 20 12 6 20" fill="currentColor" stroke="none" />
  </S>
);

export const IconPause = ({ size }: P) => (
  <S size={size}>
    <rect x="5" y="4" width="4.5" height="16" fill="currentColor" stroke="none" />
    <rect x="14.5" y="4" width="4.5" height="16" fill="currentColor" stroke="none" />
  </S>
);

export const IconPrev = ({ size }: P) => (
  <S size={size}>
    <polygon points="19 20 9 12 19 4" fill="currentColor" stroke="none" />
    <line x1="5" y1="19" x2="5" y2="5" />
  </S>
);

export const IconNext = ({ size }: P) => (
  <S size={size}>
    <polygon points="5 4 15 12 5 20" fill="currentColor" stroke="none" />
    <line x1="19" y1="19" x2="19" y2="5" />
  </S>
);

export const IconDownload = ({ size }: P) => (
  <S size={size}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </S>
);

export const IconShuffle = ({ size }: P) => (
  <S size={size}>
    <polyline points="16 3 21 3 21 8" />
    <line x1="4" y1="20" x2="21" y2="3" />
    <polyline points="21 16 21 21 16 21" />
    <line x1="15" y1="15" x2="21" y2="21" />
    <line x1="4" y1="4" x2="9" y2="9" />
  </S>
);

export const IconRepeat = ({ size }: P) => (
  <S size={size}>
    <polyline points="17 1 21 5 17 9" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <polyline points="7 23 3 19 7 15" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
  </S>
);

export const IconVolume = ({ size }: P) => (
  <S size={size}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19" fill="currentColor" stroke="none" />
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
  </S>
);

export const IconSun = ({ size }: P) => (
  <S size={size}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </S>
);

export const IconMoon = ({ size }: P) => (
  <S size={size}>
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  </S>
);

export const IconMonitor = ({ size }: P) => (
  <S size={size}>
    <rect x="2" y="3" width="20" height="14" rx="2" />
    <line x1="8" y1="21" x2="16" y2="21" />
    <line x1="12" y1="17" x2="12" y2="21" />
  </S>
);

export const IconSettings = ({ size }: P) => (
  <S size={size}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </S>
);

export const IconTrash = ({ size }: P) => (
  <S size={size}>
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </S>
);

export const IconPlus = ({ size }: P) => (
  <S size={size}>
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </S>
);

export const IconChevron = ({ size }: P) => (
  <S size={size}>
    <polyline points="6 9 12 15 18 9" />
  </S>
);

export const IconX = ({ size }: P) => (
  <S size={size}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </S>
);

export const IconMic = ({ size }: P) => (
  <S size={size}>
    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <line x1="12" y1="19" x2="12" y2="23" />
  </S>
);

export const IconLink = ({ size }: P) => (
  <S size={size}>
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  </S>
);

export const IconList = ({ size }: P) => (
  <S size={size}>
    <line x1="8" y1="6" x2="21" y2="6" />
    <line x1="8" y1="12" x2="21" y2="12" />
    <line x1="8" y1="18" x2="21" y2="18" />
    <line x1="3" y1="6" x2="3.01" y2="6" />
    <line x1="3" y1="12" x2="3.01" y2="12" />
    <line x1="3" y1="18" x2="3.01" y2="18" />
  </S>
);

export const IconBug = ({ size }: P) => (
  <S size={size}>
    <rect x="8" y="6" width="8" height="12" rx="4" />
    <line x1="12" y1="18" x2="12" y2="22" />
    <line x1="4" y1="12" x2="8" y2="12" />
    <line x1="16" y1="12" x2="20" y2="12" />
    <line x1="6" y1="7" x2="9" y2="9" />
    <line x1="18" y1="7" x2="15" y2="9" />
  </S>
);

export const IconLogo = ({ size = 24 }: P) => (
  <S size={size}>
    <path d="M4 20V4h4l8 10V4h4v16h-4L8 10v10z" fill="currentColor" stroke="none" />
  </S>
);
