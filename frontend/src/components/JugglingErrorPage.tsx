import { useCallback, useRef, useState } from 'react';
import './JugglingErrorPage.css';
import { errorPageColors, themeVar } from '../colors';

const errorPageColor = (key: keyof typeof errorPageColors) => themeVar(errorPageColors[key]);

const BALL_COUNT = 5;
const THROW_SPEED = 1.2;
const SIZE = 34;
const START_TOP = 245;
const FLOOR = 420;
const DROP = FLOOR - START_TOP;

function rng(s: number): number {
  const x = Math.sin(s * 99.137) * 43758.5453;
  return x - Math.floor(x);
}

const PALETTE = [
  { background: errorPageColor('ballRed'), border: 'none' },
  { background: errorPageColor('ballDark'), border: 'none' },
  { background: 'var(--mantine-color-white)', border: `3px solid ${errorPageColor('ballDark')}` },
  { background: errorPageColor('ballBlue'), border: 'none' },
] as const;

const DEFAULT_ERROR_TEXT =
  'JugglingError: ball capacity exceeded -- too many in the air\n' +
  '    at Juggler.catch (juggler.js:42:17)\n' +
  '    at Stage.loop (stage.js:118:9)\n' +
  '    at requestAnimationFrame (<anonymous>)\n' +
  'trace-id: 7f3a9c12-5e8d-4b1a-9c30-1f2e4d6a8b90';

interface JugglingErrorPageProps {
  error?: Error;
  onRetry?: () => void;
}

export function JugglingErrorPage({ error, onRetry }: JugglingErrorPageProps) {
  const [nonces, setNonces] = useState<Record<number, number>>({});
  const [copied, setCopied] = useState(false);
  const [copyHover, setCopyHover] = useState(false);
  const [retryHover, setRetryHover] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const displayText = error
    ? `${error.name}: ${error.message}\n${error.stack ?? ''}`
    : DEFAULT_ERROR_TEXT;

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(displayText).catch(() => {});
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1600);
  }, [displayText]);

  const handleRetry = useCallback(() => {
    if (onRetry) {
      onRetry();
    } else {
      window.location.reload();
    }
  }, [onRetry]);

  const rethrow = useCallback((i: number) => {
    setNonces((prev) => ({ ...prev, [i]: (prev[i] ?? 0) + 1 }));
  }, []);

  const gap = SIZE + 16;
  const rowW = (BALL_COUNT - 1) * gap;
  const base = 2.0 / THROW_SPEED;

  const formatCode = () => {
    const colonIdx = displayText.indexOf(':');
    if (colonIdx > 0) {
      return (
        <>
          <span style={{ color: errorPageColor('dangerLight'), fontWeight: 700 }}>
            {displayText.slice(0, colonIdx)}
          </span>
          {displayText.slice(colonIdx)}
        </>
      );
    }
    return displayText;
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: errorPageColor('background'),
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
        color: errorPageColor('ink'),
        padding: '40px 24px',
        boxSizing: 'border-box',
      }}
    >
      {/* Error badge */}
      <div
        style={{
          fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
          fontSize: '13px',
          fontWeight: 700,
          letterSpacing: '0.18em',
          color: errorPageColor('danger'),
          background: errorPageColor('dangerBackground'),
          border: `1px solid ${errorPageColor('dangerBorder')}`,
          padding: '5px 12px',
          borderRadius: '6px',
          marginBottom: '18px',
        }}
      >
        ERROR 500
      </div>

      {/* Animation stage */}
      <div
        style={{
          position: 'relative',
          width: '520px',
          maxWidth: '92vw',
          height: '480px',
          overflow: 'hidden',
        }}
      >
        {Array.from({ length: BALL_COUNT }, (_, i) => {
          const x = Math.round(-rowW / 2 + i * gap);
          const peak = Math.round(120 + rng(i + 7) * 70);
          const dur = base * (0.9 + rng(i + 5) * 0.25);
          const nonce = nonces[i] ?? 0;
          const delay = nonce > 0 ? 0 : i * (0.13 / THROW_SPEED);
          const c = PALETTE[i % PALETTE.length];
          const tail = `${dur.toFixed(2)}s linear ${delay.toFixed(2)}s forwards`;

          return (
            <div
              key={`${i}-${nonce}`}
              onClick={() => rethrow(i)}
              style={
                {
                  position: 'absolute',
                  left: '50%',
                  top: `${START_TOP}px`,
                  width: `${SIZE}px`,
                  height: `${SIZE}px`,
                  marginLeft: `${-SIZE / 2}px`,
                  marginTop: `${-SIZE / 2}px`,
                  '--x': `${x}px`,
                  animation: `xset ${tail}`,
                  willChange: 'transform',
                  cursor: 'pointer',
                } as React.CSSProperties
              }
            >
              <div
                style={
                  {
                    width: '100%',
                    height: '100%',
                    '--peak': `${peak}px`,
                    '--drop': `${DROP}px`,
                    animation: `yarc ${tail}`,
                    willChange: 'transform',
                  } as React.CSSProperties
                }
              >
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    borderRadius: '50%',
                    background: c.background,
                    border: c.border,
                    boxShadow: 'var(--mantine-shadow-sm)',
                  }}
                />
              </div>
            </div>
          );
        })}

        {/* Juggler face -- Unicode exception: required by design */}
        <div
          style={{
            position: 'absolute',
            top: '42%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: '46px',
            fontWeight: 700,
            color: errorPageColor('ink'),
            whiteSpace: 'nowrap',
            userSelect: 'none',
          }}
        >
          (╯°_°)╯
        </div>
      </div>

      <h1
        style={{
          margin: '14px 0 0',
          fontSize: '34px',
          fontWeight: 700,
          letterSpacing: '-0.02em',
          textAlign: 'center',
          color: 'inherit',
        }}
      >
        We dropped the ball.
      </h1>

      <p
        style={{
          margin: '12px 0 0',
          fontSize: '16px',
          lineHeight: 1.5,
          color: errorPageColor('muted'),
          textAlign: 'center',
          maxWidth: '400px',
        }}
      >
        Something broke mid-juggle and everything came crashing down. Give it another toss.
      </p>

      {/* Developer details block */}
      <div style={{ width: '520px', maxWidth: '92vw', marginTop: '24px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '8px',
          }}
        >
          <div
            style={{
              fontSize: '12px',
              fontWeight: 600,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              color: errorPageColor('faint'),
            }}
          >
            Details for your developer
          </div>
          <button
            onClick={handleCopy}
            onMouseEnter={() => setCopyHover(true)}
            onMouseLeave={() => setCopyHover(false)}
            style={{
              border: `1px solid ${errorPageColor('buttonBorder')}`,
              background: copyHover ? errorPageColor('buttonHover') : 'var(--mantine-color-white)',
              color: errorPageColor('button'),
              cursor: 'pointer',
              fontSize: '12px',
              fontWeight: 600,
              fontFamily: 'inherit',
              padding: '5px 12px',
              borderRadius: '6px',
            }}
          >
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
        <pre
          style={{
            margin: 0,
            background: errorPageColor('codeBackground'),
            color: errorPageColor('codeInk'),
            borderRadius: '8px',
            padding: '16px 18px',
            fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: '12.5px',
            lineHeight: 1.65,
            whiteSpace: 'pre',
            overflowX: 'auto',
          }}
        >
          {formatCode()}
        </pre>
      </div>

      <button
        onClick={handleRetry}
        onMouseEnter={() => setRetryHover(true)}
        onMouseLeave={() => setRetryHover(false)}
        style={{
          marginTop: '24px',
          border: 'none',
          cursor: 'pointer',
          background: retryHover
            ? errorPageColor('accentHover')
            : errorPageColor('accent'),
          color: 'var(--mantine-color-white)',
          fontSize: '15px',
          fontWeight: 600,
          fontFamily: 'inherit',
          padding: '11px 24px',
          borderRadius: '8px',
        }}
      >
        Try juggling again
      </button>
    </div>
  );
}
