
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';

interface DiceRollerProps {
  targetValue: number | null;
  onComplete: () => void;
  isRolling: boolean;
}

const DiceRoller: React.FC<DiceRollerProps> = ({ targetValue, onComplete, isRolling }) => {
  const [displayValue, setDisplayValue] = useState<number>(1);
  const [isFinishing, setIsFinishing] = useState(false);

  useEffect(() => {
    if (isRolling) {
      setIsFinishing(false);
      // Fast randomizing effect
      const interval = setInterval(() => {
        setDisplayValue(Math.floor(Math.random() * 20) + 1);
      }, 50);

      // After 1.5 seconds, start the "landing" phase
      const timer = setTimeout(() => {
        clearInterval(interval);
        if (targetValue !== null) {
          setDisplayValue(targetValue);
          setIsFinishing(true);
          // Wait for the final snap/shake animation before calling onComplete
          setTimeout(() => {
            onComplete();
          }, 800);
        }
      }, 1500);

      return () => {
        clearInterval(interval);
        clearTimeout(timer);
      };
    }
  }, [isRolling, targetValue, onComplete]);

  return (
    <AnimatePresence>
      {isRolling && (
        <motion.div
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.5 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-md"
        >
          <div className="relative group">
            {/* Magical Circle Background */}
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 10, repeat: Infinity, ease: "linear" }}
              className="absolute inset-0 -m-20 border-2 border-gold/5 rounded-full"
            />
            <motion.div
              animate={{ rotate: -360 }}
              transition={{ duration: 15, repeat: Infinity, ease: "linear" }}
              className="absolute inset-0 -m-16 border border-gold/10 rounded-full border-dashed"
            />
            
            {/* Inner Glow */}
            <div className="absolute -inset-10 bg-gold/10 blur-3xl rounded-full" />
            
            {/* The D20 Visual */}
            <motion.div
              animate={isFinishing ? {
                rotate: [0, -720, -710, -720],
                scale: [1, 1.4, 1.2],
                y: [0, -40, 0]
              } : {
                rotate: [0, 360],
                x: [0, -5, 5, -5, 0],
                y: [0, 5, -5, 5, 0]
              }}
              transition={isFinishing ? {
                duration: 0.8,
                ease: "backOut"
              } : {
                rotate: { duration: 0.3, repeat: Infinity, ease: "linear" },
                x: { duration: 0.4, repeat: Infinity, ease: "linear" },
                y: { duration: 0.3, repeat: Infinity, ease: "linear" }
              }}
              className="relative w-40 h-40 flex items-center justify-center pointer-events-none"
            >
              {/* Dynamic Spotlight */}
              <motion.div 
                animate={isFinishing ? { opacity: [0, 1, 0] } : { opacity: 0 }}
                transition={{ duration: 0.8 }}
                className="absolute inset-0 bg-white/40 blur-2xl rounded-full scale-150 z-[-1]"
              />

              <svg 
                viewBox="0 0 100 100" 
                className={`w-full h-full drop-shadow-[0_0_30px_rgba(212,175,55,0.4)] transition-colors duration-500 ${isFinishing ? 'text-gold' : 'text-gold/60'}`}
              >
                <defs>
                  <linearGradient id="diceGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#252535" />
                    <stop offset="100%" stopColor="#0a0a12" />
                  </linearGradient>
                </defs>
                {/* 20-sided polygon path (simplified front face) */}
                <path
                  d="M50 5 L90 25 L90 75 L50 95 L10 75 L10 25 Z"
                  fill="url(#diceGrad)"
                  stroke="currentColor"
                  strokeWidth="2"
                />
                <path
                  d="M50 5 L50 35 M90 25 L50 35 M10 25 L50 35 M50 95 L50 65 M90 75 L50 65 M10 75 L50 65 M50 35 L50 65"
                  stroke="currentColor"
                  strokeWidth="1"
                  strokeOpacity="0.4"
                />
              </svg>
              
              <div className="absolute inset-0 flex items-center justify-center">
                <AnimatePresence mode="popLayout">
                  <motion.span 
                    key={displayValue}
                    initial={{ opacity: 0.5, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 1.2 }}
                    className={`cinzel font-black tracking-tighter transition-all duration-300 ${isFinishing ? 'text-gold text-6xl drop-shadow-[0_0_10px_rgba(212,175,55,0.8)]' : 'text-white/60 text-4xl'}`}
                  >
                    {displayValue}
                  </motion.span>
                </AnimatePresence>
              </div>
            </motion.div>

            {/* Critical Success/Fail Text */}
            {isFinishing && (targetValue === 20 || targetValue === 1) && (
              <motion.div
                initial={{ opacity: 0, scale: 0 }}
                animate={{ opacity: 1, scale: 1 }}
                className={`absolute -top-16 left-1/2 -translate-x-1/2 whitespace-nowrap cinzel font-black text-xl tracking-widest ${targetValue === 20 ? 'text-green-400' : 'text-red-500'}`}
              >
                {targetValue === 20 ? 'CRITICAL SUCCESS!' : 'CRITICAL FAIL!'}
              </motion.div>
            )}

            {/* Label */}
            <motion.p 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="mt-16 text-center cinzel text-gold/40 text-xs tracking-[0.5em] uppercase font-bold"
            >
              {isFinishing ? 'The Gods Have Spoken' : 'Rolling for destiny'}
            </motion.p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default DiceRoller;
