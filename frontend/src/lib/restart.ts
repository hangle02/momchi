import { clearActivity } from "./activity";
import { api } from "./api";
import { clearApproved } from "./onboarding";
import { clearDraft } from "./planDraft";
import type { UserState } from "./types";
import { setUserState } from "./userState";

export const RESTART_FAILED = "Momchi chưa bắt đầu lại được, bạn thử lại giúp nha.";

/** "Bắt đầu lại" của tài khoản thật: xóa dữ liệu phía server (giữ tài khoản + câu trả lời) rồi bỏ
 *  mọi thứ trình duyệt còn nhớ về lần trước (hoạt động, bản nháp, kế hoạch đã duyệt). Sau đó
 *  người gọi chuyển tới `/start`. */
export async function restartAccount(user: string): Promise<UserState> {
  const s = await api.reset(user);
  clearActivity(user);
  clearDraft(user);
  clearApproved(user);
  setUserState(user, s);
  return s;
}
