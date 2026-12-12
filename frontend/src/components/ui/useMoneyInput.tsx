import { useState, type ChangeEvent, type ReactNode } from "react";
import { MONEY_HINT, readMoneyInput } from "../../lib/moneyInput";

/** Gắn vào ô số tiền: `onChange` định dạng số (hiểu "50k"), `hint` là dòng nhắc khi người dùng
 *  gõ ký tự không phải số (null khi không có gì để nhắc). Đặt `hint` ngay dưới ô.
 *
 *    const money = useMoneyInput(setAmount);
 *    <input value={amount} onChange={money.onChange} ... />
 *    {money.hint}
 */
export function useMoneyInput(onValue: (text: string) => void): {
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  hint: ReactNode;
  rejected: boolean;
} {
  const [rejected, setRejected] = useState(false);
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const r = readMoneyInput(e.target.value);
    setRejected(r.rejected);
    onValue(r.text);
  };
  const hint = rejected ? (
    <span role="status" className="text-xs font-normal text-amber-text">
      {MONEY_HINT}
    </span>
  ) : null;
  return { onChange, hint, rejected };
}
