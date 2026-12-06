# Web Flasher 形式の使い方（Mac / ローカル）

このフォルダ（webflasher/）だけで完結する ESP Web Tools 方式のフラッシャーです。
公開ホスティングにはアップロードしていません。ローカルで使ってください。

中身:
- `index.html` — esp-web-install-button を使うページ（esp-web-tools 本体は CDN 参照）
- `manifest.json` — name / version / chipFamily=ESP32-S3 / parts（下記の4つ）
- `bootloader.bin` / `partition-table.bin` / `ota_data_initial.bin` / `muse-gadget.bin`
  — deliverables の分割ファイルのコピー（merged bin は作っていません）

manifest の parts（= 書き込む領域はこれだけ）:
| offset | ファイル |
|---|---|
| 0 (0x0) | bootloader.bin |
| 65536 (0x10000) | partition-table.bin |
| 118784 (0x1d000) | ota_data_initial.bin |
| 131072 (0x20000) | muse-gadget.bin |

## NVSを消さないための担保と、正直な制約

担保していること:
- manifest の parts に **NVS のアドレス（0x11000）を含めていません**。
  ESP Web Tools は parts に書かれた領域しか書きません。
- 全消去を促す設定は入れていません（`new_install_prompt_erase: false` を明示）。
  erase-first のような指定も存在しません。
- index.html にもこの旨を明記しています。

**未確認／制約（実機未検証）:**
- このフラッシャーでの実機書き込みは **まだ試していません（未確認）**。
- ESP Web Tools の仕様上、接続後のダイアログで「消去（erase device）」の
  選択肢が提示される場合があります。**それを選ぶとフラッシュ全体
  （NVS含む）が消えます。絶対に選ばないでください。**
  提示された場合はページを閉じ、esptool 方式（../FLASH_COMMAND_MAC.md）に
  切り替えるのが確実です。回避策を勝手には作っていません。

## Macでの使い方

1. **Chrome で開く必要があります**（Web Serial API が必要。Safari / Firefox 不可）。
2. Web Serial は安全な文脈（https か localhost）でしか動きません。
   `file://` で直接開いても動きません。ローカルではこのフォルダ内で
   簡易サーバを立てて localhost で開いてください:

   ```sh
   cd webflasher
   python3 -m http.server 8000
   ```

   その後 Chrome で `http://localhost:8000/` を開きます。
   （CDN の esp-web-tools を読み込むため、ネット接続も必要です）
3. USBケーブルで CoreS3 をつなぎ、ページのボタン（Connect / Install）を押すと
   シリアルポートの選択が出ます。`/dev/cu.usbmodem101` に相当するデバイス
   （USB JTAG/serial と表示されるもの）を選んでください。
4. 書き込みが終わるまでケーブルを抜かないでください。終わると本体が再起動します。
5. **SDKトークンについて**: このファームにはトークンは入っていません。
   書き込み後にトークンを送る手順は公式 Web Flasher と同じ流れです
   （公式側で確認できた範囲。トークン送信そのものはこのローカルページの
   機能ではありません）。

## 注意

- ota_data_initial.bin（0x1d000）を書くため、起動スロットは ota_0 に
  リセットされます。NVS（ペアリング・Wi-Fi設定・トークン）には触りません。
- うまくいかない場合は、確実な esptool 方式（../FLASH_COMMAND_MAC.md）を
  使ってください。書き込むバイナリは同一です。
