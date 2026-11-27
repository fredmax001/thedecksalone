import { create } from 'zustand';
import { SIERRA_LEONE_CITIES, CITY_TO_COMMUNITIES } from '@/lib/sierraLeoneLocations';

const SELECTED_CITY_STORAGE_KEY = 'deck-salone-selected-city';
const COORDS_STORAGE_KEY = 'deck-salone-location';

// Approximate center coordinates for Sierra Leone cities for instant local reverse-geocoding
const CITY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  Freetown: { lat: 8.4657, lng: -13.2317 },
  Waterloo: { lat: 8.3389, lng: -13.0708 },
  Bo: { lat: 7.9647, lng: -11.7383 },
  Kenema: { lat: 7.8767, lng: -11.1900 },
  Makeni: { lat: 8.8861, lng: -12.0442 },
  'Koidu Town': { lat: 8.6439, lng: -10.9714 },
  'Port Loko': { lat: 8.7661, lng: -12.7870 },
  Lunsar: { lat: 8.6833, lng: -12.5333 },
  Kambia: { lat: 9.1250, lng: -12.9181 },
  Kabala: { lat: 9.5889, lng: -11.5525 },
  Magburaka: { lat: 8.7231, lng: -11.9489 },
  Kailahun: { lat: 8.2783, lng: -10.5731 },
  Moyamba: { lat: 8.1600, lng: -12.4333 },
  Pujehun: { lat: 7.3578, lng: -11.7208 },
  Bonthe: { lat: 7.5264, lng: -12.5050 },
  'Mattru Jong': { lat: 7.6000, lng: -12.1667 },
};

function getInitialSelectedCity(): string {
  if (typeof window === 'undefined') return 'All Cities';
  try {
    const saved = localStorage.getItem(SELECTED_CITY_STORAGE_KEY);
    if (saved && (saved === 'All Cities' || (SIERRA_LEONE_CITIES as readonly string[]).includes(saved))) {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'All Cities';
}

export function findNearestSierraLeoneCity(lat: number, lng: number): string {
  let nearest = 'Freetown';
  let minDistanceSq = Infinity;

  for (const [city, coords] of Object.entries(CITY_COORDINATES)) {
    const dLat = lat - coords.lat;
    const dLng = lng - coords.lng;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < minDistanceSq) {
      minDistanceSq = distSq;
      nearest = city;
    }
  }
  return nearest;
}

interface LocationState {
  selectedCity: string;
  availableCities: string[];
  coords: { lat: number; lng: number } | null;
  setSelectedCity: (city: string) => void;
  setCoordsAndDetectCity: (lat: number, lng: number, autoSelectCity?: boolean) => string;
  getCommunitiesForCity: (city?: string) => readonly string[];
}

export const useLocationStore = create<LocationState>((set, get) => ({
  selectedCity: getInitialSelectedCity(),
  availableCities: ['All Cities', ...SIERRA_LEONE_CITIES],
  coords: null,

  setSelectedCity: (city: string) => {
    const normalized = !city || city === 'all' || city === 'All' ? 'All Cities' : city;
    try {
      localStorage.setItem(SELECTED_CITY_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage write errors
    }
    set({ selectedCity: normalized });
  },

  setCoordsAndDetectCity: (lat: number, lng: number, autoSelectCity = false) => {
    const detectedCity = findNearestSierraLeoneCity(lat, lng);
    try {
      localStorage.setItem(
        COORDS_STORAGE_KEY,
        JSON.stringify({ lat, lng, detectedCity, timestamp: Date.now() })
      );
    } catch {
      // Ignore storage write errors
    }
    set((state) => {
      const nextCity =
        autoSelectCity && state.selectedCity === 'All Cities' ? detectedCity : state.selectedCity;
      if (nextCity !== state.selectedCity) {
        try {
          localStorage.setItem(SELECTED_CITY_STORAGE_KEY, nextCity);
        } catch {}
      }
      return {
        coords: { lat, lng },
        selectedCity: nextCity,
      };
    });
    return detectedCity;
  },

  getCommunitiesForCity: (city?: string) => {
    const target = city ?? get().selectedCity;
    if (!target || target === 'All Cities') return [];
    return CITY_TO_COMMUNITIES[target] || [];
  },
}));
