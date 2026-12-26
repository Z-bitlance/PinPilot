# Copy to pinpilot_config.py on a dedicated MicroPython test board.
# Replace the blank code with a unique 8-16 character alphanumeric value.
BOARD = "C3"
CODE = ""
LINK = "tls"  # Requires board.der and board-key.der. Lab alternatives: "wifi", "ble"
SSID = ""
PASSWORD = ""
# Example only. List only verified free pins. Start with inputs only.
PINS = {0: "A", 1: "I"}
# After checking your exact board and wiring, add outputs as appropriate.
# PINS.update({3: "SPO", 4: "SPO", 5: "SPO", 6: "PO"})

# Optional board-side limits in physical command units (after reversal).
# Remove unrelated output modes from PINS if their use is not appropriate.
OUTPUT_LIMITS = {}
# OUTPUT_LIMITS = {(3, "S"): (60, 120), (6, "P"): (0, 40)}

# Optional hold-to-enable contact (dedicated input pin, asserted level).
# Provide a defined external idle level. This is a software check only.
ENABLE = None
