export type Mode = 'drive' | 'transit' | 'walk'

export type Day = { id: string; date: string; title: string; city: string; startMin: number; mode: Mode }

/** 照片只記網址和出處。page 是照片出自哪一頁，by 是作者或網站 */
export type Photo = { src: string; page: string; by: string }

/** place 地點、flight 航班、ride 其他交通、ticket 票券、todo 待辦、memo 備註、stay 住宿 */
export type Kind = 'place' | 'flight' | 'ride' | 'ticket' | 'todo' | 'memo' | 'stay'

export type Meals = 'none' | 'breakfast' | 'dinner' | 'both'
/** 住宿的資料。入住日是 dayId，入住時間是 fixedMin。site 是在哪裡訂的，booker 是誰訂的（成員編號），alt 是當地名稱（給司機看、查地圖用）。meals、paid 是 null 表示還沒確認 */
export type Stay = { nights: number; outMin: number | null; meals: Meals | null; paid: boolean | null; site: string; booker: string | null; alt: string }
/** 航班。起飛是 fixedMin，加上 stayMin 是抵達，都是當地時間。who 是誰搭（成員編號），空的表示全部的人 */
export type Flight = { no: string; from: string; to: string; code: string; who: string[] }

export type Stop = {
  id: string
  dayId: string
  rank: string
  name: string
  placeId: string | null
  stayMin: number
  fixedMin: number | null
  sticker: string
  note: string
  /** 蓋過章了。舊版存在手機裡的行程沒有這一欄 */
  stamped?: boolean
  /** 地圖上的位置，還沒找到時是 null。由 placeStop 存，不是操作的一部分 */
  lat?: number | null
  lon?: number | null
  /** 位置是自己標的 */
  pinned?: boolean
  /** 舊版存在手機裡的行程沒有這幾欄；沒有種類就是地點 */
  kind?: Kind
  /** 住宿才有 */
  stay?: Stay | null
  /** 航班才有 */
  flight?: Flight | null
  photo?: Photo | null
  deleted: boolean
}

export type Leg = { fromStop: string; toStop: string; mode: Mode; minutes: number | null }

/** face 是大頭貼的編號：家人在每趟旅程都是同一個，客人只屬於一趟 */
export type Member = { id: string; name: string; guest: boolean; face: string; seq: number; avatarRev: number }

/** 想去的地方。stopId 是排進行程後的地點，那個地點被刪掉就算還沒排。likes 是按愛心的成員，先按的在前 */
export type Wish = { id: string; name: string; memberId: string; lat: number | null; lon: number | null; pinned: boolean; stopId: string | null; likes: string[] }

export type Currency = 'TWD' | 'JPY' | 'KRW' | 'HKD' | 'CNY' | 'SGD' | 'MYR' | 'THB' | 'VND' | 'AUD' | 'GBP' | 'EUR' | 'USD'

/** 吃的、交通、住宿、門票玩樂、買東西、其他 */
export type CostKind = 'food' | 'move' | 'stay' | 'fun' | 'shop' | 'other'

/**
 * 一筆帳。rate 是記的時候 1 單位等於幾元台幣；payer 先付，split 的人平分；date 是 null 表示出發前。
 * repay 是還錢：payer 給 split 的那一個人。memberId 是誰記的。沒有 kind 的是加分類之前記的，用 guessKind 推
 */
export type Cost = { id: string; name: string; amount: number; currency: Currency; rate: number; payer: string; split: string[]; date: string | null; repay: boolean; kind?: CostKind; memberId: string }

/** 打包清單的一樣東西 */
export type PackItem = { id: string; memberId: string; name: string; done: boolean }

export type StopPatch = Partial<Pick<Stop, 'name' | 'placeId' | 'stayMin' | 'fixedMin' | 'sticker' | 'note' | 'stamped' | 'stay' | 'flight' | 'photo'>>
export type DayPatch = Partial<Pick<Day, 'title' | 'city' | 'startMin' | 'mode'>>
export type TripPatch = Partial<Pick<Trip, 'name' | 'startDate' | 'endDate' | 'tz' | 'place' | 'country' | 'album' | 'upload'>>
/** 改日期時地點跟著誰：order 第 1 天還是第 1 天；dates 留在原本的日期 */
export type Keep = 'order' | 'dates'

/** 行程的修改，會列在「最近修改」 */
export type TripOp =
  /** at 是加入時就選好的位置；wish 是從想去清單的哪一個排進來的 */
  | { t: 'stop.add'; stop: Omit<Stop, 'deleted' | 'lat' | 'lon' | 'pinned' | 'photo'>; at?: At; wish?: string }
  | { t: 'stop.update'; id: string; patch: StopPatch }
  | { t: 'stop.move'; id: string; dayId: string; rank: string }
  | { t: 'stop.remove'; id: string }
  | { t: 'stop.restore'; id: string }
  | { t: 'day.update'; id: string; patch: DayPatch }
  | { t: 'leg.set'; fromStop: string; toStop: string; mode: Mode; minutes: number | null }
  /** 改日期時四個都要給；was 是改之前看到的日期，家人先改過就不套用 */
  | { t: 'trip.update'; patch: TripPatch; keep?: Keep; was?: Pick<Trip, 'startDate' | 'endDate'> }

/** 打包清單的修改：只能改自己的，不列在「最近修改」 */
export type PackOp =
  | { t: 'pack.add'; id: string; name: string }
  | { t: 'pack.set'; id: string; done: boolean }
  | { t: 'pack.remove'; id: string }

/** 想去清單的修改，不列在「最近修改」。加的人自動按愛心；只有加的人和家人能拿掉 */
export type WishOp =
  | { t: 'wish.add'; id: string; name: string; at?: At }
  | { t: 'wish.like'; id: string; on: boolean }
  | { t: 'wish.remove'; id: string }

/** 帳目的修改，不列在「最近修改」。改和刪只有記的人和家人可以 */
export type CostOp =
  | ({ t: 'cost.add' } & Omit<Cost, 'memberId'>)
  | ({ t: 'cost.edit' } & Omit<Cost, 'memberId'>)
  | { t: 'cost.remove'; id: string }

/** 地圖上的位置。pinned：自己對準的，或同名的有好幾個，Google 地圖要用座標打開才不會跑錯 */
export type At = { lat: number; lon: number; pinned: boolean }

export type Op = TripOp | PackOp | WishOp | CostOp

export type Change = {
  id: string
  rev: number
  memberId: string
  /** 已移除的成員不在名單上，但紀錄仍要顯示名字 */
  memberName: string
  at: string
  op: TripOp
  /** 修改當時的地點或日期名稱 */
  label: string
  /** stop.move 才有意義：只是在同一天換順序 */
  sameDay: boolean
  undone: boolean
  undoOf: string | null
}

/** place 是家人自己寫的「去哪裡」，舊的旅程是空的；當地時間看 tz。country 是哪幾國（兩碼，用空格隔開），空的由 flagsOf 推。album 是共用相簿的連結，upload 是往綠聯相簿加照片的連結 */
export type Trip = { id: string; name: string; startDate: string; endDate: string; tz: string; place?: string; country?: string; album?: string; upload?: string; rev: number }

export type Snapshot = {
  trip: Trip
  me: string
  days: Day[]
  stops: Stop[]
  legs: Leg[]
  members: Member[]
  /** 這趟沒有去的家人；一樣能看能改。只有家人看得到 */
  away?: Member[]
  /** 目前使用的人是家人，不是客人 */
  family?: boolean
  /** 依加入順序。舊版存在手機裡的行程沒有這一欄 */
  packs?: PackItem[]
  /** 依加入順序，排好的也在裡面。舊版存在手機裡的行程沒有這一欄 */
  wishes?: Wish[]
  /** 依記的順序。舊版存在手機裡的行程沒有這兩欄 */
  costs?: Cost[]
  /** 帳上有、但不在 members 和 away 裡的人，只用來顯示名字 */
  others?: Member[]
  /** 新到舊，最多 50 筆 */
  changes: Change[]
}
