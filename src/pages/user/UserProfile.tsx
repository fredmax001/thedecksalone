import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  Loader2,
  Camera,
  MapPin,
  Music2,
  ListMusic,
  Calendar,
  Ticket,
  Settings,
  HelpCircle,
  Share2,
  Edit3,
  ArrowLeft,
  Globe,
  Instagram,
  Twitter,
  Facebook,
  Headphones,
  ChevronRight,
  User as UserIcon,
  Home,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';
import api, { getMediaUrl } from '@/lib/api';
import { buildPublicUrl } from '@/lib/publicUrl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SIERRA_LEONE_CITIES } from '@/lib/sierraLeoneLocations';
import { AFRICAN_COUNTRIES } from '@/lib/africanCountries';
import { getAvatarImageUrl } from '@/lib/utils';
import { useFollowing, useLikedMixes } from '@/hooks/useUserDashboard';
import SEOHead from '@/components/SEOHead';

const GENRES = [
  'Afrobeats',
  'Amapiano',
  'Hip Hop',
  'Dancehall',
  'Reggae',
  'House',
  'Techno',
  'R&B',
  'Salone Mix',
  'Open Format',
];

const GENDER_OPTIONS = [
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say' },
];

type EditTab = 'profile' | 'details' | 'social' | 'preferences';

interface UserProfileForm {
  username: string;
  name: string;
  bio: string;
  website: string;
  city: string;
  country: string;
  hometown: string;
  gender: string;
  birthday: string;
  favoriteGenres: string[];
  coverImage: string;
  social: {
    instagram: string;
    twitter: string;
    facebook: string;
    tiktok: string;
  };
}

function parseApiError(error: unknown, fallback: string) {
  if (axios.isAxiosError(error)) {
    return error.response?.data?.error || fallback;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return fallback;
}

export default function UserProfile() {
  const { user, fetchMe } = useAuthStore();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // View vs Edit Mode
  const [isEditMode, setIsEditMode] = useState(false);
  const [activeTab, setActiveTab] = useState<EditTab>('profile');

  // Stats
  const { data: following = [] } = useFollowing();
  const { data: likedMixes = [] } = useLikedMixes();

  // Images state
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  // Switch to DJ dialog
  const [showDjDialog, setShowDjDialog] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);

  // Form state
  const [form, setForm] = useState<UserProfileForm>({
    username: '',
    name: '',
    bio: '',
    website: '',
    city: 'Freetown',
    country: 'Sierra Leone',
    hometown: '',
    gender: '',
    birthday: '',
    favoriteGenres: [],
    coverImage: '',
    social: {
      instagram: '',
      twitter: '',
      facebook: '',
      tiktok: '',
    },
  });

  // Load user profile data
  useEffect(() => {
    const loadProfile = async () => {
      try {
        setLoading(true);
        const res = await api.get('/users/profile');
        const data = res.data?.data || {};
        const social = data.social || data.socialLinks || {};

        const loadedForm: UserProfileForm = {
          username: data.username || user?.username || '',
          name: data.name || user?.name || '',
          bio: data.bio || '',
          website: data.website || social.website || '',
          city: data.city || data.location?.split(',')[0]?.trim() || 'Freetown',
          country: data.country || data.location?.split(',')[1]?.trim() || 'Sierra Leone',
          hometown: social.hometown || '',
          gender: data.gender || user?.gender || '',
          birthday: data.dateOfBirth
            ? new Date(data.dateOfBirth).toISOString().slice(0, 10)
            : '',
          favoriteGenres: data.favoriteGenres || [],
          coverImage: data.coverImage || social.coverImage || '',
          social: {
            instagram: social.instagram || '',
            twitter: social.twitter || '',
            facebook: social.facebook || '',
            tiktok: social.tiktok || '',
          },
        };

        setForm(loadedForm);
        if (data.avatar || user?.avatar) {
          setAvatarPreview(data.avatar || user?.avatar);
        }
        if (loadedForm.coverImage) {
          setCoverPreview(loadedForm.coverImage);
        }
      } catch (err: unknown) {
        toast.error(parseApiError(err, 'Failed to load profile'));
      } finally {
        setLoading(false);
      }
    };
    loadProfile();
  }, [user]);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => setAvatarPreview(reader.result as string);
    reader.readAsDataURL(file);

    const formData = new FormData();
    formData.append('avatar', file);

    setUploadingAvatar(true);
    try {
      const res = await api.put('/users/avatar', formData);
      if (res.data?.success) {
        const newUrl = res.data.data?.avatar;
        toast.success('Avatar updated successfully');
        if (newUrl) setAvatarPreview(newUrl);
        await fetchMe();
      }
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update avatar'));
      setAvatarPreview(user?.avatar || null);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleCoverChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => setCoverPreview(reader.result as string);
    reader.readAsDataURL(file);

    const formData = new FormData();
    formData.append('cover', file);

    setUploadingCover(true);
    try {
      const res = await api.put('/users/cover', formData);
      if (res.data?.success) {
        const newCover = res.data.data?.coverImage;
        toast.success('Cover image updated successfully');
        if (newCover) {
          setCoverPreview(newCover);
          setForm((prev) => ({ ...prev, coverImage: newCover }));
        }
        await fetchMe();
      }
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update cover image'));
      setCoverPreview(form.coverImage || null);
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {
        username: form.username.trim(),
        name: form.name.trim(),
        bio: form.bio.trim(),
        location: `${form.city}, ${form.country}`,
        gender: form.gender || undefined,
        dateOfBirth: form.birthday || undefined,
        website: form.website.trim(),
        coverImage: form.coverImage,
        favoriteGenres: form.favoriteGenres,
        social: {
          ...form.social,
          hometown: form.hometown.trim(),
          website: form.website.trim(),
          coverImage: form.coverImage,
        },
      };

      const res = await api.put('/users/profile', payload);
      if (res.data?.success) {
        toast.success('Profile updated successfully!');
        await fetchMe();
        setIsEditMode(false);
      }
    } catch (err: unknown) {
      toast.error(parseApiError(err, 'Failed to update profile'));
    } finally {
      setSaving(false);
    }
  };

  const handleShare = () => {
    const url = buildPublicUrl(form.username ? `/u/${form.username}` : '/user/profile');
    if (navigator.share) {
      navigator.share({
        title: form.name || form.username || 'Deck Salone Profile',
        url,
      }).catch(() => {});
    } else {
      navigator.clipboard.writeText(url);
      toast.success('Profile link copied to clipboard');
    }
  };

  const handleSwitchToDj = async () => {
    setIsSwitching(true);
    try {
      const res = await api.post('/djs/switch-to-dj');
      if (res.data?.success) {
        toast.success('Welcome to Deck Salone DJ Studio! Your DJ profile has been created.');
        await fetchMe();
        setShowDjDialog(false);
        navigate('/dashboard/profile');
      } else {
        toast.error(res.data?.error || 'Failed to switch account role');
      }
    } catch (err: any) {
      toast.error(parseApiError(err, 'Failed to upgrade to DJ account'));
    } finally {
      setIsSwitching(false);
    }
  };

  const toggleGenre = (genre: string) => {
    setForm((prev) => {
      const current = prev.favoriteGenres;
      if (current.includes(genre)) {
        return { ...prev, favoriteGenres: current.filter((g) => g !== genre) };
      }
      if (current.length >= 6) {
        toast.error('Maximum 6 favorite genres allowed');
        return prev;
      }
      return { ...prev, favoriteGenres: [...current, genre] };
    });
  };

  const displayName = form.name || user?.name || form.username || user?.username || 'User';
  const handleDisplay = form.username ? `@${form.username}` : user?.username ? `@${user.username}` : '';
  const bioDisplay = form.bio || 'Music enthusiast | Afrobeats & Amapiano lover';
  const locationDisplay = `${form.city}, ${form.country}`;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60dvh] bg-black">
        <Loader2 className="w-9 h-9 text-[#FFF559] animate-spin" />
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // SCREEN 4 & 5: EDIT PROFILE MODE
  // ─────────────────────────────────────────────────────────────────────────────
  if (isEditMode) {
    return (
      <div className="min-h-[100dvh] bg-black text-white pb-32">
        <SEOHead title="Edit Profile — Deck Salone" />

        {/* Top Header */}
        <header className="sticky top-0 z-40 bg-black/90 backdrop-blur-xl border-b border-white/5 px-4 py-3 flex items-center justify-between max-w-lg mx-auto">
          <button
            onClick={() => setIsEditMode(false)}
            className="flex items-center gap-1.5 text-sm text-[#999999] hover:text-white transition-colors p-1"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Back</span>
          </button>
          <h1 className="text-base font-bold text-white font-display">Edit Profile</h1>
          <button
            onClick={handleSave}
            disabled={saving}
            className="text-sm font-bold text-[#FFF559] hover:underline transition-all disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save'}
          </button>
        </header>

        <main className="max-w-lg mx-auto px-4 pt-4 space-y-6">
          {/* 4 Pill Tabs: Profile, Details, Social, Preferences */}
          <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl bg-[#121212] border border-white/5">
            {(['profile', 'details', 'social', 'preferences'] as EditTab[]).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`py-2 px-1 rounded-xl text-xs font-bold capitalize transition-all ${
                  activeTab === tab
                    ? 'bg-[#FFF559] text-black shadow-[0_2px_12px_rgba(255,245,89,0.3)]'
                    : 'text-[#999999] hover:text-white hover:bg-white/5'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {/* TAB 1: PROFILE */}
          {activeTab === 'profile' && (
            <div className="space-y-6 animate-fadeIn">
              {/* Cover Photo Editor */}
              <div className="relative rounded-2xl overflow-hidden bg-[#181818] border border-white/10 h-40 group">
                {coverPreview ? (
                  <img
                    src={getMediaUrl(coverPreview)}
                    alt="Cover"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-r from-[#181818] via-[#222222] to-[#141414] flex items-center justify-center text-[#666666] text-xs">
                    No Cover Image
                  </div>
                )}
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-85 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => coverInputRef.current?.click()}
                    disabled={uploadingCover}
                    className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/80 border border-white/20 text-xs font-semibold text-white hover:border-[#FFF559] hover:text-[#FFF559] transition-all"
                  >
                    {uploadingCover ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingCover ? 'Uploading...' : 'Edit Cover'}</span>
                  </button>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleCoverChange}
                  />
                </div>
              </div>

              {/* Avatar Photo Editor */}
              <div className="flex flex-col items-center -mt-16">
                <div className="relative w-24 h-24 rounded-full border-4 border-black bg-[#181818] overflow-hidden shadow-xl group">
                  {avatarPreview ? (
                    <img
                      src={getAvatarImageUrl(avatarPreview)}
                      alt="Avatar"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#FFF559] bg-[#1a1a1a]">
                      <UserIcon className="w-10 h-10" />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={uploadingAvatar}
                    className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    aria-label="Upload Avatar"
                  >
                    {uploadingAvatar ? (
                      <Loader2 className="w-5 h-5 text-[#FFF559] animate-spin" />
                    ) : (
                      <Camera className="w-5 h-5 text-white" />
                    )}
                  </button>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleAvatarChange}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="mt-2 text-xs font-semibold text-[#FFF559] hover:underline"
                >
                  Change Profile Photo
                </button>
              </div>

              {/* Input Fields */}
              <div className="space-y-4">
                <div>
                  <Label className="text-xs font-semibold text-[#AAAAAA] mb-1.5 block">
                    Display Name
                  </Label>
                  <div className="relative">
                    <UserIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#666666]" />
                    <Input
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="Your full name"
                      className="h-11 pl-10 bg-[#121212] border-white/10 rounded-xl text-sm text-white focus:border-[#FFF559]"
                    />
                  </div>
                </div>

                <div>
                  <Label className="text-xs font-semibold text-[#AAAAAA] mb-1.5 block">
                    Username
                  </Label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[#666666] font-bold">
                      @
                    </span>
                    <Input
                      value={form.username}
                      onChange={(e) => setForm({ ...form, username: e.target.value })}
                      placeholder="username"
                      className="h-11 pl-8 bg-[#121212] border-white/10 rounded-xl text-sm text-white focus:border-[#FFF559]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <Label className="text-xs font-semibold text-[#AAAAAA]">Biography</Label>
                    <span className="text-[0.6875rem] text-[#666666]">{form.bio.length}/500</span>
                  </div>
                  <Textarea
                    value={form.bio}
                    onChange={(e) => setForm({ ...form, bio: e.target.value.slice(0, 500) })}
                    placeholder="Tell listeners about yourself and your taste in music..."
                    rows={3}
                    className="bg-[#121212] border-white/10 rounded-xl text-sm text-white focus:border-[#FFF559] resize-none"
                  />
                </div>

                <div>
                  <Label className="text-xs font-semibold text-[#AAAAAA] mb-1.5 block">
                    Website
                  </Label>
                  <div className="relative">
                    <Globe className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#666666]" />
                    <Input
                      value={form.website}
                      onChange={(e) => setForm({ ...form, website: e.target.value })}
                      placeholder="https://yourwebsite.com"
                      className="h-11 pl-10 bg-[#121212] border-white/10 rounded-xl text-sm text-white focus:border-[#FFF559]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DETAILS */}
          {activeTab === 'details' && (
            <div className="space-y-4 animate-fadeIn">
              {/* Gender */}
              <div>
                <Label className="text-xs font-semibold text-[#AAAAAA] mb-1.5 block">Gender</Label>
                <Select
                  value={form.gender}
                  onValueChange={(val) => setForm({ ...form, gender: val })}
                >
                  <SelectTrigger className="h-11 bg-[#121212] border-white/10 rounded-xl text-sm text-white focus:border-[#FFF559]">
                    <SelectValue placeholder="Select gender" />
                  </SelectTrigger>
                  <SelectContent className="bg-[#181818] border-white/10 text-white">
                    {GENDER_OPTIONS.map((g) => (
                      <SelectItem key={g.value} value={g.value}>
                        {g.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Birthday (strictly labeled Birthday, never Birthdate) */}
              <div>
                <Label className="text-xs font-semibold text-[#AAAAAA] mb-1.5 block">Birthday</Label>
                <div className="relative">
                  <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#666666]" />
                  <Input
                    type="date"
                    value={form.birthday}
                    onChange={(e) => setForm({ ...form, birthday: e.target.value })}
                    className="h-11 pl-10 bg-[#121212] border-white/10 rounded-xl text-sm text-white focus:border-[#FFF559]"
                  />
                </div>
              </div>

              {/* Location Section */}
              <div className="pt-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#777777] mb-3">
                  Location
                </p>

                <div className="space-y-3">
                  {/* Country */}
                  <div>
                    <Label className="text-xs font-semibold text-[#AAAAAA] mb-1.5 block">
                      Country
                    </Label>
                    <Select
                      value={form.country}
                      onValueChange={(val) => setForm({ ...form, country: val })}
                    >
                      <SelectTrigger className="h-11 bg-[#121212] border-white/10 rounded-xl text-sm text-white focus:border-[#FFF559]">
                        <SelectValue placeholder="Select country" />
                      </SelectTrigger>
                      <SelectContent className="bg-[#181818] border-white/10 text-white max-h-56">
                        {AFRICAN_COUNTRIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Current City */}
                  <div>
                    <Label className="text-xs font-semibold text-[#AAAAAA] mb-1.5 block">
                      Current City
                    </Label>
                    <Select
                      value={form.city}
                      onValueChange={(val) => setForm({ ...form, city: val })}
                    >
                      <SelectTrigger className="h-11 bg-[#121212] border-white/10 rounded-xl text-sm text-white focus:border-[#FFF559]">
                        <SelectValue placeholder="Select city" />
                      </SelectTrigger>
                      <SelectContent className="bg-[#181818] border-white/10 text-white max-h-56">
                        {SIERRA_LEONE_CITIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Hometown */}
                  <div>
                    <Label className="text-xs font-semibold text-[#AAAAAA] mb-1.5 block">
                      Hometown
                    </Label>
                    <div className="relative">
                      <Home className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#666666]" />
                      <Input
                        value={form.hometown}
                        onChange={(e) => setForm({ ...form, hometown: e.target.value })}
                        placeholder="Hometown (e.g. Bo, Makeni, Kenema)"
                        className="h-11 pl-10 bg-[#121212] border-white/10 rounded-xl text-sm text-white focus:border-[#FFF559]"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: SOCIAL */}
          {activeTab === 'social' && (
            <div className="space-y-4 animate-fadeIn">
              <div>
                <Label className="text-xs font-semibold text-[#AAAAAA] mb-1.5 block">Instagram</Label>
                <div className="relative">
                  <Instagram className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#666666]" />
                  <Input
                    value={form.social.instagram}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        social: { ...form.social, instagram: e.target.value },
                      })
                    }
                    placeholder="@username or URL"
                    className="h-11 pl-10 bg-[#121212] border-white/10 rounded-xl text-sm text-white focus:border-[#FFF559]"
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs font-semibold text-[#AAAAAA] mb-1.5 block">Twitter / X</Label>
                <div className="relative">
                  <Twitter className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#666666]" />
                  <Input
                    value={form.social.twitter}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        social: { ...form.social, twitter: e.target.value },
                      })
                    }
                    placeholder="@username or URL"
                    className="h-11 pl-10 bg-[#121212] border-white/10 rounded-xl text-sm text-white focus:border-[#FFF559]"
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs font-semibold text-[#AAAAAA] mb-1.5 block">Facebook</Label>
                <div className="relative">
                  <Facebook className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#666666]" />
                  <Input
                    value={form.social.facebook}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        social: { ...form.social, facebook: e.target.value },
                      })
                    }
                    placeholder="Profile URL"
                    className="h-11 pl-10 bg-[#121212] border-white/10 rounded-xl text-sm text-white focus:border-[#FFF559]"
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs font-semibold text-[#AAAAAA] mb-1.5 block">TikTok</Label>
                <div className="relative">
                  <Music2 className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#666666]" />
                  <Input
                    value={form.social.tiktok}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        social: { ...form.social, tiktok: e.target.value },
                      })
                    }
                    placeholder="@username"
                    className="h-11 pl-10 bg-[#121212] border-white/10 rounded-xl text-sm text-white focus:border-[#FFF559]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PREFERENCES */}
          {activeTab === 'preferences' && (
            <div className="space-y-4 animate-fadeIn">
              <div>
                <Label className="text-xs font-semibold text-[#AAAAAA] mb-1.5 block">
                  Favorite Music Genres (Select up to 6)
                </Label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {GENRES.map((g) => {
                    const selected = form.favoriteGenres.includes(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => toggleGenre(g)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                          selected
                            ? 'bg-[#FFF559] text-black font-bold shadow-[0_2px_8px_rgba(255,245,89,0.3)]'
                            : 'bg-[#181818] border border-white/10 text-[#AAAAAA] hover:border-white/30'
                        }`}
                      >
                        {g}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Bottom Save Action */}
          <div className="pt-4">
            <Button
              onClick={handleSave}
              disabled={saving}
              className="w-full h-12 rounded-xl bg-[#FFF559] hover:bg-[#ffe500] text-black font-bold text-sm shadow-[0_4px_20px_rgba(255,245,89,0.25)] transition-all"
            >
              {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Save Changes'}
            </Button>
          </div>
        </main>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // SCREEN 2: REGULAR USER PROFILE VIEW MODE
  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-[100dvh] bg-black text-white pb-32">
      <SEOHead title={`${displayName} — Deck Salone`} />

      {/* Profile Cover Banner */}
      <div className="relative w-full h-44 sm:h-52 bg-[#121212] overflow-hidden">
        {coverPreview ? (
          <img
            src={getMediaUrl(coverPreview)}
            alt="Cover"
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#1c1c1c] via-[#141414] to-[#0a0a0a]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
      </div>

      <main className="max-w-lg mx-auto px-4 -mt-14 relative z-10 space-y-5">
        {/* Profile Identity Card */}
        <div className="flex flex-col items-center text-center">
          {/* Avatar with Circular Border */}
          <div className="relative w-24 h-24 rounded-full border-4 border-black bg-[#181818] overflow-hidden shadow-2xl">
            {avatarPreview ? (
              <img
                src={getAvatarImageUrl(avatarPreview)}
                alt={displayName}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[#FFF559] bg-[#1a1a1a]">
                <UserIcon className="w-10 h-10" />
              </div>
            )}
          </div>

          {/* Name & Handle */}
          <h1 className="mt-3 text-2xl font-bold font-display text-white tracking-tight">
            {displayName}
          </h1>
          {handleDisplay && (
            <p className="text-xs text-[#888888] font-medium mt-0.5">{handleDisplay}</p>
          )}

          {/* Bio */}
          <p className="mt-2 text-xs text-[#AAAAAA] max-w-sm leading-relaxed">{bioDisplay}</p>

          {/* Location */}
          <div className="mt-2 flex items-center gap-1.5 text-xs text-[#777777]">
            <MapPin className="w-3.5 h-3.5 text-[#FFF559]" />
            <span>{locationDisplay}</span>
          </div>

          {/* Action Buttons: Edit Profile + Share */}
          <div className="mt-4 flex items-center gap-2.5 w-full max-w-xs">
            <button
              onClick={() => setIsEditMode(true)}
              className="flex-1 flex items-center justify-center gap-2 h-10 rounded-xl bg-[#181818] border border-white/10 hover:border-[#FFF559]/40 text-xs font-bold text-white transition-all shadow-sm"
            >
              <Edit3 className="w-3.5 h-3.5 text-[#FFF559]" />
              <span>Edit Profile</span>
            </button>
            <button
              onClick={handleShare}
              className="h-10 px-4 rounded-xl bg-[#181818] border border-white/10 hover:border-white/20 text-xs font-bold text-white transition-all"
              aria-label="Share Profile"
            >
              <Share2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 3-Column Stats Row: Sets, Followers, Following */}
        <div className="grid grid-cols-3 gap-2 p-3 rounded-2xl bg-[#121212] border border-white/5 text-center">
          <div className="py-1">
            <p className="text-lg font-bold text-white font-display">{likedMixes.length}</p>
            <p className="text-[0.6875rem] font-semibold text-[#888888] uppercase tracking-wider mt-0.5">
              Sets
            </p>
          </div>
          <div className="py-1 border-x border-white/5">
            <p className="text-lg font-bold text-white font-display">0</p>
            <p className="text-[0.6875rem] font-semibold text-[#888888] uppercase tracking-wider mt-0.5">
              Followers
            </p>
          </div>
          <div className="py-1">
            <p className="text-lg font-bold text-white font-display">{following.length}</p>
            <p className="text-[0.6875rem] font-semibold text-[#888888] uppercase tracking-wider mt-0.5">
              Following
            </p>
          </div>
        </div>

        {/* My Content List Section */}
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#777777] px-2">
            My Content
          </p>
          <div className="rounded-2xl bg-[#121212] border border-white/5 divide-y divide-white/5 overflow-hidden">
            <div
              onClick={() => navigate('/library')}
              className="flex items-center justify-between p-3.5 hover:bg-white/[0.03] cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center text-[#FFF559]">
                  <Music2 className="w-4 h-4" />
                </div>
                <span className="text-sm font-semibold text-white">My Sets</span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#555555]" />
            </div>

            <div
              onClick={() => navigate('/library')}
              className="flex items-center justify-between p-3.5 hover:bg-white/[0.03] cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center text-[#FFF559]">
                  <ListMusic className="w-4 h-4" />
                </div>
                <span className="text-sm font-semibold text-white">My Playlists</span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#555555]" />
            </div>

            <div
              onClick={() => navigate('/events')}
              className="flex items-center justify-between p-3.5 hover:bg-white/[0.03] cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center text-[#FFF559]">
                  <Calendar className="w-4 h-4" />
                </div>
                <span className="text-sm font-semibold text-white">My Events</span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#555555]" />
            </div>

            <div
              onClick={() => navigate('/user/bookings')}
              className="flex items-center justify-between p-3.5 hover:bg-white/[0.03] cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center text-[#FFF559]">
                  <Ticket className="w-4 h-4" />
                </div>
                <span className="text-sm font-semibold text-white">Booking Requests</span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#555555]" />
            </div>
          </div>
        </div>

        {/* Account Settings List Section */}
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#777777] px-2">
            Account
          </p>
          <div className="rounded-2xl bg-[#121212] border border-white/5 divide-y divide-white/5 overflow-hidden">
            <div
              onClick={() => navigate('/user/settings')}
              className="flex items-center justify-between p-3.5 hover:bg-white/[0.03] cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center text-white">
                  <Settings className="w-4 h-4" />
                </div>
                <span className="text-sm font-semibold text-white">Account Settings</span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#555555]" />
            </div>

            <div
              onClick={() => navigate('/notifications')}
              className="flex items-center justify-between p-3.5 hover:bg-white/[0.03] cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center text-white">
                  <Calendar className="w-4 h-4" />
                </div>
                <span className="text-sm font-semibold text-white">Notifications</span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#555555]" />
            </div>

            <div
              onClick={() => navigate('/help')}
              className="flex items-center justify-between p-3.5 hover:bg-white/[0.03] cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center text-white">
                  <HelpCircle className="w-4 h-4" />
                </div>
                <span className="text-sm font-semibold text-white">Help & Support</span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#555555]" />
            </div>
          </div>
        </div>

        {/* Upgrade to DJ Pathway (Unobtrusive) */}
        <div className="p-4 rounded-2xl bg-[#121212] border border-white/5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FFF559]/10 flex items-center justify-center text-[#FFF559] shrink-0">
              <Headphones className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">Are you a DJ?</p>
              <p className="text-[0.6875rem] text-[#888888] truncate">
                Upgrade to DJ Studio to upload mixes
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowDjDialog(true)}
            className="px-3 py-1.5 rounded-xl bg-[#FFF559]/15 border border-[#FFF559]/30 text-xs font-bold text-[#FFF559] hover:bg-[#FFF559] hover:text-black transition-all shrink-0"
          >
            Upgrade
          </button>
        </div>
      </main>

      {/* Switch to DJ Confirmation Dialog */}
      <Dialog open={showDjDialog} onOpenChange={setShowDjDialog}>
        <DialogContent className="bg-[#121212] border-white/10 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-white font-display">
              <Headphones className="w-5 h-5 text-[#FFF559]" />
              Switch to DJ Creator Account
            </DialogTitle>
            <DialogDescription className="text-xs text-[#888888] pt-2 leading-relaxed">
              Unlock the DJ Studio dashboard, upload sets and mixes, accept direct event booking requests, and appear in Sierra Leone’s official DJ rankings.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0 mt-4">
            <Button
              variant="outline"
              onClick={() => setShowDjDialog(false)}
              className="border-white/10 text-white hover:bg-white/5"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSwitchToDj}
              disabled={isSwitching}
              className="bg-[#FFF559] text-black font-bold hover:bg-[#ffe500]"
            >
              {isSwitching ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Confirm Upgrade'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
