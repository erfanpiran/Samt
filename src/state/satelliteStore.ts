import { create } from 'zustand';
import { validatedOrbit, type SatelliteOrbit } from '../adapters/satellites';
import { OrbitInputError } from '../core/satellites/orbit';

export interface DefinedSatellite { id: string; name: string; visible: boolean; orbit: SatelliteOrbit }
interface SatelliteState {
  satellites: readonly DefinedSatellite[];
  selectedId: string | null;
  enabled: boolean;
  showTrack: boolean;
  save(name: string, orbit: SatelliteOrbit, id?: string): string;
  remove(id: string): void;
  select(id: string): void;
  toggleVisible(id: string): void;
  setEnabled(enabled: boolean): void;
  setShowTrack(showTrack: boolean): void;
}
/** Deliberately session-only: project v1 schema remains unchanged. UI explains that .sal does not save satellites. */
export const useSatelliteStore = create<SatelliteState>((set, get) => ({
  satellites: [], selectedId: null, enabled: false, showTrack: false,
  save(name, orbit, id) {
    if ((!id && get().satellites.length >= 20) || !name.trim() || name.trim().length > 80) throw new OrbitInputError('limit');
    const valid = validatedOrbit(orbit), key = id ?? crypto.randomUUID();
    const entry = { id: key, name: name.trim(), orbit: valid, visible: get().satellites.find(x => x.id === id)?.visible ?? true };
    set(s => ({ satellites: id ? s.satellites.map(x => x.id === id ? entry : x) : [...s.satellites, entry], selectedId: key, enabled: id ? s.enabled : true }));
    return key;
  },
  remove: id => set(s => ({ satellites: s.satellites.filter(x => x.id !== id), selectedId: s.selectedId === id ? null : s.selectedId })),
  select: id => set({ selectedId: id }),
  toggleVisible: id => set(s => ({ satellites: s.satellites.map(x => x.id === id ? { ...x, visible: !x.visible } : x) })),
  setEnabled: enabled => set({ enabled }), setShowTrack: showTrack => set({ showTrack }),
}));
