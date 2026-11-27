import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  MapPin,
  Crown,
  Star,
  Play,
  Heart,
  MessageCircle,

  Music,
  Headphones,
  Calendar,
  Clock,
  Instagram,
  Twitter,
  Facebook,
  Globe,
  Phone,
  ThumbsUp,
  X,
  TrendingUp,
  Loader2,
  UserPlus,
  UserCheck,
  CheckCircle2,
  Zap,
  Download,
  Maximize2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getDjShareUrl } from "@/lib/publicUrl";
import { toast } from "sonner";
import { cn, imageFallback } from "@/lib/utils";
import { formatCompactNumber } from "@/lib/formatting";
import { api, getMediaUrl } from "@/lib/api";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { useAuthStore } from "@/stores/authStore";
import { usePlayerStore } from "@/stores/playerStore";
import { useDJ, useDJs, useFollowDj, useIsFollowingDj } from "@/hooks/useDJs";
import { HighlightsTab } from "@/components/profile/HighlightsTab";
import { ReupsTab } from "@/components/profile/ReupsTab";
import { useReviews } from "@/hooks/useReviews";
import { useRankingHistory } from "@/hooks/useRankings";
import { useCreateBooking, type BookingData } from "@/hooks/useBookings";
import ShareButton from "@/components/ShareButton";
import DjSupportModal from "@/components/DjSupportModal";
import { BookingCalendar } from "@/components/BookingCalendar";
import { getAvatarImageUrl } from '@/lib/utils';
import SEOHead from '@/components/SEOHead';
import { PageSkeleton } from '@/components/ui/page-skeletons';
import { useDelayedLoading } from '@/hooks/use-delayed-loading';
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from "recharts";

/* ───── Types (mirror backend shape) ───── */
interface StreamingPlatform {
  platform: string;
  followers: number;
  streams: number;
}

interface Mix {
  id: string;
  title: string;
  coverImage?: string;
  duration?: string | number;
  plays: number;
  likes?: number;
  createdAt: string;
  category?: string;
  genre?: string;
  audioUrl?: string;
  audioSource?: string;
  dj?: { id: string; stageName: string; avatar?: string; city?: string };
}

interface HighlightItem {
  id: string;
  mixId: string;
  sortOrder: number;
  mix: Mix;
}

interface SetSummary {
  id: string;
  title: string;
  description?: string;
  coverImage?: string;
  genre?: string;
  isPublic: boolean;
  createdAt: string;
  mixCount: number;
}

interface ReupItem {
  id: string;
  mixId: string;
  createdAt: string;
  mix: Mix;
}

interface Review {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  user: { email: string };
}

interface Event {
  id: string;
  title: string;
  date: string;
  venue: string;
  city: string;
  status: string;
  ticketUrl?: string | null;
}

interface DJ {
  id: string;
  username?: string;
  userId?: string;
  stageName: string;
  fullName?: string;
  avatar: string;
  coverBanner?: string;
  bio?: string;
  city: string;
  community?: string;
  country: string;
  genres: string[];
  equipment: string[];
  languages: string[];
  awards: string[];
  startYear: number;
  bookingFeeMin: number;
  bookingFeeMax: number;
  currency: string;
  verified: boolean;
  rankingPosition: number;
  rankingScore: number;
  digitalScore: number;
  industryScore: number;
  communityScore: number;
  totalFollowers: number;
  totalStreams: number;
  totalMixes: number;
  totalBookings: number;
  totalEvents: number;
  averageRating: number;
  badges: string[];
  user: { email: string };
  streamingPlatforms: StreamingPlatform[];
  mixes: Mix[];
  reviews: Review[];
  events: Event[];
  photos?: { id: string; url: string; caption?: string }[];
  socialLinks?: Record<string, string>;
  streamingLinks?: Record<string, string>;
  website?: string;
  whatsappNumber?: string;
  subscriptionTier?: 'free' | 'pro' | 'legend';
  monthlyListeners: number;
  highlights: HighlightItem[];
  sets: SetSummary[];
  reups: ReupItem[];
}

interface RankingHistoryPoint {
  id: string;
  week: string;
  position: number;
  score: number;
  createdAt: string;
}

/* ───── Helpers ───── */
function formatNumber(num: number): string {
  return new Intl.NumberFormat("en-US").format(num);
}

function formatDate(dateStr: string): string {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatFee(min: number, max: number, currency: string): string {
  const fmt = (n: number) =>
    n >= 1000 ? `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}K` : String(n);
  return `${currency} ${fmt(min)} - ${fmt(max)}`;
}

function formatDjLocation(city?: string, community?: string): string {
  return [community, city].filter(Boolean).join(', ');
}

function getInitials(email: string): string {
  const name = email?.split("@")[0] || "";
  return name.charAt(0).toUpperCase();
}

function getDisplayName(email: string): string {
  const name = email?.split("@")[0] || "Anonymous";
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function parseBudget(value: string): number {
  const numeric = parseFloat(value);
  if (!isNaN(numeric)) return numeric;
  switch (value) {
    case "1K-5K":
      return 1000;
    case "5K-10K":
      return 5000;
    case "10K-20K":
      return 10000;
    case "20K+":
      return 20000;
    default:
      return 0;
  }
}

function parseDuration(value: string): number {
  const numeric = parseInt(value, 10);
  if (!isNaN(numeric)) return numeric;
  switch (value) {
    case "1-3":
      return 2;
    case "3-5":
      return 4;
    case "5+":
      return 6;
    default:
      return 3;
  }
}

/* ───── Animation variants ───── */
const scaleIn = {
  hidden: { opacity: 0, scale: 0.8 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.4, delay: 0.3, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] },
  },
};

/* ───── Star Rating Component ───── */
function StarRating({ rating, size = 16 }: { rating: number; size?: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          size={size}
          className={cn(
            "",
            star <= rating
              ? "fill-gold text-gold"
              : star - 0.5 <= rating
              ? "fill-gold/50 text-gold"
              : "text-[#2A2A2A]"
          )}
        />
      ))}
    </div>
  );
}

/* ───── Booking Modal ───── */
function BookingModal({
  isOpen,
  onClose,
  dj,
}: {
  isOpen: boolean;
  onClose: () => void;
  dj: DJ;
}) {
  const currentUser = useAuthStore((state) => state.user);
  const createBooking = useCreateBooking();

  const [success, setSuccess] = useState(false);
  const [form, setForm] = useState({
    eventType: "",
    date: new Date().toISOString().split('T')[0],
    timeSlot: "EVENING_NIGHT",
    location: "",
    city: dj.city,
    guests: "",
    budget: "",
    duration: "3",
    details: "",
    contactName: "",
    contactPhone: "",
    contactEmail: currentUser?.email || "",
  });

  useEffect(() => {
    if (isOpen) {
      setForm((prev) => ({
        ...prev,
        city: dj.city,
        contactEmail: currentUser?.email || prev.contactEmail,
      }));
    }
  }, [isOpen, dj.city, currentUser?.email]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (createBooking.isPending) return;

    const notes = [
      form.guests && `Guests: ${form.guests}`,
      `Contact: ${form.contactName} | ${form.contactPhone} | ${form.contactEmail}`,
    ]
      .filter(Boolean)
      .join(' | ');

    const data: BookingData = {
      djId: dj.id,
      eventType: form.eventType,
      eventDate: form.date,
      timeSlot: form.timeSlot,
      eventLocation: [form.location, form.city].filter(Boolean).join(', '),
      duration: parseDuration(form.duration),
      budget: form.budget ? parseBudget(form.budget) : 0,
      notes,
      requirements: form.details,
    };

    createBooking.mutate(data, {
      onSuccess: () => {
        // Keep the confirmation visible until the user dismisses it —
        // auto-closing after 1.5s meant users (and tests) missed the success state.
        setSuccess(true);
      },
    });
  };

  if (!isOpen) return null;

  // Persistent success state — stays until the user closes the modal.
  if (success || createBooking.isSuccess) {
    return (
      <AnimatePresence>
        <motion.div
          className="fixed inset-0 z-[150] flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain bg-black-elevated border border-dark-gray rounded-2xl p-8 text-center"
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
          >
            <div className="w-16 h-16 rounded-full bg-green/10 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-8 h-8 text-green" />
            </div>
            <h3 className="text-lg font-display font-bold text-text-primary uppercase tracking-wide">
              Booking Request Sent
            </h3>
            <p className="text-sm text-text-secondary mt-2">
              Your request has been sent to {dj.stageName}. You&apos;ll be contacted shortly to confirm details.
            </p>
            <button
              onClick={onClose}
              className="mt-6 px-8 py-3 rounded-full bg-gold-gradient text-black text-sm font-semibold uppercase hover:scale-[1.02] transition-transform btn-press"
            >
              Done
            </button>
          </motion.div>
        </motion.div>
      </AnimatePresence>
    );
  }

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-[150] flex items-center justify-center p-4"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        {/* Backdrop */}
        <motion.div
          className="absolute inset-0 bg-black/80 backdrop-blur-sm"
          onClick={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2 }}
        />

        {/* Panel */}
        <motion.div
          className="relative z-10 w-full max-w-2xl bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl p-6 sm:p-8 pb-[max(1.5rem,env(safe-area-inset-bottom))] max-h-[90dvh] overflow-y-auto overscroll-contain"
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 30 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }}
        >
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-full hover:bg-[#1E1E1E] transition-colors btn-press-subtle"
          >
            <X size={20} className="text-text-muted" />
          </button>

          <h2 className="font-display text-xl sm:text-2xl font-semibold text-text-primary uppercase tracking-tight">
            Request Booking
          </h2>
          <p className="mt-2 text-sm text-text-secondary">
            Book {dj.stageName} for your event
          </p>

          <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
            {/* Event Type */}
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-text-muted mb-2">
                Event Type
              </label>
              <select
                required
                className="w-full bg-[#181818] border border-[#1E1E1E] rounded-lg px-4 py-3 text-sm text-text-primary focus:border-gold focus:outline-none focus:ring-[3px] focus:ring-gold-glow transition-all"
                value={form.eventType}
                onChange={(e) => setForm({ ...form, eventType: e.target.value })}
              >
                <option value="">Select event type</option>
                <option value="Wedding">Wedding</option>
                <option value="Club Night">Club Night</option>
                <option value="Corporate">Corporate Event</option>
                <option value="Private Party">Private Party</option>
                <option value="Festival">Festival</option>
                <option value="Birthday">Birthday</option>
                <option value="Other">Other</option>
              </select>
            </div>

            {/* Interactive Availability Calendar & Time Slot Picker */}
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-text-muted mb-2">
                Choose Event Date & Available Time Slot (Max 3 / Day)
              </label>
              <BookingCalendar
                djId={dj.id}
                selectedDate={form.date}
                selectedSlot={form.timeSlot}
                onSelectDate={(d) => setForm((prev) => ({ ...prev, date: d }))}
                onSelectSlot={(s) => setForm((prev) => ({ ...prev, timeSlot: s }))}
              />
            </div>

            {/* Location */}
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-text-muted mb-2">
                Venue or Event Location
              </label>
              <input
                required
                type="text"
                placeholder="e.g. Radisson Blu Aberdeen / Atlantic Lumley Beach / Place Name"
                className="w-full bg-[#181818] border border-[#1E1E1E] rounded-lg px-4 py-3 text-sm text-text-primary placeholder:text-text-muted focus:border-gold focus:outline-none focus:ring-[3px] focus:ring-gold-glow transition-all"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </div>

            {/* City */}
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-text-muted mb-2">
                City
              </label>
              <input
                required
                type="text"
                placeholder="City"
                className="w-full bg-[#181818] border border-[#1E1E1E] rounded-lg px-4 py-3 text-sm text-text-primary placeholder:text-text-muted focus:border-gold focus:outline-none focus:ring-[3px] focus:ring-gold-glow transition-all"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              />
            </div>

            {/* Guests, Budget, Duration */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-text-muted mb-2">
                  Expected Guests
                </label>
                <select
                  className="w-full bg-[#181818] border border-[#1E1E1E] rounded-lg px-4 py-3 text-sm text-text-primary focus:border-gold focus:outline-none focus:ring-[3px] focus:ring-gold-glow transition-all"
                  value={form.guests}
                  onChange={(e) => setForm({ ...form, guests: e.target.value })}
                >
                  <option value="">Select range</option>
                  <option value="50">50 - 100</option>
                  <option value="100">100 - 250</option>
                  <option value="250">250 - 500</option>
                  <option value="500">500 - 1000</option>
                  <option value="1000">1000+</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-text-muted mb-2">
                  Budget Range
                </label>
                <select
                  className="w-full bg-[#181818] border border-[#1E1E1E] rounded-lg px-4 py-3 text-sm text-text-primary focus:border-gold focus:outline-none focus:ring-[3px] focus:ring-gold-glow transition-all"
                  value={form.budget}
                  onChange={(e) => setForm({ ...form, budget: e.target.value })}
                >
                  <option value="">Select range</option>
                  <option value="1K-5K">SLE 1K - 5K</option>
                  <option value="5K-10K">SLE 5K - 10K</option>
                  <option value="10K-20K">SLE 10K - 20K</option>
                  <option value="20K+">SLE 20K+</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-text-muted mb-2">
                  Duration
                </label>
                <select
                  className="w-full bg-[#181818] border border-[#1E1E1E] rounded-lg px-4 py-3 text-sm text-text-primary focus:border-gold focus:outline-none focus:ring-[3px] focus:ring-gold-glow transition-all"
                  value={form.duration}
                  onChange={(e) => setForm({ ...form, duration: e.target.value })}
                >
                  <option value="1">1 - 3 hours</option>
                  <option value="3">3 - 5 hours</option>
                  <option value="5">5+ hours</option>
                </select>
              </div>
            </div>

            {/* Contact Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-text-muted mb-2">
                  Contact Name
                </label>
                <input
                  required
                  type="text"
                  placeholder="Your name"
                  className="w-full bg-[#181818] border border-[#1E1E1E] rounded-lg px-4 py-3 text-sm text-text-primary placeholder:text-text-muted focus:border-gold focus:outline-none focus:ring-[3px] focus:ring-gold-glow transition-all"
                  value={form.contactName}
                  onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-text-muted mb-2">
                  Contact Phone
                </label>
                <input
                  required
                  type="tel"
                  placeholder="Your phone number"
                  className="w-full bg-[#181818] border border-[#1E1E1E] rounded-lg px-4 py-3 text-sm text-text-primary placeholder:text-text-muted focus:border-gold focus:outline-none focus:ring-[3px] focus:ring-gold-glow transition-all"
                  value={form.contactPhone}
                  onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-text-muted mb-2">
                Contact Email
              </label>
              <input
                required
                type="email"
                placeholder="Your email"
                className="w-full bg-[#181818] border border-[#1E1E1E] rounded-lg px-4 py-3 text-sm text-text-primary placeholder:text-text-muted focus:border-gold focus:outline-none focus:ring-[3px] focus:ring-gold-glow transition-all"
                value={form.contactEmail}
                onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              />
            </div>

            {/* Details */}
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-text-muted mb-2">
                Additional Details
              </label>
              <textarea
                rows={4}
                placeholder="Tell us more about your event, special requirements, preferred music style, etc."
                className="w-full bg-[#181818] border border-[#1E1E1E] rounded-lg px-4 py-3 text-sm text-text-primary placeholder:text-text-muted focus:border-gold focus:outline-none focus:ring-[3px] focus:ring-gold-glow transition-all resize-none"
                value={form.details}
                onChange={(e) => setForm({ ...form, details: e.target.value })}
              />
            </div>

            {/* Feedback */}
            {createBooking.isError && (
              <div className="rounded-lg bg-red-500/15 text-red-400 px-4 py-3 text-sm">
                {createBooking.error instanceof Error
                  ? createBooking.error.message
                  : "Failed to send booking request. Please try again."}
              </div>
            )}

            {/* Submit */}
            <div className="pt-2 flex gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={createBooking.isPending}
                className="px-6 py-3 rounded-full border border-[rgba(255,255,255,0.2)] text-sm font-semibold text-text-primary hover:bg-[rgba(255,255,255,0.05)] transition-colors disabled:opacity-50 btn-press-subtle"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createBooking.isPending}
                className="flex-1 px-6 py-3 rounded-full bg-gold-gradient text-black text-sm font-semibold uppercase hover:scale-[1.02] transition-transform disabled:opacity-70 flex items-center justify-center gap-2 btn-press"
              >
                {createBooking.isPending && <Loader2 size={16} className="animate-spin" />}
                {createBooking.isPending ? "Sending..." : "Send Request"}
              </button>
            </div>
          </form>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

/* ───── Tab Components ───── */
function OverviewTab({ dj, onBookClick }: { dj: DJ; onBookClick?: () => void }) {
  const hasSocialLinks =
    dj.socialLinks &&
    Object.values(dj.socialLinks).some((v) => v && v.trim());

  const hasStreamingLinks =
    dj.streamingLinks &&
    Object.values(dj.streamingLinks).some((v) => v && v.trim());

  return (
    <motion.div
      className="grid grid-cols-1 lg:grid-cols-[60%_40%] gap-8"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
    >
      {/* Left Column */}
      <div className="space-y-8">
        {/* About */}
        {dj.bio && (
          <section>
            <span className="section-label">About</span>
            <div className="mt-4 space-y-4">
              <p className="text-base leading-relaxed text-text-secondary">{dj.bio}</p>
            </div>
          </section>
        )}

        {/* Genres */}
        <section>
          <span className="section-label">Genres</span>
          <div className="mt-4 flex flex-wrap gap-2">
            {dj.genres.map((genre) => (
              <span
                key={genre}
                className="px-4 py-1.5 rounded-full border border-[rgba(255,255,255,0.2)] text-sm text-text-primary"
              >
                {genre}
              </span>
            ))}
          </div>
        </section>

        {/* Equipment */}
        {dj.equipment.length > 0 && (
          <section>
            <span className="section-label">Equipment</span>
            <div className="mt-4 space-y-3">
              {dj.equipment.map((item) => (
                <div key={item} className="flex items-center gap-3 text-sm text-text-secondary">
                  <Headphones size={16} className="text-gold" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Languages */}
        {dj.languages.length > 0 && (
          <section>
            <span className="section-label">Languages</span>
            <p className="mt-4 text-sm text-text-secondary">{dj.languages.join(", ")}</p>
          </section>
        )}

        {/* Awards */}
        {dj.awards.length > 0 && (
          <section>
            <span className="section-label">Awards</span>
            <div className="mt-4 space-y-3">
              {dj.awards.map((award) => (
                <div key={award} className="flex items-center gap-3 text-sm text-gold">
                  <Crown size={16} />
                  <span>{award}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Right Column */}
      <div className="space-y-6">
        {/* Booking Info Card */}
        <div className="bg-[#111111] border border-[rgba(244,224,89,0.15)] rounded-2xl p-6">
          <span className="section-label">Booking Information</span>
          <div className="mt-4">
            <p className="font-mono-data text-2xl font-semibold text-gold">
              {formatFee(dj.bookingFeeMin, dj.bookingFeeMax, dj.currency)}
            </p>
            <p className="mt-1 text-xs text-text-muted">per event</p>
          </div>
          <div className="mt-4 flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-gold shadow-[0_0_6px_rgba(244,224,89,0.7)]" />
            <span className="text-sm text-text-secondary">Available for bookings</span>
          </div>
          <p className="mt-2 text-xs text-text-muted">Typically responds within 24 hours</p>
        </div>

        {/* Streaming Platforms */}
        {dj.streamingPlatforms.length > 0 && (
          <div className="bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl p-6">
            <span className="section-label">Streaming Platforms</span>
            <div className="mt-4 space-y-3">
              {dj.streamingPlatforms.map((platform) => (
                <div key={platform.platform} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Music size={18} className="text-gold" />
                    <span className="text-sm text-text-secondary capitalize">
                      {platform.platform.replace(/([A-Z])/g, " $1").trim()}
                    </span>
                  </div>
                  <span className="font-mono-data text-sm text-gold">
                    {formatCompactNumber(platform.followers)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Social Links */}
        {hasSocialLinks && (
          <div className="bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl p-6">
            <span className="section-label">Social Media</span>
            <div className="mt-4 flex items-center gap-3 flex-wrap">
              {dj.socialLinks?.instagram && (
                <a
                  href={dj.socialLinks.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-full bg-[#181818] flex items-center justify-center text-text-muted hover:text-gold hover:bg-[rgba(244,224,89,0.1)] transition-colors"
                  title="Instagram"
                >
                  <Instagram size={18} />
                </a>
              )}
              {dj.socialLinks?.twitter && (
                <a
                  href={dj.socialLinks.twitter}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-full bg-[#181818] flex items-center justify-center text-text-muted hover:text-gold hover:bg-[rgba(244,224,89,0.1)] transition-colors"
                  title="X (Twitter)"
                >
                  <Twitter size={18} />
                </a>
              )}
              {dj.socialLinks?.tiktok && (
                <a
                  href={dj.socialLinks.tiktok}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-full bg-[#181818] flex items-center justify-center text-text-muted hover:text-gold hover:bg-[rgba(244,224,89,0.1)] transition-colors"
                  title="TikTok"
                >
                  <svg viewBox="0 0 24 24" fill="currentColor" className="w-[18px] h-[18px]">
                    <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-5.2 1.74 2.89 2.89 0 012.31-4.64 2.93 2.93 0 01.88.13V9.4a6.84 6.84 0 00-1-.05A6.33 6.33 0 005 20.1a6.34 6.34 0 0010.86-4.43v-7a8.16 8.16 0 004.77 1.52v-3.4a4.85 4.85 0 01-1-.1z"/>
                  </svg>
                </a>
              )}
              {dj.socialLinks?.youtube && (
                <a
                  href={dj.socialLinks.youtube}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-full bg-[#181818] flex items-center justify-center text-text-muted hover:text-gold hover:bg-[rgba(244,224,89,0.1)] transition-colors"
                  title="YouTube"
                >
                  <Play size={18} />
                </a>
              )}
              {dj.socialLinks?.facebook && (
                <a
                  href={dj.socialLinks.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-full bg-[#181818] flex items-center justify-center text-text-muted hover:text-gold hover:bg-[rgba(244,224,89,0.1)] transition-colors"
                  title="Facebook"
                >
                  <Facebook size={18} />
                </a>
              )}
            </div>
          </div>
        )}

        {/* Streaming Links */}
        {hasStreamingLinks && (
          <div className="bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl p-6">
            <span className="section-label">Streaming Platforms</span>
            <div className="mt-4 flex flex-wrap gap-2">
              {(
                [
                  { key: 'audiomack', label: 'Audiomack' },
                  { key: 'mixcloud', label: 'Mixcloud' },
                  { key: 'soundcloud', label: 'SoundCloud' },
                  { key: 'youtube', label: 'YouTube' },
                  { key: 'hearthis', label: 'Hearthis.at' },
                  { key: 'appleMusic', label: 'Apple Music' },
                  { key: 'spotify', label: 'Spotify' },
                ] as const
              ).map(
                ({ key, label }) =>
                  dj.streamingLinks?.[key] && (
                    <a
                      key={key}
                      href={dj.streamingLinks[key]}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-full bg-[#181818] border border-[rgba(255,255,255,0.08)] text-xs text-text-secondary hover:text-gold hover:border-gold/30 transition-colors"
                    >
                      <Music size={12} className="inline mr-1.5 text-gold" />
                      {label}
                    </a>
                  )
              )}
            </div>
          </div>
        )}

        {/* Contact */}
        <div className="bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl p-6">
          <span className="section-label">Contact & Socials</span>
          <div className="mt-4 space-y-3">
            {dj.website && (
              <a
                href={dj.website}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 text-sm text-text-secondary hover:text-gold transition-colors"
              >
                <Globe size={16} className="text-gold" />
                <span>{dj.website.replace(/^https?:\/\//, '')}</span>
              </a>
            )}
            {dj.whatsappNumber && (
              <a
                href={`https://wa.me/${dj.whatsappNumber.replace(/\D/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 text-sm text-text-secondary hover:text-gold transition-colors"
              >
                <Phone size={16} className="text-gold" />
                <span>{dj.whatsappNumber}</span>
              </a>
            )}
            {(!dj.whatsappNumber && !dj.website) && (
              <div className="bg-[#181818] border border-gold/20 rounded-xl p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-gold text-xs font-bold uppercase">
                  <Crown size={14} /> Direct Contacts Reserved for Pro
                </div>
                <p className="text-[0.6875rem] text-text-muted leading-relaxed">
                  Direct WhatsApp & social media links are unlocked for Pro & Pro+ DJs. Use our official booking system to hire this DJ safely!
                </p>
                <button
                  onClick={() => onBookClick?.()}
                  className="w-full mt-1 bg-gold-gradient text-black font-bold uppercase text-[0.625rem] py-2 rounded-full btn-press"
                >
                  Book DJ via Deck Salone
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function MixesTab({ dj }: { dj: DJ }) {
  const [likedMixes, setLikedMixes] = useState<string[]>([]);

  const toggleLike = (id: string) => {
    setLikedMixes((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
    >
      {/* Streaming platforms bar */}
      <div className="flex flex-wrap gap-2 mb-8">
        {["All", "YouTube", "Hearthis", "Mixcloud", "SoundCloud"].map(
          (platform, i) => (
            <button
              key={platform}
              className={cn(
                "px-4 py-2 rounded-full text-sm font-medium transition-all btn-press-subtle",
                i === 0
                  ? "bg-[rgba(244,224,89,0.15)] text-gold border border-gold/30"
                  : "border border-[rgba(255,255,255,0.1)] text-text-muted hover:text-text-primary hover:border-[rgba(255,255,255,0.3)]"
              )}
            >
              {platform}
            </button>
          )
        )}
      </div>

      {/* Mix Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {dj.mixes.map((mix, i) => (
          <motion.div
            key={mix.id}
            className="group bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl overflow-hidden hover:border-[rgba(244,224,89,0.3)] hover:-translate-y-1 hover:shadow-card transition-all duration-300"
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.08, duration: 0.5 }}
          >
            {/* Artwork */}
            <div className="relative aspect-square overflow-hidden">
              <img
                src={getMediaUrl(mix.coverImage) || "/mix-placeholder.jpg"}
                alt={mix.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-400"
              />
              {/* Overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent" />
              {/* Play button on hover */}
              <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                <button
                  onClick={() => {
                    if (mix.audioUrl) {
                      window.dispatchEvent(new CustomEvent('play-mix', { 
                        detail: { track: mix, queue: dj.mixes.filter((m: any) => m.audioUrl) } 
                      }));
                    }
                  }}
                  className="w-12 h-12 rounded-full bg-gold-gradient flex items-center justify-center hover:scale-110 transition-transform disabled:opacity-50 btn-press"
                  disabled={!mix.audioUrl}
                >
                  <Play size={20} className="text-black ml-0.5" fill="black" />
                </button>
              </div>
              {/* Duration badge */}
              {mix.duration && (
                <div className="absolute top-3 right-3 px-2 py-1 rounded bg-gold text-black text-xs font-mono-data font-semibold">
                  {mix.duration}
                </div>
              )}
            </div>

            {/* Info */}
            <div className="p-4">
              <h4 className="font-display text-sm font-semibold uppercase text-text-primary truncate">
                {mix.title}
              </h4>
              <p className="mt-1 text-xs text-text-muted uppercase tracking-wider">
                {formatDate(mix.createdAt)}
              </p>
              <div className="mt-3 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs text-text-muted">
                  <Play size={12} />
                  <span className="font-mono-data">{formatCompactNumber(mix.plays)}</span>
                </div>
                <button
                  onClick={() => toggleLike(mix.id)}
                  className="p-1.5 rounded-full hover:bg-[#1E1E1E] transition-colors btn-press-subtle"
                >
                  <Heart
                    size={16}
                    className={cn(
                      "transition-colors",
                      likedMixes.includes(mix.id)
                        ? "fill-red text-red"
                        : "text-text-muted"
                    )}
                  />
                </button>
              </div>
              {/* Mini waveform */}
              <div className="mt-3 h-10 flex items-end gap-[2px]">
                {Array.from({ length: 30 }).map((_, wi) => {
                  const height = 25 + Math.sin(wi * 0.8) * 20 + ((wi * 7) % 15);
                  return (
                    <div
                      key={wi}
                      className="flex-1 rounded-full bg-[#1E1E1E] group-hover:bg-gold/30 transition-colors"
                      style={{ height: `${height}%` }}
                    />
                  );
                })}
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      {dj.mixes.length === 0 && (
        <div className="text-center py-16 text-text-muted">
          <Music size={48} className="mx-auto mb-4 opacity-50" />
          <p>No mixes yet</p>
        </div>
      )}
    </motion.div>
  );
}

function PhotosTab({ dj }: { dj: DJ }) {
  const photos = dj.photos || [];
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(null);

  const handleDownload = async (imageUrl: string, filename: string) => {
    try {
      toast.info("Downloading photo...");
      const fullUrl = imageUrl.startsWith("http") || imageUrl.startsWith("blob:") || imageUrl.startsWith("data:")
        ? imageUrl
        : getMediaUrl(imageUrl);

      const res = await fetch(fullUrl, { mode: "cors" });
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
      toast.success("Photo downloaded successfully!");
    } catch {
      // Fallback
      const link = document.createElement("a");
      link.href = imageUrl;
      link.download = filename;
      link.target = "_blank";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  if (photos.length === 0) {
    return (
      <motion.div
        className="text-center py-20 text-text-muted"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
      >
        <p>No photos yet</p>
      </motion.div>
    );
  }

  const selectedPhoto = selectedPhotoIndex !== null ? photos[selectedPhotoIndex] : null;

  return (
    <>
      <motion.div
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        {photos.map((photo, i) => (
          <motion.div
            key={photo.id}
            className="group relative aspect-square rounded-2xl overflow-hidden bg-[#111111] border border-white/10 hover:border-gold/50 transition-all cursor-pointer"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.05 }}
            onClick={() => setSelectedPhotoIndex(i)}
          >
            <img
              src={photo.url}
              alt={photo.caption || `${dj.stageName} photo`}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              loading="lazy"
              onError={(e) => { (e.target as HTMLImageElement).src = '/default-avatar.jpg'; }}
            />

            {/* Hover overlay with action buttons */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity p-3 flex flex-col justify-between">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDownload(photo.url, `DJ_${dj.stageName.replace(/\s+/g, '_')}_Photo_${i + 1}.jpg`);
                  }}
                  className="p-2 rounded-xl bg-black/70 hover:bg-gold text-white hover:text-black transition-all shadow-lg backdrop-blur-sm btn-press-subtle"
                  title="Download Photo"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>

              <div>
                {photo.caption && (
                  <p className="text-xs text-white font-medium truncate mb-1">{photo.caption}</p>
                )}
                <span className="text-[0.625rem] text-gold font-semibold uppercase tracking-wider flex items-center gap-1">
                  <Maximize2 className="w-3 h-3" /> View & Download HD
                </span>
              </div>
            </div>
          </motion.div>
        ))}
      </motion.div>

      {/* Fullscreen Photo Lightbox Modal */}
      <AnimatePresence>
        {selectedPhoto && selectedPhotoIndex !== null && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
            <motion.div
              className="absolute inset-0 bg-black/95 backdrop-blur-md"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedPhotoIndex(null)}
            />

            {/* Close Button */}
            <button
              type="button"
              onClick={() => setSelectedPhotoIndex(null)}
              className="absolute top-5 right-5 z-20 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors btn-press-subtle"
            >
              <X className="w-6 h-6" />
            </button>

            {/* Previous Photo */}
            {photos.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPhotoIndex((selectedPhotoIndex - 1 + photos.length) % photos.length);
                }}
                className="absolute left-4 top-1/2 -translate-y-1/2 z-20 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors btn-press-subtle"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            {/* Next Photo */}
            {photos.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPhotoIndex((selectedPhotoIndex + 1) % photos.length);
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 z-20 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors btn-press-subtle"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}

            {/* Image Container */}
            <motion.div
              className="relative z-10 max-w-4xl w-full flex flex-col items-center gap-4"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
            >
              <div className="relative max-h-[75dvh] rounded-2xl overflow-hidden shadow-2xl border border-white/10 bg-black">
                <img
                  src={selectedPhoto.url}
                  alt={selectedPhoto.caption || `${dj.stageName} photo`}
                  className="max-h-[75dvh] w-auto object-contain"
                />
              </div>

              {/* Bottom bar with caption & download button */}
              <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#111111]/90 border border-white/10 backdrop-blur-md">
                <div>
                  <p className="text-sm font-bold text-white">
                    {selectedPhoto.caption || `${dj.stageName} Press Photo`}
                  </p>
                  <p className="text-xs text-text-muted">
                    Photo {selectedPhotoIndex + 1} of {photos.length} • {dj.stageName}
                  </p>
                </div>

                <Button
                  onClick={() =>
                    handleDownload(
                      selectedPhoto.url,
                      `DJ_${dj.stageName.replace(/\s+/g, '_')}_Photo_${selectedPhotoIndex + 1}.jpg`
                    )
                  }
                  className="bg-gold-gradient text-black font-bold hover:opacity-90 text-xs px-5 py-2.5 shadow-lg"
                >
                  <Download className="w-4 h-4 mr-2" /> Download HD Photo
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

function StatsTab({ dj }: { dj: DJ }) {
  const { data: rankingHistory = [], isLoading } = useRankingHistory(dj.id);

  const rankingChartData = useMemo(
    () =>
      [...rankingHistory]
        .sort((a, b) => new Date(a.week).getTime() - new Date(b.week).getTime())
        .map((point: RankingHistoryPoint, i: number) => ({
          label: `W${i + 1}`,
          position: point.position,
        })),
    [rankingHistory]
  );

  const metrics = [
    { label: "Total Streams", value: formatCompactNumber(dj.totalStreams), color: "gold" },
    { label: "Followers", value: formatCompactNumber(dj.totalFollowers), color: "text-primary" },
    { label: "Mixes", value: formatNumber(dj.totalMixes), color: "text-primary" },
    { label: "Bookings", value: formatNumber(dj.totalBookings), color: "text-primary" },
    { label: "Events", value: formatNumber(dj.totalEvents), color: "text-primary" },
    { label: "Avg Rating", value: dj.averageRating.toFixed(1), color: "gold" },
  ];

  return (
    <motion.div
      className="grid grid-cols-1 lg:grid-cols-[55%_45%] gap-8"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
    >
      {/* Left Column - Charts */}
      <div className="space-y-8">
        {/* Metrics Grid */}
        <div className="bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl p-6">
          <h3 className="section-label mb-6">Key Metrics</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {metrics.map((metric) => (
              <div
                key={metric.label}
                className="bg-[#181818] border border-[rgba(255,255,255,0.05)] rounded-xl p-4 text-center"
              >
                <p
                  className={cn(
                    "font-mono-data text-xl font-semibold",
                    metric.color === "gold" ? "text-gold" : "text-text-primary"
                  )}
                >
                  {metric.value}
                </p>
                <p className="mt-1 text-[0.625rem] font-medium uppercase tracking-wider text-text-muted">
                  {metric.label}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Ranking Trend */}
        <div className="bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-medium uppercase tracking-wider text-text-muted">
              Ranking Trend
            </span>
            <span className="flex items-center gap-1 text-xs text-green">
              <TrendingUp size={14} />
              Trending Up
            </span>
          </div>
          {isLoading ? (
            <div className="h-[150px] flex items-center justify-center text-text-muted">
              <Loader2 size={24} className="animate-spin" />
            </div>
          ) : rankingChartData.length > 0 ? (
            <>
              <div className="h-[150px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rankingChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E1E1E" vertical={false} />
                    <XAxis dataKey="label" stroke="#6B6B6B" fontSize={10} tickLine={false} />
                    <YAxis
                      stroke="#6B6B6B"
                      fontSize={10}
                      tickLine={false}
                      reversed
                      domain={[1, "dataMax + 1"]}
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(255,255,255,0.03)" }}
                      contentStyle={{
                        background: "#111111",
                        border: "1px solid #2A2A2A",
                        borderRadius: 8,
                        color: "#F5F5F5",
                      }}
                    />
                    <Bar dataKey="position" fill="#f4e059" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex justify-between text-[0.625rem] text-text-muted">
                <span>{rankingChartData.length} weeks ago</span>
                <span>This week</span>
              </div>
            </>
          ) : (
            <div className="h-[150px] flex items-center justify-center text-text-muted text-sm">
              No ranking history available
            </div>
          )}
        </div>
      </div>

      {/* Right Column - Key Metrics */}
      <div className="space-y-6">
        {/* Score Circle */}
        <div className="bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl p-6 text-center">
          <span className="font-mono-data text-5xl font-bold text-gold">
            {dj.rankingScore}
          </span>
          <p className="mt-1 text-xs text-text-muted uppercase tracking-wider">
            Ranking Score
          </p>

          {/* Circular progress */}
          <div className="mt-6 flex justify-center">
            <svg width="120" height="120" className="-rotate-90">
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke="#1E1E1E"
                strokeWidth="8"
              />
              <motion.circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke="#f4e059"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={`${2 * Math.PI * 52}`}
                initial={{ strokeDashoffset: 2 * Math.PI * 52 }}
                animate={{
                  strokeDashoffset:
                    2 * Math.PI * 52 * (1 - Math.min(dj.rankingScore, 100) / 100),
                }}
                transition={{ duration: 1.5, ease: "easeOut" }}
              />
            </svg>
          </div>

          {/* Breakdown */}
          <div className="mt-6 space-y-4">
            {[
              { label: "Digital Score", value: dj.digitalScore, max: 100 },
              { label: "Industry Score", value: dj.industryScore, max: 100 },
              { label: "Community Score", value: dj.communityScore, max: 100 },
            ].map((item) => (
              <div key={item.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-text-secondary">{item.label}</span>
                  <span className="font-mono-data text-gold">
                    {item.value}/{item.max}
                  </span>
                </div>
                <div className="h-2 bg-[#1E1E1E] rounded-full overflow-hidden">
                  <motion.div
                    className="h-full rounded-full bg-gold-gradient"
                    initial={{ width: 0 }}
                    animate={{ width: `${(item.value / item.max) * 100}%` }}
                    transition={{ duration: 1.2, ease: "easeOut" }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function ReviewsTab({ dj }: { dj: DJ }) {
  const { data: reviews = [], isLoading } = useReviews(dj.id);
  const [helpfulReviews, setHelpfulReviews] = useState<string[]>([]);

  const toggleHelpful = (id: string) => {
    setHelpfulReviews((prev) =>
      prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id]
    );
  };

  const ratingDistribution = useMemo(() => {
    const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    reviews.forEach((review: Review) => {
      const rounded = Math.min(5, Math.max(1, Math.round(review.rating)));
      dist[rounded as keyof typeof dist] += 1;
    });
    return dist;
  }, [reviews]);

  const maxCount = Math.max(1, ...Object.values(ratingDistribution));
  const ratingCount = reviews.length;

  return (
    <motion.div
      className="grid grid-cols-1 lg:grid-cols-[65%_35%] gap-8"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
    >
      {/* Left - Review Feed */}
      <div className="space-y-4">
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-text-muted">
            <Loader2 size={32} className="animate-spin" />
          </div>
        ) : (
          <>
            {reviews.map((review: Review, i: number) => (
              <motion.div
                key={review.id}
                className="bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-xl p-5"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1, duration: 0.5 }}
              >
                {/* Reviewer info */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-[#1E1E1E] flex items-center justify-center text-sm font-semibold text-gold">
                      {getInitials(review.user.email)}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-text-primary">
                        {getDisplayName(review.user.email)}
                      </p>
                      <p className="text-xs text-text-muted">{formatDate(review.createdAt)}</p>
                    </div>
                  </div>
                  <StarRating rating={review.rating} size={14} />
                </div>

                {/* Comment */}
                <p className="mt-3 text-sm leading-relaxed text-text-secondary">
                  {review.comment}
                </p>

                {/* Helpful */}
                <button
                  onClick={() => toggleHelpful(review.id)}
                  className={cn(
                    "mt-3 flex items-center gap-1.5 text-xs transition-colors btn-press-subtle",
                    helpfulReviews.includes(review.id)
                      ? "text-gold"
                      : "text-text-muted hover:text-text-secondary"
                  )}
                >
                  <ThumbsUp size={14} />
                  Helpful ({helpfulReviews.includes(review.id) ? 1 : 0})
                </button>
              </motion.div>
            ))}

            {reviews.length === 0 && (
              <div className="text-center py-12 text-text-muted">
                <MessageCircle size={48} className="mx-auto mb-4 opacity-50" />
                <p>No reviews yet</p>
              </div>
            )}

            {reviews.length > 0 && (
              <button className="w-full py-3 rounded-full border border-[rgba(255,255,255,0.2)] text-sm font-semibold text-text-primary hover:bg-[rgba(255,255,255,0.05)] transition-colors btn-press-subtle">
                Load More Reviews
              </button>
            )}
          </>
        )}
      </div>

      {/* Right - Rating Summary */}
      <div className="lg:sticky lg:top-24 h-fit">
        <div className="bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl p-6">
          {/* Average */}
          <div className="text-center">
            <p className="font-mono-data text-5xl font-bold text-gold">{dj.averageRating.toFixed(1)}</p>
            <div className="mt-2 flex justify-center">
              <StarRating rating={Math.round(dj.averageRating)} size={24} />
            </div>
            <p className="mt-2 text-sm text-text-muted">
              {ratingCount} reviews
            </p>
          </div>

          {/* Distribution bars */}
          <div className="mt-6 space-y-2">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = ratingDistribution[star as keyof typeof ratingDistribution];
              const percent = (count / maxCount) * 100;
              return (
                <div key={star} className="flex items-center gap-3">
                  <span className="text-xs text-text-muted w-3">{star}</span>
                  <Star size={10} className="text-gold" />
                  <div className="flex-1 h-2 bg-[#1E1E1E] rounded-full overflow-hidden">
                    <motion.div
                      className="h-full rounded-full bg-gold-gradient"
                      initial={{ width: 0 }}
                      animate={{ width: `${percent}%` }}
                      transition={{ duration: 0.8, delay: 0.1 * (5 - star) }}
                    />
                  </div>
                  <span className="font-mono-data text-xs text-text-muted w-6 text-right">
                    {count}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Write Review */}
          <button className="mt-6 w-full py-3 rounded-full bg-gold-gradient text-black text-sm font-semibold uppercase hover:scale-[1.02] transition-transform btn-press">
            Write a Review
          </button>
        </div>
      </div>
    </motion.div>
  );
}

function EventsTab({ dj }: { dj: DJ }) {
  const [eventsSubTab, setEventsSubTab] = useState<"upcoming" | "past">("upcoming");

  const now = new Date();
  const upcoming = dj.events.filter((event) => new Date(event.date) >= now);
  const past = dj.events.filter((event) => new Date(event.date) < now);
  const events = eventsSubTab === "upcoming" ? upcoming : past;

  const statusColors: Record<string, string> = {
    Confirmed: "bg-green/15 text-green",
    CONFIRMED: "bg-green/15 text-green",
    Pending: "bg-orange/15 text-orange",
    PENDING: "bg-orange/15 text-orange",
    Completed: "bg-[#1E1E1E] text-text-muted",
    COMPLETED: "bg-[#1E1E1E] text-text-muted",
    CANCELLED: "bg-red-500/15 text-red-400",
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
    >
      {/* Sub-tabs */}
      <div className="flex items-center gap-4 mb-6 border-b border-[rgba(255,255,255,0.05)]">
        {(["upcoming", "past"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setEventsSubTab(tab)}
            className={cn(
              "pb-3 text-sm font-medium capitalize transition-colors relative btn-press-subtle",
              eventsSubTab === tab ? "text-gold" : "text-text-muted hover:text-text-primary"
            )}
          >
            {tab}
            {eventsSubTab === tab && (
              <motion.div
                className="absolute bottom-0 left-0 right-0 h-0.5 bg-gold"
                layoutId="eventSubTab"
                transition={{ duration: 0.3 }}
              />
            )}
          </button>
        ))}
      </div>

      {/* Events list */}
      <AnimatePresence mode="wait">
        <motion.div
          key={eventsSubTab}
          className="space-y-4"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.2 }}
        >
          {events.map((event, i) => {
            const date = new Date(event.date);
            const day = date.getDate();
            const month = date.toLocaleDateString("en-US", { month: "short" });
            return (
              <motion.div
                key={event.id}
                className="bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center gap-4"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1, duration: 0.5 }}
              >
                {/* Date block */}
                <div className="flex items-center sm:flex-col sm:items-center sm:w-16 gap-2 sm:gap-0">
                  <span className="font-mono-data text-2xl sm:text-3xl font-bold text-gold">
                    {day}
                  </span>
                  <span className="text-xs font-medium uppercase tracking-wider text-text-muted">
                    {month}
                  </span>
                </div>

                {/* Event info */}
                <div className="flex-1">
                  <h4 className="font-display text-base font-semibold uppercase text-text-primary">
                    {event.title}
                  </h4>
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="flex items-center gap-1.5 text-xs text-text-muted">
                      <MapPin size={12} />
                      {event.venue}
                      {event.city && `, ${event.city}`}
                    </span>
                    <span className="flex items-center gap-1.5 text-xs text-text-muted">
                      <Clock size={12} />
                      {date.toLocaleTimeString("en-US", {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </div>

                {/* Status / Tickets */}
                <div className="flex items-center gap-3">
                  {event.ticketUrl ? (
                    <a
                      href={event.ticketUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1 rounded-full text-xs font-bold uppercase bg-gold-gradient text-black hover:scale-[1.02] transition-transform"
                    >
                      Get Tickets
                    </a>
                  ) : null}
                  <span
                    className={cn(
                      "px-3 py-1 rounded-full text-xs font-medium",
                      statusColors[event.status] || "bg-[#1E1E1E] text-text-muted"
                    )}
                  >
                    {event.status}
                  </span>
                </div>
              </motion.div>
            );
          })}

          {events.length === 0 && (
            <div className="text-center py-12 text-text-muted">
              <Calendar size={48} className="mx-auto mb-4 opacity-50" />
              <p>No {eventsSubTab} events</p>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}

function SimilarDJsSection({ currentDj }: { currentDj: DJ }) {
  const { data, isLoading } = useDJs({
    city: currentDj.city,
    genre: currentDj.genres[0],
    limit: 4,
  });

  const similar = (data?.data || [])
    .filter((dj: DJ) => dj.id !== currentDj.id)
    .slice(0, 4);

  if (isLoading || similar.length === 0) return null;

  return (
    <div className="container-main pb-16 sm:pb-24">
      <div className="mb-8">
        <span className="section-label">You Might Also Like</span>
        <h2 className="mt-2 font-display text-xl sm:text-2xl font-semibold uppercase text-text-primary">
          Similar DJs
        </h2>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {similar.map((djItem: DJ, i: number) => (
          <motion.a
            key={djItem.id}
            href={`/dj/${djItem.username || djItem.id}`}
            className="group bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl overflow-hidden hover:border-[rgba(244,224,89,0.3)] hover:-translate-y-1 hover:shadow-card transition-all duration-300"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.1, duration: 0.5 }}
          >
            <div className="relative aspect-square overflow-hidden">
              <img
                src={getAvatarImageUrl(djItem.avatar)}
                alt={djItem.stageName}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-400"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent" />
              <div className="absolute top-3 left-3 w-8 h-8 rounded-full bg-gold border-2 border-black flex items-center justify-center">
                <span className="font-mono-data text-xs font-bold text-black">
                  {djItem.rankingPosition}
                </span>
              </div>
            </div>
            <div className="p-4">
              <h4 className="font-display text-sm font-semibold uppercase text-text-primary">
                {djItem.stageName}
              </h4>
              <p className="mt-1 text-xs text-text-muted flex items-center gap-1">
                <MapPin size={11} />
                {formatDjLocation(djItem.city, djItem.community)}
              </p>
              <div className="mt-2 flex flex-wrap gap-1">
                {djItem.genres.slice(0, 3).map((genre) => (
                  <span
                    key={genre}
                    className="px-2 py-0.5 rounded-full border border-[rgba(255,255,255,0.1)] text-[0.625rem] text-text-muted"
                  >
                    {genre}
                  </span>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="font-mono-data text-xs text-text-primary">{formatCompactNumber(djItem.totalFollowers)}</p>
                  <p className="text-[0.5625rem] text-text-muted uppercase">Followers</p>
                </div>
                <div>
                  <p className="font-mono-data text-xs text-text-primary">{djItem.totalMixes}</p>
                  <p className="text-[0.5625rem] text-text-muted uppercase">Mixes</p>
                </div>
                <div>
                  <p className="font-mono-data text-xs text-gold">{djItem.averageRating.toFixed(1)}</p>
                  <p className="text-[0.5625rem] text-text-muted uppercase">Rating</p>
                </div>
              </div>
            </div>
          </motion.a>
        ))}
      </div>
    </div>
  );
}

function DjFollowButton({ djId, djUserId }: { djId: string; djUserId?: string }) {
  const { user } = useAuthStore();
  const { data: followStatus } = useIsFollowingDj(djId);
  const { follow, unfollow } = useFollowDj(djId);

  const [localError, setLocalError] = useState<string | null>(null);
  const isFollowing = followStatus?.following ?? false;

  // Don't show follow button if user is not logged in or is the DJ themselves
  if (!user || (djUserId && user.id === djUserId)) return null;

  const handleClick = () => {
    if (follow.isPending || unfollow.isPending) return;
    setLocalError(null);
    const nextState = !isFollowing;

    if (nextState) {
      follow.mutate(undefined, {
        onError: (err) => {
          setLocalError(err instanceof Error ? err.message : 'Failed to follow');
        },
      });
    } else {
      unfollow.mutate(undefined, {
        onError: (err) => {
          setLocalError(err instanceof Error ? err.message : 'Failed to unfollow');
        },
      });
    }
  };

  const isLoading = follow.isPending || unfollow.isPending;

  return (
    <div className="flex flex-col gap-1">
      <button
        onClick={handleClick}
        disabled={isLoading}
        className={cn(
          "flex-1 sm:flex-auto px-4 py-2.5 rounded-full text-sm font-semibold uppercase hover:scale-[1.02] transition-transform flex items-center justify-center gap-2 disabled:opacity-70 btn-press-subtle",
          isFollowing
            ? "bg-[rgba(244,224,89,0.15)] text-gold border border-gold/30"
            : "border border-[rgba(255,255,255,0.2)] text-text-primary hover:bg-[rgba(255,255,255,0.05)]"
        )}
      >
        {isLoading ? (
          <Loader2 size={16} className="animate-spin" />
        ) : isFollowing ? (
          <>
            <UserCheck size={16} />
            Following
          </>
        ) : (
          <>
            <UserPlus size={16} />
            Follow
          </>
        )}
      </button>
      {localError && (
        <span className="text-[0.625rem] text-red-400 text-center">{localError}</span>
      )}
    </div>
  );
}

function SetsTab({ djId }: { djId: string }) {
  const [sets, setSets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const play = usePlayerStore((s) => s.play);
  const setQueue = usePlayerStore((s) => s.setQueue);

  useEffect(() => {
    api.get(`/sets/dj/${djId}`)
      .then((res) => {
        if (res.data.success) {
          setSets(res.data.data || []);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [djId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48">
        <Loader2 size={24} className="animate-spin text-gold" />
      </div>
    );
  }

  if (sets.length === 0) {
    return (
      <div className="bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl p-12 text-center text-text-muted">
        <Music size={32} className="mx-auto mb-3 text-gold" />
        <p className="text-sm font-semibold uppercase text-text-primary">No Public Sets Yet</p>
        <p className="text-xs text-text-muted mt-1">This DJ has not created any public mix playlists yet.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {sets.map((set) => (
        <div key={set.id} className="bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl p-4 flex flex-col justify-between hover:border-gold/30 transition-all">
          <div>
            <div className="relative aspect-[16/9] rounded-xl overflow-hidden mb-3 bg-black">
              <img
                src={getMediaUrl(set.coverImage || set.items?.[0]?.mix?.coverImage) || '/cover-placeholder.jpg'}
                alt={set.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-3 justify-between">
                <span className="text-[0.625rem] uppercase font-bold text-gold px-2 py-0.5 rounded bg-black/60 border border-gold/30">{set.genre || 'Playlist'}</span>
                <span className="text-[0.625rem] text-white px-2 py-0.5 rounded bg-black/60">{set.mixCount || 0} Mixes</span>
              </div>
            </div>
            <h4 className="font-display font-bold text-base text-text-primary uppercase truncate">{set.title}</h4>
            {set.description && <p className="text-xs text-text-muted mt-1 line-clamp-2">{set.description}</p>}
          </div>
          <button
            onClick={() => {
              if (set.items && set.items.length > 0) {
                const tracks = set.items
                  .filter((i: any) => i.mix)
                  .map((i: any) => ({
                    id: i.mix.id,
                    title: i.mix.title,
                    dj: i.mix.dj?.stageName || 'DJ',
                    duration: typeof i.mix.duration === 'number' ? i.mix.duration : parseInt(String(i.mix.duration)) || 0,
                    cover: getMediaUrl(i.mix.coverImage || set.coverImage) || '/cover-placeholder.jpg',
                    genre: i.mix.genre || set.genre || 'Salone Mix',
                    plays: i.mix.plays || 0,
                    audioUrl: getMediaUrl(i.mix.audioUrl) || '',
                  }));
                if (tracks.length > 0) {
                  setQueue(tracks as any);
                  play(tracks[0] as any);
                }
              }
            }}
            className="mt-4 w-full bg-gold-gradient text-black font-bold uppercase text-xs py-2 rounded-full flex items-center justify-center gap-1.5 btn-press"
          >
            <Play size={14} className="fill-black" /> Play Set
          </button>
        </div>
      ))}
    </div>
  );
}

/* ───── Main DJ Profile Page ───── */
export default function DjProfile() {
  const { identifier } = useParams<{ identifier: string }>();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState("mixes");
  const { user } = useAuthStore();
  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [isSupportOpen, setIsSupportOpen] = useState(false);

  const handleMessageClick = () => {
    if (!user) {
      navigate('/login', { state: { from: `/dj/${dj?.username || dj?.id || identifier}` } });
      return;
    }
    navigate('/dashboard/messages', { state: { contactUserId: dj?.userId } });
  };

  const {
    data: dj,
    isLoading,
    isError,
    error,
  } = useDJ(identifier) as { data: DJ | undefined; isLoading: boolean; isError: boolean; error: Error | null };

  // Redirect old /dj/{id} URLs to canonical /dj/{username}
  useEffect(() => {
    if (dj?.username && identifier && identifier.toLowerCase() !== dj.username.toLowerCase()) {
      navigate(`/dj/${dj.username}`, { replace: true });
    }
  }, [dj, identifier, navigate]);



  const tabs = useMemo(
    () => [
      { key: "mixes", label: "Sets", count: dj?.totalMixes },
      { key: "sets", label: "Playlists" },
      { key: "overview", label: "About" },
      { key: "events", label: "Events" },
      { key: "photos", label: "Photos", count: dj?.photos?.length },
      { key: "reviews", label: "Reviews", count: dj?.reviews?.length },
      { key: "stats", label: "Stats" },
    ],
    [dj]
  );

  // Sticky tab state
  const [scrolledPastHeader, setScrolledPastHeader] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolledPastHeader(window.scrollY > 400);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const showSkeleton = useDelayedLoading(isLoading);
  if (isLoading && showSkeleton) return <PageSkeleton />;
  if (isLoading) return null;

  if (isError || !dj) {
    return (
      <div className="min-h-[100dvh] bg-black flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#111111] border border-[rgba(255,255,255,0.05)] rounded-2xl p-8 text-center">
          <p className="text-red-400 font-medium">Failed to load DJ profile</p>
          <p className="mt-2 text-sm text-text-muted">
            {error instanceof Error ? error.message : "Please try again later."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-black">
      <SEOHead
        title={dj?.stageName || 'DJ Profile'}
        description={dj?.bio || `Check out ${dj?.stageName || 'this DJ'} on Deck Salone.`}
        image={dj?.avatar ? getMediaUrl(dj.avatar) : undefined}
      />
      {/* ══════ Section 1: Profile Header ══════ */}

      {/* Cover Banner */}
      <motion.div
        className="relative w-full h-[210px] sm:h-[280px] overflow-hidden bg-[#111111]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5 }}
      >
        <img
          src={getMediaUrl(dj.coverBanner) || "/images/battle-arena.jpg"}
          alt={`${dj.stageName} cover`}
          onError={(e) => {
            const target = e.currentTarget as HTMLImageElement;
            if (!target.src.endsWith("/images/battle-arena.jpg")) {
              target.src = "/images/battle-arena.jpg";
            }
          }}
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-black/10" />
        {dj.subscriptionTier === 'legend' && (
          <div className="absolute inset-0 bg-gradient-to-t from-black via-yellow-400/10 to-transparent pointer-events-none mix-blend-screen" />
        )}
      </motion.div>

      {/* Content Layer */}
      <div className="container-main -mt-[52px] sm:-mt-[60px] relative z-10">
        <div className="flex flex-col sm:flex-row items-start gap-3.5 sm:gap-6">
          {/* Avatar */}
          <motion.div
            className="relative shrink-0 self-start"
            variants={scaleIn}
            initial="hidden"
            animate="visible"
          >
            <div className={cn(
              "w-[92px] h-[92px] sm:w-[140px] sm:h-[140px] rounded-full border-[3px] overflow-hidden bg-[#111111] relative z-10 shadow-2xl",
              dj.subscriptionTier === 'legend' 
                ? "border-[#FFF559] shadow-[0_0_30px_rgba(255,245,89,0.3)]"
                : "border-[#FFF559]"
            )}>
              {dj.subscriptionTier === 'legend' && (
                <div className="absolute inset-0 rounded-full border border-yellow-400/50 animate-ping opacity-20" style={{ animationDuration: '3s' }} />
              )}
              <img
                src={getAvatarImageUrl(dj.avatar)}
                alt={dj.stageName}
                onError={imageFallback}
                className="w-full h-full object-cover"
              />
            </div>
            {dj.verified && (
              <VerifiedBadge 
                dj={dj} 
                size={28} 
                className="absolute bottom-0 right-0 z-20 rounded-full border-2 border-black bg-black sm: hidden" 
              />
            )}
          </motion.div>

          {/* Profile Info */}
          <motion.div
            className="flex-1 text-left w-full"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2 }}
          >
            {/* Name + Verified Badge */}
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
                {dj.stageName}
              </h1>
              {dj.verified && (
                <VerifiedBadge dj={dj} size={22} className="shrink-0" />
              )}
              {dj.subscriptionTier === 'legend' && (
                <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-yellow-400/20 to-amber-500/20 text-[#FFF559] text-[0.625rem] font-black uppercase tracking-widest border border-[#FFF559]/50">
                  <Crown className="w-3.5 h-3.5" />
                  Pro+
                </span>
              )}
              {dj.subscriptionTier === 'pro' && (
                <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-gold/20 text-gold text-[0.625rem] font-bold uppercase tracking-widest border border-gold/30">
                  <Zap className="w-3.5 h-3.5" />
                  Pro
                </span>
              )}
            </div>

            {/* Location Row */}
            <div className="mt-1 flex items-center gap-1.5 text-xs sm:text-sm text-[#999999]">
              <MapPin size={13} className="text-[#999999] shrink-0" />
              <span>{formatDjLocation(dj.city, dj.community)}{dj.country ? `, ${dj.country}` : ''}</span>
              {dj.startYear ? (
                <>
                  <span>•</span>
                  <span>Active Since '{dj.startYear.toString().slice(-2)}</span>
                </>
              ) : null}
            </div>

            {/* Genres Row (Dot separated on mobile matching mockup) */}
            {dj.genres.length > 0 && (
              <p className="mt-1.5 text-xs sm:text-sm font-medium text-[#CCCCCC]">
                {dj.genres.slice(0, 4).join(' • ')}
              </p>
            )}

            {/* Badges Row */}
            {dj.badges.filter((b) => b !== 'Verified DJ').length > 0 && (
              <div className="mt-2 flex flex-wrap items-center justify-start gap-2">
                {dj.badges
                  .filter((b) => b !== 'Verified DJ')
                  .map((badge, i) => (
                    <motion.span
                      key={badge}
                      className="px-2.5 py-0.5 rounded-full text-[0.625rem] font-bold uppercase tracking-wider border border-gold/30 text-gold bg-[rgba(244,224,89,0.1)]"
                      initial={{ opacity: 0, scale: 0 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{
                        type: "spring",
                        stiffness: 500,
                        damping: 30,
                        delay: 0.4 + i * 0.08,
                      }}
                    >
                      {badge}
                    </motion.span>
                  ))}
              </div>
            )}
          </motion.div>
        </div>

        {/* ═══ Quick Stats Bar (Sets | Followers | Plays) ═══ */}
        <motion.div
          className="mt-4 grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-4 bg-[#111111] rounded-2xl px-3 sm:px-6 py-3.5 border border-white/[0.08]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.3 }}
        >
          {[
            { label: "Sets", value: dj.totalMixes, color: "text-primary" },
            { label: "Followers", value: formatCompactNumber(dj.totalFollowers), color: "text-primary" },
            { label: "Plays", value: formatCompactNumber(dj.totalStreams), color: "text-primary" },
            { label: "Rank", value: `#${dj.rankingPosition}`, color: "gold", hideOnMobile: true },
          ].map((stat) => (
            <div key={stat.label} className={cn("text-center", (stat as any).hideOnMobile && "hidden sm:block")}>
              <p
                className={cn(
                  "text-lg sm:text-2xl font-black",
                  stat.color === "gold" ? "text-gold" : "text-white"
                )}
              >
                {stat.value}
              </p>
              <p className="mt-0.5 text-[0.6875rem] sm:text-xs font-medium text-[#999999]">
                {stat.label}
              </p>
            </div>
          ))}
        </motion.div>

        {/* ═══ Action Buttons Row (Book DJ + Follow / Owner Controls) ═══ */}
        <motion.div
          className="mt-4 flex flex-wrap items-center gap-2.5"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.4 }}
        >
          {user?.id && dj.userId && user.id === dj.userId ? (
            <>
              <button
                onClick={() => navigate('/dashboard/profile')}
                className="flex-1 h-11 px-5 rounded-full bg-[#FFF559] text-black text-sm font-bold hover:brightness-105 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
              >
                <span>Edit DJ Profile</span>
              </button>
              <button
                onClick={() => navigate('/dashboard/mixes')}
                className="flex-1 h-11 px-5 rounded-full bg-[#1B1B1B] border border-white/15 text-white text-sm font-semibold hover:bg-white/10 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
              >
                <Music size={15} className="text-[#FFF559]" />
                <span>Manage Sets</span>
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setIsBookingOpen(true)}
                className="flex-1 h-11 px-6 rounded-full bg-[#FFF559] text-black text-sm font-bold hover:brightness-105 active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-lg shadow-[#FFF559]/15"
              >
                <Calendar size={15} />
                <span>Book DJ</span>
              </button>

              <div className="flex-1 [&>*]:w-full [&>button]:h-11 [&>button]:rounded-full">
                <DjFollowButton djId={dj.id} djUserId={dj.userId} />
              </div>

              <button
                onClick={() => setIsSupportOpen(true)}
                className="h-11 px-4 rounded-full bg-[#1B1B1B] border border-[#FFF559]/30 text-[#FFF559] text-xs font-bold hover:bg-[#FFF559]/10 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                title="Support DJ"
              >
                <Heart size={15} />
                <span className="hidden sm:inline">Support</span>
              </button>
            </>
          )}

          <div className="flex items-center gap-2">
            {dj.whatsappNumber ? (
              <a
                href={`https://wa.me/${dj.whatsappNumber.replace(/\D/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="h-11 w-11 sm:w-auto sm:px-4 rounded-full bg-[#1B1B1B] border border-white/15 text-sm font-medium text-white hover:bg-white/10 transition-colors flex items-center justify-center gap-2"
                aria-label="WhatsApp"
              >
                <Phone size={16} />
                <span className="hidden sm:inline">WhatsApp</span>
              </a>
            ) : user?.id && dj.userId && user.id === dj.userId ? null : (
              <button
                onClick={handleMessageClick}
                className="h-11 w-11 sm:w-auto sm:px-4 rounded-full bg-[#1B1B1B] border border-white/15 text-sm font-medium text-white hover:bg-white/10 transition-colors flex items-center justify-center gap-2"
                aria-label="Message"
              >
                <MessageCircle size={16} />
                <span className="hidden sm:inline">Message</span>
              </button>
            )}
            <ShareButton
              url={getDjShareUrl(dj.username || dj.id)}
              title={`Check out ${dj.stageName} on The Deck Salone`}
              description={dj.bio?.slice(0, 160) || ''}
              size="md"
              preview={{
                type: "dj",
                avatar: dj.avatar ? getMediaUrl(dj.avatar) : undefined,
                stageName: dj.stageName,
                city: formatDjLocation(dj.city, dj.community),
                genres: dj.genres,
                followers: dj.totalFollowers,
                rankingPosition: dj.rankingPosition,
              }}
            />
          </div>
        </motion.div>
      </div>

      {/* ══════ Section 2: Profile Tabs ══════ */}
      <div
        className={cn(
          "sticky top-16 lg:top-28 z-40 mt-8 transition-all duration-300",
          scrolledPastHeader
            ? "bg-black/95 backdrop-blur-lg border-b border-[rgba(255,255,255,0.05)] shadow-nav"
            : "bg-black border-b border-[rgba(255,255,255,0.05)]"
        )}
      >
        <div className="container-main">
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  "relative px-4 py-3 sm:px-6 text-sm font-medium whitespace-nowrap transition-colors btn-press-subtle",
                  activeTab === tab.key ? "text-gold" : "text-text-muted hover:text-text-primary"
                )}
              >
                <span className="flex items-center gap-2">
                  {tab.label}
                  {typeof tab.count === "number" && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#181818] text-[0.625rem] text-text-secondary">
                      {tab.count}
                    </span>
                  )}
                </span>
                {activeTab === tab.key && (
                  <motion.div
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-gold"
                    layoutId="profileTab"
                    transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }}
                  />
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ══════ Tab Content ══════ */}
      <div className="container-main py-8 sm:py-12">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
          >
            {activeTab === "overview" && <OverviewTab dj={dj} onBookClick={() => setIsBookingOpen(true)} />}
            {activeTab === "highlights" && <HighlightsTab highlights={dj.highlights || []} />}
            {activeTab === "reups" && <ReupsTab reups={dj.reups || []} />}
            {activeTab === "mixes" && <MixesTab dj={dj} />}
            {activeTab === "sets" && <SetsTab djId={dj.id} />}
            {activeTab === "photos" && <PhotosTab dj={dj} />}
            {activeTab === "stats" && <StatsTab dj={dj} />}
            {activeTab === "reviews" && <ReviewsTab dj={dj} />}
            {activeTab === "events" && <EventsTab dj={dj} />}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* ══════ Section 9: Similar DJs ══════ */}
      <SimilarDJsSection currentDj={dj} />

      {/* ══════ Booking Modal ══════ */}
      <BookingModal isOpen={isBookingOpen} onClose={() => setIsBookingOpen(false)} dj={dj} />

      {/* ══════ DJ Support Modal ══════ */}
      {dj && (
        <DjSupportModal
          isOpen={isSupportOpen}
          onClose={() => setIsSupportOpen(false)}
          dj={{
            id: dj.id,
            stageName: dj.stageName,
            avatar: dj.avatar,
          }}
        />
      )}
    </div>
  );
}
