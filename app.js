// Muse Gadget かんたんフラッシャー — ページの動作
//
// トークン送信 (sdk-token.js) とバージョン読み取り (version-read.js) は、
// Meta の公式 Muse Gadget Web Flasher のコードをそのまま使っています
// (Apache License 2.0)。TTS キーの送信 (tts-console.js) は、公式の仕組みに
// ならってこのページで追加したものです。このファイルは、初心者向けの
// ステップ表示と日本語の案内だけを担当します。
//
// このページはトークンも TTS キーも一切保存しません。入力された値は
// このタブのメモリの中だけにあり、USB でつながった本体に送る以外に
// 使われません (localStorage にも書きません)。

import { initLanguage, render } from "./i18n.js";
import { isSdkToken, sendSdkToken } from "./sdk-token.js";
import { readGadgetVersion } from "./version-read.js";
import { versionsMatch } from "./flasher-core.js";
import { isGoogleApiKey, isVoiceName, sendTtsKey, sendTtsVoice, readTtsStatus } from "./tts-console.js";

// 公式モジュールが出すエラーを日本語で表示するための初期化。
// 言語は日本語に固定し、ストレージは渡さない (何も保存しない)。
initLanguage({ storage: null, languages: ["ja"] });

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const showStatus = (el, text, kind = "") => {
  el.textContent = text;
  el.className = `status ${kind}`;
};

// 公式モジュールのエラーは日本語の文にできます。それ以外は、
// 分かりやすい日本語 + 元の英語の詳細、の形で出します。
const errText = (e) => {
  const text = (() => {
    try {
      return render(e);
    } catch {
      return e?.message ?? String(e);
    }
  })();
  if (/[^\x00-\x7F]/.test(text)) return text; // すでに日本語
  return `うまくいきませんでした（${text}）。USB の接続を確認して、もう一度試してください。`;
};

const markDone = (step, badge) => {
  $(step).classList.add("done");
  $(step).classList.remove("active");
  $(badge).textContent = "✓";
};
const markActive = (step) => {
  document.querySelectorAll(".step.active").forEach((el) => el.classList.remove("active"));
  $(step).classList.add("active");
};

// ---- このページが入れるファームウェアのバージョン -------------------------
// manifest.json の version は "1.0.0+g1ed2f5a2-cjk-voice-tts" のように
// 説明用の末尾が付いています。本体が答えるのは "1.0.0+g1ed2f5a2" なので、
// 比較には末尾を除いた部分を使います。
let expectedVersion = null;
{
  const manifest = await fetch("manifest.json").then((r) => r.json()).catch(() => null);
  const m = (manifest?.version ?? "").match(/^v?\d+\.\d+\.\d+(?:\+g[0-9a-f]+)?/i);
  expectedVersion = m ? m[0] : null;
  if (expectedVersion) $("fw-version").textContent = expectedVersion;
}

// ---- Web Serial が使えないブラウザ ------------------------------------------
const serialOk = "serial" in navigator;
const serialButtons = ["send-token", "send-tts-key", "send-tts-voice", "check-tts", "check-version"];
if (!serialOk) {
  $("serial-unsupported").hidden = false;
  for (const id of serialButtons) $(id).disabled = true;
}

// ---- ポートの共有 ------------------------------------------------------------
// トークン送信・TTS 設定・バージョン確認は、同時にポートを開かないようにします。
let busy = false;
const setBusy = (on) => {
  busy = on;
  for (const id of serialButtons) $(id).disabled = on || !serialOk;
};
const askForPort = async () => {
  try {
    return await navigator.serial.requestPort();
  } catch {
    return null; // 一覧を閉じただけ
  }
};

// ---- ステップ1: インストール --------------------------------------------------
// 書き込み自体は ESP Web Tools のダイアログが行います。終わったことを
// ユーザーに押してもらうボタンで、ステップ2へ目立たせます。
$("install-done").addEventListener("click", () => {
  markDone("step-1", "badge-1");
  markActive("step-2");
  $("step-2").scrollIntoView({ behavior: "smooth", block: "start" });
});

// ---- ステップ2: トークン送信 ----------------------------------------------------
$("send-token").addEventListener("click", async () => {
  if (busy) return;
  const status = $("token-status");
  const value = $("token").value.trim();
  if (!isSdkToken(value)) {
    showStatus(status, "トークンの形が違うようです。gadgets.muse.ai から、mgst_ で始まる文字列をそのまま貼り付けてください。", "error");
    $("token").focus();
    return;
  }
  const port = await askForPort();
  if (!port) return;
  setBusy(true);
  showStatus(status, "トークンを本体に送っています… 本体が再起動するまで待ってください。", "info");
  try {
    await sendSdkToken(port, value);
    $("token").value = ""; // 送れたら入力欄から消す (どこにも保存していません)
    showStatus(status, "トークンを送りました。本体が自動で再起動します。つぎはステップ3へ進んでください。", "ok");
    markDone("step-2", "badge-2");
    markActive("step-3");
  } catch (e) {
    showStatus(status, errText(e), "error");
  } finally {
    setBusy(false);
  }
});

// ---- ステップ3: TTS キーと声の送信、設定の確認 ---------------------------------
$("send-tts-key").addEventListener("click", async () => {
  if (busy) return;
  const status = $("tts-key-status");
  const value = $("tts-key").value.trim();
  if (!isGoogleApiKey(value)) {
    showStatus(status, "キーの形が違うようです。Google Cloud Console で作った API キーを、そのまま貼り付けてください。", "error");
    $("tts-key").focus();
    return;
  }
  const port = await askForPort();
  if (!port) return;
  setBusy(true);
  showStatus(status, "TTS キーを本体に送っています…", "info");
  try {
    await sendTtsKey(port, value);
    $("tts-key").value = ""; // 送れたら入力欄から消す (どこにも保存していません)
    showStatus(status, "TTS キーを送りました。つぎはステップ4へ進んでください。", "ok");
    markDone("step-3", "badge-3");
    markActive("step-4");
  } catch (e) {
    showStatus(status, errText(e), "error");
  } finally {
    setBusy(false);
  }
});

$("send-tts-voice").addEventListener("click", async () => {
  if (busy) return;
  const status = $("tts-voice-status");
  const value = $("tts-voice").value.trim();
  if (!isVoiceName(value)) {
    showStatus(status, "声の名前の形が違うようです。例: ja-JP-Neural2-B のように、空白なしで入力してください。", "error");
    $("tts-voice").focus();
    return;
  }
  const port = await askForPort();
  if (!port) return;
  setBusy(true);
  showStatus(status, "声の設定を本体に送っています…", "info");
  try {
    const line = await sendTtsVoice(port, value);
    showStatus(status, `声を設定しました（本体の答え: ${line}）。`, "ok");
  } catch (e) {
    showStatus(status, errText(e), "error");
  } finally {
    setBusy(false);
  }
});

$("check-tts").addEventListener("click", async () => {
  if (busy) return;
  const status = $("tts-status");
  const port = await askForPort();
  if (!port) return;
  setBusy(true);
  showStatus(status, "本体に TTS の設定を聞いています…", "info");
  try {
    const line = await readTtsStatus(port);
    showStatus(status, `本体の答え: ${line}（"key set" はキー設定済み、"key not set" は未設定です）`, "ok");
  } catch (e) {
    showStatus(status, errText(e), "error");
  } finally {
    setBusy(false);
  }
});

// ---- ステップ4: バージョン確認 ----------------------------------------------------
$("check-version").addEventListener("click", async () => {
  if (busy) return;
  const status = $("version-status");
  const port = await askForPort();
  if (!port) return;
  setBusy(true);
  showStatus(status, "本体にバージョンを聞いています…", "info");
  try {
    const found = await readGadgetVersion(port, {});
    if (!found) {
      showStatus(status, "本体から返事がありませんでした。本体がこのページのファームウェアで動いていること、USB がつながっていることを確認して、もう一度試してください。", "error");
      return;
    }
    const { version } = found;
    // 本体が答えるバージョンには、変更を加えたソースからビルドした印
    // ".dirty" が付くことがあります（このページのファームウェアがまさに
    // それで、本体は "1.0.0+g1ed2f5a2.dirty" のように答えます）。
    // versionsMatch（公式のまま）は .dirty の有無まで一致を求めるので、
    // 比較の前に本体側の末尾の ".dirty" だけを取り除きます。
    const reportedVersion = version.replace(/\.dirty$/, "");
    if (expectedVersion && versionsMatch(expectedVersion, reportedVersion)) {
      showStatus(status, `本体のバージョンは ${version} です。このページのファームウェアが入っています。`, "ok");
      markDone("step-4", "badge-4");
      $("finish").hidden = false;
      $("finish").scrollIntoView({ behavior: "smooth", block: "center" });
    } else if (expectedVersion) {
      showStatus(status, `本体のバージョンは ${version} でした。このページのもの（${expectedVersion}）とは違うようです。ステップ1からやり直してください。`, "error");
    } else {
      showStatus(status, `本体のバージョンは ${version} です。`, "ok");
    }
  } catch (e) {
    showStatus(status, errText(e), "error");
  } finally {
    setBusy(false);
  }
});

// ページを開いた直後はステップ1を目立たせる (HTML 側で active 済み)。
void sleep(0);
