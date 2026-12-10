/** One outline icon set for Momchi (24 viewBox, 1.6 stroke, round caps). Replaces every emoji in the UI.
 *  Icons are decorative by default (aria-hidden); give a `title` when an icon stands alone. */
import type { SVGProps } from "react";

export type IconName =
  | "house"
  | "bowl"
  | "scooter"
  | "ticket"
  | "bottle"
  | "shield"
  | "sprout"
  | "flag"
  | "wallet"
  | "funds"
  | "chat"
  | "permissions"
  | "lifebuoy"
  | "siren"
  | "calendar"
  | "refresh"
  | "pause"
  | "play"
  | "chevron-right"
  | "chevron-down"
  | "check"
  | "alert"
  | "heart"
  | "undo"
  | "swap"
  | "swap-vertical"
  | "close"
  | "menu"
  | "more"
  | "send"
  | "copy"
  | "lock"
  | "bag"
  | "receipt"
  | "book"
  | "medical"
  | "wrench"
  | "box"
  | "coins"
  | "trend"
  | "list"
  | "sparkle"
  | "user"
  | "clock"
  | "inbox"
  | "arrow-right"
  | "plus"
  | "minus"
  | "tv"
  | "split"
  | "image"
  | "sliders"
  | "plus-circle"
  | "star"
  | "qr"
  | "cash"
  | "family"
  | "bill"
  | "piggy"
  | "money-bag"
  | "bolt"
  | "sweep"
  | "repay";

const PATHS: Record<IconName, string> = {
  house: "M4 11.5 12 5l8 6.5M6.5 10v9h11v-9M10 19v-5h4v5",
  bowl: "M4 11h16a8 8 0 0 1-16 0ZM9 19h6M9 4c0 1.5 1.2 1.5 1.2 3S9 8.5 9 10M13.5 4c0 1.5 1.2 1.5 1.2 3s-1.2 1.5-1.2 3",
  scooter:
    "M6.5 18.5a2 2 0 1 0 0-.01M17.5 18.5a2 2 0 1 0 0-.01M8.5 18.5h7l2-7h-3M14 5h2l1.5 6.5M4 13h6l1.5 3",
  ticket: "M4 8a2 2 0 0 0 2-2h12a2 2 0 0 0 2 2v8a2 2 0 0 0-2 2H6a2 2 0 0 0-2-2ZM14 6v12",
  bottle: "M10 3h4v3l1.5 2v11a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2V8L10 6ZM8.5 12h7",
  shield: "M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6Z",
  sprout: "M12 20v-8M12 12c0-4-3-6-7-6 0 4 3 6 7 6ZM12 14c0-3.5 2.5-5.5 6.5-5.5 0 3.5-2.5 5.5-6.5 5.5Z",
  flag: "M6 21V4M6 4h11l-2 4 2 4H6",
  wallet: "M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3M4 7.5V17a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H6.5A2.5 2.5 0 0 1 4 7.5ZM16 13.5h1.5",
  funds: "M4 9h16v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1ZM6 9V6h12v3M9 13h6",
  chat: "M5 5h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8l-5 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z",
  permissions: "M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6ZM9 12l2 2 4-4",
  lifebuoy:
    "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM6.4 6.4l3.5 3.5M14.1 14.1l3.5 3.5M17.6 6.4l-3.5 3.5M9.9 14.1l-3.5 3.5",
  siren: "M7 18v-5a5 5 0 0 1 10 0v5M5 18h14v2.5H5ZM12 11.5v3M12 3v2M5.3 6.3l1.4 1.4M18.7 6.3l-1.4 1.4",
  calendar: "M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1ZM4 10h16M8 4v4M16 4v4",
  refresh: "M19 12a7 7 0 1 1-2.1-5M19 4v4h-4",
  pause: "M9 6v12M15 6v12",
  play: "M8 5.5v13l11-6.5Z",
  "chevron-right": "M10 6l6 6-6 6",
  "chevron-down": "M6 10l6 6 6-6",
  check: "M5 12.5 10 17 19 7",
  alert: "M12 4 3 19h18ZM12 10v4M12 16.5v.5",
  heart: "M12 19s-7-4.4-7-9.5A3.8 3.8 0 0 1 12 7a3.8 3.8 0 0 1 7 2.5C19 14.6 12 19 12 19Z",
  undo: "M9 7 5 11l4 4M5 11h9a5 5 0 0 1 0 10h-2",
  swap: "M7 7h12l-3-3M17 17H5l3 3",
  "swap-vertical": "M8 20V4L4 8M16 4v16l4-4",
  close: "M6 6l12 12M18 6 6 18",
  menu: "M4 7h16M4 12h16M4 17h16",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  send: "M4 12 20 4l-6 16-3-7Z",
  copy: "M9 9h10v10H9ZM5 15V5h10",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6Z",
  bag: "M6 8h12l-1 12H7ZM9 8V7a3 3 0 0 1 6 0v1",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2ZM9 8h6M9 12h6M9 16h3",
  book: "M5 5a2 2 0 0 1 2-2h12v16H7a2 2 0 0 0-2 2ZM5 5v16",
  medical: "M12 6v12M6 12h12",
  wrench: "M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-3-3Z",
  box: "M4 8 12 4l8 4v8l-8 4-8-4ZM4 8l8 4 8-4M12 12v8",
  coins: "M9 8a5 2 0 1 0 0-.01M4 8v4c0 1.1 2.2 2 5 2s5-.9 5-2V8M10 14v2c0 1.1 2.2 2 5 2s5-.9 5-2v-4c0-1.1-2.2-2-5-2",
  trend: "M4 17l5-5 4 4 7-7M15 9h5v5",
  list: "M9 7h11M9 12h11M9 17h11M5 7h.01M5 12h.01M5 17h.01",
  sparkle: "M12 4l1.8 4.7L18.5 10l-4.7 1.8L12 16.5l-1.8-4.7L5.5 10l4.7-1.3Z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 20a7 7 0 0 1 14 0",
  clock: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8v4l3 2",
  inbox: "M4 13l2-7h12l2 7v6H4ZM4 13h5l1 2h4l1-2h5",
  "arrow-right": "M5 12h14M13 6l6 6-6 6",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  tv: "M4 7h16v11H4ZM9 21h6M9 3l3 4 3-4",
  split: "M12 20v-6M12 14 6 8M12 14l6-6M6 8V4M18 8V4",
  image: "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2ZM4 16l4.5-4.5a1.5 1.5 0 0 1 2.1 0L15 16M13.5 14l1.8-1.8a1.5 1.5 0 0 1 2.1 0L20 14.8M9 9.5h.01",
  sliders: "M4 7h10M18 7h2M14 5v4M4 12h4M12 12h8M8 10v4M4 17h12M20 17h0M16 15v4",
  "plus-circle": "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 8v8M8 12h8",
  star: "M12 3.5l2.5 5.1 5.6.8-4.1 4 1 5.6-5-2.6-5 2.6 1-5.6-4.1-4 5.6-.8Z",
  qr: "M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h2.5v2.5H14ZM17.5 17.5H20V20h-2.5ZM14 20h1.5M20 14v1.5",
  cash: "M3 7h18v10H3ZM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM6.5 10v4M17.5 10v4",
  family: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 20a6 6 0 0 1 12 0M16.5 12a2.5 2.5 0 1 0 0-5M16 14.6a5 5 0 0 1 5 5.4",
  // Hóa đơn / thanh toán: tờ giấy gập góc có dòng chữ (khác "receipt" là biên lai cắt răng cưa).
  bill: "M7 3h8l4 4v14H7ZM15 3v4h4M10 12h6M10 16h6",
  // Quỹ Dự phòng nhận tiền thừa / Sinh lời: heo đất có khe bỏ tiền.
  piggy:
    "M4.5 11.5c0-3 3-5.5 7-5.5h3.5c1 0 1.8.4 2.5 1l2-.5v3.3l-1 .9c-.3 1.4-1 2.6-2 3.4V19h-2.5v-1.5h-4V19H7v-3.4c-1.6-1-2.5-2.5-2.5-4.1ZM15.5 10h.01M9.5 9h3",
  // Thu nhập chính (lương, tiền về chắc chắn): túi tiền.
  "money-bag":
    "M9 4h6l-1.5 3h-3ZM10.5 7C7 9 5.5 12 5.5 15a5 5 0 0 0 5 5h3a5 5 0 0 0 5-5c0-3-1.5-6-5-8M12 11v7M10 13.2h3a1.1 1.1 0 0 1 0 2.2h-2a1.1 1.1 0 0 0 0 2.2h3",
  // Thu nhập thêm / khoản không đều: tia chớp.
  bolt: "M13 3 5 13.5h6L10 21l8-10.5h-6Z",
  // Cất tiền thừa: cây chổi quét.
  sweep: "M18.5 4 12.5 11.5M8 11.5h9l1 1-2 8H6l-1-8ZM9.5 15.5l-.5 4M13 15.5v4",
  // Trả lại Quỹ đã mượn: mũi tên quay về mốc.
  repay: "M19 12H7M11 8l-4 4 4 4M19 6v12",
};

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "name"> {
  name: IconName;
  size?: number;
  /** Accessible name when the icon stands alone; omit for decorative icons. */
  title?: string;
}

export default function Icon({ name, size = 16, title, className = "", ...rest }: IconProps) {
  const filled = name === "more" || name === "play";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === "play" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={filled && name === "more" ? 2.6 : 1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
