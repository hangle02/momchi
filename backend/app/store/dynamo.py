"""Store DynamoDB (deploy). Single-table, cùng interface với memory.py.

Khóa: pk = "user#<user_id>", sk = "<loại>#<id>":
- state#current        trạng thái UserState
- tx#<tx_id>           giao dịch phát sinh trong phiên (lịch sử persona đọc từ file, không lưu)
- proposal#<id>        Lời dặn
- action#<id>          Nhật ký vun vén
- chat#<ns>            một tin nhắn Hỏi Momchi (ns = thời điểm ghi, giữ thứ tự)
- usage#<YYYY-MM-DD>   số lần gọi LLM trong ngày: thuộc tính số `calls` (ADD nguyên tử)
Mỗi item: `data` (JSON của model), `seq` (ns, giữ thứ tự ghi lần đầu), `ttl` (epoch giây,
bảng bật TTL trên thuộc tính này để phiên demo cũ tự xóa).
"""

from __future__ import annotations

import time
from datetime import date
from typing import Any

import boto3
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError
from pydantic import BaseModel

from app.models import ActionLog, ChatMessage, Proposal, Transaction, UserState
from app.store.base import LLMUsage, Store

STATE_SK = "state#current"


def _pk(user_id: str) -> str:
    return f"user#{user_id}"


class DynamoStore(Store):
    def __init__(self, table_name: str, ttl_days: int = 30, table: Any = None) -> None:
        self.table = table or boto3.resource("dynamodb").Table(table_name)
        self.ttl_seconds = ttl_days * 86_400

    # --- helpers ---
    def _put(self, user_id: str, sk: str, model: BaseModel, *, new_only: bool = False) -> None:
        """Ghi đè `data`, giữ `seq` của lần ghi đầu. new_only: lỗi nếu item đã có."""
        kwargs: dict[str, Any] = {}
        if new_only:
            kwargs["ConditionExpression"] = "attribute_not_exists(sk)"
        self.table.update_item(
            Key={"pk": _pk(user_id), "sk": sk},
            UpdateExpression="SET #d = :d, #t = :t, #s = if_not_exists(#s, :s)",
            ExpressionAttributeNames={"#d": "data", "#t": "ttl", "#s": "seq"},
            ExpressionAttributeValues={
                ":d": model.model_dump_json(),
                ":t": int(time.time()) + self.ttl_seconds,
                ":s": time.time_ns(),
            },
            **kwargs,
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
        self.table.update_item(
            Key={"pk": _pk(user_id), "sk": f"usage#{day.isoformat()}"},
            UpdateExpression="ADD #c :n SET #t = :t",
            ExpressionAttributeNames={"#c": "calls", "#t": "ttl"},
            ExpressionAttributeValues={":n": n, ":t": int(time.time()) + self.ttl_seconds},
        )

    # --- phiên demo ---
    def reset(self, user_id: str) -> None:
        items = [it for it in self._query(user_id, "") if not it["sk"].startswith("usage#")]
        with self.table.batch_writer() as batch:
            for it in items:
                batch.delete_item(Key={"pk": it["pk"], "sk": it["sk"]})
