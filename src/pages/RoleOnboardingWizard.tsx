import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  Headphones,
  Disc3,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Play,
  Upload,
  Sparkles,
  MapPin,
  UserCheck,
  Building2,
  Globe,
  Phone,
  Mail,
  Share2,
  Heart,
  Download,
  Copy,
  Check,
  AlertCircle,
  Loader2,
  Compass,
  Save,
  Bell,
} from 'lucide-react';
import api from '@/lib/api';
import { buildPublicUrl, getDjShareUrl } from '@/lib/publicUrl';
import { requestNotificationPermission } from '@/lib/systemNotifications';
import { useAuthStore } from '@/stores/authStore';
import { usePlayerStore } from '@/stores/playerStore';
import {
  useOnboardingStatus,
  useSelectOnboardingRoles,
  useSaveListenerPreferences,
  useActivateListenerOnboarding,
  useSaveDjOnboardingProfile,
  useSaveOrganiserOnboardingProfile,
  useUpdateOnboardingState,
  type SupportedOnboardingRole,
} from '@/hooks/useOnboarding';
import { AFRICAN_COUNTRIES } from '@/lib/africanCountries';
import { toast } from 'sonner';

const SIERRA_LEONE_CITIES = [
  'Freetown',
  'Bo',
  'Kenema',
  'Makeni',
  'Koidu Town',
  'Port Loko',
  'Lunsar',
  'Waterloo',
  'Kabala',
  'Magburaka',
  'Kailahun',
  'Moyamba',
  'Pujehun',
  'Bonthe',
  'Kambia',
] as const;

const MUSIC_GENRES = [
  'Afrobeats',
  'Salone Beats',
  'Amapiano',
  'Hip-Hop & R&B',
  'Dancehall & Reggae',
  'Afro-House',
  'Bubu & Cultural',
  'Highlife',
  'Gospel',
  'Old School Classics',
  'Club & Electronic',
  'Chill & Acoustic',
];

const ORGANISER_EVENT_TYPES = [
  'Concerts & Festivals',
  'Club Nights',
  'Beach Parties',
  'Corporate Events',
  'Weddings & Private Events',
  'Cultural Shows',
  'University & Campus Events',
];

const VALUE_CAROUSEL_SLIDES = [
  {
    badge: '01 • Discover & Stream',
    title: 'Non-Stop Mixes from Top DJs',
    description:
      'Stream high-energy DJ sets, save mixes for offline listening, and get personalised recommendations tailored to your sound.',
  },
  {
    badge: '02 • Grow Your Audience',
    title: 'Publish Sets & Get Booked',
    description:
      'DJs can upload mixes, climb the official rankings, build a verified fanbase, and receive direct booking requests.',
  },
  {
    badge: '03 • Host Unforgettable Events',
    title: 'Promote Events & Manage Tickets',
    description:
      'Event organisers can establish a verified promoter profile, launch ticketed events, and connect with audiences and DJs.',
  },
];

export default function RoleOnboardingWizard() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const { data: status, isLoading } = useOnboardingStatus();

  const selectRolesMutation = useSelectOnboardingRoles();
  const saveListenerPrefsMutation = useSaveListenerPreferences();
  const activateListenerMutation = useActivateListenerOnboarding();
  const saveDjProfileMutation = useSaveDjOnboardingProfile();
  const saveOrganiserProfileMutation = useSaveOrganiserOnboardingProfile();
  const updateStateMutation = useUpdateOnboardingState();

  const currentMix = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const playMix = usePlayerStore((s) => s.play);

  const requestedRoleParam = searchParams.get('role') as SupportedOnboardingRole | null;
  const requestedStepParam = searchParams.get('step');

  const [carouselIdx, setCarouselIdx] = useState(0);
  const [selectedRoles, setSelectedRoles] = useState<SupportedOnboardingRole[]>(['USER']);
  const [activeRole, setActiveRole] = useState<SupportedOnboardingRole>('USER');
  const [viewMode, setViewMode] = useState<'roles' | 'wizard'>(() =>
    searchParams.get('step') === 'roles' ? 'roles' : 'wizard'
  );
  const hasInteractedWithWizardRef = useRef(false);

  // Listener wizard state (4 steps: Select genres -> Personalise feed -> Play first mix -> Optional alerts)
  const [listenerStep, setListenerStep] = useState<'interests' | 'djs' | 'play' | 'alerts'>('interests');
  const [enablingAlerts, setEnablingAlerts] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [suggestedDjs, setSuggestedDjs] = useState<any[]>([]);
  const [selectedFollowDjIds, setSelectedFollowDjIds] = useState<string[]>([]);
  const [recommendedMixes, setRecommendedMixes] = useState<any[]>([]);
  const [listenerLoadingData, setListenerLoadingData] = useState(false);

  // DJ wizard state
  const [djStep, setDjStep] = useState<'identity' | 'details' | 'upload'>('identity');
  const [djStageName, setDjStageName] = useState('');
  const [djFullName, setDjFullName] = useState('');
  const [djBio, setDjBio] = useState('');
  const [djCountry, setDjCountry] = useState('Sierra Leone');
  const [djCity, setDjCity] = useState('Freetown');
  const [djWhatsapp, setDjWhatsapp] = useState('');
  const [djBookingRate, setDjBookingRate] = useState('');
  const [djWebsite, setDjWebsite] = useState('');
  const [djGenres, setDjGenres] = useState<string[]>([]);
  const [djAvatarFile, setDjAvatarFile] = useState<File | null>(null);
  const [djAvatarPreview, setDjAvatarPreview] = useState<string>('');
  const [copiedMixLink, setCopiedMixLink] = useState(false);

  // Organiser wizard state
  const [orgStep, setOrgStep] = useState<'details' | 'contact' | 'location' | 'complete'>('details');
  const [orgName, setOrgName] = useState('');
  const [orgContactName, setOrgContactName] = useState('');
  const [orgEmail, setOrgEmail] = useState('');
  const [orgPhone, setOrgPhone] = useState('');
  const [orgContactVerified, setOrgContactVerified] = useState(false);
  const [orgCountry, setOrgCountry] = useState('Sierra Leone');
  const [orgCity, setOrgCity] = useState('Freetown');
  const [orgDescription, setOrgDescription] = useState('');
  const [orgWebsite, setOrgWebsite] = useState('');
  const [orgInstagram, setOrgInstagram] = useState('');
  const [orgEventTypes, setOrgEventTypes] = useState<string[]>([]);
  const [orgLogoFile, setOrgLogoFile] = useState<File | null>(null);
  const [orgLogoPreview, setOrgLogoPreview] = useState<string>('');
  const [orgErrorList, setOrgErrorList] = useState<string[]>([]);

  // Hydrate initial state from server onboardingStatus + user record
  useEffect(() => {
    if (!user && !status) return;

    const rolesFromServer = status?.roles?.length
      ? status.roles
      : user?.role
      ? (['USER', user.role].filter((v, i, a) => a.indexOf(v) === i) as SupportedOnboardingRole[])
      : (['USER'] as SupportedOnboardingRole[]);
    setSelectedRoles(rolesFromServer);

    const resolvedRole: SupportedOnboardingRole =
      requestedRoleParam && ['USER', 'DJ', 'EVENT_ORGANIZER'].includes(requestedRoleParam)
        ? requestedRoleParam
        : status?.primaryRole || (user?.role as SupportedOnboardingRole) || 'USER';
    setActiveRole(resolvedRole);

    if (requestedStepParam === 'roles') {
      setViewMode('roles');
    } else {
      setViewMode('wizard');
    }

    // Never show the onboarding wizard to returning users who have already completed onboarding for this role
    if (
      status &&
      !hasInteractedWithWizardRef.current &&
      requestedStepParam !== 'roles' &&
      searchParams.get('force') !== '1'
    ) {
      const roleChecklist = status.checklistsByRole?.[resolvedRole];
      const roleAlreadyComplete =
        Boolean(status.completedRoles?.[resolvedRole]) ||
        Boolean(roleChecklist?.isActivated && roleChecklist?.progressPercent >= 100);
      if (roleAlreadyComplete) {
        navigate(resolvedRole === 'USER' ? '/discover' : '/dashboard', { replace: true });
        return;
      }
    }

    // Hydrate listener genres
    if (Array.isArray(user?.favoriteGenres) && user.favoriteGenres.length > 0) {
      setSelectedGenres(user.favoriteGenres);
    }

    // Hydrate DJ fields
    const dj = user?.djProfile;
    const djDraft = status?.state?.djDraft || {};
    setDjStageName(djDraft.stageName || dj?.stageName || user?.name || user?.username || '');
    setDjFullName(djDraft.fullName || dj?.fullName || user?.name || '');
    setDjBio(djDraft.bio || dj?.bio || user?.bio || '');
    setDjCountry(djDraft.country || dj?.country || 'Sierra Leone');
    setDjCity(djDraft.city || dj?.city || user?.location || 'Freetown');
    setDjWhatsapp(djDraft.whatsappNumber || dj?.whatsappNumber || user?.phone || '');
    setDjBookingRate(
      djDraft.bookingFeeMin !== undefined && djDraft.bookingFeeMin !== null
        ? String(djDraft.bookingFeeMin)
        : (dj as any)?.bookingFeeMin
        ? String((dj as any).bookingFeeMin)
        : ''
    );
    setDjWebsite(djDraft.website || dj?.website || '');
    setDjGenres(
      Array.isArray(djDraft.genres) && djDraft.genres.length > 0
        ? djDraft.genres
        : Array.isArray(dj?.genres) && dj.genres.length > 0
        ? dj.genres
        : []
    );
    setDjAvatarPreview(djDraft.avatar || dj?.avatar || user?.avatar || '');

    // Hydrate Organiser fields
    const orgDraft = status?.state?.organiserDraft || {};
    setOrgName(orgDraft.organizationName || (dj?.stageName !== 'Event Organizer' ? dj?.stageName : '') || '');
    setOrgContactName(orgDraft.contactPersonName || dj?.fullName || user?.name || '');
    setOrgEmail(
      orgDraft.contactEmail ||
        (user?.email && !user.email.endsWith('@phone.decksalone.com') ? user.email : '') ||
        ''
    );
    setOrgPhone(orgDraft.phone || user?.phone || dj?.whatsappNumber || '');
    setOrgContactVerified(Boolean(user?.phoneVerified || user?.emailVerified || orgDraft.contactVerified));
    setOrgCountry(orgDraft.country || dj?.country || 'Sierra Leone');
    setOrgCity(orgDraft.city || dj?.city || user?.location || 'Freetown');
    setOrgDescription(orgDraft.description || dj?.bio || user?.bio || '');
    setOrgWebsite(orgDraft.website || dj?.website || '');
    setOrgInstagram(orgDraft.socialLinks?.instagram || (dj?.socialLinks as any)?.instagram || '');
    setOrgEventTypes(
      Array.isArray(orgDraft.eventTypes) && orgDraft.eventTypes.length > 0
        ? orgDraft.eventTypes
        : Array.isArray(dj?.eventTypes)
        ? dj.eventTypes
        : []
    );
    setOrgLogoPreview(orgDraft.logoUrl || dj?.avatar || user?.avatar || '');

    if (requestedStepParam) {
      if (resolvedRole === 'USER') {
        if (requestedStepParam === 'djs') setListenerStep('djs');
        else if (requestedStepParam === 'play') setListenerStep('play');
        else if (requestedStepParam === 'alerts') setListenerStep('alerts');
        else setListenerStep('interests');
      } else if (resolvedRole === 'DJ') {
        if (requestedStepParam === 'avatar' || requestedStepParam === 'identity') setDjStep('identity');
        else if (requestedStepParam === 'upload') setDjStep('upload');
        else setDjStep('details');
      } else if (resolvedRole === 'EVENT_ORGANIZER') {
        if (requestedStepParam === 'contact' || requestedStepParam === 'verify') setOrgStep('contact');
        else if (requestedStepParam === 'review' || requestedStepParam === 'location') setOrgStep('location');
        else setOrgStep('details');
      }
    }
  }, [user, status, requestedRoleParam, requestedStepParam]);

  // Fetch suggested DJs & recommended mixes for Listener onboarding
  useEffect(() => {
    if (viewMode !== 'wizard' || activeRole !== 'USER') return;
    let cancelled = false;
    setListenerLoadingData(true);

    Promise.all([
      api.get('/discover/djs/recommended?limit=8').catch(() => ({ data: { data: [] } })),
      api.get('/discover/mixes/for-you?limit=6').catch(() => api.get('/mixes?limit=6').catch(() => ({ data: { data: [] } }))),
    ])
      .then(([djsRes, mixesRes]) => {
        if (cancelled) return;
        const djsList = Array.isArray(djsRes.data?.data) ? djsRes.data.data : [];
        setSuggestedDjs(djsList);

        const mixesList = Array.isArray(mixesRes.data?.data)
          ? mixesRes.data.data
          : Array.isArray(mixesRes.data?.mixes)
          ? mixesRes.data.mixes
          : [];
        setRecommendedMixes(mixesList);
      })
      .finally(() => {
        if (!cancelled) setListenerLoadingData(false);
      });

    return () => {
      cancelled = true;
    };
  }, [viewMode, activeRole, selectedGenres.length]);

  // Automatically detect when Listener's first mix starts playing in MixPlayer
  useEffect(() => {
    if (activeRole === 'USER' && currentMix?.id && isPlaying && !status?.listenerActivatedAt) {
      activateListenerMutation.mutate({ mixId: currentMix.id });
    }
  }, [activeRole, currentMix?.id, isPlaying, status?.listenerActivatedAt]);

  const toggleRoleSelection = (role: SupportedOnboardingRole) => {
    setSelectedRoles((prev) => {
      if (prev.includes(role)) {
        if (prev.length === 1) return prev;
        return prev.filter((r) => r !== role);
      }
      return [...prev, role];
    });
  };

  const handleConfirmRoles = async () => {
    try {
      hasInteractedWithWizardRef.current = true;
      // Prefer a newly added or incomplete role so adding a role only triggers onboarding for that new role
      const incompleteSelected = selectedRoles.find(
        (r) =>
          !status?.completedRoles?.[r] &&
          !(status?.checklistsByRole?.[r]?.isActivated && status?.checklistsByRole?.[r]?.progressPercent >= 100)
      );
      const primary: SupportedOnboardingRole =
        incompleteSelected ||
        (selectedRoles.includes('EVENT_ORGANIZER')
          ? 'EVENT_ORGANIZER'
          : selectedRoles.includes('DJ')
          ? 'DJ'
          : 'USER');
      const updatedStatus = await selectRolesMutation.mutateAsync({
        roles: selectedRoles,
        primaryRole: primary,
      });
      // If all selected roles are already completed, take user straight to their destination
      const isTargetAlreadyDone =
        Boolean(updatedStatus?.completedRoles?.[primary]) ||
        Boolean(
          updatedStatus?.checklistsByRole?.[primary]?.isActivated &&
            updatedStatus?.checklistsByRole?.[primary]?.progressPercent >= 100
        );
      if (isTargetAlreadyDone) {
        navigate(primary === 'USER' ? '/discover' : '/dashboard', { replace: true });
        return;
      }
      setActiveRole(primary);
      setViewMode('wizard');
      setSearchParams({ role: primary });
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not save role selection');
    }
  };

  const handleSaveListenerGenres = async () => {
    if (selectedGenres.length === 0) {
      toast.error('Select at least one music genre to personalise your feed');
      return;
    }
    try {
      hasInteractedWithWizardRef.current = true;
      await saveListenerPrefsMutation.mutateAsync({
        favoriteGenres: selectedGenres,
        followDjIds: selectedFollowDjIds,
      });
      setListenerStep('djs');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to save your music interests');
    }
  };

  const handleSaveListenerDjsAndContinue = async (skipped = false) => {
    try {
      hasInteractedWithWizardRef.current = true;
      if (skipped) {
        updateStateMutation.mutate({ skippedStep: 'listener_follow_djs', activeRole: 'USER' });
      } else if (selectedFollowDjIds.length > 0) {
        await saveListenerPrefsMutation.mutateAsync({
          favoriteGenres: selectedGenres.length > 0 ? selectedGenres : ['Afrobeats'],
          followDjIds: selectedFollowDjIds,
        });
      }
      setListenerStep('play');
    } catch {
      setListenerStep('play');
    }
  };

  const handlePlayFirstMix = async (mix: any) => {
    try {
      hasInteractedWithWizardRef.current = true;
      playMix(mix);
      await activateListenerMutation.mutateAsync({ mixId: mix.id });
      toast.success('First mix started! Your listener profile is now activated.');
    } catch {
      // playMix already started playback
    }
  };

  const handleEnableListenerAlerts = async () => {
    setEnablingAlerts(true);
    try {
      hasInteractedWithWizardRef.current = true;
      const granted = await requestNotificationPermission();
      setAlertsEnabled(Boolean(granted));
      await updateStateMutation.mutateAsync({ permissionPrimed: true });
      if (granted) {
        toast.success('Alerts enabled! You’ll hear about new mixes and events first.');
      } else {
        toast.info('You can enable notifications anytime in Settings.');
      }
    } catch {
      toast.info('You can enable notifications anytime in Settings.');
    } finally {
      setEnablingAlerts(false);
    }
    await handleFinishListenerOnboarding();
  };

  const handleFinishListenerOnboarding = async () => {
    try {
      await updateStateMutation.mutateAsync({
        completeRoleOnboarding: 'USER',
        checklistDismissedRole: 'USER',
      });
    } catch {
      // non-fatal
    }
    navigate('/discover', { replace: true });
  };

  const handleSaveDjStep = async (nextStep: 'identity' | 'details' | 'upload', isDraft: boolean) => {
    try {
      const formData = new FormData();
      formData.append('draft', String(isDraft));
      formData.append('step', nextStep);
      if (djStageName.trim()) formData.append('stageName', djStageName.trim());
      if (djFullName.trim()) formData.append('fullName', djFullName.trim());
      formData.append('bio', djBio.trim());
      formData.append('country', djCountry);
      formData.append('city', djCity);
      formData.append('whatsappNumber', djWhatsapp.trim());
      if (djBookingRate.trim()) formData.append('bookingFeeMin', djBookingRate.trim());
      formData.append('website', djWebsite.trim());
      formData.append('genres', JSON.stringify(djGenres));
      if (djAvatarFile) {
        formData.append('avatar', djAvatarFile);
      } else if (djAvatarPreview) {
        formData.append('avatar', djAvatarPreview);
      }

      await saveDjProfileMutation.mutateAsync(formData);
      if (!isDraft) {
        toast.success('DJ profile saved!');
      }
      setDjStep(nextStep);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Please complete all required DJ profile fields');
    }
  };

  const handleSaveOrganiserStep = async (
    nextStep: 'details' | 'contact' | 'location' | 'complete',
    isDraft: boolean,
    leaveAfterSave = false
  ) => {
    setOrgErrorList([]);
    try {
      const formData = new FormData();
      formData.append('draft', String(isDraft));
      formData.append('step', nextStep);
      formData.append('organizationName', orgName.trim());
      formData.append('contactPersonName', orgContactName.trim());
      formData.append('email', orgEmail.trim());
      formData.append('phone', orgPhone.trim());
      formData.append('contactVerified', String(orgContactVerified || Boolean(orgPhone.trim() && orgEmail.trim())));
      formData.append('country', orgCountry);
      formData.append('city', orgCity);
      formData.append('description', orgDescription.trim());
      formData.append('website', orgWebsite.trim());
      formData.append('eventTypes', JSON.stringify(orgEventTypes));
      formData.append('socialLinks', JSON.stringify({ instagram: orgInstagram.trim() }));
      if (orgLogoFile) {
        formData.append('logo', orgLogoFile);
      } else if (orgLogoPreview) {
        formData.append('logoUrl', orgLogoPreview);
      }

      await saveOrganiserProfileMutation.mutateAsync(formData);
      if (leaveAfterSave) {
        toast.success('Organiser progress saved. You can resume anytime from your dashboard.');
        navigate('/dashboard');
        return;
      }
      if (!isDraft) {
        toast.success('Organiser profile complete! Event creation is now unlocked.');
      }
      setOrgStep(nextStep);
    } catch (err: any) {
      const missingLabels = err?.response?.data?.missingFieldLabels;
      if (Array.isArray(missingLabels) && missingLabels.length > 0) {
        setOrgErrorList(missingLabels);
      }
      toast.error(err?.response?.data?.error || 'Please complete all mandatory organiser details');
    }
  };

  const organierStepProgress = useMemo(() => {
    if (orgStep === 'details') return 33;
    if (orgStep === 'contact') return 66;
    if (orgStep === 'location') return 90;
    return 100;
  }, [orgStep]);

  if (isLoading && !status) {
    return (
      <div className="min-h-[100dvh] bg-black text-white flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-neutral-300">
          <Loader2 className="w-5 h-5 animate-spin text-[#FFF559]" />
          <span>Loading your Deck Salone onboarding experience...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-black text-white flex flex-col justify-between pb-nav-safe">
      {/* Top Bar */}
      <header className="border-b border-white/10 bg-black/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src="/logo-mobile.webp"
              alt="Deck Salone"
              className="h-8 w-auto object-contain"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <span className="font-extrabold tracking-tight text-white text-base">
              DECK <span className="text-[#FFF559]">SALONE</span>
            </span>
          </Link>

          <div className="flex items-center gap-2">
            {viewMode === 'wizard' && (
              <button
                type="button"
                onClick={() => setViewMode('roles')}
                className="px-[0.85em] py-[0.45em] rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-neutral-200 transition-colors"
              >
                Switch / Add Roles
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                updateStateMutation.mutate({
                  abandonedStep: `${activeRole}_${viewMode}`,
                  activeRole,
                });
                navigate(activeRole === 'USER' ? '/discover' : '/dashboard');
              }}
              className="px-[0.85em] py-[0.45em] rounded-xl text-xs font-medium text-neutral-400 hover:text-white transition-colors"
            >
              Resume Later
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {/* ═══════════════════════════════════════════════════════════════════════
            SECTION 3: INITIAL WELCOME & MULTI-ROLE SELECTION
           ═══════════════════════════════════════════════════════════════════════ */}
        {viewMode === 'roles' && (
          <div className="space-y-8">
            {/* Pattern 01 — Feature Value Proposition Carousel */}
            <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-[#FFF559]">
                  {VALUE_CAROUSEL_SLIDES[carouselIdx].badge}
                </span>
                <div className="flex items-center gap-1.5">
                  {VALUE_CAROUSEL_SLIDES.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setCarouselIdx(i)}
                      aria-label={`Slide ${i + 1}`}
                      className={`h-1.5 rounded-full transition-all ${
                        i === carouselIdx ? 'w-7 bg-[#FFF559]' : 'w-2 bg-white/20'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-white">
                {VALUE_CAROUSEL_SLIDES[carouselIdx].title}
              </h2>
              <p className="text-xs sm:text-sm text-neutral-300 mt-1.5">
                {VALUE_CAROUSEL_SLIDES[carouselIdx].description}
              </p>
            </div>

            {/* Welcome Headline & Subheading */}
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                Welcome to Deck Salone.
              </h1>
              <p className="text-sm sm:text-base text-neutral-300 mt-2 max-w-2xl">
                Discover DJs, listen to mixes, build your audience and connect through music and events.
              </p>
              <p className="text-xs text-[#FFF559] mt-2 font-medium">
                Select one or more roles below — your single Deck Salone account supports multiple journeys.
              </p>
            </div>

            {/* Three Selectable Role Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* 1. Listener */}
              <button
                type="button"
                onClick={() => toggleRoleSelection('USER')}
                className={`text-left rounded-2xl border-2 p-5 transition-all flex flex-col justify-between ${
                  selectedRoles.includes('USER')
                    ? 'border-[#FFF559] bg-[#FFF559]/10 shadow-lg'
                    : 'border-white/10 bg-[#141414] hover:border-white/25'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-11 h-11 rounded-xl bg-[#FFF559]/15 border border-[#FFF559]/30 flex items-center justify-center">
                      <Headphones className="w-5 h-5 text-[#FFF559]" />
                    </div>
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center ${
                        selectedRoles.includes('USER')
                          ? 'bg-[#FFF559] text-black'
                          : 'border border-white/25'
                      }`}
                    >
                      {selectedRoles.includes('USER') && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>
                  <h3 className="text-base font-bold text-white">Listener</h3>
                  <p className="text-xs text-neutral-300 mt-1.5 leading-relaxed">
                    Discover DJs, listen to mixes, download and share music.
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-white/10 text-[0.6875rem] text-neutral-400">
                  Goal: Play your first DJ mix
                </div>
              </button>

              {/* 2. DJ */}
              <button
                type="button"
                onClick={() => toggleRoleSelection('DJ')}
                className={`text-left rounded-2xl border-2 p-5 transition-all flex flex-col justify-between ${
                  selectedRoles.includes('DJ')
                    ? 'border-[#FFF559] bg-[#FFF559]/10 shadow-lg'
                    : 'border-white/10 bg-[#141414] hover:border-white/25'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-11 h-11 rounded-xl bg-[#FFF559]/15 border border-[#FFF559]/30 flex items-center justify-center">
                      <Disc3 className="w-5 h-5 text-[#FFF559]" />
                    </div>
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center ${
                        selectedRoles.includes('DJ')
                          ? 'bg-[#FFF559] text-black'
                          : 'border border-white/25'
                      }`}
                    >
                      {selectedRoles.includes('DJ') && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>
                  <h3 className="text-base font-bold text-white">DJ</h3>
                  <p className="text-xs text-neutral-300 mt-1.5 leading-relaxed">
                    Upload mixes, grow your audience and receive booking requests.
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-white/10 text-[0.6875rem] text-neutral-400">
                  Goal: Publish your first DJ mix
                </div>
              </button>

              {/* 3. Event Organiser / Promoter */}
              <button
                type="button"
                onClick={() => toggleRoleSelection('EVENT_ORGANIZER')}
                className={`text-left rounded-2xl border-2 p-5 transition-all flex flex-col justify-between ${
                  selectedRoles.includes('EVENT_ORGANIZER')
                    ? 'border-[#FFF559] bg-[#FFF559]/10 shadow-lg'
                    : 'border-white/10 bg-[#141414] hover:border-white/25'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-11 h-11 rounded-xl bg-[#FFF559]/15 border border-[#FFF559]/30 flex items-center justify-center">
                      <Calendar className="w-5 h-5 text-[#FFF559]" />
                    </div>
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center ${
                        selectedRoles.includes('EVENT_ORGANIZER')
                          ? 'bg-[#FFF559] text-black'
                          : 'border border-white/25'
                      }`}
                    >
                      {selectedRoles.includes('EVENT_ORGANIZER') && (
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      )}
                    </div>
                  </div>
                  <h3 className="text-base font-bold text-white">Event Organiser / Promoter</h3>
                  <p className="text-xs text-neutral-300 mt-1.5 leading-relaxed">
                    Build your organiser profile, promote events and connect with audiences.
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-white/10 text-[0.6875rem] text-neutral-400">
                  Goal: Complete organiser registration
                </div>
              </button>
            </div>

            <div className="flex items-center justify-end pt-2">
              <button
                type="button"
                disabled={selectRolesMutation.isPending}
                onClick={handleConfirmRoles}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-[1.6em] py-[0.75em] rounded-xl bg-[#FFF559] text-black font-bold text-sm hover:brightness-105 disabled:opacity-50 transition-all"
              >
                {selectRolesMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving Roles...</span>
                  </>
                ) : (
                  <>
                    <span>Continue with Selected Roles</span>
                    <ChevronRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════════
            SECTION 4: LISTENER ONBOARDING JOURNEY
           ═══════════════════════════════════════════════════════════════════════ */}
        {viewMode === 'wizard' && activeRole === 'USER' && (
          <div className="space-y-6">
            {/* Step progress indicator */}
            <div className="rounded-2xl border border-white/10 bg-[#111111] p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs text-neutral-400 mb-2">
                <span className="font-bold text-[#FFF559] uppercase tracking-wider">
                  Listener Onboarding
                </span>
                <span>
                  Step{' '}
                  {listenerStep === 'interests'
                    ? 1
                    : listenerStep === 'djs'
                    ? 2
                    : listenerStep === 'play'
                    ? 3
                    : 4}{' '}
                  of 4
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                <div
                  className={`h-1.5 rounded-full ${
                    listenerStep === 'interests' ||
                    listenerStep === 'djs' ||
                    listenerStep === 'play' ||
                    listenerStep === 'alerts'
                      ? 'bg-[#FFF559]'
                      : 'bg-white/10'
                  }`}
                />
                <div
                  className={`h-1.5 rounded-full ${
                    listenerStep === 'djs' || listenerStep === 'play' || listenerStep === 'alerts'
                      ? 'bg-[#FFF559]'
                      : 'bg-white/10'
                  }`}
                />
                <div
                  className={`h-1.5 rounded-full ${
                    listenerStep === 'play' || listenerStep === 'alerts'
                      ? 'bg-[#FFF559]'
                      : 'bg-white/10'
                  }`}
                />
                <div
                  className={`h-1.5 rounded-full ${
                    listenerStep === 'alerts' ? 'bg-[#FFF559]' : 'bg-white/10'
                  }`}
                />
              </div>
            </div>

            {/* Step 1: Select Music Genres & Interests */}
            {listenerStep === 'interests' && (
              <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 sm:p-7 space-y-6">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#FFF559]">
                    Step 1 • Personalise Your Feed
                  </span>
                  <h2 className="text-xl sm:text-2xl font-bold text-white mt-1">
                    Select Your Music Genres & Interests
                  </h2>
                  <p className="text-xs sm:text-sm text-neutral-300 mt-1">
                    Pick the genres you love so we can personalise your discovery feed and mix recommendations.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {MUSIC_GENRES.map((genre) => {
                    const active = selectedGenres.includes(genre);
                    return (
                      <button
                        key={genre}
                        type="button"
                        onClick={() =>
                          setSelectedGenres((prev) =>
                            prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
                          )
                        }
                        className={`w-full px-5 py-3.5 rounded-full border text-left text-sm font-semibold flex items-center justify-between gap-2 transition-all active:scale-[0.99] ${
                          active
                            ? 'border-[#FFF559] bg-[#FFF559] text-black shadow-[0_4px_16px_rgba(255,245,89,0.2)]'
                            : 'border-white/15 bg-[#161616] text-white hover:border-white/30'
                        }`}
                      >
                        <span className="truncate">{genre}</span>
                        {active && <Check className="w-4 h-4 flex-shrink-0 stroke-[3]" />}
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 space-y-3">
                  <p className="text-center text-xs text-neutral-400">
                    {selectedGenres.length} genre{selectedGenres.length === 1 ? '' : 's'} selected
                  </p>
                  <button
                    type="button"
                    disabled={saveListenerPrefsMutation.isPending}
                    onClick={handleSaveListenerGenres}
                    className="w-full h-[52px] inline-flex items-center justify-center gap-2 rounded-full bg-[#FFF559] text-black font-bold text-sm sm:text-base hover:brightness-105 active:scale-[0.98] transition-all shadow-[0_6px_24px_rgba(255,245,89,0.25)] disabled:opacity-50"
                  >
                    <span>Continue</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: Optional Follow Favourite DJs */}
            {listenerStep === 'djs' && (
              <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 sm:p-7 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-[#FFF559]">
                      Step 2 • Optional
                    </span>
                    <h2 className="text-xl sm:text-2xl font-bold text-white mt-1">
                      Follow Your Favourite DJs
                    </h2>
                    <p className="text-xs sm:text-sm text-neutral-300 mt-1">
                      Follow DJs to get new mix releases and live event updates in your feed.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSaveListenerDjsAndContinue(true)}
                    className="text-xs font-semibold text-neutral-400 hover:text-white self-start sm:self-center"
                  >
                    Skip for now →
                  </button>
                </div>

                {listenerLoadingData ? (
                  <div className="py-10 flex items-center justify-center text-xs text-neutral-400 gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#FFF559]" />
                    <span>Loading recommended DJs...</span>
                  </div>
                ) : suggestedDjs.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-[#181818] p-6 text-center">
                    <p className="text-sm font-semibold text-white">DJs are ready in the Discover hub</p>
                    <p className="text-xs text-neutral-400 mt-1">
                      Continue to play your first recommended mix.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {suggestedDjs.map((dj) => {
                      const isSelected = selectedFollowDjIds.includes(dj.id);
                      return (
                        <button
                          key={dj.id}
                          type="button"
                          onClick={() =>
                            setSelectedFollowDjIds((prev) =>
                              prev.includes(dj.id) ? prev.filter((id) => id !== dj.id) : [...prev, dj.id]
                            )
                          }
                          className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 text-left transition-all ${
                            isSelected
                              ? 'border-[#FFF559] bg-[#FFF559]/10'
                              : 'border-white/10 bg-[#181818] hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={dj.avatar || '/default-avatar-128.webp'}
                              alt={dj.stageName}
                              className="w-11 h-11 rounded-full object-cover bg-neutral-800 flex-shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-white truncate">{dj.stageName}</p>
                              <p className="text-xs text-neutral-400 truncate">
                                {(dj.genres || []).slice(0, 2).join(' • ') || dj.city || 'Sierra Leone'}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold flex-shrink-0 ${
                              isSelected
                                ? 'bg-[#FFF559] text-black'
                                : 'bg-white/10 text-white'
                            }`}
                          >
                            {isSelected ? 'Following' : 'Follow'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setListenerStep('interests')}
                    className="inline-flex items-center gap-1.5 px-[1em] py-[0.55em] rounded-xl border border-white/15 text-xs font-semibold text-neutral-300"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveListenerDjsAndContinue(false)}
                    className="inline-flex items-center gap-2 px-[1.4em] py-[0.65em] rounded-xl bg-[#FFF559] text-black font-bold text-xs sm:text-sm hover:brightness-105"
                  >
                    <span>Continue to Recommended Mixes</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 3: Recommended Mixes & First Mix Play Activation */}
            {listenerStep === 'play' && (
              <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 sm:p-7 space-y-6">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#FFF559]">
                    Step 3 • Listener Activation
                  </span>
                  <h2 className="text-xl sm:text-2xl font-bold text-white mt-1">
                    Play Your First DJ Mix
                  </h2>
                  <p className="text-xs sm:text-sm text-neutral-300 mt-1">
                    Press play on any recommended mix below to start streaming and complete your listener onboarding.
                  </p>
                </div>

                {/* Coach Mark Highlight */}
                <div className="rounded-xl border border-[#FFF559]/35 bg-[#FFF559]/10 p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#FFF559] text-black flex items-center justify-center flex-shrink-0">
                      <Play className="w-4 h-4 fill-black" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#FFF559] uppercase tracking-wider">
                        Coach Mark • Instant Audio Player
                      </p>
                      <p className="text-xs text-neutral-200 mt-0.5">
                        Tap any mix’s Play button below. Once playback starts, your listener activation is complete.
                      </p>
                    </div>
                  </div>
                </div>

                {recommendedMixes.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-[#181818] p-6 text-center space-y-3">
                    <p className="text-sm font-bold text-white">Explore the Mix Hub</p>
                    <p className="text-xs text-neutral-400">
                      Head to the Mix Hub or Discover feed to press play on your first mix.
                    </p>
                    <Link
                      to="/discover"
                      className="inline-flex items-center gap-2 px-[1.2em] py-[0.6em] rounded-xl bg-[#FFF559] text-black font-bold text-xs"
                    >
                      <span>Open Discover Feed</span>
                      <ChevronRight className="w-4 h-4" />
                    </Link>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {recommendedMixes.slice(0, 6).map((mix) => {
                      const isThisMixPlaying = currentMix?.id === mix.id && isPlaying;
                      return (
                        <div
                          key={mix.id}
                          className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 transition-all ${
                            isThisMixPlaying
                              ? 'border-[#FFF559] bg-[#FFF559]/15'
                              : 'border-white/10 bg-[#181818] hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={mix.coverImage || '/mix-placeholder-256.webp'}
                              alt={mix.title}
                              className="w-12 h-12 rounded-xl object-cover bg-neutral-800 flex-shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-white truncate">{mix.title}</p>
                              <p className="text-xs text-neutral-400 truncate">
                                {mix.dj?.stageName || 'Deck Salone DJ'} • {mix.genre || 'Mix'}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handlePlayFirstMix(mix)}
                            className="inline-flex items-center gap-1.5 px-[1em] py-[0.55em] rounded-xl bg-[#FFF559] text-black font-bold text-xs hover:brightness-105 flex-shrink-0"
                          >
                            <Play className="w-3.5 h-3.5 fill-black" />
                            <span>{isThisMixPlaying ? 'Playing' : 'Play Mix'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Post-Activation Optional Engagement Panel */}
                {(status?.listenerActivatedAt || (currentMix && isPlaying)) && (
                  <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-5 space-y-4">
                    <div className="flex items-center gap-2.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                      <h3 className="text-base font-bold text-white">
                        First-Mix Activation Complete!
                      </h3>
                    </div>
                    <p className="text-xs text-neutral-200">
                      Your personalised music discovery feed is ready. Try these optional engagement actions anytime:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        to="/discover"
                        className="inline-flex items-center gap-1.5 px-[0.9em] py-[0.5em] rounded-xl bg-black/40 border border-white/15 text-xs font-semibold text-white hover:border-[#FFF559]"
                      >
                        <UserCheck className="w-3.5 h-3.5 text-[#FFF559]" />
                        <span>Follow the DJ</span>
                      </Link>
                      <Link
                        to={currentMix?.id ? `/mix/${currentMix.id}` : '/mixes'}
                        className="inline-flex items-center gap-1.5 px-[0.9em] py-[0.5em] rounded-xl bg-black/40 border border-white/15 text-xs font-semibold text-white hover:border-[#FFF559]"
                      >
                        <Heart className="w-3.5 h-3.5 text-[#FFF559]" />
                        <span>Like the Mix</span>
                      </Link>
                      <Link
                        to={currentMix?.id ? `/mix/${currentMix.id}` : '/mixes'}
                        className="inline-flex items-center gap-1.5 px-[0.9em] py-[0.5em] rounded-xl bg-black/40 border border-white/15 text-xs font-semibold text-white hover:border-[#FFF559]"
                      >
                        <Download className="w-3.5 h-3.5 text-[#FFF559]" />
                        <span>Download the Mix</span>
                      </Link>
                      <Link
                        to={currentMix?.id ? `/mix/${currentMix.id}` : '/mixes'}
                        className="inline-flex items-center gap-1.5 px-[0.9em] py-[0.5em] rounded-xl bg-black/40 border border-white/15 text-xs font-semibold text-white hover:border-[#FFF559]"
                      >
                        <Share2 className="w-3.5 h-3.5 text-[#FFF559]" />
                        <span>Share the Mix</span>
                      </Link>
                    </div>
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => setListenerStep('alerts')}
                        className="inline-flex items-center gap-2 px-[1.4em] py-[0.65em] rounded-xl bg-[#FFF559] text-black font-bold text-xs sm:text-sm"
                      >
                        <span>Continue to Alerts</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setListenerStep('djs')}
                    className="inline-flex items-center gap-1.5 px-[1em] py-[0.55em] rounded-xl border border-white/15 text-xs font-semibold text-neutral-300"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setListenerStep('alerts')}
                    className="inline-flex items-center gap-2 px-[1.4em] py-[0.65em] rounded-xl bg-[#FFF559] text-black font-bold text-xs sm:text-sm hover:brightness-105"
                  >
                    <span>Next: Alerts (Optional)</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 4: Optional Notification Alerts */}
            {listenerStep === 'alerts' && (
              <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 sm:p-7 space-y-6">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#FFF559]/15 border border-[#FFF559]/35 text-[#FFF559] flex items-center justify-center shrink-0">
                    <Bell className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-[#FFF559]">
                      Step 4 • Optional Alerts
                    </span>
                    <h2 className="text-xl sm:text-2xl font-bold text-white mt-1">
                      Never Miss a New Mix or Event
                    </h2>
                    <p className="text-xs sm:text-sm text-neutral-300 mt-1 leading-relaxed">
                      Turn on alerts to hear when DJs you follow drop new sets, announce live shows, or release early-bird tickets.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { title: 'Fresh Mix Drops', desc: 'Instant ping when followed DJs upload a new set.' },
                    { title: 'Live Events & Tickets', desc: 'Early access to Freetown & Salone event announcements.' },
                    { title: 'Quiet Hours Respected', desc: 'Fine-tune or silence alerts anytime in Settings.' },
                  ].map((item) => (
                    <div
                      key={item.title}
                      className="rounded-xl border border-white/10 bg-[#181818] p-3.5 space-y-1"
                    >
                      <p className="text-xs font-bold text-white">{item.title}</p>
                      <p className="text-[11px] text-neutral-400 leading-relaxed">{item.desc}</p>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setListenerStep('play')}
                    className="inline-flex items-center justify-center gap-1.5 px-[1em] py-[0.65em] rounded-xl border border-white/15 text-xs font-semibold text-neutral-300"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleFinishListenerOnboarding}
                      disabled={enablingAlerts}
                      className="inline-flex items-center justify-center gap-2 px-[1.2em] py-[0.65em] rounded-xl border border-white/15 text-xs sm:text-sm font-semibold text-neutral-300 hover:text-white"
                    >
                      <span>Maybe Later — Open Explore</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleEnableListenerAlerts}
                      disabled={enablingAlerts}
                      className="inline-flex items-center justify-center gap-2 px-[1.4em] py-[0.65em] rounded-xl bg-[#FFF559] text-black font-bold text-xs sm:text-sm hover:brightness-105 disabled:opacity-60"
                    >
                      {enablingAlerts ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Bell className="w-4 h-4" />
                      )}
                      <span>{alertsEnabled ? 'Alerts Enabled — Continue' : 'Enable Alerts & Explore'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════════
            SECTION 5: DJ ONBOARDING JOURNEY
           ═══════════════════════════════════════════════════════════════════════ */}
        {viewMode === 'wizard' && activeRole === 'DJ' && (
          <div className="space-y-6">
            {/* DJ Step Progress Header */}
            <div className="rounded-2xl border border-white/10 bg-[#111111] p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs text-neutral-400 mb-2">
                <span className="font-bold text-[#FFF559] uppercase tracking-wider">
                  DJ Setup Wizard
                </span>
                <span>
                  Step {djStep === 'identity' ? 1 : djStep === 'details' ? 2 : 3} of 3
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="h-1.5 rounded-full bg-[#FFF559]" />
                <div
                  className={`h-1.5 rounded-full ${
                    djStep === 'details' || djStep === 'upload' ? 'bg-[#FFF559]' : 'bg-white/10'
                  }`}
                />
                <div
                  className={`h-1.5 rounded-full ${
                    djStep === 'upload' ? 'bg-[#FFF559]' : 'bg-white/10'
                  }`}
                />
              </div>
            </div>

            {djStep === 'identity' && (
              <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 sm:p-7 space-y-5">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#FFF559]">
                    Step 1 • Artist Identity
                  </span>
                  <h2 className="text-xl sm:text-2xl font-bold text-white mt-1">
                    Stage Name & Profile Picture
                  </h2>
                  <p className="text-xs sm:text-sm text-neutral-300 mt-1">
                    Set up how fans and event clients will recognise you across Deck Salone.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      DJ / Stage Name *
                    </label>
                    <input
                      type="text"
                      value={djStageName}
                      onChange={(e) => setDjStageName(e.target.value)}
                      placeholder="e.g. DJ Rampage Salone"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white focus:border-[#FFF559] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={djFullName}
                      onChange={(e) => setDjFullName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white focus:border-[#FFF559] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      Profile Picture *
                    </label>
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 rounded-2xl bg-[#1A1A1A] border border-white/15 overflow-hidden flex items-center justify-center flex-shrink-0">
                        {djAvatarPreview ? (
                          <img
                            src={djAvatarPreview}
                            alt="DJ Avatar"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-7 h-7 text-neutral-500" />
                        )}
                      </div>
                      <label className="inline-flex items-center gap-2 px-[1em] py-[0.55em] rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#FFF559]" />
                        <span>Choose Profile Image</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              setDjAvatarFile(file);
                              setDjAvatarPreview(URL.createObjectURL(file));
                            }
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end pt-3">
                  <button
                    type="button"
                    disabled={saveDjProfileMutation.isPending || !djStageName.trim()}
                    onClick={() => handleSaveDjStep('details', true)}
                    className="inline-flex items-center gap-2 px-[1.4em] py-[0.65em] rounded-xl bg-[#FFF559] text-black font-bold text-xs sm:text-sm disabled:opacity-50"
                  >
                    <span>Save & Continue</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {djStep === 'details' && (
              <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 sm:p-7 space-y-5">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#FFF559]">
                    Step 2 • Biography, Genres & Location
                  </span>
                  <h2 className="text-xl sm:text-2xl font-bold text-white mt-1">
                    Complete Your DJ Profile
                  </h2>
                  <p className="text-xs sm:text-sm text-neutral-300 mt-1">
                    Tell listeners and event organisers about your style, sound, and location.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      DJ Biography (min 10 characters) *
                    </label>
                    <textarea
                      rows={3}
                      value={djBio}
                      onChange={(e) => setDjBio(e.target.value)}
                      placeholder="Describe your DJ journey, sound, and notable residencies or events..."
                      className="w-full p-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white focus:border-[#FFF559] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      Music Genres (select up to 5) *
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {MUSIC_GENRES.map((genre) => {
                        const selected = djGenres.includes(genre);
                        return (
                          <button
                            key={genre}
                            type="button"
                            onClick={() =>
                              setDjGenres((prev) =>
                                prev.includes(genre)
                                  ? prev.filter((g) => g !== genre)
                                  : prev.length < 5
                                  ? [...prev, genre]
                                  : prev
                              )
                            }
                            className={`px-3 py-2 rounded-xl border text-xs font-semibold text-left flex items-center justify-between ${
                              selected
                                ? 'border-[#FFF559] bg-[#FFF559] text-black'
                                : 'border-white/10 bg-[#1A1A1A] text-white'
                            }`}
                          >
                            <span className="truncate">{genre}</span>
                            {selected && <Check className="w-3.5 h-3.5" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                        Country *
                      </label>
                      <select
                        value={djCountry}
                        onChange={(e) => setDjCountry(e.target.value)}
                        className="w-full h-11 px-3 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white"
                      >
                        {AFRICAN_COUNTRIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                        City / Location *
                      </label>
                      <input
                        type="text"
                        list="dj-city-options"
                        value={djCity}
                        onChange={(e) => setDjCity(e.target.value)}
                        placeholder="e.g. Freetown"
                        className="w-full h-11 px-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white"
                      />
                      <datalist id="dj-city-options">
                        {SIERRA_LEONE_CITIES.map((city) => (
                          <option key={city} value={city} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                        Starting Booking Rate (SLE)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={djBookingRate}
                        onChange={(e) => setDjBookingRate(e.target.value)}
                        placeholder="e.g. 2500"
                        className="w-full h-11 px-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                        WhatsApp / Booking Contact
                      </label>
                      <input
                        type="tel"
                        value={djWhatsapp}
                        onChange={(e) => setDjWhatsapp(e.target.value)}
                        placeholder="+232 77 000000"
                        className="w-full h-11 px-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                        Website / EPK Link (optional)
                      </label>
                      <input
                        type="url"
                        value={djWebsite}
                        onChange={(e) => setDjWebsite(e.target.value)}
                        placeholder="https://..."
                        className="w-full h-11 px-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3">
                  <button
                    type="button"
                    onClick={() => setDjStep('identity')}
                    className="inline-flex items-center gap-1.5 px-[1em] py-[0.55em] rounded-xl border border-white/15 text-xs font-semibold text-neutral-300"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    disabled={saveDjProfileMutation.isPending}
                    onClick={() => handleSaveDjStep('upload', false)}
                    className="inline-flex items-center gap-2 px-[1.4em] py-[0.65em] rounded-xl bg-[#FFF559] text-black font-bold text-xs sm:text-sm"
                  >
                    <span>Complete Profile & Continue</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {djStep === 'upload' && (
              <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 sm:p-7 space-y-6">
                {status?.djFirstMixPublishedAt || status?.checklistsByRole?.DJ?.isActivated ? (
                  <div className="space-y-5">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                      <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                    </div>
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                        DJ Activation Complete
                      </span>
                      <h2 className="text-2xl font-extrabold text-white mt-1">
                        Your first mix is live!
                      </h2>
                      <p className="text-sm text-neutral-300 mt-1">
                        Your DJ profile is active and your mix is now streaming on Deck Salone.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Link
                        to={
                          status?.state?.firstMixPublishedId
                            ? `/mix/${status.state.firstMixPublishedId}`
                            : '/dashboard/mixes'
                        }
                        className="inline-flex items-center justify-center gap-2 px-[1.2em] py-[0.7em] rounded-xl bg-[#FFF559] text-black font-bold text-xs sm:text-sm"
                      >
                        <Play className="w-4 h-4 fill-black" />
                        <span>View Published Mix</span>
                      </Link>

                      <button
                        type="button"
                        onClick={() => {
                          const url = status?.state?.firstMixPublishedId
                            ? buildPublicUrl(`/mix/${status.state.firstMixPublishedId}`)
                            : getDjShareUrl(user?.djProfile?.id || '');
                          navigator.clipboard?.writeText(url);
                          setCopiedMixLink(true);
                          toast.success('Mix link copied to clipboard!');
                          setTimeout(() => setCopiedMixLink(false), 2500);
                        }}
                        className="inline-flex items-center justify-center gap-2 px-[1.2em] py-[0.7em] rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-white font-semibold text-xs sm:text-sm"
                      >
                        {copiedMixLink ? <Check className="w-4 h-4 text-[#FFF559]" /> : <Copy className="w-4 h-4 text-[#FFF559]" />}
                        <span>{copiedMixLink ? 'Link Copied' : 'Copy Mix Link'}</span>
                      </button>

                      <Link
                        to="/dashboard/profile"
                        className="inline-flex items-center justify-center gap-2 px-[1.2em] py-[0.7em] rounded-xl border border-white/15 bg-[#181818] hover:border-white/30 text-white font-semibold text-xs sm:text-sm"
                      >
                        <Sparkles className="w-4 h-4 text-[#FFF559]" />
                        <span>Complete Additional DJ Details</span>
                      </Link>

                      <Link
                        to="/dashboard"
                        className="inline-flex items-center justify-center gap-2 px-[1.2em] py-[0.7em] rounded-xl border border-white/15 bg-[#181818] hover:border-white/30 text-white font-semibold text-xs sm:text-sm"
                      >
                        <Compass className="w-4 h-4 text-[#FFF559]" />
                        <span>Visit DJ Dashboard</span>
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#FFF559]">
                        Step 3 • Publish Your First Mix
                      </span>
                      <h2 className="text-xl sm:text-2xl font-bold text-white mt-1">
                        Upload & Publish Your First DJ Mix
                      </h2>
                      <p className="text-xs sm:text-sm text-neutral-300 mt-1">
                        Your DJ profile is ready! Next, open the Mix Studio to upload your audio file, add cover artwork, and publish your first mix.
                      </p>
                    </div>

                    <div className="rounded-xl border border-[#FFF559]/30 bg-[#FFF559]/10 p-4 space-y-2">
                      <p className="text-xs font-bold text-[#FFF559] uppercase tracking-wider">
                        What You Will Need
                      </p>
                      <ul className="text-xs text-neutral-200 space-y-1.5">
                        <li>• Mix title, description, and primary music genre</li>
                        <li>• Audio file (MP3, M4A, WAV, AAC, or Hearthis.at link)</li>
                        <li>• Square cover artwork (or your DJ profile picture will be used automatically)</li>
                      </ul>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setDjStep('details')}
                        className="inline-flex items-center justify-center gap-1.5 px-[1em] py-[0.6em] rounded-xl border border-white/15 text-xs font-semibold text-neutral-300"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>Back to Profile</span>
                      </button>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                        <Link
                          to="/dashboard"
                          className="inline-flex items-center justify-center gap-1.5 px-[1.1em] py-[0.65em] rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-white"
                        >
                          <span>Explore DJ Dashboard First</span>
                        </Link>
                        <Link
                          to="/dashboard/mixes?onboarding=upload-first-mix"
                          onClick={() =>
                            updateStateMutation.mutate({
                              firstMixUploadStarted: true,
                              activeRole: 'DJ',
                            })
                          }
                          className="inline-flex items-center justify-center gap-2 px-[1.4em] py-[0.65em] rounded-xl bg-[#FFF559] text-black font-bold text-xs sm:text-sm hover:brightness-105"
                        >
                          <Upload className="w-4 h-4" />
                          <span>Launch First Mix Upload</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════════
            SECTION 6: EVENT ORGANISER / PROMOTER ONBOARDING WIZARD
           ═══════════════════════════════════════════════════════════════════════ */}
        {viewMode === 'wizard' && activeRole === 'EVENT_ORGANIZER' && (
          <div className="space-y-6">
            {/* Organiser Step Progress Header */}
            <div className="rounded-2xl border border-white/10 bg-[#111111] p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs text-neutral-400 mb-2">
                <span className="font-bold text-[#FFF559] uppercase tracking-wider">
                  Event Organiser Registration Wizard
                </span>
                <span>{organierStepProgress}% Complete</span>
              </div>
              <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#FFF559] transition-all duration-300"
                  style={{ width: `${organierStepProgress}%` }}
                />
              </div>
              <div className="mt-2.5 flex items-center justify-between text-[0.6875rem] text-neutral-400">
                <span className={orgStep === 'details' ? 'text-[#FFF559] font-bold' : ''}>
                  1. Organisation & Logo
                </span>
                <span className={orgStep === 'contact' ? 'text-[#FFF559] font-bold' : ''}>
                  2. Contact & Verification
                </span>
                <span className={orgStep === 'location' ? 'text-[#FFF559] font-bold' : ''}>
                  3. Location & Description
                </span>
                <span className={orgStep === 'complete' ? 'text-[#FFF559] font-bold' : ''}>
                  4. Unlocked
                </span>
              </div>
            </div>

            {orgErrorList.length > 0 && (
              <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-red-300 uppercase tracking-wider">
                    Mandatory Organiser Fields Required Before Unlocking Event Creation
                  </p>
                  <ul className="mt-1.5 text-xs text-red-200 list-disc list-inside space-y-0.5">
                    {orgErrorList.map((label) => (
                      <li key={label}>{label}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* Step 1: Organisation Identity & Logo */}
            {orgStep === 'details' && (
              <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 sm:p-7 space-y-5">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#FFF559]">
                    Step 1 of 3 • Organisation Identity
                  </span>
                  <h2 className="text-xl sm:text-2xl font-bold text-white mt-1">
                    Organisation Name & Brand Logo
                  </h2>
                  <p className="text-xs sm:text-sm text-neutral-300 mt-1">
                    Establish your official organiser profile first. Your progress saves automatically so you can resume anytime.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      1. Organisation or Promoter Name *
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-neutral-500 absolute left-3.5 top-3.5" />
                      <input
                        type="text"
                        value={orgName}
                        onChange={(e) => setOrgName(e.target.value)}
                        placeholder="e.g. Freetown Live Entertainment"
                        className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white focus:border-[#FFF559] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      2. Organisation Logo / Profile Image *
                    </label>
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 rounded-2xl bg-[#1A1A1A] border border-white/15 overflow-hidden flex items-center justify-center flex-shrink-0">
                        {orgLogoPreview ? (
                          <img
                            src={orgLogoPreview}
                            alt="Organisation Logo"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Building2 className="w-7 h-7 text-neutral-500" />
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <label className="inline-flex items-center gap-2 px-[1em] py-[0.55em] rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer">
                          <Upload className="w-3.5 h-3.5 text-[#FFF559]" />
                          <span>Upload Logo / Brand Image</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                setOrgLogoFile(file);
                                setOrgLogoPreview(URL.createObjectURL(file));
                              }
                            }}
                          />
                        </label>
                        <p className="text-[0.6875rem] text-neutral-400">
                          JPG, PNG, or WebP. Displayed on your published events and tickets.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      Event Categories You Organise
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {ORGANISER_EVENT_TYPES.map((evType) => {
                        const active = orgEventTypes.includes(evType);
                        return (
                          <button
                            key={evType}
                            type="button"
                            onClick={() =>
                              setOrgEventTypes((prev) =>
                                prev.includes(evType)
                                  ? prev.filter((t) => t !== evType)
                                  : [...prev, evType]
                              )
                            }
                            className={`px-3 py-2 rounded-xl border text-xs font-semibold text-left flex items-center justify-between ${
                              active
                                ? 'border-[#FFF559] bg-[#FFF559] text-black'
                                : 'border-white/10 bg-[#1A1A1A] text-white'
                            }`}
                          >
                            <span className="truncate">{evType}</span>
                            {active && <Check className="w-3.5 h-3.5" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3">
                  <button
                    type="button"
                    onClick={() => handleSaveOrganiserStep('details', true, true)}
                    className="inline-flex items-center gap-1.5 px-[1em] py-[0.55em] rounded-xl border border-white/15 text-xs font-semibold text-neutral-300 hover:bg-white/5"
                  >
                    <Save className="w-3.5 h-3.5 text-[#FFF559]" />
                    <span>Save & Resume Later</span>
                  </button>
                  <button
                    type="button"
                    disabled={saveOrganiserProfileMutation.isPending}
                    onClick={() => handleSaveOrganiserStep('contact', true)}
                    className="inline-flex items-center gap-2 px-[1.4em] py-[0.65em] rounded-xl bg-[#FFF559] text-black font-bold text-xs sm:text-sm"
                  >
                    <span>Next: Contact Details</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: Contact Person, Email, Phone & Verification */}
            {orgStep === 'contact' && (
              <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 sm:p-7 space-y-5">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#FFF559]">
                    Step 2 of 3 • Contact & Verification
                  </span>
                  <h2 className="text-xl sm:text-2xl font-bold text-white mt-1">
                    Primary Contact Person & Verification
                  </h2>
                  <p className="text-xs sm:text-sm text-neutral-300 mt-1">
                    Provide direct contact details for event verification, ticketing support, and DJ bookings.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      3. Contact Person’s Full Name *
                    </label>
                    <input
                      type="text"
                      value={orgContactName}
                      onChange={(e) => setOrgContactName(e.target.value)}
                      placeholder="e.g. Mariama Kamara"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white focus:border-[#FFF559] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                        4. Official Email Address *
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-neutral-500 absolute left-3.5 top-3.5" />
                        <input
                          type="email"
                          value={orgEmail}
                          onChange={(e) => setOrgEmail(e.target.value)}
                          placeholder="events@yourbrand.com"
                          className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white focus:border-[#FFF559] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                        5. Phone / WhatsApp Number *
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-neutral-500 absolute left-3.5 top-3.5" />
                        <input
                          type="tel"
                          value={orgPhone}
                          onChange={(e) => setOrgPhone(e.target.value)}
                          placeholder="+232 77 112233"
                          className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white focus:border-[#FFF559] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Contact Verification Card */}
                  <div className="rounded-xl border border-white/10 bg-[#181818] p-4 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <CheckCircle2
                        className={`w-5 h-5 flex-shrink-0 mt-0.5 ${
                          orgContactVerified || user?.phoneVerified || user?.emailVerified
                            ? 'text-emerald-400'
                            : 'text-[#FFF559]'
                        }`}
                      />
                      <div>
                        <p className="text-xs font-bold text-white">
                          6. Contact Information Verification
                        </p>
                        <p className="text-xs text-neutral-400 mt-0.5">
                          {user?.phoneVerified
                            ? 'Your phone number is verified via OTP.'
                            : 'Confirm that this email and phone number are active and monitored by your event team.'}
                        </p>
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#FFF559] cursor-pointer flex-shrink-0">
                      <input
                        type="checkbox"
                        checked={orgContactVerified || Boolean(user?.phoneVerified)}
                        onChange={(e) => setOrgContactVerified(e.target.checked)}
                        className="rounded border-white/25 bg-black text-[#FFF559]"
                      />
                      <span>Confirmed</span>
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3">
                  <button
                    type="button"
                    onClick={() => handleSaveOrganiserStep('details', true)}
                    className="inline-flex items-center gap-1.5 px-[1em] py-[0.55em] rounded-xl border border-white/15 text-xs font-semibold text-neutral-300"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveOrganiserStep('contact', true, true)}
                      className="px-[1em] py-[0.55em] rounded-xl border border-white/15 text-xs font-semibold text-neutral-300"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      disabled={saveOrganiserProfileMutation.isPending}
                      onClick={() => handleSaveOrganiserStep('location', true)}
                      className="inline-flex items-center gap-2 px-[1.4em] py-[0.65em] rounded-xl bg-[#FFF559] text-black font-bold text-xs sm:text-sm"
                    >
                      <span>Next: Location & Bio</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Step 3: Country, Operating Location, Description & Social Links */}
            {orgStep === 'location' && (
              <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 sm:p-7 space-y-5">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#FFF559]">
                    Step 3 of 3 • Location, Description & Links
                  </span>
                  <h2 className="text-xl sm:text-2xl font-bold text-white mt-1">
                    Operating Location & Organisation Bio
                  </h2>
                  <p className="text-xs sm:text-sm text-neutral-300 mt-1">
                    Complete these final mandatory fields to validate your organiser profile and unlock event creation.
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                        7a. Country *
                      </label>
                      <select
                        value={orgCountry}
                        onChange={(e) => setOrgCountry(e.target.value)}
                        className="w-full h-11 px-3 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white"
                      >
                        {AFRICAN_COUNTRIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                        7b. Operating City / Location *
                      </label>
                      <div className="relative">
                        <MapPin className="w-4 h-4 text-neutral-500 absolute left-3.5 top-3.5" />
                        <input
                          type="text"
                          list="org-city-options"
                          value={orgCity}
                          onChange={(e) => setOrgCity(e.target.value)}
                          placeholder="e.g. Freetown"
                          className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white"
                        />
                        <datalist id="org-city-options">
                          {SIERRA_LEONE_CITIES.map((city) => (
                            <option key={city} value={city} />
                          ))}
                        </datalist>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      8. Organisation Description (min 10 characters) *
                    </label>
                    <textarea
                      rows={3}
                      value={orgDescription}
                      onChange={(e) => setOrgDescription(e.target.value)}
                      placeholder="Describe your event brand, past or upcoming productions, and audience experience..."
                      className="w-full p-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white focus:border-[#FFF559] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                        9a. Website / Business Link (optional)
                      </label>
                      <div className="relative">
                        <Globe className="w-4 h-4 text-neutral-500 absolute left-3.5 top-3.5" />
                        <input
                          type="url"
                          value={orgWebsite}
                          onChange={(e) => setOrgWebsite(e.target.value)}
                          placeholder="https://..."
                          className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                        9b. Instagram / Social Handle (optional)
                      </label>
                      <input
                        type="text"
                        value={orgInstagram}
                        onChange={(e) => setOrgInstagram(e.target.value)}
                        placeholder="@yourbrand"
                        className="w-full h-11 px-3.5 rounded-xl bg-[#1A1A1A] border border-white/15 text-sm text-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3">
                  <button
                    type="button"
                    onClick={() => handleSaveOrganiserStep('contact', true)}
                    className="inline-flex items-center gap-1.5 px-[1em] py-[0.55em] rounded-xl border border-white/15 text-xs font-semibold text-neutral-300"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveOrganiserStep('location', true, true)}
                      className="px-[1em] py-[0.55em] rounded-xl border border-white/15 text-xs font-semibold text-neutral-300"
                    >
                      Save & Resume Later
                    </button>
                    <button
                      type="button"
                      disabled={saveOrganiserProfileMutation.isPending}
                      onClick={() => handleSaveOrganiserStep('complete', false)}
                      className="inline-flex items-center gap-2 px-[1.4em] py-[0.65em] rounded-xl bg-[#FFF559] text-black font-bold text-xs sm:text-sm hover:brightness-105"
                    >
                      {saveOrganiserProfileMutation.isPending ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Validating...</span>
                        </>
                      ) : (
                        <>
                          <span>Complete Organiser Registration</span>
                          <CheckCircle2 className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Step 4: Organiser Welcome & Completion Screen */}
            {orgStep === 'complete' && (
              <div className="rounded-2xl border border-emerald-500/35 bg-[#111111] p-6 sm:p-8 space-y-6">
                <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                  <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                </div>

                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                    Organiser Registration Complete
                  </span>
                  <h2 className="text-2xl font-extrabold text-white mt-1">
                    Welcome to the Deck Salone Organiser Studio!
                  </h2>
                  <p className="text-sm text-neutral-300 mt-1.5 max-w-xl">
                    Your mandatory organiser profile has been validated and saved. Event creation and ticketing management are now unlocked on your account — you can create events whenever you are ready.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                  <Link
                    to="/dashboard"
                    className="inline-flex items-center justify-center gap-2 px-[1.4em] py-[0.75em] rounded-xl bg-[#FFF559] text-black font-bold text-xs sm:text-sm hover:brightness-105"
                  >
                    <Compass className="w-4 h-4" />
                    <span>Access Organiser Dashboard</span>
                  </Link>
                  <Link
                    to="/dashboard/events"
                    className="inline-flex items-center justify-center gap-2 px-[1.4em] py-[0.75em] rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-white font-semibold text-xs sm:text-sm"
                  >
                    <Calendar className="w-4 h-4 text-[#FFF559]" />
                    <span>Open Event Studio (Whenever Ready)</span>
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
