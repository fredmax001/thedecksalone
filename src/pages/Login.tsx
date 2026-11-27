import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';
import { openGoogleAuth } from '@/lib/googleAuth';
import api from '@/lib/api';
import { getApiErrorMessage } from '@/lib/apiErrors';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  UserPlus,
  Phone,
  Smartphone,
  MessageSquare,
} from 'lucide-react';
import AuthLayout from '@/components/AuthLayout';
import { redirectAfterAuth } from '@/lib/navigation';
import SEOHead from '@/components/SEOHead';

/* ─── Schema ─── */
const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email or username is required'),
  password: z.string().min(1, 'Password is required'),
});

type LoginForm = z.infer<typeof loginSchema>;

/* ─── Framer Motion easing ─── */
const ease = [0.16, 1, 0.3, 1] as [number, number, number, number];

const staggerContainer = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
    },
  },
};

const fadeUpItem = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease } },
};

export default function Login() {
  const [searchParams] = useSearchParams();
  const isAddAccount = searchParams.get('mode') === 'add_account' || searchParams.get('addAccount') === 'true';
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  // Login mode: 'password' (Email/Username/Phone + Password) vs 'otp' (Mobile Phone + OTP Code)
  const [loginMode, setLoginMode] = useState<'password' | 'otp'>('password');
  const [otpPhone, setOtpPhone] = useState('');
  const [otpChannel, setOtpChannel] = useState<'whatsapp' | 'sms'>('whatsapp');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [otpCountdown, setOtpCountdown] = useState(0);

  const { isAuthenticated, user, login, setAuth, fetchMe } = useAuthStore();
  const navigate = useNavigate();

  useEffect(() => {
    if (otpCountdown <= 0) return;
    const timer = setInterval(() => {
      setOtpCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCountdown]);

  const handleSendLoginOtp = async () => {
    const cleanPhone = otpPhone.trim();
    if (!cleanPhone || cleanPhone.length < 7) {
      setError('Please enter your registered mobile phone number.');
      return;
    }
    setError(null);
    setIsSendingOtp(true);
    try {
      const res = await api.post('/auth/phone/send-otp', {
        phone: cleanPhone,
        channel: otpChannel,
        intent: 'login',
      });
      if (res.data?.success) {
        setOtpSent(true);
        setOtpCountdown(60);
        toast.success(
          otpChannel === 'whatsapp'
            ? 'Login code sent to your WhatsApp!'
            : 'Login code sent via SMS!'
        );
      } else {
        setError(res.data?.error || 'Could not send login code.');
      }
    } catch (err: any) {
      setError(getApiErrorMessage(err, 'Failed to send verification code.'));
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleOtpLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = otpPhone.trim();
    const cleanCode = otpCode.trim();
    if (!cleanPhone || cleanPhone.length < 7) {
      setError('Please enter your mobile phone number.');
      return;
    }
    if (!/^\d{6}$/.test(cleanCode)) {
      setError('Please enter the 6-digit verification code.');
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await api.post('/auth/phone/verify', {
        phone: cleanPhone,
        code: cleanCode,
        intent: 'login',
      });
      if (res.data?.success && res.data?.data) {
        const { user: loggedInUser, token } = res.data.data;
        setAuth(loggedInUser, token);
        await fetchMe();
        setIsSubmitting(false);
        const activeUser = useAuthStore.getState().user || loggedInUser;
        if (isAddAccount) {
          toast.success(`Account added: ${activeUser?.name || activeUser?.username || activeUser?.phone || 'Logged in'}`);
        }
        redirectAfterAuth(activeUser?.role, navigate);
      } else {
        setIsSubmitting(false);
        setError(res.data?.error || 'Invalid verification code.');
      }
    } catch (err: any) {
      setIsSubmitting(false);
      setError(getApiErrorMessage(err, 'Could not verify code. Please try again.'));
    }
  };

  useEffect(() => {
    if (!isAddAccount && isAuthenticated && user?.id) {
      redirectAfterAuth(user?.role, navigate);
    }
  }, [isAuthenticated, user, isAddAccount]);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  useEffect(() => {
    const errParam = searchParams.get('error');
    if (errParam) {
      if (errParam === 'google_auth_failed') {
        setError('Google sign in could not be completed. Please try again.');
      } else if (errParam === 'access_denied') {
        setError('Sign in was cancelled.');
      } else {
        setError(`Sign in failed: ${errParam}`);
      }
    }
  }, [searchParams]);

  useEffect(() => {
    try {
      const savedRemember = localStorage.getItem('deck_salone_remember_me');
      if (savedRemember === 'true') {
        setRememberMe(true);
        const savedEmail = localStorage.getItem('deck_salone_saved_email');
        if (savedEmail) setValue('email', savedEmail);
      }
    } catch (e) {
      console.warn('LocalStorage error reading saved credentials:', e);
    }
  }, [setValue]);

  const onSubmit = async (data: LoginForm) => {
    setError(null);
    setIsSubmitting(true);

    const cleanIdentifier = data.email.trim();

    try {
      // Never persist the raw password — clean up any previously saved one.
      localStorage.removeItem('deck_salone_saved_password');
      if (rememberMe) {
        localStorage.setItem('deck_salone_remember_me', 'true');
        localStorage.setItem('deck_salone_saved_email', cleanIdentifier);
      } else {
        localStorage.removeItem('deck_salone_remember_me');
        localStorage.removeItem('deck_salone_saved_email');
      }
    } catch (e) {
      console.warn('LocalStorage error saving credentials:', e);
    }

    const result = await login(cleanIdentifier, data.password);
    setIsSubmitting(false);
    if (result.success) {
      const activeUser = useAuthStore.getState().user;
      if (isAddAccount) {
        toast.success(`Account added: ${activeUser?.name || activeUser?.username || activeUser?.email || 'Logged in'}`);
      }
      redirectAfterAuth(activeUser?.role, navigate);
    } else {
      setError(result.error || 'Login failed');
    }
  };

  const handleGoogleLogin = async () => {
    try {
      await openGoogleAuth();
    } catch (err) {
      console.error('Google login error:', err);
      setError('Could not open Google sign-in. Please try again.');
    }
  };

  return (
    <AuthLayout
      quote="Join verified DJs shaping the sound of Sierra Leone."
      statLine="Upload mixes, get booked, grow your audience"
    >
      <SEOHead
        title={isAddAccount ? 'Add Another Account' : 'Sign In'}
        description={isAddAccount ? 'Add an additional account to switch anytime.' : 'Sign in to your Deck Salone account.'}
      />
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease }}
        className="bg-black-surface border border-dark-gray rounded-2xl p-6 sm:p-10 shadow-[0_8px_32px_rgba(0,0,0,0.3)] relative"
      >
        {isAddAccount && (
          <div className="mb-6 p-3.5 rounded-xl bg-gold/10 border border-gold/30 flex items-start gap-3">
            <UserPlus className="w-5 h-5 text-gold shrink-0 mt-0.5" />
            <div className="text-xs">
              <p className="font-semibold text-gold">Add Another Account</p>
              <p className="text-text-secondary mt-0.5">
                Sign in to link another account to this device. You can quickly switch between saved accounts from the menu.
              </p>
              {user && (
                <p className="text-[0.6875rem] text-text-muted mt-1.5">
                  Currently active:{' '}
                  <span className="text-text-primary font-medium">
                    {user.name || user.username || user.email}
                  </span>
                </p>
              )}
            </div>
          </div>
        )}

        {/* Header */}
        <div className="text-center mb-6">
          <h1 className="text-[1.75rem] sm:text-[2.25rem] font-semibold uppercase tracking-tight text-text-primary font-display">
            {isAddAccount ? 'Add Account' : 'Welcome Back'}
          </h1>
          <p className="mt-2 text-sm text-text-muted">
            {isAddAccount ? 'Sign in to add and switch to this account' : 'Sign in to your account'}
          </p>
        </div>

        {/* Sign-in Method Switcher */}
        <div className="mb-6 grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black-elevated border border-dark-gray">
          <button
            type="button"
            onClick={() => {
              setLoginMode('password');
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 h-10 rounded-lg text-xs font-semibold transition-all ${
              loginMode === 'password'
                ? 'bg-gold text-black shadow-sm'
                : 'text-text-secondary hover:text-white'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Password</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLoginMode('otp');
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 h-10 rounded-lg text-xs font-semibold transition-all ${
              loginMode === 'otp'
                ? 'bg-gold text-black shadow-sm'
                : 'text-text-secondary hover:text-white'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Mobile OTP</span>
          </button>
        </div>

        {error && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 p-3 rounded-lg bg-red/10 border border-red/30 text-red text-sm text-center"
          >
            {error}
          </motion.div>
        )}

        {loginMode === 'otp' ? (
          <form onSubmit={handleOtpLoginSubmit} className="flex flex-col gap-5">
            <div className="space-y-3 p-4 rounded-xl bg-black-elevated/60 border border-gold/25">
              <div className="flex items-center justify-between">
                <label className="block text-sm font-medium text-text-primary">
                  Mobile Number
                </label>
                <div className="inline-flex rounded-lg bg-black-surface border border-dark-gray p-0.5 text-[0.6875rem]">
                  <button
                    type="button"
                    onClick={() => setOtpChannel('whatsapp')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      otpChannel === 'whatsapp'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'text-text-muted hover:text-white'
                    }`}
                  >
                    WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => setOtpChannel('sms')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      otpChannel === 'sms'
                        ? 'bg-gold/20 text-gold border border-gold/30'
                        : 'text-text-muted hover:text-white'
                    }`}
                  >
                    SMS
                  </button>
                </div>
              </div>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted pointer-events-none" />
                  <input
                    type="tel"
                    value={otpPhone}
                    onChange={(e) => setOtpPhone(e.target.value)}
                    placeholder="+232 77 000 000"
                    className="w-full h-[48px] bg-black-surface border border-medium-gray rounded-lg pl-11 pr-4 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSendLoginOtp}
                  disabled={isSendingOtp || otpCountdown > 0}
                  className="h-[48px] px-4 rounded-lg bg-gold text-black font-semibold text-xs uppercase tracking-wider hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap flex items-center gap-1.5"
                >
                  {isSendingOtp ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : otpCountdown > 0 ? (
                    `Resend (${otpCountdown}s)`
                  ) : otpSent ? (
                    'Resend Code'
                  ) : (
                    'Send Code'
                  )}
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1.5">
                  6-Digit Verification Code{' '}
                  {otpSent && (
                    <span className="text-emerald-400">
                      — Sent via {otpChannel === 'whatsapp' ? 'WhatsApp' : 'SMS'}
                    </span>
                  )}
                </label>
                <div className="relative">
                  <MessageSquare className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted pointer-events-none" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit code"
                    className="w-full h-[48px] bg-black-surface border border-medium-gray rounded-lg pl-11 pr-4 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold tracking-[0.25em] font-mono"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-[48px] bg-gold-gradient text-black font-semibold text-sm uppercase tracking-wide rounded-full hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center shadow-lg shadow-gold/10"
            >
              {isSubmitting ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                'Verify & Sign In'
              )}
            </button>

            <p className="text-center text-sm text-text-secondary mt-2">
              Don&apos;t have an account?{' '}
              <Link
                to="/register"
                className="text-gold hover:text-gold-light font-medium transition-colors"
              >
                Create Account
              </Link>
            </p>
          </form>
        ) : (
        <motion.form
          onSubmit={handleSubmit(onSubmit)}
          variants={staggerContainer}
          initial="hidden"
          animate="show"
          className="flex flex-col gap-5"
        >
          {/* Email, Username, or Phone */}
          <motion.div variants={fadeUpItem}>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-text-primary mb-1.5"
            >
              Email, Username, or Phone Number
            </label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted pointer-events-none" />
              <input
                id="email"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Email, username, or +232 phone"
                {...register('email')}
                className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-4 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] ${
                  errors.email
                    ? 'border-red focus:border-red focus:shadow-[0_0_0_3px_rgba(239,68,68,0.1)]'
                    : 'border-medium-gray'
                }`}
              />
            </div>
            {errors.email && (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-1.5 text-sm text-red"
              >
                {errors.email.message}
              </motion.p>
            )}
          </motion.div>

          {/* Password */}
          <motion.div variants={fadeUpItem}>
            <label
              htmlFor="password"
              className="block text-sm font-medium text-text-primary mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted pointer-events-none" />
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="••••••••"
                {...register('password')}
                className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-11 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] ${
                  errors.password
                    ? 'border-red focus:border-red focus:shadow-[0_0_0_3px_rgba(239,68,68,0.1)]'
                    : 'border-medium-gray'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary transition-colors"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <EyeOff className="w-5 h-5" />
                ) : (
                  <Eye className="w-5 h-5" />
                )}
              </button>
            </div>
            {errors.password && (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-1.5 text-sm text-red"
              >
                {errors.password.message}
              </motion.p>
            )}
          </motion.div>

          {/* Remember Me & Forgot Password */}
          <motion.div
            variants={fadeUpItem}
            className="flex items-center justify-between text-sm"
          >
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border-medium-gray bg-black-surface text-gold focus:ring-gold/20 focus:ring-offset-0 cursor-pointer accent-[#f4e059]"
              />
              <span className="text-text-secondary">Remember Me</span>
            </label>

            <Link
              to="/forgot-password"
              className="text-gold hover:text-gold-light transition-colors font-medium text-xs sm:text-sm"
            >
              Forgot Password?
            </Link>
          </motion.div>

          {/* Sign In button */}
          <motion.div variants={fadeUpItem}>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-[48px] bg-gold-gradient text-black font-semibold text-sm uppercase tracking-wide rounded-full hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center shadow-lg shadow-gold/10"
            >
              {isSubmitting ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : isAddAccount ? (
                'Add & Switch Account'
              ) : (
                'Sign In'
              )}
            </button>
          </motion.div>

          {/* Divider */}
          <motion.div
            variants={fadeUpItem}
            className="relative flex items-center gap-3 py-1"
          >
            <div className="flex-1 h-px bg-dark-gray" />
            <span className="text-xs font-medium uppercase tracking-wider text-text-muted">
              OR CONTINUE WITH
            </span>
            <div className="flex-1 h-px bg-dark-gray" />
          </motion.div>

          {/* Google Login */}
          <motion.div variants={fadeUpItem}>
            <button
              type="button"
              onClick={handleGoogleLogin}
              className="w-full h-[48px] bg-white hover:bg-gray-100 text-black text-sm font-bold rounded-xl flex items-center justify-center gap-3 transition-all shadow-md active:scale-95 border border-white/20"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>
          </motion.div>

          {/* Footer */}
          <motion.p
            variants={fadeUpItem}
            className="text-center text-sm text-text-secondary mt-2"
          >
            Don&apos;t have an account?{' '}
            <Link
              to="/register"
              className="text-gold hover:text-gold-light font-medium transition-colors"
            >
              Join as DJ or Fan
            </Link>
          </motion.p>
        </motion.form>
        )}
      </motion.div>
    </AuthLayout>
  );
}
