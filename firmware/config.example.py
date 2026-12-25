# Copy to pinpilot_config.py on a dedicated MicroPython test board.
# Replace the blank code with a unique 8-16 character alphanumeric value.
BOARD = "C3"
CODE = ""
LINK = "wifi"  # or "ble"
SSID = ""
PASSWORD = ""
# Example only. List only verified free pins. Start with inputs only.
PINS = {0: "A", 1: "I"}
# After checking your exact board and wiring, add outputs as appropriate.
# PINS.update({3: "SPO", 4: "SPO", 5: "SPO", 6: "PO"})
