# 为每块 Wi-Fi 板卡建立独立的 TLS 身份

PinPilot 0.2 的 Wi-Fi TLS 使用端口 8766。手机先验证从可信渠道导入的板卡公钥证书，再通过 TLS 发送配对码。连接不匹配的板子时会中止，不自动改用 8765。Wi-Fi 明文模式和 BLE 仍使用原来的应用协议，仅用于可信隔离环境，不要在不同连接模式间复用配对码。

## 从电脑准备板卡

电脑需有 Python 3 和支持 EC 的 OpenSSL 或 LibreSSL。以项目根目录为工作目录，为每块板子使用新的本地目录。命令不覆盖已有目录。

```sh
python3 firmware/create_identity.py .private/lab01
```

该工具调用本地 OpenSSL 生成有效期 365 天的自签名板卡证书，使用固定服务名 `pinpilot.local`。证书用于识别该板，IP 地址仍由用户填写。保留终端打印的 SHA-256 指纹以供手机核对。目录已加入 Git 忽略列表。

| 文件 | 用途 |
| --- | --- |
| `pinpilot-public.pem` | 唯一需要导入手机的公开证书 |
| `board.der`、`board-key.der` | 分别是板端证书和私钥，只写入对应板卡 |
| `board-key.pem` | 同一私钥的 PEM 版本，供本机回环测试，不能传给手机 |

按 [板卡接入指南](boards.md) 准备 `firmware/pinpilot_config.py`，选择 `LINK = "tls"`，填写 Wi-Fi、设备专用配对码和已核实的引脚。以下命令会覆盖对应文件。确认已备份专用实验板再执行。将 `PORT` 设为串口名称。

```sh
mpremote connect "$PORT" fs cp .private/lab01/board.der .private/lab01/board-key.der :/
mpremote connect "$PORT" fs cp firmware/pp_stream.py firmware/protocol.py firmware/pinpilot.py firmware/pinpilot_config.py :/
mpremote connect "$PORT" repl
```

在 REPL 中执行 `import pinpilot; pinpilot.run()`，查看板端 IP。此模式要求固件包含 [MicroPython ssl 服务端和证书加载接口](https://docs.micropython.org/en/v1.27.0/library/ssl.html)。板端内存占用、证书格式支持及连接时延需按模组和固件版本实测。

## 手机连接

1. 通过可信途径把 `pinpilot-public.pem` 放到手机本地。不要传私钥、配对码文件或整个目录。
2. 进入设备页，选择 Wi-Fi TLS，导入该公开证书。手机显示的完整指纹应与电脑一致。更换证书会替换当前选择，原来的设备映射仍按证书分开保存在本机。
3. 输入局域网地址和板端配对码，点「验证并连接」。确认设备、引脚、限幅和电气条件后再启用输出。
4. 更换板卡或证书到期时重新生成身份、更新板端文件、重新导入证书并核对。遗失设备时也要更换配对码。证书只保存于应用自己的配置，未安装到系统信任库。

### 没有开发板时

在项目根目录运行 `python3 tests/loopback.py --tls .private/lab01`，将同一个公开证书传给 Android 模拟器。模拟器地址为 `10.0.2.2`，本机测试码为 `TestOnly`。该服务只监听电脑的回环地址。

### 设计与边界

[Android 端](../android/src/io/pinpilot/app/BoardTls.java) 使用平台 TLS、独立信任库、主机名校验、有效期检查和证书精确匹配。可参阅 [Android 网络安全指引](https://developer.android.com/privacy-and-security/security-ssl)。选择证书的过程需要可信的初始分发途径，手机只信任所导入的证书。配对码用于客户端访问控制，未实现双向证书认证、在线撤销、暴力尝试防护或板端密钥硬件隔离。不要将实验端口暴露到公网。
