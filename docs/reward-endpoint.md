# 리워드(보상형) 광고 보상 지급 — 크레딧 서버 계약

앱인토스 리워드 광고는 **광고 그룹 ID만 리워드형이면** 같은 SDK(`Ads.loadFullScreenAd` → `Ads.showFullScreenAd`)로 뜨고,
사용자가 광고를 끝까지 봤을 때만 `userEarnedReward` 이벤트가 한 번 더 와요. **보상은 이 이벤트에서만 지급**해요.

이 앱의 "무료 상담 1회"는 앱이 아니라 **크레딧 서버(`https://pet-longevity-verify-server.onrender.com`)의 잔액**이라,
보상도 서버가 크레딧을 올려 줘야 실제로 반영돼요. (Streamlit은 분석 직전 `GET /credits/{device_id}`로 잔액을 다시 읽어요.)

지금 이 서버에는 `/credits/{device_id}`, `/consume`, `/verify-order`, `/reward`, `/admin/set-credits`가 있어요.
(`GET /openapi.json`으로 확인. 2026-12-14 새 서버 배포 기준)

## 서버에 추가해야 하는 엔드포인트

```
POST /reward
{ "deviceId": "3f0c…", "rewardId": "reward-<uuid>", "unitType": "coin", "unitAmount": 1 }
→ 200 { "granted": true, "balance": 4 }
```

지켜야 하는 것:

1. **멱등**: 같은 `rewardId`로 다시 와도 **한 번만** 지급하고, 두 번째부터는 `granted: true` + 현재 잔액만 돌려줘요.
   (광고는 봤는데 응답을 못 받아 앱이 재시도하는 경우가 있어요.)
2. **하루 상한은 앱이 3회로 제한**하지만, 서버에서도 `deviceId`별 하루 지급 횟수를 세는 편이 안전해요.
3. 지급 뒤 `balance`를 돌려주면 앱이 "남은 N회"로 안내하고 화면을 새로 고쳐요.
4. 실패는 `500`/`503`(일시)과 `400`(형식 오류)을 구분해 주세요. `5xx`면 앱이 "확인 중"으로 남겨 다시 물어봐요.

### 예시 (현재 서버 구조에 맞춰 붙이는 코드)

```python
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import datetime, sqlite3, os

DB_PATH = os.environ.get("CREDIT_DB", "credits.db")

class RewardRequest(BaseModel):
    deviceId: str
    rewardId: str
    unitType: str | None = None
    unitAmount: int | None = 1

REWARD_DAILY_LIMIT = 3   # 앱과 같은 값 (서버에서도 상한)

def _conn():
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        "CREATE TABLE IF NOT EXISTS reward_claims ("
        "reward_id TEXT PRIMARY KEY, device_id TEXT NOT NULL, granted_at TEXT NOT NULL)"
    )
    return conn

@app.post("/reward")
def grant_reward(req: RewardRequest):
    today = datetime.datetime.utcnow().strftime("%Y-%m-%d")
    conn = _conn()
    try:
        cur = conn.cursor()
        # 1) 멱등: 이미 처리한 요청이면 지급하지 않고 현재 잔액만 돌려줘요.
        cur.execute("SELECT 1 FROM reward_claims WHERE reward_id = ?", (req.rewardId,))
        if cur.fetchone():
            return {"granted": True, "balance": get_balance(req.deviceId), "status": "ALREADY_GRANTED"}

        # 2) 기기별 하루 상한
        cur.execute(
            "SELECT COUNT(*) FROM reward_claims WHERE device_id = ? AND granted_at LIKE ?",
            (req.deviceId, f"{today}%"),
        )
        if cur.fetchone()[0] >= REWARD_DAILY_LIMIT:
            raise HTTPException(status_code=429, detail="DAILY_LIMIT")

        # 3) 지급 + 기록 (한 트랜잭션)
        cur.execute(
            "INSERT INTO reward_claims (reward_id, device_id, granted_at) VALUES (?,?,?)",
            (req.rewardId, req.deviceId, datetime.datetime.utcnow().isoformat()),
        )
        add_credits(req.deviceId, 1)      # 기존 잔액 저장소를 올려 주는 함수 (앱의 /consume과 같은 저장소)
        conn.commit()
        return {"granted": True, "balance": get_balance(req.deviceId), "status": "GRANTED"}
    finally:
        conn.close()
```

> `add_credits`는 이 서버가 `/verify-order`에서 크레딧을 올릴 때 쓰는 함수를 그대로 쓰면 돼요.
> 저장소가 SQLite가 아니면 2)의 하루 상한만 같은 방식(기기+날짜 카운트)으로 옮기면 돼요.

## 엔드포인트가 준비되면 앱에서 자동으로 켜져요

앱은 시작할 때 `GET {VERIFY}/openapi.json`에서 `/reward`가 있는지 확인해요.

- 있으면 → 페이월 위에 **"광고 보고 무료 상담 1회 더 받기"** 카드가 나와요.
- 없으면 → 카드를 숨겨요. (광고만 보고 아무것도 못 받는 상황을 만들지 않아요)

배포만 하면 앱을 다시 빌드하지 않아도 켜져요. (확인 결과는 앱 실행 동안만 기억해요.)
