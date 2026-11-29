import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

interface AnimatedSplashScreenProps {
  onComplete: () => void;
}

/**
 * PART 1: ANIMATED INTRO / SPLASH SCREEN (Official Deck Salone Brand Logo)
 * Stage 1 (0–300ms): Pure black background (#000000)
 * Stage 2 (300–1,000ms): Official Deck Salone symbol fades in + scales from 85% to 100%
 * Stage 3 (1,000–1,600ms): Official DECK SALONE wordmark reveals smoothly + subtle yellow soundwave pulse beneath/around the logo
 * Stage 4 (1,600–2,100ms): Tagline "MUSIC • DJS • EVENTS" fades in + subtle light reflection
 * Stage 5 (2,100–2,500ms): Smooth fade out into onboarding
 */
export default function AnimatedSplashScreen({ onComplete }: AnimatedSplashScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [stage, setStage] = useState<1 | 2 | 3 | 4 | 5>(1);

  useEffect(() => {
    if (prefersReducedMotion) {
      const reducedTimer = setTimeout(() => {
        onComplete();
      }, 600);
      return () => clearTimeout(reducedTimer);
    }

    const t2 = setTimeout(() => setStage(2), 150);
    const t3 = setTimeout(() => setStage(3), 450);
    const t4 = setTimeout(() => setStage(4), 750);
    const t5 = setTimeout(() => setStage(5), 1000);
    const done = setTimeout(() => onComplete(), 1200);

    return () => {
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
      clearTimeout(t5);
      clearTimeout(done);
    };
  }, [onComplete, prefersReducedMotion]);

  const pulseBars = [14, 24, 36, 22, 42, 28, 18, 34, 26, 40, 20, 14];

  return (
    <motion.div
      className="fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center overflow-hidden select-none cursor-pointer"
      onClick={onComplete}
      initial={{ opacity: 1 }}
      animate={{ opacity: stage === 5 ? 0 : 1 }}
      transition={{ duration: 0.3, ease: 'easeInOut' }}
    >
      {/* Subtle ambient yellow glow behind the official logo during Stage 3 & 4 */}
      <motion.div
        className="pointer-events-none absolute w-[320px] h-[320px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(255,245,89,0.14) 0%, rgba(255,245,89,0.03) 48%, transparent 72%)',
        }}
        initial={{ opacity: 0, scale: 0.85 }}
        animate={{
          opacity: stage >= 3 && stage < 5 ? 1 : 0,
          scale: stage >= 3 ? 1.08 : 0.85,
        }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
      />

      {/* Official Deck Salone Brand Logo Container */}
      <motion.div
        className="relative z-10 flex flex-col items-center px-6"
        initial={{ opacity: 0, scale: 0.85 }}
        animate={{
          opacity: stage >= 2 ? 1 : 0,
          scale: stage >= 2 ? 1 : 0.85,
        }}
        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
      >
        {/* Official Logo Artwork (Symbol + Official Wordmark Reveal) */}
        <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center overflow-hidden">
          <picture>
            <source srcSet="/deck.webp" type="image/webp" />
            <img
              src="/deck.svg"
              alt="Deck Salone"
              width="256"
              height="256"
              fetchPriority="high"
              decoding="async"
              className="w-full h-full object-contain select-none pointer-events-none"
            />
          </picture>

          {/* Stage 2 -> Stage 3 mask that smoothly reveals the official DECK SALONE wordmark at the bottom of the artwork */}
          <motion.div
            className="pointer-events-none absolute bottom-0 inset-x-0 h-[26%] bg-black"
            initial={{ opacity: 1 }}
            animate={{ opacity: stage >= 3 ? 0 : 1 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
          />

          {/* Stage 4: Subtle light reflection across the official logo */}
          {stage >= 4 && (
            <motion.div
              className="pointer-events-none absolute inset-0 -skew-x-12"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(255,245,89,0.18) 50%, transparent 100%)',
              }}
              initial={{ x: '-130%' }}
              animate={{ x: '140%' }}
              transition={{ duration: 0.55, ease: 'easeInOut' }}
            />
          )}
        </div>

        {/* Stage 3: Subtle Left-to-Right Yellow Soundwave Pulse Beneath the Official Logo */}
        <motion.div
          className="mt-1 flex items-center justify-center gap-1.5 h-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: stage >= 3 ? 1 : 0 }}
          transition={{ duration: 0.3 }}
        >
          {pulseBars.map((height, idx) => (
            <motion.span
              key={idx}
              className="w-[2.5px] rounded-full bg-[#FFF559]"
              style={{
                height: `${Math.round(height * 0.55)}px`,
                boxShadow: '0 0 8px rgba(255, 245, 89, 0.45)',
              }}
              animate={
                stage === 3
                  ? {
                      scaleY: [0.5, 1.35, 0.75, 1],
                      opacity: [0.5, 1, 0.85, 0.9],
                    }
                  : { scaleY: 0.75, opacity: 0.75 }
              }
              transition={{
                duration: 0.55,
                delay: idx * 0.035,
                ease: 'easeInOut',
              }}
            />
          ))}
        </motion.div>

        {/* Stage 4: Tagline Reveal */}
        <motion.p
          className="mt-4 text-xs sm:text-sm font-bold tracking-[0.28em] text-white/90 uppercase"
          initial={{ opacity: 0, y: 6 }}
          animate={{
            opacity: stage >= 4 ? 1 : 0,
            y: stage >= 4 ? 0 : 6,
          }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
        >
          MUSIC <span className="text-[#FFF559] mx-1">•</span> DJS{' '}
          <span className="text-[#FFF559] mx-1">•</span> EVENTS
        </motion.p>
      </motion.div>

      {/* Bottom Golden Soundwave Lines */}
      <motion.div
        className="pointer-events-none absolute bottom-0 inset-x-0 h-52 overflow-hidden"
        initial={{ opacity: 0 }}
        animate={{ opacity: stage >= 3 ? 0.9 : 0 }}
        transition={{ duration: 0.5 }}
      >
        <svg viewBox="0 0 400 180" preserveAspectRatio="none" className="w-full h-full">
          {Array.from({ length: 14 }).map((_, i) => {
            const offset = i * 6;
            return (
              <path
                key={i}
                d={`M -20 ${40 + offset} Q 90 ${135 - offset * 0.6}, 210 ${110 + offset * 0.3} T 420 ${75 - offset * 0.4}`}
                fill="none"
                stroke="#FFF559"
                strokeOpacity={0.12 + (14 - i) * 0.035}
                strokeWidth="1.2"
              />
            );
          })}
        </svg>
      </motion.div>
    </motion.div>
  );
}
