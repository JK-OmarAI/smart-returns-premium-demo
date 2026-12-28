# Smart Returns · implementation map

The policy suggests an action. A reviewer decides what to record. The demo does not issue refunds.

Based on `182b643ad9b51153d7cf8ec4f229b40e365f1204`. These diagrams summarize selected source paths. They do not certify a deployed environment.

| Diagram | PNG | Editable SVG |
| --- | --- | --- |
| Workflow Light | [Open](workflow-light.png) | [Edit](workflow-light.svg) |
| Workflow Dark | [Open](workflow-dark.png) | [Edit](workflow-dark.svg) |
| Architecture | [Open](architecture.png) | [Edit](architecture.svg) |
| Linkedin | [Open](linkedin.png) | [Edit](linkedin.svg) |

[Shared diagram data](diagram.json) defines the labels, order, branches and source keys for both themes. The SVGs retain text. The PNGs preserve the intended typography.

## Reading the arrows

The rows below pair each transition with its implementation references. Numbers refer to the source table. Dashed connectors show conditional paths or related outcomes.

| View | From | To | Condition or operation | Sources |
| --- | --- | --- | --- | --- |
| Workflow | Return request | Policy checks | Recommend action | 1, 2 |
| Workflow | Policy checks | Save case | English + Arabic drafts | 2, 5 |
| Workflow | Save case | Human review | Log decision | 2, 3, 5 |
| Branch | Return request | Reject intake | Invalid request · 400 or 404 | 1 |
| Branch | Policy checks | Request proof | Policy flags · Or flag high value | 2 |
| Branch | Save case | Await review | Case created · No automatic refund | 2, 5 |
| Branch | Human review | Block update | Stale or closed · HTTP 409 | 3, 5 |
| Case creation | Demo interface | FastAPI | Check intake | 1, 2, 5 |
| Case creation | FastAPI | SQLite | Save case and drafts | 1, 2, 5 |
| What-if preview | Proposed change | Policy engine | Evaluate the scenario | 4, 5 |
| What-if preview | Policy engine | Preview | Compare outcomes | 4, 5 |
| Review | Reviewer action | Store guard | Check current state | 3, 5 |
| Review | Store guard | Case history | Append event | 3, 5 |
| Overview | Start with a demo order | Draft a response | Prepare English and Arabic wording. | 1, 2, 3 |
| Overview | Draft a response | Protect the decision | Reject a stale edit or a closed case. | 1, 2, 3 |

## Source references

| Key | Responsibility | Files at the reviewed revision |
| --- | --- | --- |
| 1 | Intake | [app/server.py L125–156](../../app/server.py#L125-L156) · [app/store.py L325–355](../../app/store.py#L325-L355) |
| 2 | Evaluation | [app/policy_engine.py L91–257](../../app/policy_engine.py#L91-L257) · [app/store.py L346–400](../../app/store.py#L346-L400) |
| 3 | Review | [app/store.py L646–715](../../app/store.py#L646-L715) · [app/server.py L167–184](../../app/server.py#L167-L184) |
| 4 | Preview | [app/store.py L415–450](../../app/store.py#L415-L450) · [app/server.py L146–164](../../app/server.py#L146-L164) |
| 5 | Interface | [app/static/app.js L1–1405](../../app/static/app.js#L1-L1405) · [app/server.py L98–124](../../app/server.py#L98-L124) · [app/store.py L61–95](../../app/store.py#L61-L95) |

## Boundaries

- **Case creation** — Policy rules consider the return window, item condition, evidence and value.
- **What-if preview** — Simulation returns a preview without saving a new case or changing the active policy.
- **Review** — A closed case cannot be edited. The interface submits an expected version to detect stale edits.
