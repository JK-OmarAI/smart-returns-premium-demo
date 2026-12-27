# Local review session

Use Python 3.11 in the [collection environment](requirements-dev.txt). The app-only dependencies are in [requirements.txt](requirements.txt).

```sh
python -m uvicorn app.server:app --host 127.0.0.1 --port 8010
```

Visit [the dashboard](http://127.0.0.1:8010/) or [health](http://127.0.0.1:8010/health). Keep the server on loopback. Start with a new copy, no hosted-mode environment variables and no existing database. The app creates `data/returns.sqlite3` and can save `data/policy.active.json`. Keep local state out of version control.

1. Compare eligibility for two orders with different conditions in the simulator. The preview does not create a case.
2. Open one seeded case in two views. Review it in the first, then try saving the second. Refresh on a conflict and compare the recorded decision.
3. Close a case only after checking its wording. Review controls are disabled after closure. The API enforces the same rule.
4. Reset affects the disposable local demo. Never reuse a working database for this exercise. Stop with Ctrl+C.

These fixtures do not authorize a hosted deployment or any refund transaction.
