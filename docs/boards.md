# 接入一块开发板

## 先用模拟器验证 Android 链路

在项目根目录运行 `python3 tests/loopback.py`。测试服务只监听本机 127.0.0.1 的 TCP 8765 端口，不触碰 GPIO。Android Studio 模拟器在「设备 → Wi-Fi」里填 `10.0.2.2`，测试码为 `TestOnly`。这个固定值只用于本机测试，板端需要另设专用配对码。

连接后应看到「输出锁定」。打开「信号」检查变化的电位器和数字输入。返回控制台启用输出，再按底座加号，测试端应打印 `SET 3 S 91`。点「停止输出」应打印 `RELEASE` 与 `TX !`。转入后台会关闭连接。再次打开不会自动恢复输出。

## MicroPython 参考端

使用一块专用的实验板，先备份其程序。此示例不会自动读取或迁移其他工程的配置。板卡型号和模组版本不同，能用的引脚、ADC 资源和 PWM 通道可能不同。请依据具体开发板原理图与外设资料选择针脚，并核对所用固件的 [ESP32 接口](https://docs.micropython.org/en/latest/esp32/quickref.html) 和 [BLE 接口](https://docs.micropython.org/en/latest/library/bluetooth.html)。

1. 复制 [config.example.py](../firmware/config.example.py) 为本地 `firmware/pinpilot_config.py`。此文件已加入忽略列表。把 `CODE` 设置为本板专用的 8 到 16 位字母数字组合。不要使用其他服务的密码。
2. 选择 `LINK = "wifi"` 并填写隔离测试网络的 SSID 和密码，或选择 `LINK = "ble"`。每次启动只运行一种传输。TCP 模式下板子作为 Wi-Fi 客户端加入局域网，地址从串口读取。BLE 模式下使用自定义 GATT 服务。
3. 对照原理图设置 `PINS`。示例起始配置只提供输入，仍需核实 GPIO 0 和 1。移除保留引脚、板上外设占用的引脚和不支持的模式。不要把模拟板型当成实物接线图。
4. 在独立测试板上安装文件。以下命令会写入三个同名文件，请先核实端口及备份。将环境变量 `PORT` 设为目标串口后，通过 REPL 临时启动，无需替换原有 main.py。

```sh
cd firmware
mpremote connect "$PORT" fs cp protocol.py pinpilot.py pinpilot_config.py :/
mpremote connect "$PORT" repl
```

在 REPL 中执行 `import pinpilot; pinpilot.run()`。需要开机运行时，可在专用测试板的启动脚本中加入这两句。若已运行其他固件，先确认其资源已释放。

5. 手机连入同一局域网，在「设备」输入板端实际 IPv4 和配对码，或在蓝牙页扫描、输入配对码并选择目标。Android 端需要获得相应的[蓝牙权限](https://developer.android.com/develop/connectivity/bluetooth/bt-permissions)。BLE 扫描按服务 UUID 过滤，连接后通过 [GATT 通知](https://developer.android.com/develop/connectivity/bluetooth/ble/transfer-ble-data)接收回执。
6. 先在「引脚映射」检查板端返回的模式与方向。模板资源不足时会进入 GPIO 实验台。验证输入后，按实际可用引脚增加输出能力，重启参考端并重新连接。确认每次映射，尤其是共用同一板型标识和能力表的多块板。
7. 首次输出测试应断开负载，以合适的仪表核实电平、频率、停止、失联和复位行为。软件停止会尝试关闭 PWM 并将使用过的输出置低。低电平有效的模块需要另做适配。使用承重机构前需考虑掉力和独立保护。

### 例子

下面的能力表仅说明配置格式。若已确认三路舵机、两路输入和一组 PWM 适用，可在本机配置中写入类似内容。

```python
BOARD = "C3"
PINS = {0: "A", 1: "I", 3: "S", 4: "S", 5: "S", 6: "PO"}
```

这组配置可用三轴模板。选择云台时，GPIO 3 和 4 用于俯仰或旋转，GPIO 6 用于补光。板端只接受能力表内的引脚。反向输出与用户限幅在客户端处理，执行机构的硬限制应另在板端实现。

## 使用边界

- 配对码、控制帧没有应用层加密，未实现抗重放、设备身份认证或生产级访问控制。仅用于可信隔离的实验台。禁止将 TCP 端口开放到互联网。
- 位置舵机模板把逻辑值换算成名义脉宽。板端只确认设定值，舵机角度需单独校准。曲线是低速轮询趋势，不能作为高速采样或实际 PWM 波形的证据。
- 软件超时依赖板端主循环持续运行。固件卡死、掉电或硬件故障需要独立保护。摇杆停止改变目标后，舵机可能仍保持驱动，需用「停止输出」解除。
