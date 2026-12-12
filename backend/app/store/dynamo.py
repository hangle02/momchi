"""Store DynamoDB (deploy). Single-table, cùng interface với memory.py.

Khóa: pk = "user#<user_id>", sk = "<loại>#<id>":
- state#current        trạng thái UserState
- tx#<tx_id>           giao dịch phát sinh trong phiên (lịch sử persona đọc từ file, không lưu)
- proposal#<id>        Lời dặn
- action#<id>          Nhật ký vun vén
- chat#<ns>            một tin nhắn Hỏi Momchi (ns = thời điểm ghi, giữ thứ tự)
- usage#<YYYY-MM-DD>   số lần gọi LLM trong ngày: thuộc tính số `calls` (ADD nguyên tử)
Mỗi item: `data` (JSON của model), `seq` (ns, giữ thứ tự ghi lần đầu), `ttl` (epoch giây,
bảng bật TTL trên thuộc tính này để phiên demo cũ tự xóa). Dữ liệu của tài khoản thật
(`user_id` "acct:…") lưu lâu dài: không gắn `ttl`.

Tài khoản & phiên đăng nhập (spec accounts):
- pk = "account#<username>", sk = "profile"   Account (không TTL). Bộ đếm đăng nhập là thuộc tính
  riêng `failed_logins` (số, ADD nguyên tử) và `locked_until` (ISO, "" = không khóa), tách khỏi
  `data`: đăng nhập chỉ đụng hai thuộc tính này nên không ghi đè hồ sơ vừa lưu, và ngược lại.
- pk = "auth#<sha256 token>", sk = "session"   AuthSession, `ttl` = expires_at

Nhà Mình (app/family_group.py):
- pk = "family#<owner>", sk = "data"   FamilyRecord + thuộc tính số `version` (ghi có điều kiện)
- pk = "familylink#<key>", sk = "link" chỉ mục mã mời / thành viên → `owner`
Chủ nhà là khách / demo thì cả hai loại item gắn `ttl` như dữ liệu khách.
"""

from __future__ import annotations

import time
from datetime import UTC, date, datetime
from typing import Any

import boto3
from boto3.dynamodb.conditions import Attr, Key
from botocore.exceptions import ClientError
from pydantic import BaseModel

from app import identity
from app.models import (
    Account,
    ActionLog,
    AuthSession,
    ChatMessage,
    FamilyRecord,
    ProfileSpec,
    Proposal,
    Transaction,
    UserState,
)
from app.store.base import FamilyConflict, LLMUsage, Store

STATE_SK = "state#current"
ACCOUNT_SK = "profile"


def _account_key(username: str) -> dict[str, str]:
    return {"pk": f"account#{username}", "sk": ACCOUNT_SK}


def _account_item(account: Account) -> dict[str, Any]:
    locked = account.locked_until.isoformat() if account.locked_until else ""
    return {**_account_key(account.username), "data": account.model_dump_json(),
            "failed_logins": account.failed_logins, "locked_until": locked}


def _is_conditional_fail(err: ClientError) -> bool:
    return err.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException"


def _pk(user_id: str) -> str:
    return f"user#{user_id}"


class DynamoStore(Store):
    def __init__(self, table_name: str, ttl_days: int = 30, table: Any = None) -> None:
        self.table = table or boto3.resource("dynamodb").Table(table_name)
        self.ttl_seconds = ttl_days * 86_400

    # --- helpers ---
    def _ttl(self, user_id: str) -> int | None:
        """Hạn xóa (epoch giây) cho dữ liệu khách / demo; tài khoản thật: None (lưu lâu dài)."""
        return None if identity.is_account(user_id) else int(time.time()) + self.ttl_seconds

    def _put(self, user_id: str, sk: str, model: BaseModel, *, new_only: bool = False) -> None:
        """Ghi đè `data`, giữ `seq` của lần ghi đầu. new_only: lỗi nếu item đã có."""
        kwargs: dict[str, Any] = {}
        if new_only:
            kwargs["ConditionExpression"] = "attribute_not_exists(sk)"
        names = {"#d": "data", "#s": "seq"}
        values: dict[str, Any] = {":d": model.model_dump_json(), ":s": time.time_ns()}
        expr = "SET #d = :d, #s = if_not_exists(#s, :s)"
        ttl = self._ttl(user_id)
        if ttl is not None:
            names["#t"] = "ttl"
            values[":t"] = ttl
            expr += ", #t = :t"
        self.table.update_item(
            Key={"pk": _pk(user_id), "sk": sk}, UpdateExpression=expr,
            ExpressionAttributeNames=names, ExpressionAttributeValues=values, **kwargs,
        )

    def _query(self, user_id: str, prefix: str) -> list[dict]:
        items: list[dict] = []
        cond = Key("pk").eq(_pk(user_id))
        if prefix:  # DynamoDB không nhận begins_with("")
            cond = cond & Key("sk").begins_with(prefix)
        # ConsistentRead: FE ghi rồi đọc ngay (reset/clock → state); đọc "eventually consistent"
        # có thể trả dữ liệu cũ và ghi đè ngược lại lần reset.
        kwargs: dict[str, Any] = {"KeyConditionExpression": cond, "ConsistentRead": True}
        while True:
            page = self.table.query(**kwargs)
            items.extend(page.get("Items", []))
            if "LastEvaluatedKey" not in page:
                break
            kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]
        return sorted(items, key=lambda it: int(it.get("seq", 0)))

    # --- trạng thái ---
    def get_state(self, user_id: str) -> UserState | None:
        item = self.table.get_item(Key={"pk": _pk(user_id), "sk": STATE_SK},
                                   ConsistentRead=True).get("Item")
        return UserState.model_validate_json(item["data"]) if item else None

    def save_state(self, state: UserState) -> None:
        self._put(state.user_id, STATE_SK, state)

    # --- giao dịch ---
    def list_appended_transactions(self, user_id: str) -> list[Transaction]:
        return [Transaction.model_validate_json(it["data"]) for it in self._query(user_id, "tx#")]

    def _put_transaction(self, user_id: str, tx: Transaction) -> None:
        try:
            self._put(user_id, f"tx#{tx.id}", tx, new_only=True)
        except ClientError as err:  # 2 request ghi cùng id: giữ đúng hợp đồng Store (ValueError)
            if err.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
                raise ValueError(f"Giao dịch {tx.id} đã có") from err
            raise

    def _replace_transaction(self, user_id: str, tx: Transaction) -> None:
        self._put(user_id, f"tx#{tx.id}", tx)

    # --- Lời dặn ---
    def list_proposals(self, user_id: str) -> list[Proposal]:
        return [Proposal.model_validate_json(it["data"])
                for it in self._query(user_id, "proposal#")]

    def save_proposal(self, user_id: str, proposal: Proposal) -> None:
        self._put(user_id, f"proposal#{proposal.id}", proposal)

    # --- Nhật ký ---
    def list_actions(self, user_id: str) -> list[ActionLog]:
        items = [ActionLog.model_validate_json(it["data"])
                 for it in self._query(user_id, "action#")]
        return sorted(items, key=lambda a: a.at)

    def append_action(self, user_id: str, action: ActionLog) -> None:
        self._put(user_id, f"action#{action.id}", action)

    # --- Hỏi Momchi ---
    def list_chat(self, user_id: str) -> list[ChatMessage]:
        return [ChatMessage.model_validate_json(it["data"]) for it in self._query(user_id, "chat#")]

    def append_chat(self, user_id: str, message: ChatMessage) -> None:
        self._put(user_id, f"chat#{time.time_ns():020d}", message, new_only=True)

    def llm_calls(self, user_id: str, day: date) -> int:
        item = self.table.get_item(Key={"pk": _pk(user_id), "sk": f"usage#{day.isoformat()}"},
                                   ConsistentRead=True).get("Item")
        if not item:
            return 0
        if "calls" in item:
            return int(item["calls"])
        # Bản ghi cũ (trước bộ đếm nguyên tử) chỉ có `data`.
        return LLMUsage.model_validate_json(item["data"]).calls if "data" in item else 0

    def add_llm_calls(self, user_id: str, day: date, n: int) -> None:
        """Bộ đếm nguyên tử (ADD): 2 request song song không ghi đè lượt của nhau."""
        if n <= 0:
            return
        names = {"#c": "calls"}
        values: dict[str, Any] = {":n": n}
        expr = "ADD #c :n"
        ttl = self._ttl(user_id)
        if ttl is not None:
            names["#t"] = "ttl"
            values[":t"] = ttl
            expr += " SET #t = :t"
        self.table.update_item(
            Key={"pk": _pk(user_id), "sk": f"usage#{day.isoformat()}"},
            UpdateExpression=expr, ExpressionAttributeNames=names,
            ExpressionAttributeValues=values,
        )

    # --- tài khoản & phiên đăng nhập ---
    def create_account(self, account: Account) -> None:
        try:
            self.table.put_item(Item=_account_item(account),
                                ConditionExpression="attribute_not_exists(pk)")
        except ClientError as err:
            if _is_conditional_fail(err):
                raise ValueError(f"Tài khoản {account.username} đã có") from err
            raise

    def _get_account_item(self, username: str) -> dict | None:
        return self.table.get_item(Key=_account_key(username), ConsistentRead=True).get("Item")

    def get_account(self, username: str) -> Account | None:
        item = self._get_account_item(username)
        if not item:
            return None
        account = Account.model_validate_json(item["data"])
        if "failed_logins" not in item:  # bản ghi cũ: bộ đếm nằm trong `data`
            return account
        locked = item.get("locked_until") or None
        return account.model_copy(update={
            "failed_logins": int(item["failed_logins"]),
            "locked_until": datetime.fromisoformat(locked) if locked else None,
        })

    def save_account(self, account: Account) -> None:
        self.table.put_item(Item=_account_item(account))

    def list_account_usernames(self) -> list[str]:
        """Quét bản ghi tài khoản (pk "account#…", sk "profile"). Quy mô demo: scan là đủ."""
        names: list[str] = []
        kwargs: dict[str, Any] = {
            "FilterExpression": Attr("sk").eq(ACCOUNT_SK) & Attr("pk").begins_with("account#"),
            "ProjectionExpression": "pk",
        }
        while True:
            page = self.table.scan(**kwargs)
            names += [it["pk"].removeprefix("account#") for it in page.get("Items", [])]
            if "LastEvaluatedKey" not in page:
                return sorted(names)
            kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]

    def set_account_profile(self, username: str, profile: ProfileSpec | None,
                            history_end: date | None) -> None:
        """Chỉ đổi `data` (không đụng bộ đếm). Ghi có điều kiện `data` chưa đổi kể từ lúc đọc
        (lạc quan, thử lại vài lần) để không ghi đè một lần lưu khác."""
        for _ in range(5):
            item = self._get_account_item(username)
            if not item:
                return
            account = Account.model_validate_json(item["data"])
            data = account.model_copy(update={"profile": profile,
                                              "history_end": history_end}).model_dump_json()
            try:
                self.table.update_item(
                    Key=_account_key(username), UpdateExpression="SET #d = :d",
                    ConditionExpression="#d = :old", ExpressionAttributeNames={"#d": "data"},
                    ExpressionAttributeValues={":d": data, ":old": item["data"]},
                )
                return
            except ClientError as err:
                if not _is_conditional_fail(err):
                    raise
        raise RuntimeError(f"Không lưu được hồ sơ của {username}, thử lại sau")

    def add_failed_login(self, username: str, max_failed: int, lock_until: datetime) -> bool:
        names = {"#f": "failed_logins", "#l": "locked_until"}
        try:
            res = self.table.update_item(
                Key=_account_key(username), UpdateExpression="ADD #f :one",
                ConditionExpression="attribute_exists(pk)",
                ExpressionAttributeNames={"#f": "failed_logins"},
                ExpressionAttributeValues={":one": 1}, ReturnValues="UPDATED_NEW",
            )
        except ClientError as err:
            if _is_conditional_fail(err):  # tài khoản không có: không tạo item mới
                return False
            raise
        if int(res["Attributes"]["failed_logins"]) < max_failed:
            return False
        self.table.update_item(
            Key=_account_key(username), UpdateExpression="SET #f = :zero, #l = :t",
            ExpressionAttributeNames=names,
            ExpressionAttributeValues={":zero": 0, ":t": lock_until.isoformat()},
        )
        return True

    def clear_failed_logins(self, username: str) -> None:
        try:
            self.table.update_item(
                Key=_account_key(username), UpdateExpression="SET #f = :zero, #l = :none",
                ConditionExpression="attribute_exists(pk)",
                ExpressionAttributeNames={"#f": "failed_logins", "#l": "locked_until"},
                ExpressionAttributeValues={":zero": 0, ":none": ""},
            )
        except ClientError as err:
            if not _is_conditional_fail(err):  # tài khoản đã bị xóa: không tạo item mới
                raise

    def save_auth_session(self, session: AuthSession) -> None:
        self.table.put_item(Item={
            "pk": f"auth#{session.token_hash}", "sk": "session",
            "data": session.model_dump_json(), "ttl": int(session.expires_at.timestamp()),
        })

    def get_auth_session(self, token_hash: str) -> AuthSession | None:
        item = self.table.get_item(Key={"pk": f"auth#{token_hash}", "sk": "session"},
                                   ConsistentRead=True).get("Item")
        if not item:
            return None
        session = AuthSession.model_validate_json(item["data"])
        # TTL của DynamoDB xóa trễ (tới 48 giờ): tự kiểm tra hạn.
        return session if session.expires_at > datetime.now(UTC) else None

    def delete_auth_session(self, token_hash: str) -> None:
        self.table.delete_item(Key={"pk": f"auth#{token_hash}", "sk": "session"})

    # --- Nhà Mình ---
    def get_family(self, owner: str) -> FamilyRecord | None:
        item = self.table.get_item(Key={"pk": f"family#{owner}", "sk": "data"},
                                   ConsistentRead=True).get("Item")
        return FamilyRecord.model_validate_json(item["data"]) if item else None

    def put_family(self, record: FamilyRecord, expected_version: int) -> None:
        item: dict[str, Any] = {"pk": f"family#{record.owner}", "sk": "data",
                                "data": record.model_dump_json(), "version": record.version}
        ttl = self._ttl(record.owner)
        if ttl is not None:
            item["ttl"] = ttl
        if expected_version == 0:
            cond: dict[str, Any] = {"ConditionExpression": "attribute_not_exists(pk)"}
        else:
            cond = {"ConditionExpression": "#v = :e", "ExpressionAttributeNames": {"#v": "version"},
                    "ExpressionAttributeValues": {":e": expected_version}}
        try:
            self.table.put_item(Item=item, **cond)
        except ClientError as err:
            if _is_conditional_fail(err):
                raise FamilyConflict(record.owner) from err
            raise

    def get_family_link(self, key: str) -> str | None:
        item = self.table.get_item(Key={"pk": f"familylink#{key}", "sk": "link"},
                                   ConsistentRead=True).get("Item")
        return item["owner"] if item else None

    def set_family_link(self, key: str, owner: str | None) -> None:
        k = {"pk": f"familylink#{key}", "sk": "link"}
        if owner is None:
            self.table.delete_item(Key=k)
            return
        item: dict[str, Any] = {**k, "owner": owner}
        ttl = self._ttl(owner)
        if ttl is not None:
            item["ttl"] = ttl
        self.table.put_item(Item=item)

    # --- phiên demo ---
    def reset(self, user_id: str) -> None:
        items = [it for it in self._query(user_id, "") if not it["sk"].startswith("usage#")]
        with self.table.batch_writer() as batch:
            for it in items:
                batch.delete_item(Key={"pk": it["pk"], "sk": it["sk"]})
