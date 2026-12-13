"""Nhà Mình trên backend: một nhà có một chủ (ba/mẹ tạo đầu tiên) và các thành viên vào bằng mã.

- Chủ nhà mở Nhà Mình là có một nhà (`FamilyRecord`), kèm mã mời ba/mẹ thứ hai (`parent_code`).
- Mỗi con trong `data.children` có một mã riêng do backend cấp (ghi đè `invite` của frontend, vì mã
  frontend tự sinh trùng nhau giữa các nhà và đoán được).
- Tài khoản khác bấm "Mình là con" rồi nhập mã: mã của con → vai con (gắn với đúng con đó); mã ba mẹ
  → vai ba/mẹ cùng quản lý. Mỗi user ở tối đa một nhà; rời nhóm thì quay về nhà của mình.
- `data` là nguyên FamilyState của frontend (logic tiền Nhà Mình ở frontend/src/lib/family.ts).
  Chống ghi đè: ghi kèm `version`, sai version thì 409. Số tiền do `family_ledger` kiểm (sổ của
  từng con phải khớp, lịch sử chỉ thêm, vai con không tự cộng tiền / tự duyệt), sai thì 422.

Không có đường nào cho thành viên đọc UserState, giao dịch hay Quỹ của chủ nhà: chỉ có Nhà Mình.
"""

from __future__ import annotations

import hashlib
import json
import secrets
from datetime import UTC, datetime
from typing import Any

from app import family_ledger, identity
from app.models import FamilyMember, FamilyMemberView, FamilyRecord, FamilyView
from app.store.base import FamilyConflict, Store
from app.store.personas import load_persona

CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # bỏ 0/O, 1/I/L cho dễ đọc
CODE_LEN = 6
MAX_DATA_BYTES = 200_000
MAX_FAILED_JOINS = 10  # mỗi giờ, mỗi user

MSG_BAD_CODE = "Mã chưa đúng. Bạn hỏi lại ba mẹ mã trong mục Nhà Mình nha."
MSG_TOO_MANY = "Bạn nhập sai nhiều lần rồi, thử lại sau một lúc nha."
MSG_OWN_CODE = "Đây là mã trong Nhà Mình của chính bạn. Gửi mã này cho con hoặc ba/mẹ còn lại nha."
MSG_OTHER_FAMILY = "Bạn đang ở một Nhà Mình khác. Rời nhà đó trước rồi nhập mã mới nha."
MSG_ALREADY = "Bạn đã ở trong Nhà Mình này rồi."
MSG_HAS_KIDS = ("Bạn đang quản lý Nhà Mình riêng có con. Muốn vào nhà khác thì xóa các con "
                "trong Nhà Mình của bạn trước nha.")
MSG_TAKEN = "Mã này đã có người dùng rồi. Nhờ ba mẹ kiểm tra lại nha."
MSG_NOT_MEMBER = "Bạn chưa tham gia Nhà Mình của ai."
MSG_STALE = "Nhà Mình vừa được cập nhật ở máy khác. Tải lại bản mới nha."
MSG_TOO_BIG = "Dữ liệu Nhà Mình quá lớn."
MSG_BAD_DATA = "Dữ liệu Nhà Mình chưa đúng dạng."
MSG_CHILD_SCOPE = "Con chỉ sửa được phần của mình thôi nha."
MSG_REMOVE_PARENTS_ONLY = "Chỉ ba mẹ mới gỡ được thành viên khỏi nhà."
MSG_REMOVE_OWNER_ONLY = "Chỉ người tạo Nhà Mình mới gỡ được ba/mẹ cùng quản lý."
MSG_REMOVE_SELF = "Muốn rời nhà thì bạn bấm Rời Nhà Mình này nha."
MSG_NO_MEMBER = "Thành viên này không còn trong nhà nữa."
MSG_PAY_PARENTS_ONLY = "Chỉ ba mẹ mới chuyển tiền cho con được."
MSG_PAY_MISMATCH = "Khoản chuyển cho con chưa khớp, bạn tải lại Nhà Mình rồi thử lại nha."


class FamilyError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


# ---------- tiện ích ----------


def normalize_code(code: str) -> str:
    """" nm-abc 234 " → "NM-ABC234"; thiếu tiền tố thì thêm."""
    raw = "".join(code.split()).upper()
    if raw.startswith("NM-"):
        raw = raw[3:]
    elif raw.startswith("NM"):
        raw = raw[2:]
    return f"NM-{raw}"


def _new_code(store: Store) -> str:
    while True:
        code = "NM-" + "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LEN))
        if store.get_family_link(f"code#{code}") is None:
            return code


def display_name(store: Store, user_id: str) -> str:
    if identity.is_account(user_id):
        account = store.get_account(identity.username_of(user_id))
        if account and account.display_name:
            return account.display_name
        return identity.username_of(user_id)
    try:
        name = str(load_persona(identity.persona_id(user_id) or "")["name"])
        return name.split(" — ")[0].strip() or "Khách"
    except Exception:  # noqa: BLE001 — hồ sơ tự tạo / persona lạ
        return "Khách"


def member_id(user_id: str) -> str:
    return hashlib.sha256(user_id.encode("utf-8")).hexdigest()[:12]


def _children(data: dict[str, Any]) -> list[dict[str, Any]]:
    kids = data.get("children")
    return [c for c in kids if isinstance(c, dict)] if isinstance(kids, list) else []


def _child_ids(data: dict[str, Any]) -> set[str]:
    return {str(c.get("id")) for c in _children(data) if c.get("id")}


def _new_record(store: Store, owner: str) -> FamilyRecord:
    record = FamilyRecord(owner=owner, parent_code=_new_code(store))
    store.set_family_link(f"code#{record.parent_code}", owner)
    return record


def _membership(store: Store, uid: str) -> tuple[FamilyRecord | None, FamilyMember | None]:
    """Nhà uid đang ở: (nhà đã tham gia, thành viên) hoặc (nhà của mình | None, None).
    Chỉ mục trỏ tới nhà không còn uid (bị xóa con, chủ làm lại) thì tự gỡ."""
    owner = store.get_family_link(f"member#{uid}")
    if owner and owner != uid:
        record = store.get_family(owner)
        member = next((m for m in record.members if m.user_id == uid), None) if record else None
        if record and member:
            return record, member
        store.set_family_link(f"member#{uid}", None)
    return store.get_family(uid), None


def _view(store: Store, uid: str, record: FamilyRecord | None,
          member: FamilyMember | None) -> FamilyView:
    role = member.role if member else "owner"
    owner = record.owner if record else uid
    members = [FamilyMemberView(id=member_id(owner), name=display_name(store, owner),
                                role="owner", is_me=owner == uid)]
    if record:
        members += [FamilyMemberView(id=member_id(m.user_id), name=m.name, role=m.role,
                                     child_id=m.child_id, is_me=m.user_id == uid)
                    for m in record.members]
    return FamilyView(
        role=role,
        owner_name=display_name(store, owner),
        child_id=member.child_id if member else None,
        data=record.data if record and record.data else None,
        version=record.version if record else 0,
        parent_code=record.parent_code if record and role != "child" else None,
        members=members,
    )


def _assign_codes(store: Store, record: FamilyRecord, data: dict[str, Any]) -> dict[str, Any]:
    """Cấp mã cho con mới, bỏ mã của con đã xóa, ghi mã vào `invite` của từng con."""
    data = json.loads(json.dumps(data))  # bản sao, không sửa dữ liệu của request
    ids = _child_ids(data)
    for cid in [c for c in record.child_codes if c not in ids]:
        store.set_family_link(f"code#{record.child_codes.pop(cid)}", None)
    for child in _children(data):
        cid = str(child.get("id") or "")
        if not cid:
            continue
        if cid not in record.child_codes:
            record.child_codes[cid] = _new_code(store)
            store.set_family_link(f"code#{record.child_codes[cid]}", record.owner)
        child["invite"] = record.child_codes[cid]
    return data


def _check_child_scope(old: dict[str, Any], new: dict[str, Any], child_id: str) -> None:
    """Vai con không thêm / bớt con, không sửa dữ liệu của anh chị em."""
    before = {str(c.get("id")): c for c in _children(old)}
    after = {str(c.get("id")): c for c in _children(new)}
    if set(before) != set(after):
        raise FamilyError(403, MSG_CHILD_SCOPE)
    for cid, c in after.items():
        if cid != child_id and c != before[cid]:
            raise FamilyError(403, MSG_CHILD_SCOPE)


# ---------- API ----------


def get_view(store: Store, uid: str) -> FamilyView:
    record, member = _membership(store, uid)
    return _view(store, uid, record, member)


def _prepare(store: Store, uid: str, data: dict[str, Any],
             version: int) -> tuple[FamilyRecord, FamilyMember | None]:
    """Mọi phép kiểm trước khi ghi (chưa ghi gì): dạng, cỡ, version, phạm vi con, sổ tiền."""
    if not isinstance(data.get("children"), list):
        raise FamilyError(422, MSG_BAD_DATA)
    if len(json.dumps(data)) > MAX_DATA_BYTES:
        raise FamilyError(413, MSG_TOO_BIG)
    record, member = _membership(store, uid)
    if record is None:
        record = _new_record(store, uid)
    if version != record.version:
        raise FamilyError(409, MSG_STALE)
    child_id = member.child_id if member and member.role == "child" else None
    if child_id:
        _check_child_scope(record.data, data, child_id)
    try:
        family_ledger.check(record.data, data, child_id=child_id)
    except family_ledger.LedgerError as exc:
        raise FamilyError(422, exc.message) from exc
    return record, member


def _commit(store: Store, uid: str, record: FamilyRecord, member: FamilyMember | None,
            data: dict[str, Any]) -> FamilyView:
    expected = record.version
    record.data = _assign_codes(store, record, data)
    record.version += 1
    # Con bị xóa: tài khoản gắn với con đó rời nhà (chỉ mục tự gỡ ở lần đọc sau).
    ids = _child_ids(record.data)
    record.members = [m for m in record.members if m.role == "parent" or m.child_id in ids]
    try:
        store.put_family(record, expected)
    except FamilyConflict as exc:
        raise FamilyError(409, MSG_STALE) from exc
    return _view(store, uid, record, member if member in record.members else None)


def save(store: Store, uid: str, data: dict[str, Any], version: int) -> FamilyView:
    """Ghi FamilyState vào nhà uid đang ở. Sai version → 409 (frontend tải bản mới rồi áp lại
    thay đổi)."""
    record, member = _prepare(store, uid, data, version)
    return _commit(store, uid, record, member, data)


# ---------- ba mẹ chuyển tiền cho con (POST …/family/pay) ----------


class PayDraft:
    """Bản Nhà Mình đã kiểm, chờ khoản trừ Quỹ của ba mẹ được tính xong mới ghi."""

    def __init__(self, record: FamilyRecord, member: FamilyMember | None, data: dict[str, Any],
                 entry: dict[str, Any], child_name: str) -> None:
        self.record = record
        self.member = member
        self.data = data
        self.entry = entry
        self.child_name = child_name


def pay_prepare(store: Store, uid: str, data: dict[str, Any], version: int, child_id: str,
                incoming_id: str, amount: int) -> PayDraft:
    """Kiểm bản Nhà Mình đi kèm một khoản ba mẹ chuyển cho con: người gửi là ba/mẹ, bản mới có
    đúng một khoản nhận mới `incoming_id` của con đó, từ "Ba mẹ", đúng số tiền. Chưa ghi gì."""
    record, member = _prepare(store, uid, data, version)
    if member is not None and member.role == "child":
        raise FamilyError(403, MSG_PAY_PARENTS_ONLY)
    data = json.loads(json.dumps(data))  # bản sao: sẽ gắn dấu đã trả vào khoản nhận
    child = next((c for c in _children(data) if str(c.get("id")) == child_id), None)
    if child is None:
        raise FamilyError(422, MSG_PAY_MISMATCH)
    before = next((c for c in _children(record.data) if str(c.get("id")) == child_id), {})
    old_ids = {str(m.get("id")) for m in family_ledger.incoming(before)}
    entry = next((m for m in family_ledger.incoming(child)
                  if str(m.get("id")) == incoming_id), None)
    if (entry is None or incoming_id in old_ids or entry.get("from") != family_ledger.PARENT_FROM
            or entry.get("amount") != amount):
        raise FamilyError(422, MSG_PAY_MISMATCH)
    return PayDraft(record, member, data, entry, str(child.get("name") or "con"))


def pay_commit(store: Store, uid: str, draft: PayDraft, payment_id: str) -> FamilyView:
    """Ghi bản Nhà Mình, khoản nhận gắn `paid` = id giao dịch trừ Quỹ của ba mẹ. 409 nếu nhà vừa
    được ghi ở máy khác (khi đó nơi gọi chưa ghi khoản trừ Quỹ, nên không mất tiền)."""
    draft.entry["paid"] = payment_id
    return _commit(store, uid, draft.record, draft.member, draft.data)


def _count_failure(store: Store, uid: str) -> None:
    hour = datetime.now(UTC).strftime("%Y%m%d%H")
    key = f"joinfail#{uid}#{hour}"
    fails = int(store.get_family_link(key) or 0) + 1
    store.set_family_link(key, str(fails))
    if fails >= MAX_FAILED_JOINS:
        raise FamilyError(429, MSG_TOO_MANY)


def join(store: Store, uid: str, code: str) -> FamilyView:
    """Vào nhà của người khác bằng mã: mã của con → vai con; mã ba mẹ → vai ba/mẹ cùng quản lý."""
    hour = datetime.now(UTC).strftime("%Y%m%d%H")
    if int(store.get_family_link(f"joinfail#{uid}#{hour}") or 0) >= MAX_FAILED_JOINS:
        raise FamilyError(429, MSG_TOO_MANY)
    code = normalize_code(code)
    for _ in range(3):  # ghi đụng nhau với chủ nhà thì đọc lại rồi thử tiếp
        owner = store.get_family_link(f"code#{code}")
        record = store.get_family(owner) if owner else None
        codes = record.child_codes if record else {}
        child_id = next((c for c, k in codes.items() if k == code), None)
        if record is None or (code != record.parent_code and child_id is None):
            _count_failure(store, uid)
            raise FamilyError(404, MSG_BAD_CODE)
        if record.owner == uid:
            raise FamilyError(409, MSG_OWN_CODE)
        current, member = _membership(store, uid)
        if member is not None:
            raise FamilyError(409, MSG_ALREADY if current and current.owner == record.owner
                              else MSG_OTHER_FAMILY)
        if current and _children(current.data):
            raise FamilyError(409, MSG_HAS_KIDS)
        if child_id and any(m.child_id == child_id for m in record.members):
            raise FamilyError(409, MSG_TAKEN)
        new = FamilyMember(user_id=uid, role="child" if child_id else "parent", child_id=child_id,
                           name=display_name(store, uid), joined_at=datetime.now(UTC))
        expected = record.version
        record.members.append(new)
        record.version += 1
        try:
            store.put_family(record, expected)
        except FamilyConflict:
            continue
        store.set_family_link(f"member#{uid}", record.owner)
        return _view(store, uid, record, new)
    raise FamilyError(409, MSG_STALE)


def leave(store: Store, uid: str) -> FamilyView:
    """Rời nhà đã tham gia, quay về Nhà Mình của mình. Dữ liệu của con trong nhà cũ vẫn ở đó."""
    for _ in range(3):
        record, member = _membership(store, uid)
        if member is None or record is None:
            raise FamilyError(409, MSG_NOT_MEMBER)
        expected = record.version
        record.members = [m for m in record.members if m.user_id != uid]
        record.version += 1
        try:
            store.put_family(record, expected)
        except FamilyConflict:
            continue
        store.set_family_link(f"member#{uid}", None)
        return get_view(store, uid)
    raise FamilyError(409, MSG_STALE)


def remove(store: Store, uid: str, target_id: str) -> FamilyView:
    """Ba mẹ gỡ một tài khoản khỏi nhà (VD người vào nhầm mã). Dữ liệu của con vẫn giữ nguyên;
    gỡ vai con thì con đó được cấp mã mới để mã cũ không dùng lại được. Chỉ chủ nhà gỡ được ba/mẹ
    cùng quản lý."""
    for _ in range(3):
        record, me = _membership(store, uid)
        if record is None:
            raise FamilyError(404, MSG_NO_MEMBER)
        if me is not None and me.role == "child":
            raise FamilyError(403, MSG_REMOVE_PARENTS_ONLY)
        if target_id == member_id(uid):
            raise FamilyError(409, MSG_REMOVE_SELF)
        target = next((m for m in record.members if member_id(m.user_id) == target_id), None)
        if target is None:
            raise FamilyError(404, MSG_NO_MEMBER)
        if target.role == "parent" and me is not None:
            raise FamilyError(403, MSG_REMOVE_OWNER_ONLY)
        expected = record.version
        record.members = [m for m in record.members if m is not target]
        old_code = None
        if target.child_id and target.child_id in record.child_codes:
            old_code = record.child_codes[target.child_id]
            record.child_codes[target.child_id] = _new_code(store)
            store.set_family_link(f"code#{record.child_codes[target.child_id]}", record.owner)
            record.data = _assign_codes(store, record, record.data)
        record.version += 1
        try:
            store.put_family(record, expected)
        except FamilyConflict:
            continue
        if old_code:
            store.set_family_link(f"code#{old_code}", None)
        store.set_family_link(f"member#{target.user_id}", None)
        return _view(store, uid, record, me)
    raise FamilyError(409, MSG_STALE)
