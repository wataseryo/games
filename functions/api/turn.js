/* GET /api/turn — 中継サーバー(TURN)の資格情報を発行して返す。
 *
 * オンライン対戦のゲームは、相手と直接つなげないとき（スマホ回線などで
 * お互いのIPが隠れているとき）に中継サーバーが要る。ブラウザからこの
 * エンドポイントを叩いて、短い期限つきの資格情報をもらう。
 *
 * 鍵は Cloudflare Pages のシークレットに入れてあり、このコードにも
 * リポジトリにも出てこない。Pages の
 *   Settings → Variables and secrets
 * に Secret として2つ登録しておくこと。
 *
 *   TURN_KEY_ID     … Cloudflare Realtime の TURN key の ID
 *   TURN_KEY_SECRET … 同じ TURN key の API token
 *
 * 未設定でも 503 を返すだけで落ちない。ゲーム側は STUN だけで動く
 * （同じ回線同士や、ふつうの家庭回線同士なら それでつながる）。
 *
 * 使われすぎたときは Cloudflare のダッシュボードで TURN key を作り直せば
 * よい。鍵がリポジトリに無いので、ゲームのコードは触らなくて済む。
 */

const API = 'https://rtc.live.cloudflare.com/v1/turn/keys';
const TTL_SECONDS = 7200;     /* 資格情報の寿命。1回の対戦には十分な2時間 */
const CACHE_SECONDS = 1800;   /* 発行しすぎないよう30分は同じものを使い回す */

function json(body, status, maxAge) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
    },
  });
}

export async function onRequestGet({ env }) {
  const id = env.TURN_KEY_ID;
  const secret = env.TURN_KEY_SECRET;
  if (!id || !secret) return json({ error: 'turn-not-configured' }, 503);

  let res;
  try {
    res = await fetch(`${API}/${encodeURIComponent(id)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl: TTL_SECONDS }),
    });
  } catch (e) {
    return json({ error: 'turn-unreachable' }, 502);
  }
  if (!res.ok) return json({ error: 'turn-upstream', status: res.status }, 502);

  let data;
  try {
    data = await res.json();
  } catch (e) {
    return json({ error: 'turn-bad-json' }, 502);
  }

  const iceServers = Array.isArray(data && data.iceServers) ? data.iceServers : [];
  if (!iceServers.length) return json({ error: 'turn-empty' }, 502);

  return json({ iceServers }, 200, CACHE_SECONDS);
}
