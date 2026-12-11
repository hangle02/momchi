"""Tạo (hoặc cập nhật) tài khoản thật có lịch sử nhập từ Quản lý chi tiêu MoMo.

    cd backend && STORE_BACKEND=file uv run python ../scripts/import_qltc.py \
        data/imports/phong_qltc.json --password <mật khẩu>

Chạy lại an toàn: tài khoản đã có thì giữ mật khẩu, ghi đè lịch sử nhập + hồ sơ và đặt lại dữ liệu
phiên (ví = profile.balance, kế hoạch chưa duyệt). Chỉ dùng cho store local (file/memory); không
chạy với DynamoDB khi chưa hỏi đội.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app import auth, identity  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.models import ProfileSpec  # noqa: E402
from app.state import reset_state  # noqa: E402
from app.store import get_store  # noqa: E402
from app.store.qltc import history_from_qltc  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("data", type=Path, help="file JSON trong backend/data/imports/")
    ap.add_argument("--password", help="mật khẩu khi tạo mới (bỏ qua nếu tài khoản đã có)")
    args = ap.parse_args()

    if get_settings().store_backend == "dynamodb":
        print("Không chạy với DynamoDB: đặt STORE_BACKEND=file.", file=sys.stderr)
        return 2
    data = json.loads(args.data.read_text("utf-8"))
    store = get_store()
    username = auth.normalize_username(data["username"])
    if store.get_account(username) is None:
        if not args.password:
            print("Tài khoản chưa có: cần --password.", file=sys.stderr)
            return 2
        auth.signup(store, username, args.password, data.get("display_name"))

    history = history_from_qltc(data)
    profile = ProfileSpec.model_validate(data["profile"])
    account = store.get_account(username)
    account = account.model_copy(update={
        "profile": profile, "history_end": max(t.date for t in history),
        "imported_history": history})
    store.save_account(account)
    uid = identity.account_user_id(username)
    reset_state(store, uid)

    spend = sum(t.amount for t in history if t.direction == "out")
    print(f"Tài khoản {username}: {len(history)} giao dịch "
          f"({history[0].date:%d/%m/%Y}–{history[-1].date:%d/%m/%Y}), tổng chi {spend:,}đ, "
          f"ví {profile.balance:,}đ.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
