"""Nhà Mình trên backend (app/family_group.py): lưu / đọc, chống ghi đè, mã mời do backend cấp,
"Mình là con" (tham gia bằng mã), ba/mẹ cùng quản lý, rời nhóm. Chạy trên Memory, File, Dynamo."""

import uuid

import boto3
import pytest
from fastapi.testclient import TestClient
from moto import mock_aws

from app import family_group
from app.api import auth_routes, routes
from app.main import app
from app.store.dynamo import DynamoStore
from app.store.file import FileStore
from app.store.memory import MemoryStore

client = TestClient(app)


@pytest.fixture(params=["memory", "file", "dynamodb"])
def store(request, monkeypatch, tmp_path):
    def use(s):
        monkeypatch.setattr(routes, "get_store", lambda: s)
        monkeypatch.setattr(auth_routes, "get_store", lambda: s)
        return s

    if request.param == "memory":
        yield use(MemoryStore())
        return
    if request.param == "file":
        yield use(FileStore(tmp_path / "store.json"))
        return
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-southeast-1")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    with mock_aws():
        boto3.client("dynamodb").create_table(
            TableName="momchi-fam", BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"},
                                  {"AttributeName": "sk", "AttributeType": "S"}],
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"},
                       {"AttributeName": "sk", "KeyType": "RANGE"}],
        )
        yield use(DynamoStore("momchi-fam"))


class Guest:
    """Một khách (persona + phiên riêng), như một trình duyệt / một máy."""

    def __init__(self, persona: str = "vanphong") -> None:
        self.persona = persona
        self.h = {"X-Demo-Session": uuid.uuid4().hex[:12]}

    def url(self, tail: str = "") -> str:
        return f"/api/users/{self.persona}/family{tail}"

    def get(self):
        return client.get(self.url(), headers=self.h)

    def put(self, data: dict, version: int):
        return client.put(self.url(), headers=self.h, json={"data": data, "version": version})

    def join(self, code: str):
        return client.post(self.url("/join"), headers=self.h, json={"code": code})

    def leave(self):
        return client.post(self.url("/leave"), headers=self.h)


def _kid(cid: str, name: str, **extra) -> dict:
    return {"id": cid, "name": name, "age": 16, "invite": "NM-RT1", "pockets": [], **extra}


def _family(*kids: dict) -> dict:
    return {"today": "2026-11-02", "children": list(kids), "notices": [], "seq": len(kids)}


def _owner_with_kids(*names: str) -> tuple[Guest, dict]:
    parent = Guest("vanphong")
    kids = [_kid(f"c{i + 1}", n) for i, n in enumerate(names)]
    r = parent.put(_family(*kids), 0)
    assert r.status_code == 200, r.text
    return parent, r.json()


def test_new_user_is_owner_of_empty_family(store):
    v = Guest().get().json()
    assert v["role"] == "owner"
    assert v["data"] is None and v["version"] == 0
    assert v["owner_name"] == "An"


def test_save_assigns_unique_server_codes(store):
    _, a = _owner_with_kids("Lan", "Minh")
    _, b = _owner_with_kids("Lan")
    codes_a = [c["invite"] for c in a["data"]["children"]]
    code_b = b["data"]["children"][0]["invite"]
    # mã frontend tự sinh ("NM-RT1") bị thay; không trùng giữa các nhà
    assert "NM-RT1" not in codes_a + [code_b]
    assert len(set(codes_a + [code_b])) == 3
    assert all(c.startswith("NM-") and len(c) == 9 for c in codes_a)
    assert a["parent_code"] and a["parent_code"] not in codes_a
    assert a["version"] == 1


def test_codes_stay_stable_across_saves(store):
    parent, v = _owner_with_kids("Lan")
    code = v["data"]["children"][0]["invite"]
    data = v["data"] | {"today": "2026-11-03"}
    data["children"][0]["invite"] = "NM-XXXX"  # client sửa mã cũng không đổi được
    v2 = parent.put(data, v["version"]).json()
    assert v2["data"]["children"][0]["invite"] == code
    assert v2["data"]["today"] == "2026-11-03"


def test_stale_version_conflicts(store):
    parent, v = _owner_with_kids("Lan")
    assert parent.put(v["data"], v["version"]).status_code == 200
    r = parent.put(v["data"], v["version"])  # bản cũ
    assert r.status_code == 409
    assert "máy khác" in r.json()["detail"]


def test_bad_data_rejected(store):
    assert Guest().put({"today": "2026-11-02"}, 0).status_code == 422


def test_child_joins_with_code_and_sees_family(store):
    parent, v = _owner_with_kids("Lan", "Minh")
    code = v["data"]["children"][1]["invite"]
    kid = Guest("sinhvien")
    r = kid.join(f"  {code.lower()} ")  # khoảng trắng / chữ thường vẫn nhận
    assert r.status_code == 200, r.text
    kv = r.json()
    assert kv["role"] == "child" and kv["child_id"] == "c2"
    assert kv["owner_name"] == "An"
    assert kv["parent_code"] is None  # con không thấy mã của ba mẹ
    assert [c["name"] for c in kv["data"]["children"]] == ["Lan", "Minh"]
    # ba mẹ thấy con trong danh sách thành viên
    pv = parent.get().json()
    assert any(m["role"] == "child" and m["child_id"] == "c2" and m["name"] == "Bình"
               for m in pv["members"])
    assert kid.get().json()["role"] == "child"


def test_child_writes_own_part_only(store):
    parent, v = _owner_with_kids("Lan", "Minh")
    kid = Guest("sinhvien")
    kv = kid.join(v["data"]["children"][0]["invite"]).json()
    data = kv["data"]
    data["children"][0]["privacy"] = "total"  # nhận lời mời
    r = kid.put(data, kv["version"])
    assert r.status_code == 200, r.text
    assert parent.get().json()["data"]["children"][0]["privacy"] == "total"
    # sửa phần của anh chị em / xóa con: không được
    bad = r.json()["data"]
    bad["children"][1]["name"] = "Đổi tên"
    assert kid.put(bad, r.json()["version"]).status_code == 403
    fewer = r.json()["data"]
    fewer["children"] = fewer["children"][:1]
    assert kid.put(fewer, r.json()["version"]).status_code == 403


def test_code_taken_by_one_child_only(store):
    _, v = _owner_with_kids("Lan")
    code = v["data"]["children"][0]["invite"]
    assert Guest("sinhvien").join(code).status_code == 200
    r = Guest("freelancer").join(code)
    assert r.status_code == 409
    assert "đã có người dùng" in r.json()["detail"]


def test_co_parent_joins_with_parent_code(store):
    parent, v = _owner_with_kids("Lan")
    other = Guest("freelancer")
    ov = other.join(v["parent_code"]).json()
    assert ov["role"] == "parent"
    assert ov["parent_code"] == v["parent_code"]
    data = ov["data"] | {"today": "2026-11-05"}
    r = other.put(data, ov["version"])
    assert r.status_code == 200
    assert parent.get().json()["data"]["today"] == "2026-11-05"


def test_wrong_code_and_own_code(store):
    parent, v = _owner_with_kids("Lan")
    r = Guest().join("NM-ZZZZZZ")
    assert r.status_code == 404
    assert "Mã chưa đúng" in r.json()["detail"]
    assert parent.join(v["data"]["children"][0]["invite"]).status_code == 409


def test_too_many_wrong_codes(store):
    g = Guest()
    for _ in range(family_group.MAX_FAILED_JOINS - 1):
        assert g.join("NM-WRONG1").status_code == 404
    assert g.join("NM-WRONG1").status_code == 429
    assert g.join("NM-WRONG1").status_code == 429


def test_one_family_at_a_time(store):
    _, a = _owner_with_kids("Lan")
    _, b = _owner_with_kids("Hoa")
    kid = Guest("sinhvien")
    assert kid.join(a["data"]["children"][0]["invite"]).status_code == 200
    r = kid.join(b["data"]["children"][0]["invite"])
    assert r.status_code == 409 and "Rời nhà đó trước" in r.json()["detail"]
    # đang có nhà riêng có con thì không vào nhà khác
    owner_b = Guest()
    owner_b.put(_family(_kid("c1", "Tí")), 0)
    assert owner_b.join(a["parent_code"]).status_code == 409


def test_leave_returns_to_own_family(store):
    parent, v = _owner_with_kids("Lan")
    kid = Guest("sinhvien")
    kid.join(v["data"]["children"][0]["invite"])
    r = kid.leave()
    assert r.status_code == 200
    assert r.json()["role"] == "owner" and r.json()["data"] is None
    assert all(m["role"] == "owner" for m in parent.get().json()["members"])
    # mã dùng lại được (con vào lại)
    assert kid.join(v["data"]["children"][0]["invite"]).status_code == 200
    assert Guest().leave().status_code == 409


def test_removed_child_unlinks_member_and_code(store):
    parent, v = _owner_with_kids("Lan")
    code = v["data"]["children"][0]["invite"]
    kid = Guest("sinhvien")
    kid.join(code)
    pv = parent.get().json()
    r = parent.put(_family(), pv["version"])  # "Làm lại": xóa hết con
    assert r.status_code == 200
    assert kid.get().json()["role"] == "owner"
    assert Guest("freelancer").join(code).status_code == 404


def test_member_cannot_read_owner_money(store):
    """Thành viên chỉ có Nhà Mình: đường /users của chủ nhà vẫn theo phiên của chính họ."""
    parent, v = _owner_with_kids("Lan")
    kid = Guest("sinhvien")
    kid.join(v["data"]["children"][0]["invite"])
    owner_session = parent.h["X-Demo-Session"]
    r = client.get(f"/api/users/vanphong:{owner_session}/state", headers=kid.h)
    assert r.status_code == 422  # phiên trong đường dẫn khác phiên của con


def _remove(g: Guest, mid: str):
    return client.post(g.url("/remove"), headers=g.h, json={"member_id": mid})


def _mid(view: dict, role: str) -> str:
    return next(m["id"] for m in view["members"] if m["role"] == role)


def test_parent_removes_wrong_child_keeps_data_and_rotates_code(store):
    parent, v = _owner_with_kids("Lan")
    old = v["data"]["children"][0]["invite"]
    wrong = Guest("sinhvien")
    kv = wrong.join(old).json()
    data = kv["data"]
    data["children"][0]["privacy"] = "total"
    wrong.put(data, kv["version"])
    r = _remove(parent, _mid(parent.get().json(), "child"))
    assert r.status_code == 200, r.text
    pv = r.json()
    assert all(m["role"] != "child" for m in pv["members"])
    kid = pv["data"]["children"][0]
    assert kid["name"] == "Lan" and kid["privacy"] == "total"  # dữ liệu của con còn nguyên
    assert kid["invite"] != old
    # người bị gỡ quay về nhà của mình, mã cũ hết hiệu lực, mã mới dùng được
    assert wrong.get().json()["role"] == "owner"
    assert wrong.join(old).status_code == 404
    assert Guest("freelancer").join(kid["invite"]).status_code == 200


def test_remove_permissions(store):
    parent, v = _owner_with_kids("Lan")
    kid = Guest("sinhvien")
    kid.join(v["data"]["children"][0]["invite"])
    co = Guest("freelancer")
    co.join(v["parent_code"])
    view = parent.get().json()
    # con không gỡ được ai; không tự gỡ mình; ba/mẹ được mời không gỡ được ba/mẹ khác
    assert _remove(kid, _mid(view, "parent")).status_code == 403
    assert _remove(parent, _mid(view, "owner")).status_code == 409
    assert _remove(co, _mid(view, "owner")).status_code == 404  # người tạo nhà không gỡ được
    assert _remove(co, _mid(view, "parent")).status_code == 409  # chính mình
    assert _remove(Guest(), _mid(view, "child")).status_code == 404  # người ngoài
    # ba/mẹ được mời gỡ được con; chủ nhà gỡ được ba/mẹ được mời
    assert _remove(co, _mid(view, "child")).status_code == 200
    assert _remove(parent, _mid(view, "parent")).status_code == 200
    assert co.get().json()["role"] == "owner"
    assert _remove(parent, "khongco").status_code == 404
