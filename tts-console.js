// Muse Gadget かんたんフラッシャー — TTS 設定の送信 (このページ独自の追加)
//
// 公式 Web Flasher には TTS 設定の送信機能がないため、公式の
// sdk-token.js と同じやり方 (ポートを開く → コマンドを送る →
// 「@...」で始まる応答行を待つ) にならって、このページで追加しました。
// プロトコルは公式の流儀そのままで、コマンドだけが v2 ファームウェアの
// 追加分 (>tts_key= / >tts_voice= / >tts_status) です。
//
// 仕様 (v2 ファームウェア側, esp32/main/sdk_token_console.c):
//   >tts_key=<Google Cloud APIキー>  → "@tts_key ok" (キーの中身は返らない)
//   >tts_voice=<声の名前>            → "@tts_voice ok <声の名前>"
//   >tts_status                      → "@tts_status key set, voice <声の名前>" など
//
// このモジュールはキーをどこにも保存しません。キーは呼び出し側から
// 渡された文字列を USB で本体に送るだけです。

// Google Cloud の API キーはふつう "AIza" で始まる長い文字列です。
// 形式が将来変わっても困らないよう、ここでは「空白を含まない、
// ある程度の長さがある文字列」だけを確認します。
export const isGoogleApiKey = (key) =>
  typeof key === "string" && key.length >= 10 && !/\s/.test(key);

// 声の名前 (例: ja-JP-Neural2-B)。空白を含まない文字列だけを確認します。
export const isVoiceName = (name) =>
  typeof name === "string" && name.length > 0 && !/\s/.test(name);

export const DEFAULT_VOICE = "ja-JP-Neural2-B";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// コマンドを1つ送り、answerPattern に一致する応答行が来るまで待ちます。
// 一致した行全体の文字列を返します。応答がなければ Error を投げます。
// ポートを開く操作で本体が再起動することがあるため、応答が来るまで
// 一定間隔でコマンドを送り直します (sdk-token.js と同じ方式)。
async function runConsoleCommand(port, command, answerPattern, { timeoutMs = 25000, retryMs = 3000, openTimeoutMs = 3000, openRetryMs = 100 } = {}) {
  // ESP Web Tools のダイアログを閉じた直後は、ポートの open が
  // InvalidStateError になることがあります。その間だけ少し待って
  // やり直します (sdk-token.js と同じ対処)。
  const openingDeadline = Date.now() + openTimeoutMs;
  for (;;) {
    try {
      await port.open({ baudRate: 115200 });
      break;
    } catch (e) {
      const remaining = openingDeadline - Date.now();
      if (e.name === "InvalidStateError" && !port.readable && !port.writable && remaining > 0) {
        await sleep(Math.min(openRetryMs, remaining));
        continue;
      }
      throw new Error(`port open failed: ${e.message}`);
    }
  }
  // EN / BOOT を勝手に動かさない (sdk-token.js と同じ)。
  await port.setSignals({ dataTerminalReady: false, requestToSend: false }).catch(() => {});

  const reader = port.readable.getReader();
  let answerLine = null;
  const reading = (async () => {
    const decoder = new TextDecoder();
    let text = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      text += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = text.indexOf("\n")) >= 0) {
        const line = text.slice(0, nl).replace(/\r$/, "");
        text = text.slice(nl + 1);
        if (answerPattern.test(line)) answerLine = line;
      }
    }
  })().catch(() => {});

  try {
    const deadline = Date.now() + timeoutMs;
    await sleep(1000);   // ポートを開いたことで本体が再起動していたら、起動を待つ
    while (!answerLine && Date.now() < deadline) {
      const writer = port.writable.getWriter();
      let timer;
      let write;
      try {
        write = writer.write(new TextEncoder().encode(`\n${command}\n`));
        const finished = await Promise.race([
          write.then(() => true),
          new Promise((resolve) => {
            timer = setTimeout(() => resolve(false), Math.max(0, deadline - Date.now()));
          }),
        ]);
        if (!finished) throw new Error("write timed out");
      } finally {
        clearTimeout(timer);
        await write?.catch(() => {});
        writer.releaseLock();
      }
      const wait = Math.min(deadline, Date.now() + retryMs);
      while (!answerLine && Date.now() < wait) await sleep(Math.min(100, wait - Date.now()));
    }
  } finally {
    await reader.cancel().catch(() => {});
    await reading;
    reader.releaseLock();
    await port.close().catch(() => {});
  }

  if (!answerLine) throw new Error("no answer from the gadget");
  return answerLine;
}

// >tts_key=<キー> を送ります。成功したら "@tts_key ok" の行を返します。
export async function sendTtsKey(port, key) {
  if (!isGoogleApiKey(key)) throw new Error("invalid API key format");
  const line = await runConsoleCommand(port, `>tts_key=${key}`, /@tts_key (ok|error \S+)/);
  if (!/@tts_key ok$/.test(line)) throw new Error(`gadget answered: ${line}`);
  return line;
}

// >tts_voice=<声の名前> を送ります。成功したら応答行を返します
// (例: "@tts_voice ok ja-JP-Neural2-B")。
export async function sendTtsVoice(port, voice) {
  if (!isVoiceName(voice)) throw new Error("invalid voice name format");
  const line = await runConsoleCommand(port, `>tts_voice=${voice}`, /@tts_voice (ok( \S+)?|error \S+)/);
  if (!/@tts_voice ok/.test(line)) throw new Error(`gadget answered: ${line}`);
  return line;
}

// >tts_status を送り、本体の答えの行をそのまま返します
// (例: "@tts_status key set, voice ja-JP-Neural2-B")。
export async function readTtsStatus(port) {
  return runConsoleCommand(port, ">tts_status", /@tts_status( .*)?$/);
}
