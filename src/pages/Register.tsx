import { useState, useCallback, useRef, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuthStore } from '@/stores/authStore';
import { openGoogleAuth } from '@/lib/googleAuth';
import api from '@/lib/api';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  User,
  Phone,
  MapPin,
  Calendar,
  Upload,
  Loader2,
  CheckCircle,
  ChevronRight,
  Headphones,
  Users,
  Building2,
  Globe,
  MessageSquare,
  Smartphone,
} from 'lucide-react';
import { toast } from 'sonner';
import AuthLayout from '@/components/AuthLayout';
import PasswordStrength from '@/components/PasswordStrength';
import { passwordSchema } from '@/lib/schemas';
import { redirectAfterAuth } from '@/lib/navigation';
import { getApiErrorMessage } from '@/lib/apiErrors';
import SEOHead from '@/components/SEOHead';
import TurnstileWidget from '@/components/TurnstileWidget';
import { getStoredUtmParameters } from '@/lib/utm';
import { AFRICAN_COUNTRIES } from '@/lib/africanCountries';

/* ─── Constants ─── */
const CITIES = [
  'Freetown', 'Bo', 'Kenema', 'Makeni', 'Koidu Town', 'Port Loko',
  'Lunsar', 'Waterloo', 'Kabala', 'Magburaka', 'Kailahun', 'Moyamba',
  'Pujehun', 'Bonthe', 'Kambia', 'Other',
] as const;

const GENRES = [
  'Afrobeats', 'Amapiano', 'Dancehall', 'Hip Hop', 'Gospel',
  'Salone Mix', 'Club Mix', 'Throwback', 'Reggae', 'R&B',
] as const;

const EVENT_TYPES = [
  'Club Nights',
  'Concerts & Festivals',
  'Beach Parties',
  'Corporate Events',
  'Weddings & Private',
  'Campus Shows',
  'Cultural & Community',
  'Pool Parties',
] as const;

const GENDER_OPTIONS = [
  { value: '', label: 'Select gender' },
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'NON_BINARY', label: 'Non-binary' },
  { value: 'OTHER', label: 'Other' },
  { value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say' },
] as const;

const ease = [0.16, 1, 0.3, 1] as [number, number, number, number];

/* ─── Schemas ─── */

// DJ Step 1
const djStep1Schema = z.object({
  email: z.string().min(1, 'Email is required').email('Invalid email format'),
  password: passwordSchema,
  confirmPassword: z.string().min(1, 'Please confirm your password'),
  stageName: z.string().min(2, 'Stage name must be at least 2 characters'),
  fullName: z.string().min(2, 'Full name must be at least 2 characters'),
  phone: z.string().optional(),
  gender: z.string().optional(),
  country: z.string().min(1, 'Please select your country'),
  terms: z.literal(true),
}).refine((d) => d.password === d.confirmPassword, {
  message: "Passwords don't match",
  path: ['confirmPassword'],
});

// DJ Step 2
const djStep2Schema = z.object({
  city: z.string().min(1, 'Please select a city'),
  genres: z.array(z.string()).min(1, 'Select at least one genre'),
  startYear: z
    .string()
    .min(1, 'Year started is required')
    .refine((val) => {
      const num = parseInt(val, 10);
      return !isNaN(num) && num >= 1980 && num <= new Date().getFullYear();
    }, 'Enter a valid year (e.g., 2015)'),
  bio: z.string().max(500, 'Bio must not exceed 500 characters').optional(),
});

// User (simple, single step)
const userSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().min(1, 'Email is required').email('Invalid email format'),
  phone: z.string().optional(),
  gender: z.string().optional(),
  country: z.string().min(1, 'Please select your country'),
  password: passwordSchema,
  confirmPassword: z.string().min(1, 'Please confirm your password'),
  terms: z.literal(true),
}).refine((d) => d.password === d.confirmPassword, {
  message: "Passwords don't match",
  path: ['confirmPassword'],
});

// Event Organizer (single comprehensive step)
const organizerSchema = z.object({
  organizationName: z.string().min(2, 'Organization / Brand name must be at least 2 characters'),
  name: z.string().min(2, 'Contact person name must be at least 2 characters'),
  email: z.string().min(1, 'Email is required').email('Invalid email format'),
  whatsappNumber: z.string().min(6, 'Phone / WhatsApp number is required for event coordination'),
  country: z.string().min(1, 'Please select your country'),
  city: z.string().min(1, 'Please enter or select your city'),
  eventTypes: z.array(z.string()).min(1, 'Select at least one event type you organize'),
  website: z.string().optional(),
  bio: z.string().max(500, 'Bio must not exceed 500 characters').optional(),
  password: passwordSchema,
  confirmPassword: z.string().min(1, 'Please confirm your password'),
  terms: z.literal(true),
}).refine((d) => d.password === d.confirmPassword, {
  message: "Passwords don't match",
  path: ['confirmPassword'],
});

type DjStep1Form = z.infer<typeof djStep1Schema>;
type DjStep2Form = z.infer<typeof djStep2Schema>;
type UserForm = z.infer<typeof userSchema>;
type OrganizerForm = z.infer<typeof organizerSchema>;

/* ─── Variants ─── */
const pageVariants = {
  enter: (direction: number) => ({ x: direction > 0 ? 20 : -20, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (direction: number) => ({ x: direction > 0 ? -20 : 20, opacity: 0 }),
};

const fadeUpItem = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease } },
};

const inputCls = (hasErr?: boolean) =>
  `w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-4 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] ${hasErr ? 'border-red' : 'border-medium-gray'}`;

const iconCls = 'absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted pointer-events-none';

/* ─── Register Page ─── */
export default function Register() {
  // Which account type the user chose: null = not chosen yet, 'DJ', 'USER', or 'EVENT_ORGANIZER'
  const [accountType, setAccountType] = useState<'DJ' | 'USER' | 'EVENT_ORGANIZER' | null>(null);
  const [selectedRoleCard, setSelectedRoleCard] = useState<'USER' | 'DJ' | 'ORGANIZER'>('USER');
  const [platformConfig, setPlatformConfig] = useState<{
    eventOrganizerEnabled: boolean;
    phoneOtpSignupEnabled: boolean;
  }>({
    eventOrganizerEnabled: false,
    phoneOtpSignupEnabled: true,
  });

  // Sign-up method: Email vs Mobile Phone OTP (via Sent.dm WhatsApp / SMS)
  const [signupMethod, setSignupMethod] = useState<'email' | 'phone'>('email');
  const [otpPhone, setOtpPhone] = useState('');
  const [otpChannel, setOtpChannel] = useState<'whatsapp' | 'sms'>('whatsapp');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [otpCountdown, setOtpCountdown] = useState(0);

  const [step, setStep] = useState(1); // only relevant for DJ flow
  const [direction, setDirection] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const register = useAuthStore((state) => state.register);
  const setAuth = useAuthStore((state) => state.setAuth);
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isRegisteringRef = useRef(false);

  useEffect(() => {
    if (isAuthenticated && user?.id && !isRegisteringRef.current && !isSubmitting && !completed) {
      redirectAfterAuth(user?.role, navigate);
    }
  }, [isAuthenticated, user, navigate, isSubmitting, completed]);

  // Fetch public platform feature flags (whether Event Organizer sign-up & Phone OTP sign-up are enabled)
  useEffect(() => {
    let mounted = true;
    api
      .get('/auth/platform-config')
      .then((res) => {
        if (mounted && res.data?.data) {
          const cfg = res.data.data;
          setPlatformConfig({
            eventOrganizerEnabled: Boolean(cfg.eventOrganizerEnabled),
            phoneOtpSignupEnabled: cfg.phoneOtpSignupEnabled !== false,
          });
          if (!cfg.eventOrganizerEnabled && selectedRoleCard === 'ORGANIZER') {
            setSelectedRoleCard('USER');
          }
          if (cfg.phoneOtpSignupEnabled === false) {
            setSignupMethod('email');
          }
        }
      })
      .catch(() => {
        // Keep safe defaults (eventOrganizerEnabled: false, phoneOtpSignupEnabled: true)
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Countdown timer for OTP resend
  useEffect(() => {
    if (otpCountdown <= 0) return;
    const timer = setInterval(() => {
      setOtpCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCountdown]);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [selectedEventTypes, setSelectedEventTypes] = useState<string[]>([]);
  const [bioLength, setBioLength] = useState(0);
  const [orgBioLength, setOrgBioLength] = useState(0);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string>('');
  const avatarInputRef = useRef<HTMLInputElement>(null);

  /* ─── DJ Step 1 Form ─── */
  const {
    register: regDj1,
    handleSubmit: handleDj1,
    watch: watchDj1,
    setValue: setDj1Value,
    formState: { errors: errDj1 },
  } = useForm<DjStep1Form>({ resolver: zodResolver(djStep1Schema as never) });

  /* ─── DJ Step 2 Form ─── */
  const {
    register: regDj2,
    handleSubmit: handleDj2,
    formState: { errors: errDj2 },
    setValue: setDj2Value,
  } = useForm<DjStep2Form>({
    resolver: zodResolver(djStep2Schema),
    defaultValues: { genres: [], startYear: '' },
  });

  /* ─── User Form ─── */
  const {
    register: regUser,
    handleSubmit: handleUserSubmit,
    watch: watchUser,
    setValue: setUserValue,
    formState: { errors: errUser },
  } = useForm<UserForm>({ resolver: zodResolver(userSchema as never) });

  /* ─── Event Organizer Form ─── */
  const {
    register: regOrg,
    handleSubmit: handleOrgSubmit,
    watch: watchOrg,
    setValue: setOrgValue,
    formState: { errors: errOrg },
  } = useForm<OrganizerForm>({
    resolver: zodResolver(organizerSchema as never),
    defaultValues: { eventTypes: [], country: 'Sierra Leone', city: 'Freetown' },
  });

  const djPasswordValue = watchDj1('password') || '';
  const userPasswordValue = watchUser('password') || '';
  const orgPasswordValue = watchOrg('password') || '';

  // Keep dummy email synced when user selects Mobile Phone OTP sign-up (so email schema validation passes)
  useEffect(() => {
    const placeholder = 'otp@decksalone.com';
    if (signupMethod === 'phone') {
      setUserValue('email', placeholder, { shouldValidate: false });
      setDj1Value('email', placeholder, { shouldValidate: false });
      setOrgValue('email', placeholder, { shouldValidate: false });
    } else {
      if (watchUser('email') === placeholder) setUserValue('email', '');
      if (watchDj1('email') === placeholder) setDj1Value('email', '');
      if (watchOrg('email') === placeholder) setOrgValue('email', '');
    }
  }, [signupMethod, setUserValue, setDj1Value, setOrgValue, watchUser, watchDj1, watchOrg]);

  const handleSendSignupOtp = useCallback(async () => {
    const cleanPhone = otpPhone.trim();
    if (!cleanPhone || cleanPhone.length < 7) {
      setError('Please enter a valid mobile phone number first.');
      return;
    }
    setError(null);
    setIsSendingOtp(true);
    try {
      const res = await api.post('/auth/phone/send-otp', {
        phone: cleanPhone,
        channel: otpChannel,
        intent: 'register',
      });
      if (res.data?.success) {
        setOtpSent(true);
        setOtpCountdown(60);
        // Also populatewhatsappNumber on Organizer form if empty
        if (!watchOrg('whatsappNumber')) {
          setOrgValue('whatsappNumber', cleanPhone, { shouldValidate: true });
        }
        toast.success(
          otpChannel === 'whatsapp'
            ? 'Verification code sent to your WhatsApp!'
            : 'Verification code sent via SMS!'
        );
      } else {
        setError(res.data?.error || 'Could not send verification code.');
      }
    } catch (err: any) {
      setError(getApiErrorMessage(err, 'Failed to send verification code. Please check the number and try again.'));
    } finally {
      setIsSendingOtp(false);
    }
  }, [otpPhone, otpChannel, watchOrg, setOrgValue]);

  /* ─── Handlers ─── */
  const onDjStep1 = useCallback(() => {
    if (signupMethod === 'phone') {
      if (!otpPhone.trim() || otpPhone.trim().length < 7) {
        setError('Please enter a valid mobile phone number.');
        return;
      }
      if (!/^\d{6}$/.test(otpCode.trim())) {
        setError('Please enter the 6-digit OTP verification code sent to your phone.');
        return;
      }
    }
    setError(null);
    setDirection(1);
    setStep(2);
  }, [signupMethod, otpPhone, otpCode]);

  const onDjStep2 = useCallback(
    async (data: DjStep2Form) => {
      isRegisteringRef.current = true;
      setIsSubmitting(true);
      setError(null);
      const step1 = watchDj1();
      const utm = getStoredUtmParameters();

      if (signupMethod === 'phone') {
        try {
          const verifyRes = await api.post('/auth/phone/verify', {
            phone: otpPhone.trim(),
            code: otpCode.trim(),
            intent: 'register',
            role: 'DJ',
            name: step1.fullName,
            stageName: step1.stageName,
            password: step1.password,
            gender: step1.gender,
            country: step1.country,
            city: data.city,
            genres: data.genres,
            startYear: data.startYear,
            bio: data.bio,
          });
          if (!verifyRes.data?.success) {
            isRegisteringRef.current = false;
            setIsSubmitting(false);
            setError(verifyRes.data?.error || 'OTP registration failed');
            return;
          }
          const { user: createdUser, token } = verifyRes.data.data;
          setAuth(createdUser, token);

          const avatarFromInput = avatarInputRef.current?.files?.[0];
          if (avatarFromInput) {
            const formData = new FormData();
            formData.append('stageName', step1.stageName);
            formData.append('fullName', step1.fullName);
            formData.append('city', data.city);
            formData.append('country', step1.country);
            data.genres.forEach((g) => formData.append('genres', g));
            formData.append('startYear', data.startYear);
            if (data.bio) formData.append('bio', data.bio);
            formData.append('avatar', avatarFromInput);
            await api.post('/djs', formData).catch(() => {});
          }
          await useAuthStore.getState().fetchMe();
        } catch (err: any) {
          isRegisteringRef.current = false;
          setIsSubmitting(false);
          setError(getApiErrorMessage(err, 'Could not verify OTP or create DJ account'));
          return;
        }

        setIsSubmitting(false);
        setCompleted(true);
        setTimeout(() => navigate('/onboarding/setup?role=DJ&step=upload'), 1500);
        return;
      }

      const result = await register(
        step1.email,
        step1.password,
        'DJ',
        step1.phone,
        step1.gender,
        step1.country,
        turnstileToken,
        utm
      );
      if (!result.success) {
        isRegisteringRef.current = false;
        setIsSubmitting(false);
        setError(result.error || 'Registration failed');
        return;
      }

      try {
        const formData = new FormData();
        formData.append('stageName', step1.stageName);
        formData.append('fullName', step1.fullName);
        formData.append('city', data.city);
        formData.append('country', step1.country);
        data.genres.forEach((g) => formData.append('genres', g));
        formData.append('startYear', data.startYear);
        if (data.bio) formData.append('bio', data.bio);
        const avatarFromInput = avatarInputRef.current?.files?.[0];
        if (avatarFromInput) formData.append('avatar', avatarFromInput);
        await api.post('/djs', formData);
        await useAuthStore.getState().fetchMe();
      } catch (err: any) {
        setIsSubmitting(false);
        setError(getApiErrorMessage(err, 'Could not create DJ profile'));
        return;
      }

      setIsSubmitting(false);
      setCompleted(true);
      setTimeout(() => navigate('/onboarding/setup?role=DJ&step=upload'), 1500);
    },
    [register, setAuth, navigate, watchDj1, turnstileToken, signupMethod, otpPhone, otpCode]
  );

  const onUserSubmit = useCallback(
    async (data: UserForm) => {
      isRegisteringRef.current = true;
      setIsSubmitting(true);
      setError(null);
      const utm = getStoredUtmParameters();

      if (signupMethod === 'phone') {
        if (!otpPhone.trim() || otpPhone.trim().length < 7) {
          isRegisteringRef.current = false;
          setIsSubmitting(false);
          setError('Please enter a valid mobile phone number.');
          return;
        }
        if (!/^\d{6}$/.test(otpCode.trim())) {
          isRegisteringRef.current = false;
          setIsSubmitting(false);
          setError('Please enter the 6-digit OTP verification code sent to your phone.');
          return;
        }

        try {
          const verifyRes = await api.post('/auth/phone/verify', {
            phone: otpPhone.trim(),
            code: otpCode.trim(),
            intent: 'register',
            role: 'USER',
            name: data.name,
            password: data.password,
            gender: data.gender,
            country: data.country,
          });
          if (!verifyRes.data?.success) {
            isRegisteringRef.current = false;
            setIsSubmitting(false);
            setError(verifyRes.data?.error || 'OTP registration failed');
            return;
          }
          const { user: createdUser, token } = verifyRes.data.data;
          setAuth(createdUser, token);
          await useAuthStore.getState().fetchMe();
        } catch (err: any) {
          isRegisteringRef.current = false;
          setIsSubmitting(false);
          setError(getApiErrorMessage(err, 'Could not verify OTP or create account'));
          return;
        }

        setIsSubmitting(false);
        setCompleted(true);
        setTimeout(() => navigate('/onboarding/setup?role=USER&step=interests'), 1500);
        return;
      }

      const result = await register(
        data.email,
        data.password,
        'USER',
        data.phone,
        data.gender,
        data.country,
        turnstileToken,
        utm
      );
      if (!result.success) {
        isRegisteringRef.current = false;
        setIsSubmitting(false);
        setError(result.error || 'Registration failed');
        return;
      }

      // Update the user's name via /users/profile
      try {
        await api.put('/users/profile', { name: data.name });
        await useAuthStore.getState().fetchMe();
      } catch {
        // name update failing is not fatal
      }

      setIsSubmitting(false);
      setCompleted(true);
      setTimeout(() => navigate('/onboarding/setup?role=USER&step=interests'), 1500);
    },
    [register, setAuth, navigate, turnstileToken, signupMethod, otpPhone, otpCode]
  );

  const onOrganizerSubmit = useCallback(
    async (data: OrganizerForm) => {
      isRegisteringRef.current = true;
      setIsSubmitting(true);
      setError(null);
      const utm = getStoredUtmParameters();

      if (signupMethod === 'phone') {
        if (!otpPhone.trim() || otpPhone.trim().length < 7) {
          isRegisteringRef.current = false;
          setIsSubmitting(false);
          setError('Please enter a valid mobile phone number.');
          return;
        }
        if (!/^\d{6}$/.test(otpCode.trim())) {
          isRegisteringRef.current = false;
          setIsSubmitting(false);
          setError('Please enter the 6-digit OTP verification code sent to your phone.');
          return;
        }

        try {
          const verifyRes = await api.post('/auth/phone/verify', {
            phone: otpPhone.trim(),
            code: otpCode.trim(),
            intent: 'register',
            role: 'EVENT_ORGANIZER',
            name: data.name,
            organizationName: data.organizationName,
            password: data.password,
            country: data.country,
            city: data.city,
            eventTypes: data.eventTypes,
            bio: data.bio,
            whatsappNumber: data.whatsappNumber || otpPhone.trim(),
            website: data.website,
          });
          if (!verifyRes.data?.success) {
            isRegisteringRef.current = false;
            setIsSubmitting(false);
            setError(verifyRes.data?.error || 'Organizer registration failed');
            return;
          }
          const { user: createdUser, token } = verifyRes.data.data;
          setAuth(createdUser, token);
          await useAuthStore.getState().fetchMe();
        } catch (err: any) {
          isRegisteringRef.current = false;
          setIsSubmitting(false);
          setError(getApiErrorMessage(err, 'Could not verify OTP or create Organizer account'));
          return;
        }

        setIsSubmitting(false);
        setCompleted(true);
        setTimeout(() => navigate('/onboarding/setup?role=EVENT_ORGANIZER&step=details'), 1500);
        return;
      }

      const result = await register(
        data.email,
        data.password,
        'EVENT_ORGANIZER',
        data.whatsappNumber,
        undefined,
        data.country,
        turnstileToken,
        utm,
        {
          name: data.name,
          organizationName: data.organizationName,
          city: data.city,
          eventTypes: data.eventTypes,
          bio: data.bio,
          whatsappNumber: data.whatsappNumber,
          website: data.website,
        }
      );
      if (!result.success) {
        isRegisteringRef.current = false;
        setIsSubmitting(false);
        setError(result.error || 'Event Organizer registration failed');
        return;
      }

      setIsSubmitting(false);
      setCompleted(true);
      setTimeout(() => navigate('/onboarding/setup?role=EVENT_ORGANIZER&step=details'), 1500);
    },
    [register, setAuth, navigate, turnstileToken, signupMethod, otpPhone, otpCode]
  );

  const toggleGenre = useCallback(
    (genre: string) => {
      setSelectedGenres((prev) => {
        const updated = prev.includes(genre)
          ? prev.filter((g) => g !== genre)
          : prev.length < 3
          ? [...prev, genre]
          : prev;
        setDj2Value('genres', updated, { shouldValidate: true });
        return updated;
      });
    },
    [setDj2Value]
  );

  const toggleEventType = useCallback(
    (eventType: string) => {
      setSelectedEventTypes((prev) => {
        const updated = prev.includes(eventType)
          ? prev.filter((t) => t !== eventType)
          : prev.length < 5
          ? [...prev, eventType]
          : prev;
        setOrgValue('eventTypes', updated, { shouldValidate: true });
        return updated;
      });
    },
    [setOrgValue]
  );

  const renderSignupMethodToggle = () => {
    if (!platformConfig.phoneOtpSignupEnabled) return null;
    return (
      <div className="mb-5">
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black-elevated border border-dark-gray">
          <button
            type="button"
            onClick={() => {
              setSignupMethod('email');
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 h-10 rounded-lg text-xs font-semibold transition-all ${
              signupMethod === 'email'
                ? 'bg-gold text-black shadow-sm'
                : 'text-text-secondary hover:text-white'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Sign up with Email</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSignupMethod('phone');
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 h-10 rounded-lg text-xs font-semibold transition-all ${
              signupMethod === 'phone'
                ? 'bg-gold text-black shadow-sm'
                : 'text-text-secondary hover:text-white'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Mobile OTP (No Email)</span>
          </button>
        </div>
      </div>
    );
  };

  const renderPhoneOtpFields = () => (
    <motion.div variants={fadeUpItem} initial="hidden" animate="show" className="space-y-3 p-4 rounded-xl bg-black-elevated/60 border border-gold/25">
      <div className="flex items-center justify-between">
        <label className="block text-sm font-medium text-text-primary">
          Mobile Number <span className="text-gold text-xs font-normal">(Verified via OTP)</span>
        </label>
        <div className="inline-flex rounded-lg bg-black-surface border border-dark-gray p-0.5 text-[0.6875rem]">
          <button
            type="button"
            onClick={() => setOtpChannel('whatsapp')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
              otpChannel === 'whatsapp' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'text-text-muted hover:text-white'
            }`}
          >
            WhatsApp
          </button>
          <button
            type="button"
            onClick={() => setOtpChannel('sms')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
              otpChannel === 'sms' ? 'bg-gold/20 text-gold border border-gold/30' : 'text-text-muted hover:text-white'
            }`}
          >
            SMS
          </button>
        </div>
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Phone className={iconCls} />
          <input
            type="tel"
            value={otpPhone}
            onChange={(e) => setOtpPhone(e.target.value)}
            placeholder="+232 77 000 000"
            className={inputCls(false)}
          />
        </div>
        <button
          type="button"
          onClick={handleSendSignupOtp}
          disabled={isSendingOtp || otpCountdown > 0}
          className="h-[48px] px-4 rounded-lg bg-gold text-black font-semibold text-xs uppercase tracking-wider hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap flex items-center gap-1.5"
        >
          {isSendingOtp ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : otpCountdown > 0 ? (
            `Resend (${otpCountdown}s)`
          ) : otpSent ? (
            'Resend OTP'
          ) : (
            'Send OTP'
          )}
        </button>
      </div>

      <div>
        <label className="block text-xs font-medium text-text-secondary mb-1.5">
          6-Digit Verification Code {otpSent && <span className="text-emerald-400">— Sent via {otpChannel === 'whatsapp' ? 'WhatsApp' : 'SMS'}</span>}
        </label>
        <div className="relative">
          <MessageSquare className={iconCls} />
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={otpCode}
            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="Enter 6-digit code (e.g. 123456)"
            className={`${inputCls(false)} tracking-[0.25em] font-mono`}
          />
        </div>
      </div>
    </motion.div>
  );

  /* ─── Completion Screen ─── */
  if (completed) {
    const isStudioRole = user?.role === 'DJ' || user?.role === 'EVENT_ORGANIZER';
    return (
      <AuthLayout quote="Your stage is waiting. Create your profile and let the world hear your sound.">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, ease }}
          className="bg-black-surface border border-dark-gray rounded-2xl p-8 sm:p-12 shadow-[0_8px_32px_rgba(0,0,0,0.3)] text-center"
        >
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 15, delay: 0.2 }}
          >
            <CheckCircle className="w-16 h-16 text-green mx-auto" />
          </motion.div>
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.4, ease }}
            className="mt-6 text-[1.75rem] font-semibold uppercase tracking-tight text-text-primary font-display"
          >
            Welcome to Deck Salone!
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5, duration: 0.4, ease }}
            className="mt-3 text-text-secondary"
          >
            {user?.role === 'EVENT_ORGANIZER'
              ? 'Your Organizer Studio is ready. Start creating events, selling tickets, and booking DJs.'
              : user?.role === 'DJ'
              ? 'Your profile is now live. Start uploading mixes and get discovered.'
              : 'Your account is ready. Start exploring DJs, mixes, and events.'}
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6, duration: 0.4, ease }}
            className="mt-8 flex flex-col sm:flex-row gap-3 justify-center"
          >
            <a
              href={isStudioRole ? '/dashboard' : '/user/dashboard'}
              className="inline-flex items-center justify-center h-[48px] px-8 bg-gold-gradient text-black font-semibold text-sm uppercase tracking-wide rounded-full hover:scale-[1.02] transition-transform"
            >
              {user?.role === 'EVENT_ORGANIZER'
                ? 'Open Organizer Studio'
                : user?.role === 'DJ'
                ? 'Go to Dashboard'
                : 'Explore Deck Salone'}
            </a>
            {user?.role === 'DJ' && (
              <a
                href="/dashboard/mixes?onboarding=upload-first-mix"
                className="inline-flex items-center justify-center h-[48px] px-8 bg-black-elevated text-text-primary font-semibold text-sm uppercase tracking-wide rounded-full border border-dark-gray hover:bg-medium-gray transition-colors"
              >
                Upload Your First Mix
              </a>
            )}
            {user?.role === 'EVENT_ORGANIZER' && (
              <a
                href="/onboarding/setup?role=EVENT_ORGANIZER&step=details"
                className="inline-flex items-center justify-center h-[48px] px-8 bg-black-elevated text-text-primary font-semibold text-sm uppercase tracking-wide rounded-full border border-dark-gray hover:bg-medium-gray transition-colors"
              >
                Complete Organiser Setup
              </a>
            )}
          </motion.div>
        </motion.div>
      </AuthLayout>
    );
  }

  /* ─── Account Type Picker ─── */
  if (!accountType) {
    return (
      <AuthLayout quote="Your stage is waiting. Create your profile and let the world hear your sound.">
        <SEOHead title="Create Account" description="Join Deck Salone as a DJ, Organizer, or Fan." />
        <div className="bg-black-surface border border-dark-gray rounded-2xl p-6 sm:p-10 shadow-[0_8px_32px_rgba(0,0,0,0.3)]">
          <div className="text-center mb-6">
            <h1 className="text-[1.625rem] sm:text-[2rem] font-bold tracking-tight text-white font-display">
              Join Deck Salone
            </h1>
            <p className="mt-1.5 text-sm text-text-muted">
              Choose how you want to use the platform.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3.5">
            {/* Fan / User option */}
            <button
              type="button"
              onClick={() => setSelectedRoleCard('USER')}
              className={`group relative flex items-center gap-4 p-4 rounded-2xl border-2 transition-all duration-200 text-left ${
                selectedRoleCard === 'USER'
                  ? 'border-gold bg-gold/10'
                  : 'border-white/10 bg-[#1B1B1B] hover:border-white/25'
              }`}
            >
              <div className="w-11 h-11 rounded-xl bg-gold/15 flex items-center justify-center flex-shrink-0">
                <User className="w-5 h-5 text-gold" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-base font-bold text-white">Fan / User</div>
                <div className="text-xs text-text-muted mt-0.5">
                  Listen, follow DJs, discover events and buy tickets
                </div>
              </div>
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 ${
                  selectedRoleCard === 'USER' ? 'bg-gold text-black' : 'border border-white/25'
                }`}
              >
                {selectedRoleCard === 'USER' && <CheckCircle className="w-3.5 h-3.5" />}
              </div>
            </button>

            {/* DJ / Creator option */}
            <button
              type="button"
              onClick={() => setSelectedRoleCard('DJ')}
              className={`group relative flex items-center gap-4 p-4 rounded-2xl border-2 transition-all duration-200 text-left ${
                selectedRoleCard === 'DJ'
                  ? 'border-gold bg-gold/10'
                  : 'border-white/10 bg-[#1B1B1B] hover:border-white/25'
              }`}
            >
              <div className="w-11 h-11 rounded-xl bg-gold/15 flex items-center justify-center flex-shrink-0">
                <Headphones className="w-5 h-5 text-gold" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-base font-bold text-white">DJ / Creator</div>
                <div className="text-xs text-text-muted mt-0.5">
                  Upload sets, grow your fanbase, get booked and run events
                </div>
              </div>
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 ${
                  selectedRoleCard === 'DJ' ? 'bg-gold text-black' : 'border border-white/25'
                }`}
              >
                {selectedRoleCard === 'DJ' && <CheckCircle className="w-3.5 h-3.5" />}
              </div>
            </button>

            {/* Event Organizer option (Controlled by Admin Feature Toggle) */}
            {platformConfig.eventOrganizerEnabled && (
              <button
                type="button"
                onClick={() => setSelectedRoleCard('ORGANIZER')}
                className={`group relative flex items-center gap-4 p-4 rounded-2xl border-2 transition-all duration-200 text-left ${
                  selectedRoleCard === 'ORGANIZER'
                    ? 'border-gold bg-gold/10'
                    : 'border-white/10 bg-[#1B1B1B] hover:border-white/25'
                }`}
              >
                <div className="w-11 h-11 rounded-xl bg-gold/15 flex items-center justify-center flex-shrink-0">
                  <Calendar className="w-5 h-5 text-gold" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-base font-bold text-white">Event Organizer</div>
                  <div className="text-xs text-text-muted mt-0.5">
                    Create events, sell tickets, manage attendees and book DJs
                  </div>
                </div>
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 ${
                    selectedRoleCard === 'ORGANIZER' ? 'bg-gold text-black' : 'border border-white/25'
                  }`}
                >
                  {selectedRoleCard === 'ORGANIZER' && <CheckCircle className="w-3.5 h-3.5" />}
                </div>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setError(null);
              setAccountType(
                selectedRoleCard === 'USER'
                  ? 'USER'
                  : selectedRoleCard === 'ORGANIZER' && platformConfig.eventOrganizerEnabled
                  ? 'EVENT_ORGANIZER'
                  : 'DJ'
              );
            }}
            className="mt-6 w-full h-12 rounded-full bg-gold text-black font-bold text-sm hover:brightness-105 active:scale-[0.98] transition-all"
          >
            Continue
          </button>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-dark-gray" />
            <span className="text-xs uppercase tracking-wider text-text-muted">OR SIGN UP WITH</span>
            <div className="h-px flex-1 bg-dark-gray" />
          </div>

          <div>
            <button
              type="button"
              onClick={() => openGoogleAuth().catch((err) => console.error('Google register error:', err))}
              className="w-full h-[48px] rounded-xl bg-white hover:bg-gray-100 text-black text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-3 transition-all shadow-md active:scale-95 border border-white/20"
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
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>
          </div>

          <p className="mt-6 text-center text-sm text-text-secondary">
            Already have an account?{' '}
            <Link to="/login" className="text-gold hover:text-gold-light font-medium transition-colors">
              Sign in
            </Link>
          </p>
        </div>
      </AuthLayout>
    );
  }

  /* ─── USER Sign Up (simple, single step) ─── */
  if (accountType === 'USER') {
    return (
      <AuthLayout quote="Your stage is waiting. Create your profile and let the world hear your sound.">
        <div className="bg-black-surface border border-dark-gray rounded-2xl p-6 sm:p-10 shadow-[0_8px_32px_rgba(0,0,0,0.3)]">
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-xl bg-gold/15 flex items-center justify-center mx-auto mb-4">
              <Users className="w-6 h-6 text-gold" />
            </div>
            <h1 className="text-[1.625rem] sm:text-[2rem] font-semibold uppercase tracking-tight text-text-primary font-display">
              Create Your Account
            </h1>
            <p className="mt-2 text-sm text-text-muted">Quick setup — no DJ info needed</p>
          </div>

          {renderSignupMethodToggle()}

          {error && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-6 p-3 rounded-lg bg-red/10 border border-red/30 text-red text-sm text-center"
            >
              {error}
            </motion.div>
          )}

          <form onSubmit={handleUserSubmit(onUserSubmit)} className="flex flex-col gap-5">
            {/* Name */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="block text-sm font-medium text-text-primary mb-1.5">Your Name</label>
              <div className="relative">
                <User className={iconCls} />
                <input
                  type="text"
                  placeholder="Your full name"
                  {...regUser('name')}
                  className={inputCls(!!errUser.name)}
                />
              </div>
              {errUser.name && (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                  {errUser.name.message}
                </motion.p>
              )}
            </motion.div>

            {signupMethod === 'phone' ? (
              renderPhoneOtpFields()
            ) : (
              /* Email */
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">Email</label>
                <div className="relative">
                  <Mail className={iconCls} />
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    {...regUser('email')}
                    className={inputCls(!!errUser.email)}
                  />
                </div>
                {errUser.email && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                    {errUser.email.message}
                  </motion.p>
                )}
              </motion.div>
            )}

            {/* Country */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="block text-sm font-medium text-text-primary mb-1.5">Country</label>
              <div className="relative">
                <MapPin className={iconCls} />
                <select
                  {...regUser('country')}
                  className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-4 text-sm text-text-primary outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] appearance-none cursor-pointer ${errUser.country ? 'border-red' : 'border-medium-gray'}`}
                >
                  <option value="" className="bg-black-surface">Select your country</option>
                  {AFRICAN_COUNTRIES.map((country) => (
                    <option key={country} value={country} className="bg-black-surface">{country}</option>
                  ))}
                </select>
              </div>
              {errUser.country && (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                  {errUser.country.message}
                </motion.p>
              )}
            </motion.div>

            {/* Phone (only shown in Email mode since Phone mode already verified phone) */}
            {signupMethod === 'email' && (
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">
                  Phone Number <span className="text-text-muted font-normal">(optional)</span>
                </label>
                <div className="relative">
                  <Phone className={iconCls} />
                  <input
                    type="tel"
                    placeholder="+232 XX XXX XXXX"
                    {...regUser('phone')}
                    className="w-full h-[48px] bg-black-surface border border-medium-gray rounded-lg pl-11 pr-4 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)]"
                  />
                </div>
                <label className="flex items-start gap-2 cursor-pointer mt-2">
                  <input
                    type="checkbox"
                    name="phoneConsent"
                    className="accent-gold w-3.5 h-3.5 mt-0.5 rounded"
                  />
                  <span className="text-[0.75rem] text-text-secondary leading-snug">
                    I consent to receiving account notifications and ticket updates via SMS or WhatsApp.
                  </span>
                </label>
              </motion.div>
            )}

            {/* Gender */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="block text-sm font-medium text-text-primary mb-1.5">
                Gender <span className="text-text-muted font-normal">(optional)</span>
              </label>
              <div className="relative">
                <Users className={iconCls} />
                <select
                  {...regUser('gender')}
                  className="w-full h-[48px] bg-black-surface border border-medium-gray rounded-lg pl-11 pr-4 text-sm text-text-primary outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] appearance-none"
                >
                  {GENDER_OPTIONS.map((g) => (
                    <option key={g.value} value={g.value}>{g.label}</option>
                  ))}
                </select>
              </div>
            </motion.div>

            {/* Password */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="block text-sm font-medium text-text-primary mb-1.5">Password</label>
              <div className="relative">
                <Lock className={iconCls} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  {...regUser('password')}
                  className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-11 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] ${errUser.password ? 'border-red' : 'border-medium-gray'}`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary transition-colors"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {errUser.password && (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                  {errUser.password.message}
                </motion.p>
              )}
              <PasswordStrength password={userPasswordValue} />
            </motion.div>

            {/* Confirm Password */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="block text-sm font-medium text-text-primary mb-1.5">Confirm Password</label>
              <div className="relative">
                <Lock className={iconCls} />
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  {...regUser('confirmPassword')}
                  className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-11 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] ${errUser.confirmPassword ? 'border-red' : 'border-medium-gray'}`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary transition-colors"
                  tabIndex={-1}
                >
                  {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {errUser.confirmPassword && (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                  {errUser.confirmPassword.message}
                </motion.p>
              )}
            </motion.div>

            {/* Terms */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  {...regUser('terms')}
                  className="accent-gold w-4 h-4 mt-0.5 rounded"
                />
                <span className="text-sm text-text-secondary leading-relaxed">
                  I agree to the{' '}
                  <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-gold hover:text-gold-light underline">Terms of Service</a>{' '}
                  and{' '}
                  <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-gold hover:text-gold-light underline">Privacy Policy</a>
                </span>
              </label>
              {errUser.terms && (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                  {errUser.terms.message as string}
                </motion.p>
              )}
            </motion.div>

            {/* Security Verification */}
            <TurnstileWidget onVerify={(t) => setTurnstileToken(t)} />

            {/* Submit */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show" className="flex flex-col gap-3">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-[48px] bg-gold-gradient text-black font-semibold text-sm uppercase tracking-wide rounded-full hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center"
              >
                {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Create Account'}
              </button>
              <button
                type="button"
                onClick={() => setAccountType(null)}
                className="w-full h-[44px] text-sm text-text-muted hover:text-text-primary transition-colors"
              >
                ← Back
              </button>
            </motion.div>

            <p className="text-center text-sm text-text-secondary">
              Already have an account?{' '}
              <Link to="/login" className="text-gold hover:text-gold-light font-medium transition-colors">
                Sign in
              </Link>
            </p>
          </form>
        </div>
      </AuthLayout>
    );
  }

  /* ─── EVENT ORGANIZER Sign Up ─── */
  if (accountType === 'EVENT_ORGANIZER') {
    return (
      <AuthLayout quote="Bring unforgettable experiences to life. Create events, sell tickets, and book Sierra Leone's top DJs.">
        <div className="bg-black-surface border border-dark-gray rounded-2xl p-6 sm:p-10 shadow-[0_8px_32px_rgba(0,0,0,0.3)]">
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-xl bg-gold/15 flex items-center justify-center mx-auto mb-4">
              <Calendar className="w-6 h-6 text-gold" />
            </div>
            <h1 className="text-[1.5rem] sm:text-[1.875rem] font-semibold uppercase tracking-tight text-text-primary font-display">
              Event Organizer Setup
            </h1>
            <p className="mt-2 text-sm text-text-muted">
              Set up your organization profile to publish events, sell tickets, and book DJs
            </p>
          </div>

          {renderSignupMethodToggle()}

          {error && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-6 p-3 rounded-lg bg-red/10 border border-red/30 text-red text-sm text-center"
            >
              {error}
            </motion.div>
          )}

          <form onSubmit={handleOrgSubmit(onOrganizerSubmit)} className="flex flex-col gap-5">
            {/* Organization / Brand Name */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="block text-sm font-medium text-text-primary mb-1.5">
                Organization / Event Brand Name
              </label>
              <div className="relative">
                <Building2 className={iconCls} />
                <input
                  type="text"
                  placeholder="e.g. Salone Nightlife Promotions"
                  {...regOrg('organizationName')}
                  className={inputCls(!!errOrg.organizationName)}
                />
              </div>
              {errOrg.organizationName && (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                  {errOrg.organizationName.message}
                </motion.p>
              )}
            </motion.div>

            {/* Contact Person Full Name */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="block text-sm font-medium text-text-primary mb-1.5">
                Contact Person Full Name
              </label>
              <div className="relative">
                <User className={iconCls} />
                <input
                  type="text"
                  placeholder="Your full name"
                  {...regOrg('name')}
                  className={inputCls(!!errOrg.name)}
                />
              </div>
              {errOrg.name && (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                  {errOrg.name.message}
                </motion.p>
              )}
            </motion.div>

            {signupMethod === 'phone' ? (
              renderPhoneOtpFields()
            ) : (
              /* Email */
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">Business / Contact Email</label>
                <div className="relative">
                  <Mail className={iconCls} />
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="events@yourbrand.com"
                    {...regOrg('email')}
                    className={inputCls(!!errOrg.email)}
                  />
                </div>
                {errOrg.email && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                    {errOrg.email.message}
                  </motion.p>
                )}
              </motion.div>
            )}

            {/* Country & City */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">Country</label>
                <div className="relative">
                  <MapPin className={iconCls} />
                  <select
                    {...regOrg('country')}
                    className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-4 text-sm text-text-primary outline-none transition-all duration-200 focus:border-gold appearance-none cursor-pointer ${errOrg.country ? 'border-red' : 'border-medium-gray'}`}
                  >
                    <option value="" className="bg-black-surface">Select country</option>
                    {AFRICAN_COUNTRIES.map((country) => (
                      <option key={country} value={country} className="bg-black-surface">{country}</option>
                    ))}
                  </select>
                </div>
                {errOrg.country && (
                  <p className="mt-1.5 text-xs text-red">{errOrg.country.message}</p>
                )}
              </motion.div>

              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">City</label>
                <div className="relative">
                  <MapPin className={iconCls} />
                  {watchOrg('country') === 'Sierra Leone' ? (
                    <select
                      {...regOrg('city')}
                      className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-4 text-sm text-text-primary outline-none transition-all duration-200 focus:border-gold appearance-none cursor-pointer ${errOrg.city ? 'border-red' : 'border-medium-gray'}`}
                    >
                      <option value="" className="bg-black-surface">Select city</option>
                      {CITIES.map((city) => (
                        <option key={city} value={city} className="bg-black-surface">{city}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      placeholder="Your city"
                      {...regOrg('city')}
                      className={inputCls(!!errOrg.city)}
                    />
                  )}
                </div>
                {errOrg.city && (
                  <p className="mt-1.5 text-xs text-red">{errOrg.city.message}</p>
                )}
              </motion.div>
            </div>

            {/* WhatsApp / Contact Phone */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="block text-sm font-medium text-text-primary mb-1.5">
                WhatsApp / Contact Number <span className="text-text-muted font-normal">(for bookings & attendee support)</span>
              </label>
              <div className="relative">
                <Phone className={iconCls} />
                <input
                  type="tel"
                  placeholder="+232 77 000 000"
                  {...regOrg('whatsappNumber')}
                  className={inputCls(!!errOrg.whatsappNumber)}
                />
              </div>
              {errOrg.whatsappNumber && (
                <p className="mt-1.5 text-xs text-red">{errOrg.whatsappNumber.message}</p>
              )}
            </motion.div>

            {/* Event Types Organized */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="block text-sm font-medium text-text-primary mb-2">
                Types of Events You Organize <span className="text-text-muted font-normal">(up to 5)</span>
              </label>
              <div className="flex flex-wrap gap-2">
                {EVENT_TYPES.map((evtType) => {
                  const isSelected = selectedEventTypes.includes(evtType);
                  return (
                    <button
                      key={evtType}
                      type="button"
                      onClick={() => toggleEventType(evtType)}
                      className={`px-3.5 py-2 rounded-full text-xs font-semibold uppercase tracking-wide border transition-all duration-150 ${
                        isSelected
                          ? 'bg-gold/15 border-gold text-gold'
                          : 'border-medium-gray text-text-secondary hover:text-text-primary hover:border-text-muted'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        {isSelected && <CheckCircle className="w-3.5 h-3.5 text-gold" />}
                        {evtType}
                      </span>
                    </button>
                  );
                })}
              </div>
              <input type="hidden" {...regOrg('eventTypes')} />
              {errOrg.eventTypes && (
                <p className="mt-1.5 text-xs text-red">{errOrg.eventTypes.message}</p>
              )}
            </motion.div>

            {/* Website / Social Link */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="block text-sm font-medium text-text-primary mb-1.5">
                Website or Instagram Link <span className="text-text-muted font-normal">(optional)</span>
              </label>
              <div className="relative">
                <Globe className={iconCls} />
                <input
                  type="text"
                  placeholder="https://instagram.com/yourbrand"
                  {...regOrg('website')}
                  className={inputCls(false)}
                />
              </div>
            </motion.div>

            {/* About Organization */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="block text-sm font-medium text-text-primary mb-1.5">
                About Your Organization <span className="text-text-muted font-normal">(optional)</span>
              </label>
              <textarea
                rows={3}
                maxLength={500}
                placeholder="Tell attendees and DJs about your events, venues, and experience..."
                {...regOrg('bio')}
                onChange={(e) => {
                  regOrg('bio').onChange(e);
                  setOrgBioLength(e.target.value.length);
                }}
                className="w-full bg-black-surface border border-medium-gray rounded-lg p-4 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold resize-none"
              />
              <p className="mt-1 text-xs text-text-muted text-right">{orgBioLength}/500</p>
            </motion.div>

            {/* Password */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="block text-sm font-medium text-text-primary mb-1.5">Password</label>
              <div className="relative">
                <Lock className={iconCls} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  {...regOrg('password')}
                  className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-11 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold ${errOrg.password ? 'border-red' : 'border-medium-gray'}`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary transition-colors"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {errOrg.password && (
                <p className="mt-1.5 text-xs text-red">{errOrg.password.message}</p>
              )}
              <PasswordStrength password={orgPasswordValue} />
            </motion.div>

            {/* Confirm Password */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="block text-sm font-medium text-text-primary mb-1.5">Confirm Password</label>
              <div className="relative">
                <Lock className={iconCls} />
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  {...regOrg('confirmPassword')}
                  className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-11 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold ${errOrg.confirmPassword ? 'border-red' : 'border-medium-gray'}`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary transition-colors"
                  tabIndex={-1}
                >
                  {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {errOrg.confirmPassword && (
                <p className="mt-1.5 text-xs text-red">{errOrg.confirmPassword.message}</p>
              )}
            </motion.div>

            {/* Terms */}
            <motion.div variants={fadeUpItem} initial="hidden" animate="show">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  {...regOrg('terms')}
                  className="accent-gold w-4 h-4 mt-0.5 rounded"
                />
                <span className="text-sm text-text-secondary leading-relaxed">
                  I agree to the{' '}
                  <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-gold hover:text-gold-light underline">Terms of Service</a>{' '}
                  and{' '}
                  <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-gold hover:text-gold-light underline">Privacy Policy</a>
                </span>
              </label>
              {errOrg.terms && (
                <p className="mt-1.5 text-xs text-red">{errOrg.terms.message as string}</p>
              )}
            </motion.div>

            <TurnstileWidget onVerify={(t) => setTurnstileToken(t)} />

            <motion.div variants={fadeUpItem} initial="hidden" animate="show" className="flex flex-col gap-3">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-[48px] bg-gold-gradient text-black font-semibold text-sm uppercase tracking-wide rounded-full hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center"
              >
                {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Create Organizer Account'}
              </button>
              <button
                type="button"
                onClick={() => setAccountType(null)}
                className="w-full h-[44px] text-sm text-text-muted hover:text-text-primary transition-colors"
              >
                ← Back
              </button>
            </motion.div>

            <p className="text-center text-sm text-text-secondary">
              Already have an account?{' '}
              <Link to="/login" className="text-gold hover:text-gold-light font-medium transition-colors">
                Sign in
              </Link>
            </p>
          </form>
        </div>
      </AuthLayout>
    );
  }

  /* ─── DJ Sign Up (2 steps) ─── */
  return (
    <AuthLayout quote="Your stage is waiting. Create your profile and let the world hear your sound.">
      <div className="bg-black-surface border border-dark-gray rounded-2xl p-6 sm:p-10 shadow-[0_8px_32px_rgba(0,0,0,0.3)]">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-xl bg-gold/15 flex items-center justify-center mx-auto mb-4">
            <Headphones className="w-6 h-6 text-gold" />
          </div>
          <h1 className="text-[1.625rem] sm:text-[2rem] font-semibold uppercase tracking-tight text-text-primary font-display">
            {step === 1 ? 'DJ Registration' : 'Complete Your Profile'}
          </h1>
          <p className="mt-2 text-sm text-text-muted">
            {step === 1 ? 'Create your DJ account' : 'Tell us about your DJ style'}
          </p>
        </div>

        {step === 1 && renderSignupMethodToggle()}

        {error && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 p-3 rounded-lg bg-red/10 border border-red/30 text-red text-sm text-center"
          >
            {error}
          </motion.div>
        )}

        {/* Progress */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium uppercase tracking-wider text-text-muted">Step {step} of 2</span>
            <span className="text-xs font-medium text-gold">{step === 1 ? 'Account' : 'Profile'}</span>
          </div>
          <div className="h-1.5 bg-dark-gray rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-gold rounded-full"
              initial={{ width: '0%' }}
              animate={{ width: step === 1 ? '50%' : '100%' }}
              transition={{ duration: 0.4, ease }}
            />
          </div>
        </div>

        <AnimatePresence mode="wait" custom={direction}>
          {/* ─── DJ Step 1 ─── */}
          {step === 1 && (
            <motion.form
              key="dj-step1"
              custom={direction}
              variants={pageVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.3, ease }}
              onSubmit={handleDj1(onDjStep1)}
              className="flex flex-col gap-5"
            >
              {/* Stage Name */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">Stage Name / DJ Name</label>
                <div className="relative">
                  <Headphones className={iconCls} />
                  <input
                    type="text"
                    placeholder="DJ YourName"
                    {...regDj1('stageName')}
                    className={inputCls(!!errDj1.stageName)}
                  />
                </div>
                {errDj1.stageName && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                    {errDj1.stageName.message}
                  </motion.p>
                )}
              </motion.div>

              {/* Full Name */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">Full Name</label>
                <div className="relative">
                  <User className={iconCls} />
                  <input
                    type="text"
                    placeholder="Your full legal name"
                    {...regDj1('fullName')}
                    className={inputCls(!!errDj1.fullName)}
                  />
                </div>
                {errDj1.fullName && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                    {errDj1.fullName.message}
                  </motion.p>
                )}
              </motion.div>

              {signupMethod === 'phone' ? (
                renderPhoneOtpFields()
              ) : (
                /* Email */
                <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                  <label className="block text-sm font-medium text-text-primary mb-1.5">Email</label>
                  <div className="relative">
                    <Mail className={iconCls} />
                    <input
                      type="email"
                      autoComplete="email"
                      placeholder="dj@example.com"
                      {...regDj1('email')}
                      className={inputCls(!!errDj1.email)}
                    />
                  </div>
                  {errDj1.email && (
                    <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                      {errDj1.email.message}
                    </motion.p>
                  )}
                </motion.div>
              )}

              {/* Country */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">Country</label>
                <div className="relative">
                  <MapPin className={iconCls} />
                  <select
                    {...regDj1('country')}
                    className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-4 text-sm text-text-primary outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] appearance-none cursor-pointer ${errDj1.country ? 'border-red' : 'border-medium-gray'}`}
                  >
                    <option value="" className="bg-black-surface">Select your country</option>
                    {AFRICAN_COUNTRIES.map((country) => (
                      <option key={country} value={country} className="bg-black-surface">{country}</option>
                    ))}
                  </select>
                </div>
                {errDj1.country && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                    {errDj1.country.message}
                  </motion.p>
                )}
              </motion.div>

              {/* Phone (only in Email mode) */}
              {signupMethod === 'email' && (
                <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                  <label className="block text-sm font-medium text-text-primary mb-1.5">
                    Phone Number <span className="text-text-muted font-normal">(optional)</span>
                  </label>
                  <div className="relative">
                    <Phone className={iconCls} />
                    <input
                      type="tel"
                      placeholder="+232 XX XXX XXXX"
                      {...regDj1('phone')}
                      className="w-full h-[48px] bg-black-surface border border-medium-gray rounded-lg pl-11 pr-4 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)]"
                    />
                  </div>
                </motion.div>
              )}

              {/* Gender */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">
                  Gender <span className="text-text-muted font-normal">(optional)</span>
                </label>
                <div className="relative">
                  <Users className={iconCls} />
                  <select
                    {...regDj1('gender')}
                    className="w-full h-[48px] bg-black-surface border border-medium-gray rounded-lg pl-11 pr-4 text-sm text-text-primary outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] appearance-none"
                  >
                    {GENDER_OPTIONS.map((g) => (
                      <option key={g.value} value={g.value}>{g.label}</option>
                    ))}
                  </select>
                </div>
              </motion.div>

              {/* Password */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">Password</label>
                <div className="relative">
                  <Lock className={iconCls} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    {...regDj1('password')}
                    className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-11 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] ${errDj1.password ? 'border-red' : 'border-medium-gray'}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary transition-colors"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
                {errDj1.password && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                    {errDj1.password.message}
                  </motion.p>
                )}
                <PasswordStrength password={djPasswordValue} />
              </motion.div>

              {/* Confirm Password */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">Confirm Password</label>
                <div className="relative">
                  <Lock className={iconCls} />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    {...regDj1('confirmPassword')}
                    className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-11 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] ${errDj1.confirmPassword ? 'border-red' : 'border-medium-gray'}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary transition-colors"
                    tabIndex={-1}
                  >
                    {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
                {errDj1.confirmPassword && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                    {errDj1.confirmPassword.message}
                  </motion.p>
                )}
              </motion.div>

              {/* Terms */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input type="checkbox" {...regDj1('terms')} className="accent-gold w-4 h-4 mt-0.5 rounded" />
                  <span className="text-sm text-text-secondary leading-relaxed">
                    I agree to the{' '}
                    <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-gold hover:text-gold-light underline">Terms of Service</a>{' '}
                    and{' '}
                    <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-gold hover:text-gold-light underline">Privacy Policy</a>
                  </span>
                </label>
                {errDj1.terms && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                    {errDj1.terms.message as string}
                  </motion.p>
                )}
              </motion.div>

              {/* Continue */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show" className="flex flex-col gap-3">
                <button
                  type="submit"
                  className="w-full h-[48px] bg-gold-gradient text-black font-semibold text-sm uppercase tracking-wide rounded-full hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 flex items-center justify-center gap-2"
                >
                  Continue <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setAccountType(null)}
                  className="w-full h-[44px] text-sm text-text-muted hover:text-text-primary transition-colors"
                >
                  ← Back
                </button>
              </motion.div>

              <p className="text-center text-sm text-text-secondary">
                Already have an account?{' '}
                <Link to="/login" className="text-gold hover:text-gold-light font-medium transition-colors">
                  Sign in
                </Link>
              </p>
            </motion.form>
          )}

          {/* ─── DJ Step 2 ─── */}
          {step === 2 && (
            <motion.form
              key="dj-step2"
              custom={direction}
              variants={pageVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.3, ease }}
              onSubmit={handleDj2(onDjStep2)}
              className="flex flex-col gap-5"
            >
              {/* City — Sierra Leone city list for SL DJs, free text for other countries */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">City</label>
                <div className="relative">
                  <MapPin className={iconCls} />
                  {watchDj1('country') === 'Sierra Leone' ? (
                    <select
                      {...regDj2('city')}
                      className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-4 text-sm text-text-primary outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] appearance-none cursor-pointer ${errDj2.city ? 'border-red' : 'border-medium-gray'}`}
                    >
                      <option value="" className="bg-black-surface">Select your city</option>
                      {CITIES.map((city) => (
                        <option key={city} value={city} className="bg-black-surface">{city}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      placeholder="Your city"
                      {...regDj2('city')}
                      className={`w-full h-[48px] bg-black-surface border rounded-lg pl-11 pr-4 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] ${errDj2.city ? 'border-red' : 'border-medium-gray'}`}
                    />
                  )}
                </div>
                {errDj2.city && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                    {errDj2.city.message}
                  </motion.p>
                )}
              </motion.div>

              {/* Genres */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-2">
                  Primary Genres <span className="text-text-muted font-normal">(max 3)</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {GENRES.map((genre) => {
                    const isSelected = selectedGenres.includes(genre);
                    return (
                      <motion.button
                        key={genre}
                        type="button"
                        onClick={() => toggleGenre(genre)}
                        whileTap={{ scale: 0.95 }}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold uppercase tracking-wide border transition-all duration-150 ${isSelected ? 'bg-gold/15 border-gold text-gold' : 'border-medium-gray text-text-secondary hover:text-text-primary hover:border-text-muted'}`}
                      >
                        <span className="flex items-center gap-1.5">
                          {isSelected && (
                            <motion.span initial={{ scale: 0 }} animate={{ scale: 1}} className="text-gold">
                              <CheckCircle className="w-3.5 h-3.5" />
                            </motion.span>
                          )}
                          {genre}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
                <input type="hidden" {...regDj2('genres')} />
                {errDj2.genres && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                    {errDj2.genres.message}
                  </motion.p>
                )}
              </motion.div>

              {/* Year Started */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">Year Started DJing</label>
                <div className="relative">
                  <Calendar className={iconCls} />
                  <input
                    type="number"
                    min={1980}
                    max={new Date().getFullYear()}
                    placeholder="e.g. 2015"
                    {...regDj2('startYear')}
                    className={inputCls(!!errDj2.startYear)}
                  />
                </div>
                {errDj2.startYear && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-red">
                    {errDj2.startYear.message}
                  </motion.p>
                )}
              </motion.div>

              {/* Bio */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">
                  Bio <span className="text-text-muted font-normal">(optional)</span>
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  placeholder="Tell us about yourself and your style..."
                  {...regDj2('bio')}
                  onChange={(e) => {
                    regDj2('bio').onChange(e);
                    setBioLength(e.target.value.length);
                  }}
                  className="w-full bg-black-surface border border-medium-gray rounded-lg p-4 text-sm text-text-primary placeholder:text-text-muted outline-none transition-all duration-200 focus:border-gold focus:shadow-[0_0_0_3px_rgba(244, 224, 89,0.1)] resize-none"
                />
                <p className="mt-1 text-xs text-text-muted text-right">{bioLength}/500</p>
              </motion.div>

              {/* Profile Photo */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show">
                <label className="block text-sm font-medium text-text-primary mb-1.5">Profile Photo</label>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    if (file) {
                      const reader = new FileReader();
                      reader.onloadend = () => setAvatarPreview(reader.result as string);
                      reader.readAsDataURL(file);
                    } else {
                      setAvatarPreview(null);
                    }
                  }}
                />
                <div
                  className="border-2 border-dashed border-medium-gray rounded-xl p-6 text-center hover:border-gold transition-colors cursor-pointer"
                  onClick={() => avatarInputRef.current?.click()}
                >
                  {avatarPreview ? (
                    <img src={avatarPreview} alt="Profile preview" className="w-20 h-20 rounded-full object-cover mx-auto mb-2 border border-gold/30" />
                  ) : (
                    <Upload className="w-8 h-8 text-gold mx-auto mb-2" />
                  )}
                  <p className="text-sm text-text-secondary">{avatarPreview ? 'Change photo' : 'Click to upload photo'}</p>
                  <p className="text-xs text-text-muted mt-1">JPG, PNG (max 5MB)</p>
                </div>
              </motion.div>

              {/* Actions */}
              <motion.div variants={fadeUpItem} initial="hidden" animate="show" className="flex flex-col gap-3">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-[48px] bg-gold-gradient text-black font-semibold text-sm uppercase tracking-wide rounded-full hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center"
                >
                  {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Create DJ Profile'}
                </button>
                <button
                  type="button"
                  onClick={() => { setDirection(-1); setStep(1); }}
                  className="w-full h-[44px] text-sm text-text-muted hover:text-text-primary transition-colors"
                >
                  Back
                </button>
              </motion.div>
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    </AuthLayout>
  );
}
