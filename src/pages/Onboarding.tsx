import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import SEOHead from '@/components/SEOHead';
import { safeGetItem, safeSetItem, safeRemoveItem } from '@/lib/safeStorage';
import { useAuthStore } from '@/stores/authStore';
import { redirectAfterAuth } from '@/lib/navigation';
import api from '@/lib/api';
import OnboardingPagination from '@/components/onboarding/OnboardingPagination';
import AccountTypeSelector, {
  type OnboardingAccountType,
} from '@/components/onboarding/AccountTypeSelector';
import AuthenticationScreen from '@/components/onboarding/AuthenticationScreen';

const STEP_STORAGE_KEY = 'ds_onboarding_step';
const ROLE_STORAGE_KEY = 'ds_onboarding_role';
const MAX_STEP = 2;

/**
 * First-Time User Pre-Auth Onboarding Flow (matches Deck Salone Onboarding Guide):
 * Step ①: AnimatedSplashScreen (runs on cold launch before entering /onboarding)
 * Step ② (step === 0): Welcome / Intro — Discover Mixes, DJs & Events
 * Step ③ (step === 1): Choose Account Type — Listener / DJ / Event Organiser
 * Step ④ (step === 2): Register / Sign Up — hands off to Step ⑤ (/onboarding/setup)
 */
export default function Onboarding() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isAuthenticated, user } = useAuthStore();

  // Restore saved onboarding step if user closed the app mid-onboarding
  const [step, setStepState] = useState<number>(() => {
    const queryStep = searchParams.get('step');
    if (queryStep !== null) {
      const parsed = parseInt(queryStep, 10);
      if (!isNaN(parsed) && parsed >= 0 && parsed <= MAX_STEP) return parsed;
    }
    const saved = safeGetItem(STEP_STORAGE_KEY);
    if (saved !== null) {
      const parsed = parseInt(saved, 10);
      if (!isNaN(parsed) && parsed >= 0 && parsed <= MAX_STEP) return parsed;
    }
    return 0; // Start directly on Screen ② (Welcome / Intro) after the Splash / Brand intro
  });

  // Restore selected account role if previously chosen, otherwise null (no silent default)
  const [selectedRole, setSelectedRoleState] = useState<OnboardingAccountType | null>(() => {
    const savedRole = safeGetItem(ROLE_STORAGE_KEY);
    if (savedRole === 'USER' || savedRole === 'DJ' || savedRole === 'EVENT_ORGANIZER') {
      return savedRole;
    }
    return null;
  });
  const [eventOrganizerEnabled, setEventOrganizerEnabled] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .get('/auth/platform-config')
      .then((res) => {
        if (!active) return;
        const enabled = res.data?.data?.eventOrganizerEnabled !== false;
        setEventOrganizerEnabled(enabled);
        if (!enabled) {
          setSelectedRoleState((prev) => {
            if (prev === 'EVENT_ORGANIZER') {
              safeRemoveItem(ROLE_STORAGE_KEY);
              return null;
            }
            return prev;
          });
        }
      })
      .catch(() => {
        // Default to true if platform-config is temporarily unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  // Returning authenticated users must NEVER see onboarding screens again
  // (Skip while step === 2 so AuthenticationScreen can finish new-account creation and route to /onboarding/setup)
  useEffect(() => {
    if (isAuthenticated && user?.id && step !== 2) {
      safeSetItem('ds_onboarded', '1');
      redirectAfterAuth(user.role, navigate, { replace: true });
    }
  }, [isAuthenticated, user, navigate, step]);

  const setStep = useCallback((nextStep: number) => {
    const clamped = Math.max(0, Math.min(MAX_STEP, nextStep));
    setStepState(clamped);
    safeSetItem(STEP_STORAGE_KEY, String(clamped));
  }, []);

  const setSelectedRole = useCallback((role: OnboardingAccountType) => {
    setSelectedRoleState(role);
    safeSetItem(ROLE_STORAGE_KEY, role);
  }, []);

  const markOnboardingComplete = useCallback(() => {
    safeSetItem('ds_onboarded', '1');
    safeRemoveItem(STEP_STORAGE_KEY);
  }, []);

  return (
    <div className="min-h-[100dvh] w-full bg-black text-white flex flex-col justify-between overflow-x-hidden select-none">
      <SEOHead
        title="Welcome to Deck Salone"
        description="Stream DJ sets, follow your favourite DJs, book events and get tickets — all in one app."
      />

      <AnimatePresence mode="wait">
        {/* SCREEN ② – WELCOME / INTRO (Discover Mixes, DJs & Events) */}
        {step === 0 && (
          <motion.div
            key="screen-welcome"
            className="flex-1 flex flex-col justify-between w-full max-w-md mx-auto pb-[max(24px,env(safe-area-inset-bottom))]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* Upper Hero Image: Woman wearing yellow Deck Salone headphones */}
            <div className="relative w-full h-[54dvh] min-h-[300px] max-h-[470px] overflow-hidden bg-black">
              <img
                src="/images/onboarding-listener.jpg"
                alt="Discover Mixes, DJs & Events on Deck Salone"
                className="w-full h-full object-cover object-top"
              />
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(0,0,0,0.4) 0%, rgba(0,0,0,0) 22%, rgba(0,0,0,0.15) 62%, #000000 98%)',
                }}
              />
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.75) 100%)',
                }}
              />
            </div>

            {/* Text & Navigation Controls */}
            <div className="px-6 -mt-6 relative z-10 flex-1 flex flex-col justify-between">
              <div className="text-center">
                <h1 className="font-display text-[1.85rem] sm:text-[2.05rem] font-extrabold leading-[1.14] tracking-tight text-white">
                  Discover Mixes,
                  <br />
                  DJs &amp; Events
                </h1>
                <p className="mt-3 text-sm text-[#B3B3B3] leading-relaxed max-w-[300px] mx-auto">
                  Stream DJ sets, follow your favourite DJs, book events and get tickets — all in
                  one app.
                </p>
              </div>

              <div className="pt-6 space-y-5">
                <OnboardingPagination
                  total={3}
                  current={0}
                  onSelect={(idx) => {
                    if (idx === 0) setStep(0);
                    if (idx === 1) setStep(1);
                    if (idx === 2 && selectedRole) setStep(2);
                  }}
                />

                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="w-full h-[52px] rounded-full bg-[#FFF559] text-black font-bold text-sm sm:text-base hover:brightness-105 active:scale-[0.98] transition-all shadow-[0_6px_24px_rgba(255,245,89,0.25)]"
                >
                  Get Started
                </button>

                <p className="text-center text-xs sm:text-sm text-[#B3B3B3]">
                  Already have an account?{' '}
                  <Link
                    to="/login"
                    onClick={markOnboardingComplete}
                    className="text-[#FFF559] font-bold hover:underline ml-1"
                  >
                    Log In
                  </Link>
                </p>
              </div>
            </div>
          </motion.div>
        )}

        {/* SCREEN ③ – CHOOSE ACCOUNT TYPE */}
        {step === 1 && (
          <AccountTypeSelector
            key="screen-account-type"
            selectedRole={selectedRole}
            onSelectRole={setSelectedRole}
            onBack={() => setStep(0)}
            eventOrganizerEnabled={eventOrganizerEnabled}
            onContinue={() => {
              if (selectedRole) {
                setStep(2);
              }
            }}
          />
        )}

        {/* SCREEN ④ – REGISTER / SIGN UP */}
        {step === 2 && (
          <AuthenticationScreen
            key="screen-register"
            accountType={selectedRole || 'USER'}
            onBack={() => setStep(1)}
            onCompleted={markOnboardingComplete}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
