import { createContext, useContext } from "react";
import type { PayFn } from "../../lib/familyStore";

/* `pay` của useFamily cho các form chuyển tiền của ba mẹ (gửi chút tiền, thưởng việc nhà, góp vào
 * mục tiêu) mà không phải truyền qua từng tầng. Không có Provider (VD test render rời) thì null:
 * form cộng thẳng cho con như bản thử. */
export const FamilyPayContext = createContext<PayFn | null>(null);

export const useFamilyPay = () => useContext(FamilyPayContext);
