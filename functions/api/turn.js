/* GET /api/turn — 中継サーバー(TURN)の資格情報を返す。
 *
 * オンライン対戦のゲームは、相手と直接つなげないとき（スマホ回線などで
 * お互いのIPが隠れているとき）に中継サーバーが要る。ブラウザからこの
 * エンドポイントを叩いて資格情報をもらう。
 *
 * 中身は Metered。鍵は Cloudflare Pages のシークレットから読むので、
 * このコードにもリポジトリにも出てこない。Pages の
 *   Settings → Variables and secrets
 * に Secret として登録しておくこと。
 *
 *   METERED_API_KEY … Metered の credential の API Key（必須）
 *   METERED_APP     … アプリのサブドメイン（任意。既定 chochin-rally）
 *
 * 未設定でも 503 を返すだけで落ちない。ゲーム側は STUN だけで動く
 * （同じ回線同士や、ふつうの家庭回線同士なら それでつながる）。
 *
 * Metered を選んでいるのはクレジットカードが要らないから。無料枠は小さい
 * （ダッシュボードで現在の枠を確認すること）が、ハードキャップで超過課金は
 * 無いので、使い切っても止まるだけで請求は来ない。
 *
 * 使われすぎたときは Metered で credential を作り直し、ここのシークレットを
 * 入れ替えるだけでよい。ゲームのコードは触らなくていい。
 * 別のサービスに替えたくなったときも、直すのはこのファイルだけ。
 */

const DEFAULT_APP = 'chochin-rally';
const CACHE_SECONDS = 1800;   /* 叩きすぎないよう30分は同じものを使い回す */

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
  const key = env.METERED_API_KEY;
  if (!key) return json({ error: 'turn-not-configured' }, 503);
  const app = env.METERED_APP || DEFAULT_APP;

  const url = `https://${encodeURIComponent(app)}.metered.live/api/v1/turn/credentials`
    + `?apiKey=${encodeURIComponent(key)}`;

  let res;
  try {
    res = await fetch(url);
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

  /* Metered は iceServers の配列をそのまま返す。ゲーム側が読む形に包み直す */
  const iceServers = Array.isArray(data) ? data : (Array.isArray(data && data.iceServers) ? data.iceServers : []);
  if (!iceServers.length) return json({ error: 'turn-empty' }, 502);

  return json({ iceServers }, 200, CACHE_SECONDS);
}
