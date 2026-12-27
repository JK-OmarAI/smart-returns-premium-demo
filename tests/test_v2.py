import pytest
from app import store


def test_closed_case_rejects_late_review_without_mutating_audit(tmp_path):
    db = tmp_path / "demo.sqlite3"
    store.seed_demo_data(db, force=True)
    cid = store.list_cases(q="SYN-1001", db_path=db)[0]["case_id"]
    store.review_case(cid, "APPROVE_FOR_SEND", response_text="Return approved.", db_path=db)
    closed = store.review_case(cid, "CLOSE", db_path=db)
    with pytest.raises(ValueError, match="(?i)closed"):
        store.review_case(cid, "DECLINE", db_path=db)
    assert store.get_case(cid, db_path=db) == closed


def test_two_reviewers_cannot_commit_the_same_revision(tmp_path):
    db = tmp_path / "demo.sqlite3"
    store.seed_demo_data(db, force=True)
    cid = store.list_cases(q="SYN-1001", db_path=db)[0]["case_id"]
    version = store.get_case(cid, db_path=db)["review_version"]
    saved = store.review_case(cid, "DECLINE", expected_version=version, db_path=db)
    with pytest.raises(ValueError, match="(?i)changed"):
        store.review_case(cid, "APPROVE_FOR_SEND", expected_version=version, db_path=db)
    assert store.get_case(cid, db_path=db) == saved
