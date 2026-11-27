import { useState, useMemo, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import {
  MapPin,
  Clock,
  Calendar,
  ChevronRight,
  List,
  LayoutGrid,
  Music,
  Loader2,
  Ticket,
  Users,
} from 'lucide-react';
import { useEvents, useEventTypes } from '@/hooks/useEvents';
import { useDelayedLoading } from '@/hooks/use-delayed-loading';
import { PageSkeleton } from '@/components/ui/page-skeletons';
import { useAuthStore } from '@/stores/authStore';
import { api, getMediaUrl } from '@/lib/api';
import { getApiErrorMessage } from '@/lib/apiErrors';
import SEOHead from '@/components/SEOHead';
import { useLocationStore } from '@/stores/locationStore';

const fadeUp = {
  hidden: { opacity: 0, y: 30 },
  visible: { opacity: 1, y: 0 },
};

const CITIES = [
  'All Cities',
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
];
const SORT_OPTIONS = ['Soonest', 'Alphabetical'];

function formatEventDate(dateStr: string) {
  const date = new Date(dateStr);
  return {
    date: date.getDate().toString().padStart(2, '0'),
    month: date.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
    dayName: date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(),
    time: date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
  };
}

function toEventItem(event: any): EventItem {
  const { date, month, dayName, time } = formatEventDate(event.date);
  return {
    id: event.id,
    title: event.title,
    date,
    month,
    dayName,
    time,
    endTime: event.endTime || 'Late',
    venue: event.venue || event.location?.split(',')[0] || 'TBA',
    city: event.city || 'Unknown',
    type: event.type || 'Event',
    image: getMediaUrl(event.image || event.poster || event.banner, 600) || '/og-banner.png',
    djs: event.dj ? [event.dj.stageName] : (event.organizerName ? [event.organizerName] : ['Deck Salone']),
    djCount: event.slots || 0,
    ticketUrl: event.ticketUrl || null,
    dj: event.dj || null,
  };
}

interface EventItem {
  id: string;
  title: string;
  date: string;
  month: string;
  dayName: string;
  time: string;
  endTime: string;
  venue: string;
  city: string;
  type: string;
  image: string;
  djs: string[];
  djCount: number;
  ticketUrl: string | null;
  dj: { id: string; stageName: string; avatar?: string } | null;
}

export default function Events() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedCity = useLocationStore((s) => s.selectedCity);
  const setSelectedCity = useLocationStore((s) => s.setSelectedCity);

  const [activeType, setActiveType] = useState(searchParams.get('type') || 'All Types');
  const [activeCity, setActiveCity] = useState(searchParams.get('city') || selectedCity || 'All Cities');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [sortBy, setSortBy] = useState(searchParams.get('sortBy') || 'Soonest');
  const [showCalendar, setShowCalendar] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(new Date().getMonth());

  // Sync city changes to global location store & URL search params
  const handleCityChange = (nextCity: string) => {
    setActiveCity(nextCity);
    setSelectedCity(nextCity);
  };

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (activeCity && activeCity !== 'All Cities') {
      next.set('city', activeCity);
    } else {
      next.delete('city');
    }
    if (activeType && activeType !== 'All Types') {
      next.set('type', activeType);
    } else {
      next.delete('type');
    }
    if (sortBy && sortBy !== 'Soonest') {
      next.set('sortBy', sortBy);
    } else {
      next.delete('sortBy');
    }
    setSearchParams(next, { replace: true });
  }, [activeCity, activeType, sortBy]); // eslint-disable-line react-hooks/exhaustive-deps

  const cityFilterParam = activeCity !== 'All Cities' ? activeCity : undefined;

  const { data: eventsData, isLoading, error } = useEvents({
    limit: 100,
    status: 'upcoming',
    city: cityFilterParam,
  });
  const { data: typesData = [] } = useEventTypes();
  const { data: openSlotsData } = useEvents({
    isOpenSlot: true,
    limit: 6,
    city: cityFilterParam,
  });

  const eventTypes = useMemo(() => {
    const base = ['All Types', 'Parties', 'Concerts', 'Festivals'];
    const dynamic = typesData.map((t: any) => t.name || t).filter((n: string) => !base.includes(n));
    return [...base, ...dynamic];
  }, [typesData]);

  const events = useMemo(() => {
    let result = (eventsData?.data || []);

    if (activeType !== 'All Types') {
      const target = activeType.toLowerCase();
      result = result.filter((e: any) => {
        const et = (e.type || '').toLowerCase();
        if (target === 'parties') return et.includes('party') || et.includes('parties') || et.includes('club');
        if (target === 'concerts') return et.includes('concert');
        if (target === 'festivals') return et.includes('festival');
        return et === target;
      });
    }
    if (activeCity !== 'All Cities') {
      const normalizedTarget = activeCity.trim().toLowerCase();
      result = result.filter((e: any) => {
        const eventCity = (e.city || '').trim().toLowerCase();
        return eventCity === normalizedTarget || eventCity.startsWith(normalizedTarget);
      });
    }
    if (sortBy === 'Alphabetical') {
      result.sort((a: any, b: any) => (a.title || '').localeCompare(b.title || ''));
    }
    // 'Soonest' uses the API's default date-ascending order

    return result.map(toEventItem);
  }, [eventsData, activeType, activeCity, sortBy]);

  const featured = events.slice(0, 2);
  const openSlots = (openSlotsData?.data || [])
    .filter((e: any) => {
      if (activeCity === 'All Cities') return true;
      const normalizedTarget = activeCity.trim().toLowerCase();
      const eventCity = (e.city || '').trim().toLowerCase();
      return eventCity === normalizedTarget || eventCity.startsWith(normalizedTarget);
    })
    .map(toEventItem);

  const showSkeleton = useDelayedLoading(isLoading);
  if (isLoading && showSkeleton) return <PageSkeleton />;
  if (isLoading) return null;

  if (error) {
    return (
      <div className="min-h-[100dvh] bg-black flex items-center justify-center p-6 text-center">
        <div>
          <p className="text-red-400 font-medium">Failed to load events</p>
          <p className="text-text-muted text-sm mt-2">{error instanceof Error ? error.message : 'Please try again.'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-bg-page">
      <SEOHead
        title="Events"
        description="Browse upcoming events, club nights, concerts, and DJ gigs across Sierra Leone."
      />
      {/* Hero */}
      <section className="hero-banner relative w-full py-8 lg:py-10 border-b border-dark-gray">
        <div className="max-w-container mx-auto px-4 sm:px-6">
          <div className="flex flex-col lg:flex-row items-center gap-6 lg:gap-10">
            <motion.div className="flex-1" initial="hidden" animate="visible" variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.1 } } }}>
              <motion.span variants={fadeUp} className="text-gold text-[0.6875rem] font-bold uppercase tracking-widest">EVENTS</motion.span>
              <motion.h1 variants={fadeUp} className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-text-primary uppercase tracking-tight mt-1.5">
                WHAT&apos;S HAPPENING IN SIERRA LEONE
              </motion.h1>
            </motion.div>
            <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, delay: 0.2 }} className="relative w-full lg:w-[40%] max-w-sm">
              <motion.div animate={{ y: [0, -4, 0] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }} className="relative">
                {events.length > 0 ? (
                  <img
                    src={events[0].image}
                    alt={events[0].title}
                    className="w-full rounded-xl object-cover border-2 border-gold/50 cursor-pointer shadow-lg"
                    style={{ aspectRatio: '16/9' }}
                    onClick={() => navigate(`/events/${events[0].id}`)}
                  />
                ) : (
                  <div className="w-full rounded-xl border-2 border-gold/30 bg-gradient-to-br from-gold/15 to-black/80 flex items-center justify-center" style={{ aspectRatio: '16/9' }}>
                    <Music size={36} className="text-gold/40" />
                  </div>
                )}
                <div className="absolute top-2.5 left-2.5 px-2.5 py-1 bg-gold text-black text-[0.625rem] font-extrabold uppercase rounded-md shadow">
                  UPCOMING
                </div>
              </motion.div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Filters */}
      <section className="max-w-container mx-auto px-4 sm:px-6 pt-5">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-2">
          {eventTypes.map((type) => (
            <button
              key={type}
              onClick={() => setActiveType(type)}
              className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-150 ${
                activeType === type
                  ? 'bg-[#FFF559] text-black shadow-[0_0_16px_rgba(255,245,89,0.2)]'
                  : 'bg-[#111111] text-[#999999] border border-white/10 hover:text-white'
              }`}
            >
              {type === 'All Types' ? 'All' : type}
            </button>
          ))}
        </div>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.1 }} className="mt-3 flex flex-wrap items-center gap-2.5">
          <select
            id="city-filter"
            name="city"
            data-testid="city-filter"
            aria-label="Filter events by city"
            value={activeCity}
            onChange={(e) => handleCityChange(e.target.value)}
            className="h-9 px-3 bg-[#111111] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#FFF559] cursor-pointer"
          >
            {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="h-9 px-3 bg-[#111111] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#FFF559] cursor-pointer">
            {SORT_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button onClick={() => setShowCalendar((v) => !v)} className={`ml-auto flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${showCalendar ? 'bg-[#FFF559] text-black' : 'bg-[#111111] text-[#999999] border border-white/10 hover:text-white'}`}>
            <Calendar size={13} /> Calendar
          </button>
        </motion.div>
      </section>

      {/* Featured */}
      {!showCalendar && featured.length > 0 && (
        <section className="max-w-container mx-auto px-6 pt-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {featured.map((ev: EventItem, i: number) => (
              <motion.div
                key={ev.id}
                variants={fadeUp}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
                transition={{ delay: i * 0.15 }}
                onClick={() => navigate(`/events/${ev.id}`)}
                className="group relative rounded-2xl overflow-hidden cursor-pointer border border-white/5 hover:border-gold/30 transition-all duration-300 aspect-[16/10] sm:aspect-[2/1]"
              >
                <img src={ev.image} alt={ev.title} className="w-full h-full object-cover group-hover:scale-[1.01] transition-transform duration-300" />
                <div className="absolute inset-0 bg-hero-overlay" />
                <div className="absolute bottom-0 left-0 right-0 p-5 lg:p-6">
                  <span className="inline-block px-2 py-0.5 bg-gold-gradient text-black text-[0.5625rem] font-bold uppercase rounded-full mb-2">FEATURED</span>
                  <h3 className="font-display text-lg lg:text-xl font-semibold text-text-primary uppercase tracking-tight">{ev.title}</h3>
                  <p className="text-xs font-mono text-gold mt-1">{ev.dayName}, {ev.month} {ev.date} &bull; {ev.time}</p>
                  <p className="text-xs text-text-muted flex items-center gap-1 mt-1"><MapPin size={10} /> {ev.venue}, {ev.city}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      {/* Events List/Grid */}
      {!showCalendar && (
        <section className="max-w-container mx-auto px-6 pt-12">
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-display text-2xl font-semibold text-text-primary uppercase tracking-tight">UPCOMING EVENTS</h2>
            <div className="flex items-center bg-black-elevated rounded-lg p-0.5 border border-dark-gray">
              <button onClick={() => setViewMode('list')} className={`p-1.5 rounded-md transition-colors ${viewMode === 'list' ? 'bg-gold/20 text-gold' : 'text-text-muted hover:text-text-primary'}`}><List size={14} /></button>
              <button onClick={() => setViewMode('grid')} className={`p-1.5 rounded-md transition-colors ${viewMode === 'grid' ? 'bg-gold/20 text-gold' : 'text-text-muted hover:text-text-primary'}`}><LayoutGrid size={14} /></button>
            </div>
          </div>
          <AnimatePresence mode="wait">
            {viewMode === 'list' ? (
              <motion.div key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
                {events.map((ev: EventItem, i: number) => (
                  <EventListRow key={ev.id} event={ev} index={i} onClick={() => navigate(`/events/${ev.id}`)} />
                ))}
              </motion.div>
            ) : (
              <motion.div key="grid" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {events.map((ev: EventItem, i: number) => (
                  <EventGridCard key={ev.id} event={ev} index={i} onClick={() => navigate(`/events/${ev.id}`)} />
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      {/* Open DJ Slots */}
      <section className="mt-16 py-16 bg-black-elevated">
        <div className="max-w-container mx-auto px-6">
          <div className="flex items-center justify-between mb-8">
            <div>
              <div className="flex items-center gap-2"><Music size={14} className="text-gold" /><span className="text-gold text-[0.625rem] font-semibold uppercase tracking-wider">OPEN DJ SLOTS</span></div>
              <h2 className="font-display text-2xl lg:text-3xl font-semibold text-text-primary uppercase tracking-tight mt-1">DJs WANTED</h2>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {openSlots.map((slot: EventItem, i: number) => (
              <DJSlotCard key={slot.id} slot={slot} index={i} />
            ))}
          </div>
        </div>
      </section>

      {/* Calendar */}
      {showCalendar && (
        <section className="max-w-container mx-auto px-6 pt-8 pb-16">
          <CalendarView month={calendarMonth} onChangeMonth={setCalendarMonth} events={events} onEventClick={(id) => navigate(`/events/${id}`)} />
        </section>
      )}
    </div>
  );
}

function EventListRow({ event, index, onClick }: { event: EventItem; index: number; onClick?: () => void }) {
  return (
    <motion.div
      variants={fadeUp}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true }}
      transition={{ delay: index * 0.05 }}
      onClick={onClick}
      className="group flex items-center gap-3.5 bg-[#111111] rounded-2xl p-3 border border-white/5 hover:border-[#FFF559]/40 transition-all duration-200 cursor-pointer"
    >
      {/* Yellow Date Badge matching Screen 10 */}
      <div className="flex flex-col items-center justify-center w-14 h-14 rounded-xl bg-[#FFF559] text-black flex-shrink-0 shadow-sm">
        <span className="text-[0.625rem] font-extrabold uppercase tracking-wider leading-none">{event.month}</span>
        <span className="font-display text-lg font-extrabold leading-tight mt-0.5">{event.date}</span>
      </div>

      {/* Event Thumbnail */}
      <img
        src={event.image}
        alt={event.title}
        className="w-16 h-14 sm:w-20 sm:h-16 rounded-xl object-cover flex-shrink-0 bg-[#1B1B1B]"
      />

      {/* Event Info */}
      <div className="flex-1 min-w-0">
        <h4 className="font-display text-sm font-bold text-white truncate group-hover:text-[#FFF559] transition-colors">
          {event.title}
        </h4>
        <p className="text-xs text-[#999999] flex items-center gap-1 mt-0.5 truncate">
          <MapPin size={11} className="text-[#999999] shrink-0" /> {event.venue}, {event.city}
        </p>
        <div className="flex items-center gap-3 mt-1 text-[0.6875rem] text-[#999999]">
          <span className="flex items-center gap-1">
            <Clock size={11} /> {event.time}
          </span>
          {event.djs.length > 0 && (
            <span className="flex items-center gap-1 truncate">
              <Users size={11} /> {event.djs[0]}
            </span>
          )}
        </div>
      </div>

      {/* Ticket Icon CTA */}
      <div className="flex items-center gap-2 flex-shrink-0">
        {event.ticketUrl ? (
          <a
            href={event.ticketUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="hidden sm:inline-flex px-3.5 py-2 bg-[#FFF559] text-black text-xs font-bold rounded-full hover:bg-[#E6DC45] transition-colors"
          >
            Get Tickets
          </a>
        ) : null}
        <div className="w-9 h-9 rounded-xl bg-[#1B1B1B] border border-[#FFF559]/30 flex items-center justify-center text-[#FFF559] group-hover:bg-[#FFF559] group-hover:text-black transition-colors">
          <Ticket size={16} />
        </div>
      </div>
    </motion.div>
  );
}

function EventGridCard({ event, index, onClick }: { event: EventItem; index: number; onClick?: () => void }) {
  return (
    <motion.div variants={fadeUp} initial="hidden" whileInView="visible" viewport={{ once: true }} transition={{ delay: index * 0.06 }} onClick={onClick} className="group relative rounded-xl overflow-hidden bg-black-elevated border border-white/5 hover:border-gold/30 transition-all duration-300">
      <div className="relative aspect-[16/9] overflow-hidden">
        <img src={event.image} alt={event.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
        <div className="absolute top-3 left-3 px-2 py-0.5 bg-gold text-black text-[0.5625rem] font-bold uppercase rounded-full">{event.type}</div>
      </div>
      <div className="p-4">
        <h4 className="font-display text-sm font-semibold text-text-primary uppercase truncate">{event.title}</h4>
        <p className="text-xs font-mono text-gold mt-1">{event.month} {event.date} &bull; {event.time}</p>
        <p className="text-xs text-text-muted flex items-center gap-1 mt-0.5"><MapPin size={10} /> {event.venue}, {event.city}</p>
        {event.ticketUrl ? (
          <a
            href={event.ticketUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="mt-3 block text-center w-full py-1.5 bg-gold-gradient text-black text-[0.625rem] font-bold uppercase rounded-full hover:scale-[1.02] transition-transform"
          >
            Get Tickets
          </a>
        ) : (
          <span className="mt-3 block text-center w-full py-1.5 bg-white/10 text-text-muted text-[0.625rem] font-bold uppercase rounded-full cursor-not-allowed">
            No Tickets
          </span>
        )}
      </div>
    </motion.div>
  );
}

function DJSlotCard({ slot, index }: { slot: EventItem; index: number }) {
  const [showMessage, setShowMessage] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuthStore();

  const handleApply = async () => {
    if (!isAuthenticated) {
      toast.info('Please log in to apply for DJ slots');
      navigate('/login');
      return;
    }

    if (!user?.djProfile) {
      toast.error('Only DJs can apply for open slots');
      return;
    }

    try {
      setIsApplying(true);
      const res = await api.post(`/events/${slot.id}/apply`, { message: '' });
      if (res.data.success) {
        toast.success('Application submitted successfully!');
      }
    } catch (err: any) {
      const error = getApiErrorMessage(err, 'Failed to apply');
      if (err.response?.status === 409) {
        toast.info(error);
      } else {
        toast.error(error);
      }
    } finally {
      setIsApplying(false);
      setShowMessage(true);
    }
  };

  return (
    <motion.div variants={fadeUp} initial="hidden" whileInView="visible" viewport={{ once: true }} transition={{ delay: index * 0.1 }} className="relative bg-black rounded-xl p-5 border-l-[3px] border-l-gold border border-white/5">
      <h4 className="font-display text-sm font-semibold text-gold uppercase">{slot.title}</h4>
      <p className="text-xs text-text-muted mt-1 flex items-center gap-1"><Calendar size={10} /> {slot.dayName}, {slot.month} {slot.date}</p>
      <p className="text-xs text-text-muted mt-0.5 flex items-center gap-1"><MapPin size={10} /> {slot.venue}, {slot.city}</p>
      <p className="text-xs text-text-primary mt-2"><span className="text-text-muted">Open slots:</span> {slot.djCount}</p>
      <div className="flex items-center justify-between mt-3">
        <span className="text-[0.625rem] text-text-muted">Apply to DJ</span>
        <motion.button
          className="px-4 py-1.5 bg-gold-gradient text-black text-[0.625rem] font-bold uppercase rounded-full disabled:opacity-50 disabled:cursor-not-allowed"
          animate={isApplying ? {} : { scale: [1, 1.03, 1] }}
          transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
          onClick={handleApply}
          disabled={isApplying}
        >
          {isApplying ? (
            <span className="flex items-center gap-1"><Loader2 size={10} className="animate-spin" /> Applying...</span>
          ) : (
            'Apply Now'
          )}
        </motion.button>
      </div>
      {showMessage && (
        <p className="mt-2 text-[0.625rem] text-gold">
          {isAuthenticated && user?.djProfile
            ? 'Application submitted. The organizer will review your profile.'
            : isAuthenticated
            ? 'Only DJs can apply for open slots.'
            : 'Please log in to apply.'}
        </p>
      )}
    </motion.div>
  );
}

function CalendarView({ month, onChangeMonth, events, onEventClick }: { month: number; onChangeMonth: (m: number) => void; events: EventItem[]; onEventClick?: (id: string) => void }) {
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const dayHeaders = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const year = new Date().getFullYear();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, month, 1).getDay();

  const eventDays = useMemo(() => {
    const map: Record<number, EventItem[]> = {};
    events.forEach((ev) => {
      const day = parseInt(ev.date, 10);
      if (ev.month === monthNames[month].toUpperCase().slice(0, 3)) {
        if (!map[day]) map[day] = [];
        map[day].push(ev);
      }
    });
    return map;
  }, [events, month, monthNames]);

  const today = new Date();
  const isToday = (day: number) => today.getDate() === day && today.getMonth() === month && today.getFullYear() === year;

  return (
    <div>
      <div className="flex items-center justify-center gap-4 mb-6">
        <button onClick={() => onChangeMonth(Math.max(0, month - 1))} className="p-2 text-text-muted hover:text-text-primary transition-colors"><ChevronRight size={16} className="rotate-180" /></button>
        <h3 className="font-display text-xl font-semibold text-text-primary uppercase">{monthNames[month]} {year}</h3>
        <button onClick={() => onChangeMonth(Math.min(11, month + 1))} className="p-2 text-text-muted hover:text-text-primary transition-colors"><ChevronRight size={16} /></button>
      </div>
      <div className="grid grid-cols-7 gap-px">
        {dayHeaders.map((d) => <div key={d} className="text-center py-2 text-[0.6875rem] font-semibold text-text-muted uppercase">{d}</div>)}
      </div>
      <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="grid grid-cols-7 gap-px">
        {Array.from({ length: firstDayOfWeek }).map((_, i) => <div key={`empty-${i}`} className="min-h-[80px] lg:min-h-[100px] bg-black-elevated/30 p-1.5" />)}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const day = i + 1;
          const dayEvents = eventDays[day] || [];
          return (
            <motion.div key={day} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.01 }} className={`min-h-[80px] lg:min-h-[100px] p-1.5 border border-white/[0.03] transition-colors hover:bg-black-elevated ${dayEvents.length ? 'bg-gold/[0.02]' : 'bg-black/50'}`}>
              <div className="flex items-center justify-center w-6 h-6 mx-auto">
                {isToday(day) ? <span className="w-6 h-6 rounded-full bg-gold text-black text-[0.6875rem] font-bold flex items-center justify-center">{day}</span> : <span className="text-[0.6875rem] font-mono text-text-primary">{day}</span>}
              </div>
              <div className="mt-1 space-y-0.5">
                {dayEvents.slice(0, 2).map((ev) => (
                  <div
                    key={ev.id}
                    onClick={() => onEventClick?.(ev.id)}
                    className="flex items-center gap-1 px-1 py-0.5 rounded bg-black-surface/50 cursor-pointer hover:bg-gold/10 transition-colors"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-gold flex-shrink-0" />
                    <span className="text-[0.5625rem] text-gold truncate hidden lg:block">{ev.title}</span>
                  </div>
                ))}
                {dayEvents.length > 2 && <p className="text-[0.5625rem] text-text-muted pl-1">+{dayEvents.length - 2} more</p>}
              </div>
            </motion.div>
          );
        })}
      </motion.div>
    </div>
  );
}
