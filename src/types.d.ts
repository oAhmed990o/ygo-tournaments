// Shapes of the data the app saves and syncs. Used only by the type checker (npm run typecheck).

interface Player { id: number; name: string; dropped: boolean; rand: number }
/** One table in a Swiss round. p2 is null for a bye. res: 'p1' or 'p2' won, 'dl' double loss, null not reported. */
interface Match { p1: number; p2: number | null; res: 'p1' | 'p2' | 'dl' | null; forfeit?: number }
interface TablePause { acc: number; since: number | null; held: boolean }
interface RoundClock {
  round: number; phase: 'idle' | 'round' | 'break' | 'over'; running: boolean;
  end: number; left: number; roundEnd: number; tp: Record<string, TablePause>; done?: Record<string, number>;
}
interface Settings { rounds: number | null; cut: number | null; floor: number; manual?: boolean; roundMin?: number; breakMin?: number }
interface Tournament {
  id: string; name: string; created: number; updated: number;
  players: Player[]; settings: Settings; started: boolean;
  rounds: Match[][]; cut: { seeds: number[]; results: Record<string, 'p1' | 'p2'> } | null;
  nextId: number; warnings: Record<string, string>;
  timer?: RoundClock & { xs?: any[]; nx?: number; ext?: Record<string, number> };   // xs/nx/ext: older saves
  room?: string; pin?: string; pinAt?: number; rev?: number; by?: string;
  redo?: Match[]; redoWarn?: string;
}
interface SaveData { version: number; current: string; tournaments: Record<string, Tournament>; roster?: string[]; sync?: { db?: string; key?: string } }

interface Window {
  showSaveFilePicker?: (opts?: object) => Promise<FileSystemFileHandle>;
  showOpenFilePicker?: (opts?: object) => Promise<FileSystemFileHandle[]>;
  webkitAudioContext?: typeof AudioContext;
  __ytm?: object;
}

declare const __APP_VERSION__: string;   // from package.json, set at build time
declare const __APP_BUILD__: string;     // version + commit, set at build time
