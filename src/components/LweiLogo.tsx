import React, { useId } from 'react';

interface LweiLogoProps {
  compact?: boolean;
  tone?: 'dark' | 'light';
}

export const LweiLogo: React.FC<LweiLogoProps> = ({ compact = false, tone = 'dark' }) => {
  const gradId = useId().replace(/:/g, '');
  const isDarkTone = tone === 'dark';

  const goldStops = isDarkTone
    ? ['#DFBD69', '#B68B2E', '#8C681B']
    : ['#F7DF94', '#D4AF37', '#B58E35'];

  const textGradient = isDarkTone
    ? 'linear-gradient(135deg, #8F6B1E 0%, #C69C3B 48%, #9A7423 100%)'
    : 'linear-gradient(135deg, #F8E3A3 0%, #D9B455 52%, #F1D37A 100%)';

  const subInk = isDarkTone ? '#9E7928' : '#E2C36B';

  const goldTextStyle: React.CSSProperties = {
    fontFamily: 'var(--font-serif)',
    backgroundImage: textGradient,
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    color: 'transparent',
  };

  if (compact) {
    return (
      <div className="inline-flex items-center gap-2.5 select-none">
        <svg
          width="36"
          height="24"
          viewBox="0 0 110 64"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <defs>
            <linearGradient id={`${gradId}-c`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={goldStops[0]} />
              <stop offset="50%" stopColor={goldStops[1]} />
              <stop offset="100%" stopColor={goldStops[2]} />
            </linearGradient>
          </defs>
          <path d="M8 10H18V50H38V56H8V10Z" fill={`url(#${gradId}-c)`} />
          <path
            d="M36 54C50 48 56 32 45 14C59 24 61 44 45 55C42 57 38 56 36 54Z"
            fill={`url(#${gradId}-c)`}
          />
          <path
            d="M52 54C66 48 72 32 61 14C75 24 77 44 61 55C58 57 54 56 52 54Z"
            fill={`url(#${gradId}-c)`}
          />
          <path
            d="M68 54C82 48 88 32 77 14C91 24 93 44 77 55C74 57 70 56 68 54Z"
            fill={`url(#${gradId}-c)`}
          />
        </svg>
        <div className="leading-none">
          <span className="block text-base font-bold tracking-tight" style={goldTextStyle}>
            LWEI INVEST
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center select-none">
      <div className="flex items-end gap-0.5 leading-none">
        <span
          className="text-[46px] sm:text-[52px] font-semibold tracking-tight leading-none"
          style={goldTextStyle}
        >
          L
        </span>
        {/* Triple crescent wave mark forming the stylized W */}
        <svg
          width="66"
          height="46"
          viewBox="0 0 88 60"
          fill="none"
          aria-hidden="true"
          className="-mx-1 mb-0.5"
        >
          <defs>
            <linearGradient id={`${gradId}-f`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={goldStops[0]} />
              <stop offset="50%" stopColor={goldStops[1]} />
              <stop offset="100%" stopColor={goldStops[2]} />
            </linearGradient>
          </defs>
          <path
            d="M4 51C22 45 27 25 14 7C32 18 35 42 15 54C11 56 7 54 4 51Z"
            fill={`url(#${gradId}-f)`}
          />
          <path
            d="M26 51C44 45 49 25 36 7C54 18 57 42 37 54C33 56 29 54 26 51Z"
            fill={`url(#${gradId}-f)`}
          />
          <path
            d="M48 51C66 45 71 25 58 7C76 18 79 42 59 54C55 56 51 54 48 51Z"
            fill={`url(#${gradId}-f)`}
          />
        </svg>
        <span
          className="text-[46px] sm:text-[52px] font-semibold tracking-tight leading-none"
          style={goldTextStyle}
        >
          EI
        </span>
      </div>
      <div className="w-full flex justify-end pr-0.5 -mt-1">
        <span
          className="text-sm sm:text-base font-semibold tracking-[0.06em]"
          style={{ fontFamily: 'var(--font-serif)', color: subInk }}
        >
          SDVM, S.A.
        </span>
      </div>
    </div>
  );
};
