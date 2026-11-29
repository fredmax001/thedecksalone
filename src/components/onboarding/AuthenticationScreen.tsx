import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Phone,
  Loader2,
  ChevronLeft,
  User,
  Headphones,
  Calendar,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';
import { openGoogleAuth } from '@/lib/googleAuth';
import { getStoredUtmParameters } from '@/lib/utm';
import { safeSetItem, safeRemoveItem } from '@/lib/safeStorage';
import api from '@/lib/api';
import type { OnboardingAccountType } from './AccountTypeSelector';

interface AuthenticationScreenProps {
  accountType: OnboardingAccountType;
  onBack: () => void;
  onCompleted: () => void;
}

export default function AuthenticationScreen({
  accountType,
  onBack,
  onCompleted,
}: AuthenticationScreenProps) {
  const navigate = useNavigate();
  const registerUser = useAuthStore((state) => state.register);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [stageName, setStageName] = useState('');
  const [phone, setPhone] = useState('');
  const [showPhoneInput, setShowPhoneInput] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validateForm = (): string | null => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return 'Please enter your email address.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return 'Please enter a valid email address.';
    }
    if (!password || password.length < 8) {
      return 'Password must be at least 8 characters long.';
    }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      return 'Password must include uppercase, lowercase, and a number.';
    }
    if (accountType === 'DJ' && stageName.trim().length > 0 && stageName.trim().length < 2) {
      return 'DJ stage name must be at least 2 characters.';
    }
    return null;
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    try {
      const utm = getStoredUtmParameters();
      const role =
        accountType === 'DJ'
          ? 'DJ'
          : accountType === 'EVENT_ORGANIZER'
          ? 'EVENT_ORGANIZER'
          : 'USER';

      const result = await registerUser(
        email.trim(),
        password,
        role,
        phone.trim() || undefined,
        undefined,
        'Sierra Leone',
        undefined,
        utm
      );

      if (!result.success) {
        setIsSubmitting(false);
        setError(result.error || 'Could not create your account. Please try again.');
        return;
      }

      if (accountType === 'DJ') {
        const defaultName =
          stageName.trim() ||
          email
            .split('@')[0]
            .replace(/[._-]+/g, ' ')
            .replace(/\b\w/g, (l) => l.toUpperCase());

        try {
          const formData = new FormData();
          formData.append('stageName', defaultName);
          formData.append('fullName', defaultName);
          formData.append('city', 'Freetown');
          formData.append('country', 'Sierra Leone');
          formData.append('genres', 'Afrobeats');
          formData.append('startYear', String(new Date().getFullYear()));
          await api.post('/djs', formData);
          await useAuthStore.getState().fetchMe();
        } catch (djErr) {
          console.warn('Initial DJ profile bootstrap skipped:', djErr);
        }
      }

      safeSetItem('ds_onboarded', '1');
      safeRemoveItem('ds_onboarding_step');
      safeRemoveItem('ds_onboarding_role');
      onCompleted();

      toast.success('Welcome to Deck Salone! Let’s personalise your account.');
      const nextOnboardingRoute =
        role === 'DJ'
          ? '/onboarding/setup?role=DJ&step=identity'
          : role === 'EVENT_ORGANIZER'
          ? '/onboarding/setup?role=EVENT_ORGANIZER&step=details'
          : '/onboarding/setup?role=USER&step=interests';
      navigate(nextOnboardingRoute, { replace: true });
    } catch (err: any) {
      setError(err?.message || 'An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleContinue = async () => {
    safeSetItem('ds_onboarded', '1');
    safeSetItem('ds_preferred_role', accountType);
    await openGoogleAuth();
  };

  const handleAppleContinue = () => {
    toast.info('Sign in with Apple is coming soon. Please use Email or Google.');
  };

  const handlePhoneContinue = () => {
    setShowPhoneInput((prev) => !prev);
  };

  return (
    <motion.div
      className="flex flex-col justify-between flex-1 w-full max-w-md mx-auto px-6 pt-[max(14px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]"
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -24 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
    >
      {/* Top Bar */}
      <div>
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="w-10 h-10 -ml-2 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#111111] border border-[#FFF559]/30 text-[0.6875rem] font-semibold text-[#FFF559]">
            {accountType === 'DJ' ? (
              <>
                <Headphones className="w-3.5 h-3.5" />
                <span>DJ / Creator</span>
              </>
            ) : accountType === 'EVENT_ORGANIZER' ? (
              <>
                <Calendar className="w-3.5 h-3.5" />
                <span>Event Organiser</span>
              </>
            ) : (
              <>
                <User className="w-3.5 h-3.5" />
                <span>Listener / Fan</span>
              </>
            )}
          </div>

          <div className="w-8" />
        </div>

        {/* Official Deck Salone Brand Logo */}
        <div className="mt-4 flex justify-center">
          <img
            src="/logo-web.webp"
            alt="Deck Salone"
            className="h-9 sm:h-10 w-auto object-contain select-none"
          />
        </div>

        {/* Title */}
        <h1 className="mt-4 font-display text-2xl sm:text-3xl font-bold text-white text-center tracking-tight">
          Create Account
        </h1>

        {error && (
          <div className="mt-4 rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-2.5 text-xs text-red-300 text-center">
            {error}
          </div>
        )}

        {/* Primary Email & Password Form */}
        <form onSubmit={handleSignUp} className="mt-5 space-y-3" noValidate>
          {accountType === 'DJ' && (
            <div className="relative">
              <Headphones className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#999999] pointer-events-none" />
              <input
                type="text"
                value={stageName}
                onChange={(e) => setStageName(e.target.value)}
                placeholder="DJ Stage Name (e.g. DJ Fred Max)"
                autoComplete="nickname"
                autoCapitalize="words"
                autoCorrect="off"
                spellCheck={false}
                className="w-full h-[50px] rounded-full bg-[#0C0C0C] border border-white/20 pl-12 pr-4 text-sm text-white placeholder:text-[#999999] outline-none focus:border-[#FFF559] transition-colors"
              />
            </div>
          )}

          {/* 1. Email Address */}
          <div className="relative">
            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#999999] pointer-events-none" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email Address"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              className="w-full h-[50px] rounded-full bg-[#0C0C0C] border border-white/20 pl-12 pr-4 text-sm text-white placeholder:text-[#999999] outline-none focus:border-[#FFF559] transition-colors"
            />
          </div>

          {/* Optional Phone field when Continue with Phone is toggled */}
          {showPhoneInput && (
            <div className="relative">
              <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#FFF559] pointer-events-none" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone Number (e.g. +232 76 000 000)"
                autoComplete="tel"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="w-full h-[50px] rounded-full bg-[#0C0C0C] border border-[#FFF559]/50 pl-12 pr-4 text-sm text-white placeholder:text-[#999999] outline-none focus:border-[#FFF559] transition-colors"
              />
            </div>
          )}

          {/* 2. Password */}
          <div className="relative">
            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#999999] pointer-events-none" />
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              className="w-full h-[50px] rounded-full bg-[#0C0C0C] border border-white/20 pl-12 pr-12 text-sm text-white placeholder:text-[#999999] outline-none focus:border-[#FFF559] transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-[#999999] hover:text-white transition-colors"
            >
              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>

          {/* 3. Yellow Sign Up Button */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-[52px] rounded-full bg-[#FFF559] text-black font-bold text-sm sm:text-base hover:brightness-105 active:scale-[0.98] transition-all shadow-[0_6px_24px_rgba(255,245,89,0.25)] flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Creating Account...</span>
              </>
            ) : (
              <span>Sign Up</span>
            )}
          </button>
        </form>

        {/* Divider */}
        <div className="my-4 flex items-center gap-3">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-xs text-[#999999]">or continue with</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        {/* Social & Phone Providers */}
        <div className="space-y-2.5">
          {/* 4. Continue with Apple */}
          <button
            type="button"
            onClick={handleAppleContinue}
            className="w-full h-[48px] rounded-full bg-[#0C0C0C] border border-white/20 hover:border-white/40 text-white text-sm font-medium flex items-center justify-center gap-3 transition-colors"
          >
            <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
            </svg>
            <span>Continue with Apple</span>
          </button>

          {/* 5. Continue with Google */}
          <button
            type="button"
            onClick={handleGoogleContinue}
            className="w-full h-[48px] rounded-full bg-[#0C0C0C] border border-white/20 hover:border-white/40 text-white text-sm font-medium flex items-center justify-center gap-3 transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          {/* 6. Continue with Phone */}
          <button
            type="button"
            onClick={handlePhoneContinue}
            className={`w-full h-[48px] rounded-full bg-[#0C0C0C] border text-white text-sm font-medium flex items-center justify-center gap-3 transition-colors ${
              showPhoneInput
                ? 'border-[#FFF559] text-[#FFF559]'
                : 'border-white/20 hover:border-white/40'
            }`}
          >
            <Phone className="w-4 h-4" />
            <span>{showPhoneInput ? 'Hide Phone Number Field' : 'Continue with Phone'}</span>
          </button>
        </div>
      </div>

      {/* Footer: Existing Account & Legal Links */}
      <div className="pt-4 space-y-2.5 text-center">
        <p className="text-xs text-[#B3B3B3]">
          Already have an account?{' '}
          <Link
            to="/login"
            onClick={() => {
              safeSetItem('ds_onboarded', '1');
              onCompleted();
            }}
            className="text-[#FFF559] font-bold hover:underline"
          >
            Log In
          </Link>
        </p>

        <p className="text-[0.6875rem] text-[#999999] leading-relaxed max-w-xs mx-auto">
          By signing up, you agree to our{' '}
          <Link to="/terms" className="text-[#FFF559] hover:underline">
            Terms of Use
          </Link>{' '}
          and{' '}
          <Link to="/privacy" className="text-[#FFF559] hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </div>
    </motion.div>
  );
}
