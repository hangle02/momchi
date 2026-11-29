"""/api/auth/*: đăng ký, đăng nhập, đăng xuất, tài khoản hiện tại, trả lời câu hỏi hồ sơ
(spec accounts §2.5). Token gửi qua `Authorization: Bearer <token>`, không cookie."""

from __future__ import annotations

import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Header, HTTPException, Response

from app import auth, identity
from app.models import AccountView, AuthResult, LoginRequest, ProfileSpec, SignupRequest
from app.state import load_state, reset_state
from app.store import get_store

router = APIRouter(prefix="/auth")

Authorization = Annotated[str | None, Header()]

MSG_HAS_PLAN = "Bạn đã có kế hoạch. Muốn làm lại thì vào Bắt đầu lại nha."
MSG_REAL_ONLY = "Chỉ tài khoản thật mới trả lời câu hỏi hồ sơ được nha."


def _http(exc: auth.AuthError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail=exc.message)


@router.post("/signup", status_code=201)
def signup(body: SignupRequest) -> AuthResult:
    try:
        return auth.signup(get_store(), body.username, body.password, body.display_name)
    except auth.AuthError as exc:
        raise _http(exc) from exc


@router.post("/login")
def login(body: LoginRequest) -> AuthResult:
    try:
        return auth.login(get_store(), body.username, body.password)
    except auth.AuthError as exc:
        raise _http(exc) from exc


@router.post("/logout", status_code=204)
def logout(authorization: Authorization = None) -> Response:
    try:
        auth.logout(get_store(), authorization)
    except auth.AuthError as exc:
        raise _http(exc) from exc
    return Response(status_code=204)


@router.get("/me")
def me(authorization: Authorization = None) -> AccountView:
    store = get_store()
    try:
        return auth.view_for(store, auth.session_for(store, authorization))
    except auth.AuthError as exc:
        raise _http(exc) from exc


@router.put("/me/profile")
def set_profile(spec: ProfileSpec, authorization: Authorization = None) -> AccountView:
    """Gán câu trả lời (seed ngẫu nhiên phía server) → lịch sử giả lập 6 tháng kết thúc hôm qua,
    rồi đặt lại dữ liệu của tài khoản (ví = profile.balance, hôm nay = ngày thật). 409 nếu kế
    hoạch đã duyệt."""
    store = get_store()
    try:
        session = auth.session_for(store, authorization)
    except auth.AuthError as exc:
        raise _http(exc) from exc
    if auth.is_demo(session.username):
        raise HTTPException(status_code=403, detail=MSG_REAL_ONLY)
    account = store.get_account(session.username)
    if account is None:
        raise HTTPException(status_code=401, detail=auth.MSG_EXPIRED)
    uid = identity.account_user_id(account.username)
    if store.get_state(uid) is not None and load_state(store, uid).plan_approved:
        raise HTTPException(status_code=409, detail=MSG_HAS_PLAN)
    profile = spec.model_copy(update={"seed": secrets.randbelow(1_000_000)})
    history_end = identity.today_vn() - timedelta(days=1)
    # Chỉ ghi hồ sơ, không ghi đè cả tài khoản (bộ đếm đăng nhập đổi song song được).
    store.set_account_profile(account.username, profile, history_end)
    account = account.model_copy(update={"profile": profile, "history_end": history_end})
    reset_state(store, uid)
    return auth.account_view(account)
