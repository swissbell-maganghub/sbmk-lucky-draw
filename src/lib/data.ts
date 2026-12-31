import { DEFAULT_EXCLUDED_ROOMS, recomputeRoomStatuses, type RoomEntry } from "./room-rules";
import { EXCEL_ALL_GUEST_ROOMS } from "./excel-rooms";

export type { RoomEntry, RoomStatus, WinnerRecord, ExclusionRule, ExclusionGroup } from "./room-rules";
export { DEFAULT_EXCLUDED_ROOMS } from "./room-rules";
export { EXCEL_OCCUPIED_ROOMS, EXCEL_PENDING_CI_ROOMS, EXCEL_ALL_GUEST_ROOMS } from "./excel-rooms";

export type StageViewState = "standby" | "showcase" | "rolling" | "winner";
export type PrizeSession = 1 | 2 | 3;

export interface PrizeItem {
  id: string;
  name: string;
  session: PrizeSession;
  quota: number;
  remaining: number;
  image?: string;
  svgKey?: "motor" | "tv" | "phone" | "voucher";
  /** Short specs, shown on stage and in the winners list. */
  detail?: string;
}

/** Prizes are named "Product - Brand"; brand is undefined when there is none. */
export function splitPrizeName(name: string): [title: string, brand?: string] {
  const [title, brand] = name.split(/\s+-\s+(?=[^-]*$)/);
  return [title, brand];
}

export const PRIZE_SESSIONS: Array<{ id: PrizeSession; label: string; time: string }> = [
  { id: 1, label: "Session 1", time: "21.15 - 21.35" },
  { id: 2, label: "Session 2", time: "22.20 - 22.45" },
  { id: 3, label: "Session 3", time: "22.50 - 23.10" },
];

export const INITIAL_PRIZES: PrizeItem[] = [
  // DOORPRIZE 1 (21.15 - 21.35)
  {
    id: "dp1-dispenser",
    name: "Water Dispenser",
    session: 1,
    quota: 1,
    remaining: 1,
    image: "/images/prizes/dispenser.png",
  },
  {
    id: "dp1-kompor-rinnai",
    name: "2-Burner Gas Stove - Rinnai",
    session: 1,
    quota: 1,
    remaining: 1,
    image: "/images/prizes/kompor-gas-rinnai.png",
  },
  {
    id: "dp1-kipas-angin",
    name: "Standing Fan - Okayama",
    session: 1,
    quota: 1,
    remaining: 1,
    image: "/images/prizes/kipas-angin-okayama.png",
  },
  {
    id: "dp1-hair-dryer",
    name: "Hair Dryer - Xiaomi",
    session: 1,
    quota: 1,
    remaining: 1,
    image: "/images/prizes/hair-dryer-xiaomi.png",
  },

  // DOORPRIZE 2 (22.20 - 22.45)
  {
    id: "dp2-rice-cooker",
    name: "Rice Cooker - Philips",
    session: 2,
    quota: 1,
    remaining: 1,
    image: "/images/prizes/rice-cooker-philips.png",
  },
  {
    id: "dp2-air-fryer",
    name: "Air Fryer - Samono",
    session: 2,
    quota: 1,
    remaining: 1,
    image: "/images/prizes/air-fryer-samono.png",
  },
  {
    id: "dp2-chopper",
    name: "Food Chopper - Cosmos",
    session: 2,
    quota: 1,
    remaining: 1,
    image: "/images/prizes/chopper-cosmos-fp32.png",
  },
  {
    id: "dp2-microwave",
    name: "Microwave Oven 20L - Mito",
    session: 2,
    quota: 1,
    remaining: 1,
    image: "/images/prizes/microwave-mito-20l.png",
  },

  // DOORPRIZE 3 (22.50 - 23.10)
  {
    id: "dp3-tv-hisense",
    name: '50" Smart TV - Hisense',
    session: 3,
    quota: 1,
    remaining: 1,
    image: "/images/prizes/tv-hisense-qled.png",
  },
  {
    id: "dp3-mixer-samono",
    name: "Stand Mixer - Samono",
    session: 3,
    quota: 1,
    remaining: 1,
    image: "/images/prizes/stand-mixer-samono.png",
  },
  {
    id: "dp3-kulkas-portable",
    name: "Mini Portable Fridge - GEA",
    session: 3,
    quota: 1,
    remaining: 1,
    image: "/images/prizes/kulkas-mini-gea.png",
  },
  {
    id: "dp3-voucher-business-suite",
    name: "Business Suite Room Voucher",
    session: 3,
    quota: 1,
    remaining: 1,
    svgKey: "voucher",
  },
];

// Default rooms loaded from Swiss-Belhotel Waterfront Makassar Room Status Report (30-Dec-2026)
// 181 Occupied + 46 Pending C/I = 227 rooms (14 excluded -> 213 eligible)
export const SAMPLE_ROOMS: RoomEntry[] = recomputeRoomStatuses(
  EXCEL_ALL_GUEST_ROOMS.map((roomNo) => ({ roomNo, status: "ELIGIBLE" as const })),
  DEFAULT_EXCLUDED_ROOMS,
  []
);
