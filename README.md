# 03 · Smart Returns

![Two reviewers open a case. The first saves a final decision and the old version is rejected with HTTP 409.](docs/overview.png)

V2 · Install the test dependencies with `python -m pip install -r requirements-dev.txt` in a Python 3.11 virtual environment. [Local walkthrough](SETUP.md) · [Regression tests](tests/test_v2.py). The hosted configuration is separate from the local walkthrough.

[JK Automation Collection](https://github.com/JK-OmarAI/automation-portfolio-v2) / V2 · Synthetic lab

A reviewer can explore a different exchange policy without changing open returns. The dashboard compares the refund and exchange paths, then leaves the final wording and decision with a person.

<!-- BW-VA1 -->
## Workflow map

The policy suggests an action. A reviewer decides what to record. The demo does not issue refunds.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/visual-architecture/workflow-dark.png">
  <img src="docs/visual-architecture/workflow-light.png" alt="Smart Returns · Return request → Policy checks → Save case → Human review" width="100%">
</picture>

[Light SVG](docs/visual-architecture/workflow-light.svg) · [Dark SVG](docs/visual-architecture/workflow-dark.svg) · [Source references](docs/visual-architecture/SOURCES.md) · [Editable data](docs/visual-architecture/diagram.json)

<details>
<summary>System architecture</summary>

![Smart Returns components and boundaries](docs/visual-architecture/architecture.png)

[Open architecture SVG](docs/visual-architecture/architecture.svg)

</details>

<!-- /BW-VA1 -->

## Reproduce locally

Use the [collection environment](requirements-dev.txt) and run from this directory.

```sh
python -m uvicorn app.server:app --host 127.0.0.1 --port 8010
```

Open [the dashboard](http://127.0.0.1:8010/) and switch between Arabic and English. Select an open case, compare a policy in the simulator, then close the case in the demo. Try saving a second, older view of that case. The API rejects it with HTTP 409.

The UI supplies `expected_version` on review. Legacy callers may omit it, so they should adopt it to detect stale edits. Closed cases reject subsequent reviews either way. No payment, stock or customer message is sent. The six seeded cases and all displayed values are synthetic. Exchange potential measures a scenario, not income.

[Local setup and reset limits](SETUP.md) · [Review regression](tests/test_v2.py) · [English desktop](evidence/overview-1440.png) · [Arabic mobile](evidence/arabic-390.png)

![Arabic dashboard, six simulated cases](evidence/arabic-1440.png)

## Verify

```sh
python -B -m pytest -q
```
